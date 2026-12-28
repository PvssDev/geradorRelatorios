# -*- coding: utf-8 -*-
"""Adaptador Google Drive API v3 (OAuth 2.0) com fila global anti-bloqueio."""

import json
import logging
import os
import random
import threading
import time
from typing import Callable, Dict, List, Optional, Tuple
import httpx

logger = logging.getLogger(__name__)

DRIVE_API_BASE = "https://www.googleapis.com/drive/v3/files"
DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3/files"
OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token"
FOLDER_MIME = "application/vnd.google-apps.folder"
GDRIVE_PREFIX = "gdrive:"

_RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})
_RATE_LIMIT_REASONS = frozenset({
    "rateLimitExceeded",
    "userRateLimitExceeded",
    "sharingRateLimitExceeded",
})


class DriveStorageError(Exception):
    """Erro operacional ao comunicar com a API do Google Drive."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def extrair_file_id_gdrive(storage_key: str) -> str:
    """Extrai o file_id do Google Drive a partir de uma storage_key."""
    key = str(storage_key or "").strip()
    if key.startswith(GDRIVE_PREFIX):
        return key[len(GDRIVE_PREFIX):].strip()
    return key


def is_gdrive_storage_key(storage_key: str) -> bool:
    """Indica se a chave pertence ao Google Drive."""
    return str(storage_key or "").strip().startswith(GDRIVE_PREFIX)


def _int_env(name: str, default: int, min_val: int = 1, max_val: int = 32) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return max(min_val, min(max_val, int(raw)))
    except ValueError:
        return default


class GoogleDriveStorageService:
    """Cliente Google Drive API v3 com OAuth 2.0, fila global e backoff exponencial."""

    def __init__(
        self,
        client_id: Optional[str] = None,
        client_secret: Optional[str] = None,
        refresh_token: Optional[str] = None,
        root_folder_id: Optional[str] = None,
        max_concurrency: Optional[int] = None,
        http_client: Optional[httpx.Client] = None,
    ):
        self.client_id = (
            client_id if client_id is not None else os.environ.get("GOOGLE_DRIVE_CLIENT_ID", "")
        ).strip()
        self.client_secret = (
            client_secret
            if client_secret is not None
            else os.environ.get("GOOGLE_DRIVE_CLIENT_SECRET", "")
        ).strip()
        self.refresh_token = (
            refresh_token
            if refresh_token is not None
            else os.environ.get("GOOGLE_DRIVE_REFRESH_TOKEN", "")
        ).strip()
        self.root_folder_id = (
            root_folder_id
            if root_folder_id is not None
            else os.environ.get("GOOGLE_DRIVE_ROOT_FOLDER_ID", "")
        ).strip()

        concurrency = max_concurrency or _int_env("GOOGLE_DRIVE_MAX_CONCURRENCY", 8)
        self._semaphore = threading.BoundedSemaphore(concurrency)
        self._token_lock = threading.Lock()
        self._folder_lock = threading.Lock()
        self._access_token: Optional[str] = None
        self._token_expires_at: float = 0.0
        self._folder_cache: Dict[str, str] = {}

        self._client = http_client or httpx.Client(
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16),
            timeout=25.0,
        )

    def is_configured(self) -> bool:
        return bool(
            self.client_id
            and self.client_secret
            and self.refresh_token
            and self.root_folder_id
        )

    def _require_configured(self) -> None:
        if not self.is_configured():
            raise DriveStorageError(
                "Credenciais do Google Drive OAuth 2.0 não configuradas no servidor.",
                503,
            )

    def _get_access_token(self, force_refresh: bool = False) -> str:
        self._require_configured()
        with self._token_lock:
            agora = time.monotonic()
            if (
                not force_refresh
                and self._access_token
                and agora < self._token_expires_at
            ):
                return self._access_token

            res = self._client.post(
                OAUTH_TOKEN_URL,
                data={
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "refresh_token": self.refresh_token,
                    "grant_type": "refresh_token",
                },
                timeout=12.0,
            )
            if res.status_code != 200:
                logger.error("Falha ao renovar access_token do Google Drive (%s).", res.status_code)
                raise DriveStorageError(
                    "Falha ao autenticar no Google Drive (verifique refresh_token).",
                    502,
                )
            payload = res.json()
            token = str(payload.get("access_token", "")).strip()
            if not token:
                raise DriveStorageError("Resposta OAuth do Google sem access_token.", 502)
            expires_in = int(payload.get("expires_in", 3600))
            self._access_token = token
            self._token_expires_at = agora + max(60, expires_in - 60)
            return token

    @staticmethod
    def _parse_drive_error(res: httpx.Response) -> Tuple[str, str]:
        try:
            body = res.json()
            err = body.get("error", {}) if isinstance(body, dict) else {}
            msg = str(err.get("message", "") or res.text[:200])
            errors = err.get("errors") or []
            reason = str(errors[0].get("reason", "")) if errors and isinstance(errors[0], dict) else ""
            return reason, msg
        except Exception:
            return "", res.text[:200]

    def _request_with_queue(
        self,
        build_fn: Callable[[str], httpx.Response],
        max_attempts: int = 4,
    ) -> httpx.Response:
        """Executa chamada na fila global com renovação 401 e backoff em 403/429/5xx."""
        force_refresh = False
        for attempt in range(max_attempts):
            token = self._get_access_token(force_refresh=force_refresh)
            force_refresh = False

            with self._semaphore:
                res = build_fn(token)

            if res.status_code == 401 and attempt == 0:
                force_refresh = True
                continue

            if res.status_code in _RETRYABLE_STATUS or res.status_code == 403:
                reason, msg = self._parse_drive_error(res)
                if reason == "storageQuotaExceeded":
                    raise DriveStorageError(
                        "Espaço de armazenamento do Google Drive esgotado.",
                        507,
                    )
                should_retry = (
                    res.status_code in _RETRYABLE_STATUS
                    or reason in _RATE_LIMIT_REASONS
                )
                if should_retry and attempt < max_attempts - 1:
                    delay = min(8.0, (0.5 * (2 ** attempt)) + random.uniform(0.05, 0.35))
                    logger.warning(
                        "Google Drive throttle/erro %s (%s). Tentativa %d/%d em %.2fs.",
                        res.status_code,
                        reason or "retry",
                        attempt + 1,
                        max_attempts,
                        delay,
                    )
                    time.sleep(delay)
                    continue

            return res
        raise DriveStorageError("Google Drive indisponível após múltiplas tentativas.", 503)

    def _get_or_create_folder(self, folder_name: str) -> str:
        safe_name = (folder_name or "geral").strip().replace("'", "_")[:90] or "geral"
        with self._folder_lock:
            cached = self._folder_cache.get(safe_name)
            if cached:
                return cached

            q = (
                f"name = '{safe_name}' and '{self.root_folder_id}' in parents "
                f"and mimeType = '{FOLDER_MIME}' and trashed = false"
            )
            res = self._request_with_queue(
                lambda tok: self._client.get(
                    DRIVE_API_BASE,
                    headers={"Authorization": f"Bearer {tok}"},
                    params={"q": q, "fields": "files(id,name)", "pageSize": 1},
                    timeout=12.0,
                )
            )
            if res.status_code == 200:
                files = res.json().get("files") or []
                if files:
                    fid = str(files[0]["id"])
                    self._folder_cache[safe_name] = fid
                    return fid

            create_res = self._request_with_queue(
                lambda tok: self._client.post(
                    DRIVE_API_BASE,
                    headers={
                        "Authorization": f"Bearer {tok}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "name": safe_name,
                        "mimeType": FOLDER_MIME,
                        "parents": [self.root_folder_id],
                    },
                    params={"fields": "id"},
                    timeout=12.0,
                )
            )
            if create_res.status_code not in (200, 201):
                _, msg = self._parse_drive_error(create_res)
                raise DriveStorageError(f"Falha ao criar pasta no Google Drive: {msg}", 502)

            fid = str(create_res.json()["id"])
            self._folder_cache[safe_name] = fid
            return fid

    def upload_storage_object(
        self, storage_key: str, data: bytes, content_type: str = "image/jpeg"
    ) -> str:
        """Faz upload privado no Google Drive e retorna 'gdrive:<file_id>'."""
        self._require_configured()
        parts = [p for p in str(storage_key or "").strip().split("/") if p]
        folder_name = parts[0] if len(parts) > 1 else "geral"
        file_name = parts[-1] if parts else f"foto_{int(time.time() * 1000)}.jpg"
        folder_id = self._get_or_create_folder(folder_name)

        metadata_json = json.dumps({
            "name": file_name,
            "parents": [folder_id],
        }).encode("utf-8")

        boundary = f"arpe_drive_{int(time.time() * 1000)}_{random.randint(1000, 9999)}"
        body = (
            f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode("utf-8")
            + metadata_json
            + f"\r\n--{boundary}\r\nContent-Type: {content_type}\r\n\r\n".encode("utf-8")
            + data
            + f"\r\n--{boundary}--\r\n".encode("utf-8")
        )

        res = self._request_with_queue(
            lambda tok: self._client.post(
                DRIVE_UPLOAD_BASE,
                headers={
                    "Authorization": f"Bearer {tok}",
                    "Content-Type": f"multipart/related; boundary={boundary}",
                },
                params={"uploadType": "multipart", "fields": "id"},
                content=body,
                timeout=30.0,
            )
        )
        if res.status_code not in (200, 201):
            _, msg = self._parse_drive_error(res)
            raise DriveStorageError(f"Falha ao enviar foto para o Google Drive: {msg}", 502)

        file_id = str(res.json().get("id", "")).strip()
        if not file_id:
            raise DriveStorageError("Google Drive não retornou o ID do arquivo enviado.", 502)
        return f"{GDRIVE_PREFIX}{file_id}"

    def download_storage_object(self, storage_key: str) -> Tuple[bytes, str]:
        """Baixa os bytes de uma foto privada do Google Drive."""
        self._require_configured()
        file_id = extrair_file_id_gdrive(storage_key)
        if not file_id:
            raise DriveStorageError("Identificador do Google Drive inválido.", 404)

        res = self._request_with_queue(
            lambda tok: self._client.get(
                f"{DRIVE_API_BASE}/{file_id}",
                headers={"Authorization": f"Bearer {tok}"},
                params={"alt": "media"},
                timeout=25.0,
            )
        )
        if res.status_code == 404:
            raise DriveStorageError("Foto não encontrada no Google Drive.", 404)
        if res.status_code != 200:
            _, msg = self._parse_drive_error(res)
            raise DriveStorageError(f"Falha ao baixar foto do Google Drive: {msg}", 502)
        return res.content, (res.headers.get("content-type") or "image/jpeg")

    def delete_storage_objects(self, storage_keys: List[str]) -> None:
        """Remove fotos do Google Drive (ignora 404)."""
        if not self.is_configured() or not storage_keys:
            return
        for key in storage_keys:
            file_id = extrair_file_id_gdrive(key)
            if not file_id:
                continue
            res = self._request_with_queue(
                lambda tok, fid=file_id: self._client.delete(
                    f"{DRIVE_API_BASE}/{fid}",
                    headers={"Authorization": f"Bearer {tok}"},
                    timeout=15.0,
                )
            )
            if res.status_code not in (200, 204, 404):
                logger.warning("Falha ao remover arquivo %s no Google Drive (status=%s).", file_id, res.status_code)

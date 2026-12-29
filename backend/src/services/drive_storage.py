# -*- coding: utf-8 -*-
"""Adaptador Google Drive API v3 (OAuth 2.0) com fila global anti-bloqueio."""

import json
import logging
import os
import random
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple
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
        self._folder_cache: Dict[str, Any] = {}
        self._folder_cache_ttl: float = 45.0
        self._restore_checked_cache: Dict[str, float] = {}

        self._client = http_client or httpx.Client(
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16),
            timeout=25.0,
        )

    def _get_cached_folder(self, key: str) -> Optional[str]:
        entry = self._folder_cache.get(key)
        if not entry:
            return None
        if isinstance(entry, tuple):
            fid, exp = entry
            if time.time() < exp:
                return fid
            self._folder_cache.pop(key, None)
            return None
        return str(entry)

    def _set_cached_folder(self, key: str, fid: str) -> None:
        self._folder_cache[key] = (fid, time.time() + self._folder_cache_ttl)

    def invalidate_folder_cache(self, prefix: Optional[str] = None) -> None:
        with self._folder_lock:
            if not prefix:
                self._folder_cache.clear()
            else:
                for k in [k for k in self._folder_cache if k == prefix or k.startswith(f"{prefix}/")]:
                    self._folder_cache.pop(k, None)

    def ensure_base_structure(self) -> None:
        """Garante que abertas, fechadas, backup, backup/abertas e backup/fechadas existam."""
        if not self.is_configured():
            return
        for path_parts in (
            ["abertas"],
            ["fechadas"],
            ["backup", "abertas"],
            ["backup", "fechadas"],
        ):
            self._get_or_create_folder_path(path_parts)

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

    @staticmethod
    def _sanitize_segment(raw: str, fallback: str = "geral", max_len: int = 90) -> str:
        limpo = (raw or "").strip().replace("'", "_").replace("/", "_").replace("\\", "_")
        return limpo[:max_len] or fallback

    @staticmethod
    def _normalize_path_parts(storage_key: str) -> List[str]:
        parts = [p.strip() for p in str(storage_key or "").strip().split("/") if p.strip()]
        if not parts:
            return ["abertas", "geral", "fotos", f"foto_{int(time.time() * 1000)}.jpg"]
        if parts[0] in ("backup", "_backups"):
            if parts[0] == "_backups":
                parts = ["backup", *parts[1:]]
            return parts
        if parts[0] in ("abertas", "fechadas"):
            return parts
        if len(parts) == 1:
            return ["abertas", "geral", "fotos", parts[0]]
        return ["abertas", parts[0], "fotos", *parts[1:]]

    def _find_child_folder(self, parent_id: str, folder_name: str) -> Optional[str]:
        safe_name = self._sanitize_segment(folder_name)
        q = (
            f"name = '{safe_name}' and '{parent_id}' in parents "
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
                return str(files[0]["id"])
        return None

    def _find_folder_path(self, folder_parts: List[str]) -> Optional[str]:
        self._require_configured()
        clean_parts = [self._sanitize_segment(p) for p in folder_parts if str(p or "").strip()]
        if not clean_parts:
            return self.root_folder_id
        cache_key = "/".join(clean_parts)
        with self._folder_lock:
            cached = self._get_cached_folder(cache_key)
            if cached:
                return cached
        parent_id = self.root_folder_id
        acc: List[str] = []
        for seg in clean_parts:
            acc.append(seg)
            sub_key = "/".join(acc)
            with self._folder_lock:
                sub_cached = self._get_cached_folder(sub_key)
            if sub_cached:
                parent_id = sub_cached
                continue
            fid = self._find_child_folder(parent_id, seg)
            if not fid:
                return None
            with self._folder_lock:
                self._set_cached_folder(sub_key, fid)
            parent_id = fid
        return parent_id

    def _get_or_create_folder_path(self, folder_parts: List[str]) -> str:
        self._require_configured()
        clean_parts = [self._sanitize_segment(p) for p in folder_parts if str(p or "").strip()]
        if not clean_parts:
            return self.root_folder_id
        cache_key = "/".join(clean_parts)
        with self._folder_lock:
            cached = self._get_cached_folder(cache_key)
            if cached:
                return cached

            parent_id = self.root_folder_id
            acc: List[str] = []
            for seg in clean_parts:
                acc.append(seg)
                sub_key = "/".join(acc)
                sub_cached = self._get_cached_folder(sub_key)
                if sub_cached:
                    parent_id = sub_cached
                    continue

                fid = self._find_child_folder(parent_id, seg)
                if not fid:
                    create_res = self._request_with_queue(
                        lambda tok, p_id=parent_id, s=seg: self._client.post(
                            DRIVE_API_BASE,
                            headers={
                                "Authorization": f"Bearer {tok}",
                                "Content-Type": "application/json",
                            },
                            json={
                                "name": s,
                                "mimeType": FOLDER_MIME,
                                "parents": [p_id],
                            },
                            params={"fields": "id"},
                            timeout=12.0,
                        )
                    )
                    if create_res.status_code == 404 and parent_id != self.root_folder_id:
                        self._folder_cache.clear()
                        return self._get_or_create_folder_path_uncached(clean_parts)
                    if create_res.status_code not in (200, 201):
                        _, msg = self._parse_drive_error(create_res)
                        raise DriveStorageError(f"Falha ao criar pasta no Google Drive: {msg}", 502)
                    fid = str(create_res.json()["id"])

                self._set_cached_folder(sub_key, fid)
                parent_id = fid
            return parent_id

    def _get_or_create_folder_path_uncached(self, clean_parts: List[str]) -> str:
        parent_id = self.root_folder_id
        acc: List[str] = []
        for seg in clean_parts:
            acc.append(seg)
            sub_key = "/".join(acc)
            fid = self._find_child_folder(parent_id, seg)
            if not fid:
                create_res = self._request_with_queue(
                    lambda tok, p_id=parent_id, s=seg: self._client.post(
                        DRIVE_API_BASE,
                        headers={
                            "Authorization": f"Bearer {tok}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "name": s,
                            "mimeType": FOLDER_MIME,
                            "parents": [p_id],
                        },
                        params={"fields": "id"},
                        timeout=12.0,
                    )
                )
                if create_res.status_code not in (200, 201):
                    _, msg = self._parse_drive_error(create_res)
                    raise DriveStorageError(f"Falha ao criar pasta no Google Drive: {msg}", 502)
                fid = str(create_res.json()["id"])
            self._set_cached_folder(sub_key, fid)
            parent_id = fid
        return parent_id

    def _get_or_create_folder(self, folder_name: str) -> str:
        return self._get_or_create_folder_path([folder_name])

    def _find_file_in_folder(self, folder_id: str, file_name: str) -> Optional[str]:
        safe_name = self._sanitize_segment(file_name, fallback="arquivo", max_len=140)
        q = f"name = '{safe_name}' and '{folder_id}' in parents and trashed = false"
        res = self._request_with_queue(
            lambda tok: self._client.get(
                DRIVE_API_BASE,
                headers={"Authorization": f"Bearer {tok}"},
                params={"q": q, "fields": "files(id)", "pageSize": 1},
                timeout=12.0,
            )
        )
        if res.status_code == 200:
            files = res.json().get("files") or []
            if files:
                return str(files[0]["id"])
        return None

    def upload_storage_object(
        self, storage_key: str, data: bytes, content_type: str = "image/jpeg"
    ) -> str:
        """Faz upload privado no Google Drive (respeitando subpastas) e retorna 'gdrive:<file_id>'."""
        self._require_configured()
        parts = self._normalize_path_parts(storage_key)
        folder_parts = parts[:-1]
        file_name = self._sanitize_segment(parts[-1], fallback=f"foto_{int(time.time() * 1000)}.jpg", max_len=140)
        for attempt in range(2):
            folder_id = self._get_or_create_folder_path(folder_parts)

            # Para arquivos JSON determinísticos (dados/vistoria.json, _estado_24h.json), atualiza o existente
            existing_id: Optional[str] = None
            if file_name.endswith(".json") and (
                "dados" in folder_parts
                or (parts[0] == "backup" and (file_name == "_estado_24h.json" or "fechadas" in folder_parts))
            ):
                existing_id = self._find_file_in_folder(folder_id, file_name)

            metadata = {"name": file_name}
            if not existing_id:
                metadata["parents"] = [folder_id]
            metadata_json = json.dumps(metadata).encode("utf-8")

            boundary = f"arpe_drive_{int(time.time() * 1000)}_{random.randint(1000, 9999)}"
            body = (
                f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode("utf-8")
                + metadata_json
                + f"\r\n--{boundary}\r\nContent-Type: {content_type}\r\n\r\n".encode("utf-8")
                + data
                + f"\r\n--{boundary}--\r\n".encode("utf-8")
            )

            if existing_id:
                res = self._request_with_queue(
                    lambda tok, fid=existing_id: self._client.patch(
                        f"{DRIVE_UPLOAD_BASE}/{fid}",
                        headers={
                            "Authorization": f"Bearer {tok}",
                            "Content-Type": f"multipart/related; boundary={boundary}",
                        },
                        params={"uploadType": "multipart", "fields": "id"},
                        content=body,
                        timeout=30.0,
                    )
                )
            else:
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
            if res.status_code == 404 and attempt == 0:
                self.invalidate_folder_cache()
                continue
            break
        if res.status_code not in (200, 201):
            _, msg = self._parse_drive_error(res)
            raise DriveStorageError(f"Falha ao enviar arquivo para o Google Drive: {msg}", 502)

        file_id = str(res.json().get("id", "")).strip()
        if not file_id:
            raise DriveStorageError("Google Drive não retornou o ID do arquivo enviado.", 502)
        return f"{GDRIVE_PREFIX}{file_id}"

    def list_path_objects(self, prefix: str) -> List[Dict[str, Any]]:
        """Lista arquivos e subpastas dentro de um caminho lógico no Google Drive."""
        if not self.is_configured():
            return []
        parts = [p.strip() for p in str(prefix or "").strip().split("/") if p.strip()]
        if parts and parts[0] == "_backups":
            parts = ["backup", *parts[1:]]
        folder_id = self._find_folder_path(parts)
        if not folder_id:
            return []

        items: List[Dict[str, Any]] = []
        page_token: Optional[str] = None
        while True:
            params: Dict[str, Any] = {
                "q": f"'{folder_id}' in parents and trashed = false",
                "fields": "nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,appProperties)",
                "pageSize": 200,
            }
            if page_token:
                params["pageToken"] = page_token
            res = self._request_with_queue(
                lambda tok, p=params: self._client.get(
                    DRIVE_API_BASE,
                    headers={"Authorization": f"Bearer {tok}"},
                    params=p,
                    timeout=15.0,
                )
            )
            if res.status_code != 200:
                break
            body = res.json()
            for f in body.get("files") or []:
                items.append({
                    "id": f.get("id"),
                    "name": f.get("name"),
                    "mimeType": f.get("mimeType"),
                    "is_folder": f.get("mimeType") == FOLDER_MIME,
                    "created_at": f.get("createdTime"),
                    "updated_at": f.get("modifiedTime"),
                    "appProperties": f.get("appProperties") or {},
                })
            page_token = body.get("nextPageToken")
            if not page_token:
                break
        return items

    def download_by_path(self, storage_path: str) -> Tuple[bytes, str]:
        """Baixa arquivo do Google Drive a partir de um caminho lógico (ex: backup/dados/...)."""
        self._require_configured()
        parts = self._normalize_path_parts(storage_path)
        folder_id = self._find_folder_path(parts[:-1])
        if not folder_id:
            raise DriveStorageError("Pasta não encontrada no Google Drive.", 404)
        file_id = self._find_file_in_folder(folder_id, parts[-1])
        if not file_id:
            raise DriveStorageError("Arquivo não encontrado no Google Drive.", 404)
        return self.download_storage_object(f"{GDRIVE_PREFIX}{file_id}")

    def delete_by_paths(self, paths: List[str]) -> None:
        """Remove arquivos no Google Drive identificados por caminho lógico."""
        if not self.is_configured() or not paths:
            return
        file_ids: List[str] = []
        for path in paths:
            parts = self._normalize_path_parts(path)
            folder_id = self._find_folder_path(parts[:-1])
            if not folder_id:
                continue
            fid = self._find_file_in_folder(folder_id, parts[-1])
            if fid:
                file_ids.append(fid)
        if file_ids:
            self.delete_storage_objects([f"{GDRIVE_PREFIX}{fid}" for fid in file_ids])

    def copy_file_to_folder(
        self, source_storage_key: str, folder_parts: List[str], file_name: str
    ) -> Optional[str]:
        """Copia um arquivo existente no Drive para outra pasta sem reenviar bytes."""
        self._require_configured()
        source_id = extrair_file_id_gdrive(source_storage_key)
        if not source_id:
            return None
        folder_id = self._get_or_create_folder_path(folder_parts)
        safe_name = self._sanitize_segment(file_name, fallback="foto.jpg", max_len=140)
        res = self._request_with_queue(
            lambda tok: self._client.post(
                f"{DRIVE_API_BASE}/{source_id}/copy",
                headers={
                    "Authorization": f"Bearer {tok}",
                    "Content-Type": "application/json",
                },
                json={"name": safe_name, "parents": [folder_id]},
                params={"fields": "id"},
                timeout=20.0,
            )
        )
        if res.status_code not in (200, 201):
            logger.warning("Falha ao copiar arquivo %s para backup no Drive (status=%s).", source_id, res.status_code)
            return None
        fid = str(res.json().get("id") or "").strip()
        return f"{GDRIVE_PREFIX}{fid}" if fid else None

    def touch_folder(self, folder_parts: List[str]) -> Optional[str]:
        """Garante que a pasta exista e reinicia o timestamp de expiração (24h) via appProperties."""
        folder_id = self._get_or_create_folder_path(folder_parts)
        now_epoch = str(int(time.time()))
        res = self._request_with_queue(
            lambda tok: self._client.patch(
                f"{DRIVE_API_BASE}/{folder_id}",
                headers={
                    "Authorization": f"Bearer {tok}",
                    "Content-Type": "application/json",
                },
                json={"appProperties": {"backup_updated_at": now_epoch}},
                params={"fields": "id"},
                timeout=12.0,
            )
        )
        if res.status_code not in (200, 201):
            logger.warning("Falha ao atualizar TTL da pasta %s no Drive (status=%s).", folder_id, res.status_code)
        return folder_id

    def delete_folder_by_id(self, folder_id: str, cache_prefix: Optional[str] = None) -> None:
        """Remove uma pasta do Google Drive (e todo o seu conteúdo) pelo ID."""
        if not self.is_configured() or not folder_id:
            return
        with self._folder_lock:
            keys_to_drop = [
                k for k, v in self._folder_cache.items()
                if v == folder_id or (cache_prefix and k.startswith(cache_prefix))
            ]
            for k in keys_to_drop:
                self._folder_cache.pop(k, None)
        res = self._request_with_queue(
            lambda tok: self._client.delete(
                f"{DRIVE_API_BASE}/{folder_id}",
                headers={"Authorization": f"Bearer {tok}"},
                timeout=15.0,
            )
        )
        if res.status_code not in (200, 204, 404):
            logger.warning("Falha ao remover pasta %s no Google Drive (status=%s).", folder_id, res.status_code)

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

    def _get_file_parent_id(self, file_id: str) -> Optional[str]:
        res = self._request_with_queue(
            lambda tok: self._client.get(
                f"{DRIVE_API_BASE}/{file_id}",
                headers={"Authorization": f"Bearer {tok}"},
                params={"fields": "parents"},
                timeout=10.0,
            )
        )
        if res.status_code == 200:
            parents = res.json().get("parents") or []
            if parents:
                return str(parents[0])
        return None

    def _find_vistoria_folder_and_parent(
        self,
        candidates: List[List[str]],
        storage_keys: Optional[List[str]] = None,
    ) -> Optional[Tuple[str, str]]:
        """Localiza (folder_id, parent_id) da pasta da vistoria por caminhos candidatos ou storage_keys."""
        for parts in candidates:
            fid = self._find_folder_path(parts)
            if fid:
                parent_id = (
                    self._find_folder_path(parts[:-1]) if len(parts) > 1 else self.root_folder_id
                ) or self.root_folder_id
                return fid, parent_id
        if storage_keys:
            for key in storage_keys:
                file_id = extrair_file_id_gdrive(key)
                if not file_id:
                    continue
                p1 = self._get_file_parent_id(file_id)
                if not p1 or p1 == self.root_folder_id:
                    continue
                p2 = self._get_file_parent_id(p1)
                if p2 and p2 != self.root_folder_id:
                    p3 = self._get_file_parent_id(p2)
                    if p3:
                        return p2, p3
                return p1, (p2 or self.root_folder_id)
        return None

    def move_vistoria_folder(
        self,
        source_candidates: List[List[str]],
        target_parent_parts: List[str],
        target_name: str,
        touch_ttl: bool = False,
        storage_keys: Optional[List[str]] = None,
    ) -> bool:
        """Move a pasta da vistoria entre pastas do Drive (ex: abertas -> fechadas ou raiz -> backup)."""
        if not self.is_configured():
            return False
        safe_target = self._sanitize_segment(target_name, fallback="")
        if not safe_target:
            return False

        found = self._find_vistoria_folder_and_parent(source_candidates, storage_keys=storage_keys)
        if not found:
            return False
        folder_id, parent_id = found

        target_parent_id = self._get_or_create_folder_path(target_parent_parts)
        existing_target = self._find_child_folder(target_parent_id, safe_target)
        if existing_target and existing_target != folder_id:
            self.delete_folder_by_id(
                existing_target,
                cache_prefix="/".join([*target_parent_parts, safe_target]),
            )

        body: Dict[str, Any] = {"name": safe_target}
        if touch_ttl:
            body["appProperties"] = {"backup_updated_at": str(int(time.time()))}

        if parent_id == target_parent_id:
            res = self._request_with_queue(
                lambda tok: self._client.patch(
                    f"{DRIVE_API_BASE}/{folder_id}",
                    headers={
                        "Authorization": f"Bearer {tok}",
                        "Content-Type": "application/json",
                    },
                    params={"fields": "id"},
                    json=body,
                    timeout=15.0,
                )
            )
        else:
            res = self._request_with_queue(
                lambda tok: self._client.patch(
                    f"{DRIVE_API_BASE}/{folder_id}",
                    headers={
                        "Authorization": f"Bearer {tok}",
                        "Content-Type": "application/json",
                    },
                    params={
                        "addParents": target_parent_id,
                        "removeParents": parent_id,
                        "fields": "id",
                    },
                    json=body,
                    timeout=15.0,
                )
            )

        with self._folder_lock:
            self._folder_cache = {
                k: v for k, v in self._folder_cache.items()
                if (v[0] if isinstance(v, tuple) else v) != folder_id
            }
            if res.status_code in (200, 201):
                self._set_cached_folder("/".join([*target_parent_parts, safe_target]), folder_id)
        if res.status_code == 404:
            self.invalidate_folder_cache()
        return res.status_code in (200, 201)

    def copy_fotos_to_backup_folder(
        self,
        backup_parts: List[str],
        storage_keys: List[str],
        nomes_por_key: Optional[Dict[str, str]] = None,
    ) -> None:
        """Copia fotos (sem reupload de bytes) para backup/<cat>/<nome>/fotos e reinicia TTL 24h."""
        if not self.is_configured():
            return
        fotos_parts = [*backup_parts, "fotos"]
        existentes = {
            str(it.get("name") or "").strip().lower()
            for it in self.list_path_objects("/".join(fotos_parts))
            if isinstance(it, dict) and it.get("name")
        }
        for idx, key in enumerate(storage_keys, start=1):
            if not is_gdrive_storage_key(key):
                continue
            fname = (nomes_por_key or {}).get(key) or f"foto_{idx:02d}.jpg"
            if fname.strip().lower() in existentes:
                continue
            self.copy_file_to_folder(key, fotos_parts, fname)
            existentes.add(fname.strip().lower())
        self.touch_folder(backup_parts)

    def move_vistoria_to_backup(
        self,
        vistoria_id: str,
        storage_keys: Optional[List[str]] = None,
        categoria: str = "abertas",
        nome_vistoria: Optional[str] = None,
    ) -> bool:
        """Move a pasta da vistoria da raiz para backup/<categoria>/<nome> com TTL de 24h."""
        nome_alvo = (nome_vistoria or "").strip() or vistoria_id
        candidates = [
            [categoria, nome_alvo],
            [categoria, vistoria_id],
            [vistoria_id],
            ["vistorias_ativas", vistoria_id],
        ]
        return self.move_vistoria_folder(
            source_candidates=candidates,
            target_parent_parts=["backup", categoria],
            target_name=nome_alvo,
            touch_ttl=True,
            storage_keys=storage_keys,
        )

    def restore_vistoria_from_backup(
        self,
        vistoria_id: str,
        categoria: str = "abertas",
        nome_vistoria: Optional[str] = None,
    ) -> bool:
        """Se a vistoria existir em backup/<categoria>/<nome>, move de volta para a raiz."""
        nome_alvo = (nome_vistoria or "").strip() or vistoria_id
        cache_key = f"{categoria}:{nome_alvo}"
        now = time.time()
        if self._restore_checked_cache.get(cache_key, 0.0) > now:
            return False
        self._restore_checked_cache[cache_key] = now + 30.0
        candidates = [
            ["backup", categoria, nome_alvo],
            ["backup", categoria, vistoria_id],
            ["backup", "vistorias", vistoria_id],
        ]
        return self.move_vistoria_folder(
            source_candidates=candidates,
            target_parent_parts=[categoria],
            target_name=nome_alvo,
            touch_ttl=False,
        )

    def delete_vistoria_folder(
        self,
        vistoria_id: str,
        categoria: str = "abertas",
        nome_vistoria: Optional[str] = None,
    ) -> None:
        """Remove a pasta ativa da vistoria da raiz (abertas/fechadas ou legado)."""
        if not self.is_configured():
            return
        for parts in [
            [categoria, (nome_vistoria or "").strip() or vistoria_id],
            [categoria, vistoria_id],
            [vistoria_id],
            ["vistorias_ativas", vistoria_id],
        ]:
            fid = self._find_folder_path(parts)
            if fid:
                self.delete_folder_by_id(fid, cache_prefix="/".join(parts))

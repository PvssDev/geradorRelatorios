# -*- coding: utf-8 -*-
"""Gateway HTTP isolado para Supabase Auth, PostgREST e Storage Privado.

Isola toda comunicação externa e uso de SUPABASE_SERVICE_ROLE_KEY no servidor,
permitindo injeção de dependência limpa nos testes BDD (SOLID - DIP).
"""

from concurrent.futures import ThreadPoolExecutor
import logging
import os
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import httpx

from core.rules.auth_sync_rules import PRESIGN_EXPIRES_SECONDS, SENHA_DESCARTADA_SENTINEL
from core.rules.storage_quota_rules import is_provider_quota_error
from services.drive_storage import (
    DriveStorageError,
    GoogleDriveStorageService,
    is_gdrive_storage_key,
)
from services.s3_storage import S3StorageError, S3StorageService
from services.storage_quota_guard import StorageQuotaGuard, StorageQuotaLockedError

logger = logging.getLogger(__name__)


def carregar_env_raiz() -> None:
    """Carrega variáveis do arquivo .env na raiz do repositório sem exigir python-dotenv."""
    root_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    env_path = os.path.join(root_dir, ".env")
    if not os.path.isfile(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except OSError:
        pass


carregar_env_raiz()


class SupabaseGatewayError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class HttpSupabaseGateway:
    def __init__(
        self,
        supabase_url: Optional[str] = None,
        anon_key: Optional[str] = None,
        service_role_key: Optional[str] = None,
        storage_bucket: Optional[str] = None,
        drive_service: Optional[GoogleDriveStorageService] = None,
    ):
        self.base_url = (supabase_url or os.environ.get("SUPABASE_URL", "")).strip().rstrip("/")
        self.anon_key = (anon_key or os.environ.get("SUPABASE_ANON_KEY", "")).strip()
        self.service_role_key = (service_role_key or os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")).strip()
        self.storage_bucket = (storage_bucket or os.environ.get("STORAGE_BUCKET", "vistorias-temp")).strip()
        self._client = httpx.Client(
            limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
            timeout=10.0,
        )
        self._cache_lock = threading.Lock()
        self._token_cache: Dict[str, Tuple[str, float]] = {}
        self._perfil_cache: Dict[str, Tuple[Dict[str, Any], float]] = {}
        self._vistoria_cache: Dict[str, Tuple[Optional[Dict[str, Any]], float]] = {}
        self._fotos_cache: Dict[str, Tuple[List[Dict[str, Any]], float]] = {}
        self._cache_ttl_sec = 25.0
        self._media_cache_ttl_sec = 20.0
        self._audit_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="arpe-audit")
        self._s3 = S3StorageService()
        self._drive = drive_service or GoogleDriveStorageService()
        self._media_backend = os.environ.get("MEDIA_STORAGE_BACKEND", "").strip().lower()
        self._cloud_cutover_at = os.environ.get("CLOUD_CUTOVER_AT", "2026-12-28T14:25:00+00:00").strip()
        self._quota_guard = StorageQuotaGuard(self)

    def is_gdrive_active(self) -> bool:
        """Indica se o backend de mídia ativo é o Google Drive."""
        if self._media_backend == "s3":
            return False
        if self._media_backend == "gdrive":
            return True
        return self._drive.is_configured()

    def _s3_ativo(self) -> bool:
        """S3/R2 legado desativado por padrão; só ativa se MEDIA_STORAGE_BACKEND=s3."""
        return self._media_backend == "s3" and self._s3.is_configured()

    def _guard_s3(self, delta_class_a: int = 0, delta_class_b: int = 0, delta_bytes: int = 0) -> None:
        try:
            self._quota_guard.ensure_and_consume(
                delta_class_a=delta_class_a,
                delta_class_b=delta_class_b,
                delta_bytes=delta_bytes,
            )
        except StorageQuotaLockedError as exc:
            raise SupabaseGatewayError(str(exc), exc.status_code) from exc

    def _raise_s3_error(self, exc: S3StorageError) -> None:
        msg = str(exc)
        if "STORAGE_QUOTA_EXCEEDED" in msg or is_provider_quota_error(message=msg, status_code=exc.status_code):
            self._quota_guard.trip_circuit_breaker(msg)
            raise SupabaseGatewayError(msg, 503) from exc
        raise SupabaseGatewayError(msg, exc.status_code) from exc

    def get_storage_quota_status(self, force_remote: bool = False) -> Dict[str, Any]:
        return self._quota_guard.get_status(force_remote=force_remote)

    def unlock_storage_quota(self, reset_monthly_counters: bool = False) -> Dict[str, Any]:
        return self._quota_guard.unlock(reset_monthly_counters=reset_monthly_counters)

    def _invalidate_perfil_cache(self, user_id: str) -> None:
        with self._cache_lock:
            self._perfil_cache.pop(user_id, None)

    def _invalidate_tokens_for_user(self, user_id: str) -> None:
        with self._cache_lock:
            for tok in [k for k, (uid, _) in self._token_cache.items() if uid == user_id]:
                self._token_cache.pop(tok, None)

    def is_configured(self) -> bool:
        return bool(self.base_url and self.anon_key and self.service_role_key)

    def get_temp_crypto_secret(self) -> str:
        explicit = os.environ.get("ARPE_TEMP_SECRET_KEY", "").strip()
        if len(explicit) >= 16:
            return explicit
        if len(self.service_role_key) >= 16:
            return self.service_role_key
        raise SupabaseGatewayError("Servidor sem chave configurada (SUPABASE_SERVICE_ROLE_KEY).", 503)

    def _require_configured(self) -> None:
        if not self.is_configured():
            raise SupabaseGatewayError(
                "Integração Supabase não configurada no servidor (.env ausente).",
                status_code=503,
            )

    def _admin_headers(self, prefer: Optional[str] = None) -> Dict[str, str]:
        headers = {
            "apikey": self.service_role_key,
            "Authorization": f"Bearer {self.service_role_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    def sign_in_password(self, email_sintetico: str, senha: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/auth/v1/token?grant_type=password",
            headers={"apikey": self.anon_key, "Content-Type": "application/json"},
            json={"email": email_sintetico, "password": senha},
            timeout=10.0,
        )
        if res.status_code != 200:
            return None
        return res.json()

    def refresh_session(self, refresh_token: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        if not refresh_token:
            return None
        res = self._client.post(
            f"{self.base_url}/auth/v1/token?grant_type=refresh_token",
            headers={"apikey": self.anon_key, "Content-Type": "application/json"},
            json={"refresh_token": refresh_token},
            timeout=10.0,
        )
        if res.status_code != 200:
            return None
        return res.json()

    def get_user_id_from_token(self, access_token: str) -> Optional[str]:
        self._require_configured()
        if not access_token:
            return None
        agora = time.monotonic()
        with self._cache_lock:
            cached = self._token_cache.get(access_token)
            if cached and cached[1] > agora:
                return cached[0]
        res = self._client.get(
            f"{self.base_url}/auth/v1/user",
            headers={
                "apikey": self.anon_key,
                "Authorization": f"Bearer {access_token}",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            return None
        data = res.json()
        user_id = data.get("id")
        if user_id:
            with self._cache_lock:
                self._token_cache[access_token] = (str(user_id), agora + self._cache_ttl_sec)
        return user_id

    def admin_create_user(self, email_sintetico: str, senha: str) -> str:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/auth/v1/admin/users",
            headers=self._admin_headers(),
            json={
                "email": email_sintetico,
                "password": senha,
                "email_confirm": True,
            },
            timeout=10.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Não foi possível provisionar a credencial no Auth.", 400)
        user_id = res.json().get("id")
        if not user_id:
            raise SupabaseGatewayError("Resposta inválida do provedor de autenticação.", 502)
        return str(user_id)

    def admin_update_user_password(self, user_id: str, nova_senha: str) -> None:
        self._require_configured()
        res = self._client.put(
            f"{self.base_url}/auth/v1/admin/users/{user_id}",
            headers=self._admin_headers(),
            json={"password": nova_senha},
            timeout=10.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Não foi possível atualizar a senha do usuário no Auth.", 400)
        self._invalidate_tokens_for_user(user_id)

    def admin_delete_user(self, user_id: str) -> None:
        self._require_configured()
        res = self._client.delete(
            f"{self.base_url}/auth/v1/admin/users/{user_id}",
            headers=self._admin_headers(),
            timeout=10.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError(
                "Não foi possível excluir a conta (o usuário pode possuir vistorias ou registros de auditoria vinculados; desative a conta em Editar).",
                409,
            )
        self._invalidate_perfil_cache(user_id)
        self._invalidate_tokens_for_user(user_id)

    def update_perfil_admin(self, user_id: str, fields: Dict[str, Any]) -> Dict[str, Any]:
        self._require_configured()
        res = self._client.patch(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(prefer="return=representation"),
            params={"id": f"eq.{user_id}"},
            json=fields,
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Não foi possível atualizar os dados do usuário.", 400)
        self._invalidate_perfil_cache(user_id)
        if fields.get("ativo") is False:
            self._invalidate_tokens_for_user(user_id)
        rows = res.json() if res.content else []
        return rows[0] if rows else {"id": user_id, **fields}

    def list_perfis_gerenciaveis(self) -> List[Dict[str, Any]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(),
            params={
                "role": "in.(coordenador,analista)",
                "select": "id,usuario,nome_completo,role,ativo,bloqueado_ate,criado_em",
                "order": "role.desc,nome_completo.asc",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao listar coordenadores e analistas.", 502)
        return res.json()

    def get_perfil_by_usuario(self, usuario: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(),
            params={
                "usuario": f"eq.{usuario}",
                "select": "id,usuario,nome_completo,role,ativo,tentativas_falhas,bloqueado_ate",
                "limit": "1",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao consultar perfil corporativo.", 502)
        rows = res.json()
        return rows[0] if rows else None

    def get_perfil_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        agora = time.monotonic()
        with self._cache_lock:
            cached = self._perfil_cache.get(user_id)
            if cached and cached[1] > agora:
                return dict(cached[0])
        res = self._client.get(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(),
            params={
                "id": f"eq.{user_id}",
                "select": "id,usuario,nome_completo,role,ativo,tentativas_falhas,bloqueado_ate",
                "limit": "1",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao consultar perfil por ID.", 502)
        rows = res.json()
        if rows:
            with self._cache_lock:
                self._perfil_cache[user_id] = (dict(rows[0]), agora + self._cache_ttl_sec)
            return dict(rows[0])
        return None

    def update_perfil_lockout(
        self,
        user_id: str,
        tentativas_falhas: int,
        bloqueado_ate: Optional[str],
    ) -> None:
        self._require_configured()
        self._invalidate_perfil_cache(user_id)
        self._client.patch(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(),
            params={"id": f"eq.{user_id}"},
            json={"tentativas_falhas": tentativas_falhas, "bloqueado_ate": bloqueado_ate},
            timeout=8.0,
        )

    def insert_perfil(self, user_id: str, usuario: str, nome_completo: str, role: str) -> Dict[str, Any]:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(prefer="return=representation"),
            json={
                "id": user_id,
                "usuario": usuario,
                "nome_completo": nome_completo,
                "role": role,
                "ativo": True,
            },
            timeout=8.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Erro ao gravar perfil corporativo.", 400)
        rows = res.json()
        return rows[0] if rows else {"id": user_id, "usuario": usuario, "nome_completo": nome_completo, "role": role, "ativo": True}

    def get_solicitacao_by_usuario(self, usuario: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/solicitacoes_acesso",
            headers=self._admin_headers(),
            params={"usuario": f"eq.{usuario}", "select": "id,usuario,status", "limit": "1"},
            timeout=8.0,
        )
        if res.status_code != 200:
            return None
        rows = res.json()
        return rows[0] if rows else None

    def get_solicitacao_by_id(self, sol_id: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/solicitacoes_acesso",
            headers=self._admin_headers(),
            params={
                "id": f"eq.{sol_id}",
                "select": "id,usuario,nome_completo,role_solicitado,senha_hash_temp,status,criado_em",
                "limit": "1",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            return None
        rows = res.json()
        return rows[0] if rows else None

    def insert_solicitacao(
        self,
        usuario: str,
        nome_completo: str,
        role_solicitado: str,
        senha_hash_temp: str,
    ) -> Dict[str, Any]:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/rest/v1/solicitacoes_acesso",
            headers=self._admin_headers(prefer="return=representation"),
            json={
                "usuario": usuario,
                "nome_completo": nome_completo,
                "role_solicitado": role_solicitado,
                "senha_hash_temp": senha_hash_temp,
                "status": "pendente",
            },
            timeout=8.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Não foi possível registrar a solicitação de acesso.", 400)
        rows = res.json()
        return rows[0]

    def list_solicitacoes_pendentes(self) -> List[Dict[str, Any]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/solicitacoes_acesso",
            headers=self._admin_headers(),
            params={
                "status": "eq.pendente",
                "select": "id,usuario,nome_completo,role_solicitado,status,criado_em",
                "order": "criado_em.desc",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao listar solicitações pendentes.", 502)
        return res.json()

    def finalize_solicitacao(self, sol_id: str, status: str, decidido_por: str) -> None:
        self._require_configured()
        res = self._client.patch(
            f"{self.base_url}/rest/v1/solicitacoes_acesso",
            headers=self._admin_headers(),
            params={"id": f"eq.{sol_id}"},
            json={
                "status": status,
                "decidido_por": decidido_por,
                "decidido_em": datetime.now(timezone.utc).isoformat(),
                "senha_hash_temp": SENHA_DESCARTADA_SENTINEL,
            },
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Erro ao finalizar status da solicitação.", 502)

    def _send_audit_log(
        self,
        ator_id: Optional[str],
        acao: str,
        alvo: Optional[str],
        ip: Optional[str],
        detalhes: Dict[str, Any],
    ) -> None:
        try:
            self._client.post(
                f"{self.base_url}/rest/v1/audit_logs",
                headers=self._admin_headers(),
                json={
                    "ator_id": ator_id,
                    "acao": acao,
                    "alvo": alvo,
                    "ip": ip,
                    "detalhes": detalhes,
                },
                timeout=6.0,
            )
        except httpx.HTTPError:
            pass

    def insert_audit_log(
        self,
        ator_id: Optional[str],
        acao: str,
        alvo: Optional[str] = None,
        ip: Optional[str] = None,
        detalhes: Optional[Dict[str, Any]] = None,
    ) -> None:
        if not self.is_configured():
            return
        self._audit_executor.submit(
            self._send_audit_log,
            ator_id,
            acao,
            alvo,
            ip,
            detalhes or {},
        )

    def list_audit_logs(self, limit: int = 100) -> List[Dict[str, Any]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/audit_logs",
            headers=self._admin_headers(),
            params={
                "select": "id,ator_id,acao,alvo,ip,detalhes,criado_em",
                "order": "criado_em.desc",
                "limit": str(int(limit)),
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao consultar trilha de auditoria.", 502)
        return res.json()

    def list_audit_logs_notificacoes(self, limit: int = 40, desde_iso: Optional[str] = None) -> List[Dict[str, Any]]:
        self._require_configured()
        params: Dict[str, str] = {
            "acao": "in.(VISTORIA_SINCRONIZADA,SOLICITACAO_ACESSO_CRIADA,LOGIN_SUCESSO,ADM_CRIAR_USUARIO,ADM_EDITAR_USUARIO,ADM_DELETAR_USUARIO,ADM_RESET_SENHA_USUARIO,ADM_DESBLOQUEAR_USUARIO,SOLICITACAO_APROVADA,SOLICITACAO_RECUSADA)",
            "select": "id,ator_id,acao,alvo,detalhes,criado_em",
            "order": "criado_em.desc",
            "limit": str(max(1, min(100, int(limit)))),
        }
        if desde_iso:
            params["criado_em"] = f"gt.{desde_iso}"
        res = self._client.get(
            f"{self.base_url}/rest/v1/audit_logs",
            headers=self._admin_headers(),
            params=params,
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao consultar notificações.", 502)
        return res.json()

    def list_perfis_mapa(self) -> Dict[str, Dict[str, str]]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/perfis",
            headers=self._admin_headers(),
            params={"select": "id,usuario,nome_completo,role"},
            timeout=8.0,
        )
        mapa: Dict[str, Dict[str, str]] = {}
        if res.status_code == 200:
            for p in res.json():
                mapa[str(p["id"])] = {
                    "usuario": str(p.get("usuario", "")),
                    "nome_completo": str(p.get("nome_completo", "")),
                    "role": str(p.get("role", "analista")),
                }
        return mapa

    def upsert_push_token(self, user_id: str, expo_push_token: str, plataforma: str = "android") -> None:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/rest/v1/push_tokens",
            headers=self._admin_headers(prefer="resolution=merge-duplicates"),
            json={
                "user_id": user_id,
                "expo_push_token": expo_push_token,
                "plataforma": plataforma,
                "atualizado_em": datetime.now(timezone.utc).isoformat(),
            },
            timeout=6.0,
        )
        if res.status_code not in (200, 201, 204):
            raise SupabaseGatewayError("Falha ao registrar token de notificação.", 400)

    def list_push_tokens_by_roles(
        self,
        roles: Optional[List[str]] = None,
        exclude_user_id: Optional[str] = None,
    ) -> List[str]:
        if not self.is_configured():
            return []
        try:
            tokens_res = self._client.get(
                f"{self.base_url}/rest/v1/push_tokens",
                headers=self._admin_headers(),
                params={"select": "user_id,expo_push_token"},
                timeout=6.0,
            )
            if tokens_res.status_code != 200:
                return []
            rows = tokens_res.json()
            if not rows:
                return []

            allowed_ids: Optional[set] = None
            if roles:
                mapa = self.list_perfis_mapa()
                allowed_ids = {uid for uid, info in mapa.items() if info.get("role") in roles}

            tokens: List[str] = []
            for r in rows:
                uid = str(r.get("user_id") or "")
                tok = str(r.get("expo_push_token") or "").strip()
                if not tok.startswith("ExponentPushToken["):
                    continue
                if exclude_user_id and uid == str(exclude_user_id):
                    continue
                if allowed_ids is not None and uid not in allowed_ids:
                    continue
                if tok not in tokens:
                    tokens.append(tok)
            return tokens
        except httpx.HTTPError:
            return []

    def enviar_expo_push(
        self,
        tokens: List[str],
        titulo: str,
        corpo: str,
        dados: Optional[Dict[str, Any]] = None,
    ) -> None:
        if not tokens:
            return
        mensagens = [
            {
                "to": tok,
                "sound": "default",
                "priority": "high",
                "ttl": 86400,
                "title": titulo,
                "body": corpo,
                "data": dados or {},
                "channelId": "arpe_alertas",
            }
            for tok in tokens[:100]
        ]
        try:
            self._client.post(
                "https://exp.host/--/api/v2/push/send",
                headers={"Content-Type": "application/json", "Accept": "application/json"},
                json=mensagens,
                timeout=5.0,
            )
        except httpx.HTTPError:
            pass

    def _normalize_storage_url(self, raw_path: str) -> str:
        if raw_path.startswith("http://") or raw_path.startswith("https://"):
            return raw_path
        if not raw_path.startswith("/"):
            raw_path = "/" + raw_path
        if raw_path.startswith("/storage/v1/"):
            return f"{self.base_url}{raw_path}"
        return f"{self.base_url}/storage/v1{raw_path}"

    def create_presigned_upload_url(self, storage_key: str, tamanho_kb: int = 0) -> str:
        if self.is_gdrive_active():
            return ""
        if self._s3_ativo():
            self._guard_s3(delta_class_a=1, delta_bytes=max(0, int(tamanho_kb)) * 1024)
            return self._s3.create_presigned_upload_url(storage_key, expires_in=PRESIGN_EXPIRES_SECONDS)
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/storage/v1/object/upload/sign/{self.storage_bucket}/{storage_key}",
            headers=self._admin_headers(),
            json={},
            timeout=8.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Falha ao emitir URL assinada de upload no Storage privado.", 502)
        body = res.json()
        raw_url = body.get("url") or body.get("signedURL") or ""
        if not raw_url:
            raise SupabaseGatewayError("Storage não retornou URL assinada válida.", 502)
        return self._normalize_storage_url(raw_url)

    def create_presigned_upload_urls_batch(
        self, storage_keys: List[str], total_bytes: int = 0
    ) -> Dict[str, str]:
        """Emite múltiplas URLs assinadas de upload em memória (S3/B2) ou vazio no modo Drive proxy."""
        if self.is_gdrive_active():
            return {k: "" for k in storage_keys}
        if self._s3_ativo():
            if not storage_keys:
                return {}
            self._guard_s3(delta_class_a=len(storage_keys), delta_bytes=max(0, int(total_bytes)))
            return self._s3.create_presigned_upload_urls_batch(storage_keys, expires_in=PRESIGN_EXPIRES_SECONDS)
        self._require_configured()
        if not storage_keys:
            return {}
        if len(storage_keys) == 1:
            return {storage_keys[0]: self.create_presigned_upload_url(storage_keys[0])}
        with ThreadPoolExecutor(max_workers=min(15, len(storage_keys))) as pool:
            urls = list(pool.map(self.create_presigned_upload_url, storage_keys))
        return dict(zip(storage_keys, urls))

    def _create_supabase_presigned_download_url(
        self, storage_key: str, expires_in: int = PRESIGN_EXPIRES_SECONDS
    ) -> str:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/storage/v1/object/sign/{self.storage_bucket}/{storage_key}",
            headers=self._admin_headers(),
            json={"expiresIn": min(expires_in, PRESIGN_EXPIRES_SECONDS)},
            timeout=8.0,
        )
        if res.status_code not in (200, 201):
            logger.warning(
                "Falha ao emitir URL assinada no Supabase Storage (status=%s, key=%s).",
                res.status_code,
                storage_key,
            )
            raise SupabaseGatewayError("Falha ao emitir URL assinada de leitura no Storage privado.", 502)
        body = res.json()
        raw_url = body.get("signedURL") or body.get("url") or ""
        if not raw_url:
            raise SupabaseGatewayError("Storage não retornou URL de download válida.", 502)
        return self._normalize_storage_url(raw_url)

    def _try_supabase_presigned_download_url(
        self, storage_key: str, expires_in: int = PRESIGN_EXPIRES_SECONDS
    ) -> Optional[str]:
        """Tenta emitir URL assinada no fallback Supabase sem abortar o lote em caso de chave órfã."""
        try:
            return self._create_supabase_presigned_download_url(storage_key, expires_in=expires_in)
        except (SupabaseGatewayError, httpx.HTTPError) as exc:
            logger.warning("Ignorando chave sem URL assinada no fallback Supabase (%s): %s", storage_key, exc)
            return None

    def create_presigned_download_url(self, storage_key: str, expires_in: int = PRESIGN_EXPIRES_SECONDS) -> str:
        if is_gdrive_storage_key(storage_key):
            return ""
        ttl = min(expires_in, PRESIGN_EXPIRES_SECONDS)
        if self._s3_ativo():
            self._guard_s3(delta_class_a=1, delta_class_b=1)
            try:
                if self._s3.object_exists(storage_key):
                    return self._s3.create_presigned_download_url(storage_key, expires_in=ttl)
            except S3StorageError as exc:
                self._raise_s3_error(exc)
            if self.is_configured():
                return self._create_supabase_presigned_download_url(storage_key, expires_in=ttl)
            return self._s3.create_presigned_download_url(storage_key, expires_in=ttl)
        return self._create_supabase_presigned_download_url(storage_key, expires_in=ttl)

    def create_presigned_download_urls_batch(
        self,
        storage_keys: List[str],
        expires_in: int = PRESIGN_EXPIRES_SECONDS,
    ) -> Dict[str, str]:
        """Emite URLs assinadas de leitura em lote (Drive usa proxy autenticado; S3/B2 com fallback Supabase)."""
        keys = [k for k in storage_keys if k]
        if not keys:
            return {}
        ttl = min(expires_in, PRESIGN_EXPIRES_SECONDS)

        drive_prefixes = ("backup/", "_backups/", "abertas/", "fechadas/")
        gdrive_map = {
            k: ""
            for k in keys
            if is_gdrive_storage_key(k)
            or (self.is_gdrive_active() and str(k).strip().startswith(drive_prefixes))
        }
        keys = [k for k in keys if k not in gdrive_map]
        if not keys:
            return gdrive_map

        if self._s3_ativo():
            prefixos_qtd = len({f"{k.rsplit('/', 1)[0]}/" if "/" in k else "" for k in keys})
            self._guard_s3(delta_class_a=prefixos_qtd, delta_class_b=len(keys))
            resultado: Dict[str, str] = dict(gdrive_map)
            faltantes: List[str] = []
            try:
                existing_keys = self._s3.list_existing_keys(keys)
            except S3StorageError as exc:
                self._raise_s3_error(exc)
            for k in keys:
                if k in existing_keys:
                    resultado[k] = self._s3.create_presigned_download_url(k, expires_in=ttl)
                else:
                    faltantes.append(k)
            if not faltantes or not self.is_configured():
                for k in faltantes:
                    resultado[k] = self._s3.create_presigned_download_url(k, expires_in=ttl)
                return resultado
            keys = faltantes
        else:
            resultado = dict(gdrive_map)

        self._require_configured()
        if len(keys) == 1:
            url = self._try_supabase_presigned_download_url(keys[0], expires_in=ttl)
            if url:
                resultado[keys[0]] = url
            return resultado

        try:
            res = self._client.post(
                f"{self.base_url}/storage/v1/object/sign/{self.storage_bucket}",
                headers=self._admin_headers(),
                json={"expiresIn": ttl, "paths": keys},
                timeout=10.0,
            )
            if res.status_code in (200, 201):
                items = res.json()
                if isinstance(items, list):
                    for item in items:
                        if not isinstance(item, dict):
                            continue
                        path = str(item.get("path") or "")
                        raw_url = str(item.get("signedURL") or item.get("url") or "")
                        if path and raw_url:
                            resultado[path] = self._normalize_storage_url(raw_url)
        except httpx.HTTPError:
            pass

        restantes = [k for k in keys if k not in resultado]
        if restantes:
            with ThreadPoolExecutor(max_workers=min(15, len(restantes))) as pool:
                urls = list(
                    pool.map(
                        lambda k: self._try_supabase_presigned_download_url(k, expires_in=ttl),
                        restantes,
                    )
                )
            for k, url in zip(restantes, urls):
                if url:
                    resultado[k] = url
        return resultado

    def _download_supabase_storage_object(self, storage_key: str) -> tuple[bytes, str]:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/storage/v1/object/{self.storage_bucket}/{storage_key}",
            headers=self._admin_headers(),
            timeout=15.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Falha ao baixar arquivo do Storage privado.", 502)
        content_type = res.headers.get("content-type") or "image/jpeg"
        return res.content, content_type

    def download_storage_object(self, storage_key: str) -> tuple[bytes, str]:
        if is_gdrive_storage_key(storage_key):
            try:
                return self._drive.download_storage_object(storage_key)
            except DriveStorageError as exc:
                raise SupabaseGatewayError(str(exc), exc.status_code) from exc
        if self.is_gdrive_active() and str(storage_key or "").strip().startswith(
            ("backup/", "_backups/", "abertas/", "fechadas/")
        ):
            try:
                return self._drive.download_by_path(storage_key)
            except DriveStorageError as exc:
                raise SupabaseGatewayError(str(exc), exc.status_code) from exc
        if self._s3_ativo():
            self._guard_s3(delta_class_b=1)
            try:
                return self._s3.download_storage_object(storage_key)
            except S3StorageError as exc:
                if exc.status_code == 404 and self.is_configured():
                    return self._download_supabase_storage_object(storage_key)
                self._raise_s3_error(exc)
        return self._download_supabase_storage_object(storage_key)

    def list_storage_objects(self, prefix: str) -> List[Dict[str, Any]]:
        if self.is_gdrive_active():
            try:
                return self._drive.list_path_objects(prefix)
            except DriveStorageError as exc:
                logger.warning("Falha ao listar %s no Google Drive: %s", prefix, exc)
                return []
        if self._s3_ativo():
            self._guard_s3(delta_class_a=1)
            try:
                s3_objs = self._s3.list_storage_objects(prefix)
                if s3_objs:
                    return s3_objs
            except S3StorageError as exc:
                self._raise_s3_error(exc)
        if not self.is_configured():
            return []
        prefix_limpo = prefix.strip().strip("/")
        res = self._client.post(
            f"{self.base_url}/storage/v1/object/list/{self.storage_bucket}",
            headers=self._admin_headers(),
            json={"prefix": prefix_limpo, "limit": 200},
            timeout=10.0,
        )
        if res.status_code != 200:
            return []
        rows = res.json()
        return [
            r for r in rows
            if isinstance(r, dict) and r.get("name") and r.get("id")
        ]

    def upload_storage_object(self, storage_key: str, data: bytes, content_type: str = "image/jpeg") -> str:
        if self.is_gdrive_active():
            try:
                return self._drive.upload_storage_object(storage_key, data, content_type=content_type)
            except DriveStorageError as exc:
                raise SupabaseGatewayError(str(exc), exc.status_code) from exc
        if self._s3_ativo():
            self._guard_s3(delta_class_a=1, delta_bytes=len(data))
            try:
                self._s3.upload_storage_object(storage_key, data, content_type=content_type)
                return storage_key
            except S3StorageError as exc:
                self._raise_s3_error(exc)
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/storage/v1/object/{self.storage_bucket}/{storage_key}",
            headers={
                **self._admin_headers(),
                "Content-Type": content_type,
                "x-upsert": "true",
            },
            content=data,
            timeout=20.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Falha ao enviar arquivo para o Storage privado.", 502)
        return storage_key

    def _invalidate_vistoria_cache(self, vistoria_id: str) -> None:
        with self._cache_lock:
            self._vistoria_cache.pop(vistoria_id, None)
            self._fotos_cache.pop(vistoria_id, None)

    def upsert_vistoria_transito(self, record: Dict[str, Any]) -> Dict[str, Any]:
        self._require_configured()
        res = self._client.post(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(prefer="resolution=merge-duplicates,return=representation"),
            json=record,
            timeout=10.0,
        )
        if res.status_code not in (200, 201):
            raise SupabaseGatewayError("Falha ao sincronizar vistoria em trânsito.", 400)
        rows = res.json()
        saved = rows[0] if rows else record
        self._invalidate_vistoria_cache(str(record.get("id") or ""))
        return saved

    def upsert_fotos_temp(self, fotos: List[Dict[str, Any]]) -> None:
        self._require_configured()
        if not fotos:
            return
        res = self._client.post(
            f"{self.base_url}/rest/v1/vistorias_fotos_temp",
            headers=self._admin_headers(prefer="resolution=merge-duplicates"),
            json=fotos,
            timeout=10.0,
        )
        if res.status_code not in (200, 201, 204):
            raise SupabaseGatewayError("Falha ao registrar metadados das fotos temporárias.", 400)
        with self._cache_lock:
            self._fotos_cache.clear()

    def get_vistorias_transito_versao(
        self, autor_id_filter: Optional[str] = None
    ) -> Dict[str, Any]:
        """Consulta leve (sem payload_json) para detecção de mudanças em tempo real."""
        self._require_configured()
        params: Dict[str, str] = {
            "status_handoff": "in.(aguardando_web,em_revisao)",
            "select": "id,id_fiscalizacao,status_handoff,atualizado_em,autor_id",
            "order": "atualizado_em.desc",
        }
        if autor_id_filter:
            params["autor_id"] = f"eq.{autor_id_filter}"
        if self.is_gdrive_active() and self._cloud_cutover_at:
            params["atualizado_em"] = f"gte.{self._cloud_cutover_at}"
        res = self._client.get(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(),
            params=params,
            timeout=6.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao verificar versão das vistorias.", 502)
        rows = res.json() or []
        assinatura = "|".join(
            f"{r.get('id')}:{r.get('id_fiscalizacao')}:{r.get('status_handoff')}:{r.get('atualizado_em')}:{r.get('autor_id')}"
            for r in rows
        )
        return {"total": len(rows), "assinatura": assinatura}

    def list_vistorias_transito_nomes(self, include_emitida: bool = False) -> List[Dict[str, Any]]:
        """Lista apenas id e id_fiscalizacao das vistorias para checagem rápida de unicidade."""
        self._require_configured()
        status_expr = (
            "in.(aguardando_web,em_revisao,emitida)"
            if include_emitida
            else "in.(aguardando_web,em_revisao)"
        )
        try:
            res = self._client.get(
                f"{self.base_url}/rest/v1/vistorias_transito",
                headers=self._admin_headers(),
                params={
                    "status_handoff": status_expr,
                    "select": "id,id_fiscalizacao",
                },
                timeout=10.0,
            )
        except httpx.HTTPError as exc:
            raise SupabaseGatewayError(f"Erro de conexão ao verificar nomes: {exc}", 502) from exc
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao verificar nomes de vistorias sincronizadas.", 502)
        return res.json()

    def list_vistorias_transito(
        self,
        autor_id_filter: Optional[str] = None,
        include_emitida: bool = False,
    ) -> List[Dict[str, Any]]:
        self._require_configured()
        base_select = "id,id_fiscalizacao,autor_id,concessao,modalidade,status_handoff,payload_json,total_fotos,atualizado_em"
        status_expr = (
            "in.(aguardando_web,em_revisao,emitida)"
            if include_emitida
            else "in.(aguardando_web,em_revisao)"
        )
        params: Dict[str, str] = {
            "status_handoff": status_expr,
            "select": f"{base_select},perfis(usuario,nome_completo,role)",
            "order": "atualizado_em.desc",
        }
        if autor_id_filter:
            params["autor_id"] = f"eq.{autor_id_filter}"
        if self.is_gdrive_active() and self._cloud_cutover_at:
            params["atualizado_em"] = f"gte.{self._cloud_cutover_at}"
        res = self._client.get(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(),
            params=params,
            timeout=10.0,
        )
        used_join = res.status_code == 200
        if not used_join:
            params["select"] = base_select
            res = self._client.get(
                f"{self.base_url}/rest/v1/vistorias_transito",
                headers=self._admin_headers(),
                params=params,
                timeout=10.0,
            )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao listar vistorias sincronizadas.", 502)
        rows = res.json()
        if not rows:
            return rows

        if used_join:
            for row in rows:
                perfil_emb = row.pop("perfis", None)
                if isinstance(perfil_emb, list):
                    perfil_emb = perfil_emb[0] if perfil_emb else {}
                info_autor = perfil_emb if isinstance(perfil_emb, dict) else {}
                row["autor_usuario"] = str(info_autor.get("usuario", ""))
                row["autor_nome"] = str(info_autor.get("nome_completo", ""))
                row["autor_role"] = str(info_autor.get("role", "analista"))
            return rows

        autor_ids = sorted({str(r.get("autor_id", "")) for r in rows if r.get("autor_id")})
        mapa_perfis: Dict[str, Dict[str, str]] = {}
        if autor_ids:
            perfis_res = self._client.get(
                f"{self.base_url}/rest/v1/perfis",
                headers=self._admin_headers(),
                params={
                    "id": f"in.({','.join(autor_ids)})",
                    "select": "id,usuario,nome_completo,role",
                },
                timeout=8.0,
            )
            if perfis_res.status_code == 200:
                for p in perfis_res.json():
                    mapa_perfis[str(p["id"])] = {
                        "usuario": str(p.get("usuario", "")),
                        "nome_completo": str(p.get("nome_completo", "")),
                        "role": str(p.get("role", "analista")),
                    }

        for row in rows:
            info_autor = mapa_perfis.get(str(row.get("autor_id", "")), {})
            row["autor_usuario"] = info_autor.get("usuario", "")
            row["autor_nome"] = info_autor.get("nome_completo", "")
            row["autor_role"] = info_autor.get("role", "analista")
        return rows

    def update_vistoria_autor(self, vistoria_id: str, novo_autor_id: str) -> None:
        self._require_configured()
        res = self._client.patch(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(),
            params={"id": f"eq.{vistoria_id}"},
            json={
                "autor_id": novo_autor_id,
                "atualizado_em": datetime.now(timezone.utc).isoformat(),
            },
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao redirecionar autoria da vistoria.", 502)
        self._invalidate_vistoria_cache(vistoria_id)

    def delete_storage_objects(self, storage_keys: List[str]) -> None:
        gdrive_keys = [k for k in storage_keys if is_gdrive_storage_key(k)]
        gdrive_paths = [
            k for k in storage_keys
            if k and not is_gdrive_storage_key(k) and self.is_gdrive_active()
        ]
        other_keys = [
            k for k in storage_keys
            if k and not is_gdrive_storage_key(k) and not self.is_gdrive_active()
        ]
        if gdrive_keys:
            try:
                self._drive.delete_storage_objects(gdrive_keys)
            except DriveStorageError as exc:
                logger.warning("Falha parcial ao remover fotos do Google Drive: %s", exc)
        if gdrive_paths:
            try:
                self._drive.delete_by_paths(gdrive_paths)
            except DriveStorageError as exc:
                logger.warning("Falha parcial ao remover arquivos no Google Drive: %s", exc)
        if self._s3_ativo() and other_keys:
            self._guard_s3(delta_class_a=max(1, (len(other_keys) + 999) // 1000))
            try:
                self._s3.delete_storage_objects(other_keys)
            except S3StorageError as exc:
                self._raise_s3_error(exc)
        if not self.is_configured():
            return
        for key in other_keys:
            self._client.delete(
                f"{self.base_url}/storage/v1/object/{self.storage_bucket}/{key}",
                headers=self._admin_headers(),
                timeout=8.0,
            )

    def delete_vistoria_media_folder(
        self,
        vistoria_id: str,
        categoria: str = "abertas",
        nome_vistoria: Optional[str] = None,
    ) -> None:
        """Remove a pasta da vistoria no Google Drive (quando ativo)."""
        if not self.is_gdrive_active():
            return
        try:
            self._drive.delete_vistoria_folder(
                vistoria_id, categoria=categoria, nome_vistoria=nome_vistoria
            )
        except DriveStorageError as exc:
            logger.warning("Falha ao remover pasta da vistoria %s no Google Drive: %s", vistoria_id, exc)

    def move_vistoria_media_folder(
        self,
        source_candidates: List[List[str]],
        target_parent_parts: List[str],
        target_name: str,
        touch_ttl: bool = False,
        storage_keys: Optional[List[str]] = None,
    ) -> bool:
        """Move uma pasta de vistoria entre pastas do Drive (ex: abertas <-> fechadas)."""
        if not self.is_gdrive_active():
            return False
        try:
            return self._drive.move_vistoria_folder(
                source_candidates=source_candidates,
                target_parent_parts=target_parent_parts,
                target_name=target_name,
                touch_ttl=touch_ttl,
                storage_keys=storage_keys,
            )
        except Exception as exc:
            logger.warning("Falha ao mover pasta para %s no Google Drive: %s", target_name, exc)
            return False

    def copy_vistoria_media_to_backup(
        self,
        backup_categoria: str,
        nome_vistoria: str,
        storage_keys: List[str],
        nomes_por_key: Optional[Dict[str, str]] = None,
    ) -> None:
        """Copia fotos da vistoria para backup/<categoria>/<nome>/fotos e reinicia TTL 24h."""
        if not self.is_gdrive_active():
            return
        try:
            self._drive.copy_fotos_to_backup_folder(
                ["backup", backup_categoria, nome_vistoria],
                storage_keys=storage_keys,
                nomes_por_key=nomes_por_key,
            )
        except Exception as exc:
            logger.warning("Falha ao copiar fotos de %s para backup no Google Drive: %s", nome_vistoria, exc)

    def move_vistoria_media_to_backup(
        self,
        vistoria_id: str,
        storage_keys: Optional[List[str]] = None,
        categoria: str = "abertas",
        nome_vistoria: Optional[str] = None,
    ) -> bool:
        """Move a pasta da vistoria da raiz para backup/<categoria>/<nome> (TTL 24h)."""
        if not self.is_gdrive_active():
            return False
        try:
            return self._drive.move_vistoria_to_backup(
                vistoria_id,
                storage_keys=storage_keys,
                categoria=categoria,
                nome_vistoria=nome_vistoria,
            )
        except Exception as exc:
            logger.warning("Falha ao mover pasta da vistoria %s para backup no Google Drive: %s", vistoria_id, exc)
            return False

    def restore_vistoria_media_from_backup(
        self,
        vistoria_id: str,
        categoria: str = "abertas",
        nome_vistoria: Optional[str] = None,
    ) -> None:
        """Restaura a pasta da vistoria de backup/<categoria> de volta para a raiz ao reenviar."""
        if not self.is_gdrive_active():
            return
        try:
            self._drive.restore_vistoria_from_backup(
                vistoria_id, categoria=categoria, nome_vistoria=nome_vistoria
            )
        except Exception as exc:
            logger.warning("Falha ao restaurar pasta da vistoria %s do backup no Google Drive: %s", vistoria_id, exc)

    def delete_vistoria_transito(self, vistoria_id: str) -> None:
        self._require_configured()
        res = self._client.delete(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(),
            params={"id": f"eq.{vistoria_id}"},
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao remover vistoria da nuvem.", 502)
        self._invalidate_vistoria_cache(vistoria_id)

    def claim_and_delete_vistoria_transito(self, vistoria_id: str) -> Optional[Dict[str, Any]]:
        """Remove a vistoria atomicamente no PostgreSQL (RETURNING *) para evitar race condition."""
        self._require_configured()
        headers = {
            **self._admin_headers(),
            "Prefer": "return=representation",
        }
        res = self._client.delete(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=headers,
            params={"id": f"eq.{vistoria_id}"},
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao remover vistoria da nuvem.", 502)
        self._invalidate_vistoria_cache(vistoria_id)
        if res.status_code == 204 or not res.content:
            return None
        rows = res.json()
        return rows[0] if isinstance(rows, list) and rows else None

    def get_vistoria_transito(self, vistoria_id: str) -> Optional[Dict[str, Any]]:
        self._require_configured()
        now = time.time()
        with self._cache_lock:
            cached = self._vistoria_cache.get(vistoria_id)
            if cached and cached[1] > now:
                return cached[0]
        res = self._client.get(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(),
            params={
                "id": f"eq.{vistoria_id}",
                "select": "id,id_fiscalizacao,autor_id,concessao,modalidade,status_handoff,payload_json,total_fotos,atualizado_em",
                "limit": "1",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            return None
        rows = res.json()
        item = rows[0] if rows else None
        with self._cache_lock:
            self._vistoria_cache[vistoria_id] = (item, time.time() + self._media_cache_ttl_sec)
        return item

    def list_fotos_temp_by_vistoria(self, vistoria_id: str) -> List[Dict[str, Any]]:
        self._require_configured()
        now = time.time()
        with self._cache_lock:
            cached = self._fotos_cache.get(vistoria_id)
            if cached and cached[1] > now:
                return cached[0]
        res = self._client.get(
            f"{self.base_url}/rest/v1/vistorias_fotos_temp",
            headers=self._admin_headers(),
            params={
                "vistoria_id": f"eq.{vistoria_id}",
                "select": "id,vistoria_id,storage_key,nome_arquivo,tamanho_kb,ocorrencia_numero,criado_em",
                "order": "criado_em.asc",
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao consultar fotos da vistoria.", 502)
        rows = res.json()
        with self._cache_lock:
            self._fotos_cache[vistoria_id] = (rows, time.time() + self._media_cache_ttl_sec)
        return rows

    def update_vistoria_status(
        self,
        vistoria_id: str,
        status_handoff: str,
        total_fotos: Optional[int] = None,
    ) -> None:
        self._require_configured()
        body: Dict[str, Any] = {
            "status_handoff": status_handoff,
            "atualizado_em": datetime.now(timezone.utc).isoformat(),
        }
        if total_fotos is not None:
            body["total_fotos"] = int(total_fotos)
        try:
            res = self._client.patch(
                f"{self.base_url}/rest/v1/vistorias_transito",
                headers=self._admin_headers(),
                params={"id": f"eq.{vistoria_id}"},
                json=body,
                timeout=15.0,
            )
        except httpx.HTTPError as exc:
            raise SupabaseGatewayError(f"Erro de conexão ao renomear vistoria: {exc}", 502) from exc
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao atualizar status da vistoria.", 502)
        self._invalidate_vistoria_cache(vistoria_id)

    def update_vistoria_nome(
        self,
        vistoria_id: str,
        novo_id_fiscalizacao: str,
        payload_json: Dict[str, Any],
        status_handoff: str = "aguardando_web",
        total_fotos: Optional[int] = None,
    ) -> None:
        self._require_configured()
        body: Dict[str, Any] = {
            "id_fiscalizacao": novo_id_fiscalizacao,
            "payload_json": payload_json,
            "status_handoff": status_handoff,
            "atualizado_em": datetime.now(timezone.utc).isoformat(),
        }
        if total_fotos is not None:
            body["total_fotos"] = int(total_fotos)
        try:
            res = self._client.patch(
                f"{self.base_url}/rest/v1/vistorias_transito",
                headers=self._admin_headers(),
                params={"id": f"eq.{vistoria_id}"},
                json=body,
                timeout=15.0,
            )
        except httpx.HTTPError as exc:
            raise SupabaseGatewayError(f"Erro de conexão ao renomear vistoria: {exc}", 502) from exc
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao renomear vistoria na nuvem.", 502)
        self._invalidate_vistoria_cache(vistoria_id)

    def delete_fotos_temp_by_vistoria(self, vistoria_id: str) -> None:
        self._require_configured()
        res = self._client.delete(
            f"{self.base_url}/rest/v1/vistorias_fotos_temp",
            headers=self._admin_headers(),
            params={"vistoria_id": f"eq.{vistoria_id}"},
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao remover metadados de fotos temporárias.", 502)
        self._invalidate_vistoria_cache(vistoria_id)

    def delete_fotos_temp_by_ids(self, foto_ids: List[str]) -> None:
        self._require_configured()
        ids_limpos = [str(fid).strip() for fid in foto_ids if str(fid).strip()]
        if not ids_limpos:
            return
        res = self._client.delete(
            f"{self.base_url}/rest/v1/vistorias_fotos_temp",
            headers=self._admin_headers(),
            params={"id": f"in.({','.join(ids_limpos)})"},
            timeout=8.0,
        )
        if res.status_code not in (200, 204):
            raise SupabaseGatewayError("Falha ao remover fotos excedentes da vistoria.", 502)

    def exists_historico_by_vistoria(self, id_vistoria: str) -> bool:
        self._require_configured()
        res = self._client.get(
            f"{self.base_url}/rest/v1/historico_achados",
            headers=self._admin_headers(),
            params={"id_vistoria": f"eq.{id_vistoria}", "select": "id", "limit": "1"},
            timeout=8.0,
        )
        if res.status_code != 200:
            return False
        return len(res.json()) > 0

    def insert_historico_achados(self, rows: List[Dict[str, Any]]) -> int:
        self._require_configured()
        if not rows:
            return 0
        res = self._client.post(
            f"{self.base_url}/rest/v1/historico_achados",
            headers=self._admin_headers(),
            json=rows,
            timeout=10.0,
        )
        if res.status_code not in (200, 201, 204):
            raise SupabaseGatewayError("Falha ao gravar histórico permanente de achados.", 502)
        return len(rows)

    def list_historico_achados(
        self,
        concessao: Optional[str] = None,
        modalidade: Optional[str] = None,
        data_inicio: Optional[str] = None,
        data_fim: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        self._require_configured()
        params: List[tuple[str, str]] = [
            ("select", "id,id_vistoria,concessao,modalidade,data_vistoria,local_ou_trecho,tipo_achado,categoria_nc,situacao"),
            ("order", "data_vistoria.asc"),
        ]
        if concessao:
            params.append(("concessao", f"eq.{concessao}"))
        if modalidade:
            params.append(("modalidade", f"eq.{modalidade}"))
        if data_inicio:
            params.append(("data_vistoria", f"gte.{data_inicio}"))
        if data_fim:
            params.append(("data_vistoria", f"lte.{data_fim}"))
        res = self._client.get(
            f"{self.base_url}/rest/v1/historico_achados",
            headers=self._admin_headers(),
            params=params,
            timeout=10.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao consultar histórico analítico.", 502)
        return res.json()

    def check_server_health(self) -> Dict[str, Any]:
        """Verifica conectividade e latência do servidor com Banco, Auth e Storage."""
        import platform

        t_ini = time.perf_counter()

        def _sonda(fn) -> Dict[str, Any]:
            t0 = time.perf_counter()
            try:
                ok, status_http = fn()
                ms = round((time.perf_counter() - t0) * 1000, 1)
                return {
                    "status": "online" if ok else "degraded",
                    "http_status": status_http,
                    "latencia_ms": ms,
                }
            except Exception:
                ms = round((time.perf_counter() - t0) * 1000, 1)
                return {"status": "offline", "http_status": None, "latencia_ms": ms}

        def _check_db():
            r = self._client.get(
                f"{self.base_url}/rest/v1/perfis",
                headers=self._admin_headers(),
                params={"select": "id", "limit": "1"},
                timeout=4.0,
            )
            return r.status_code == 200, r.status_code

        def _check_auth():
            r = self._client.get(
                f"{self.base_url}/auth/v1/health",
                headers={"apikey": self.anon_key},
                timeout=4.0,
            )
            return r.status_code == 200, r.status_code

        def _check_storage():
            r = self._client.get(
                f"{self.base_url}/storage/v1/bucket/{self.storage_bucket}",
                headers=self._admin_headers(),
                timeout=4.0,
            )
            return r.status_code == 200, r.status_code

        if not self.is_configured():
            servicos = {
                "banco_dados": {"status": "offline", "http_status": None, "latencia_ms": 0.0},
                "autenticacao": {"status": "offline", "http_status": None, "latencia_ms": 0.0},
                "storage": {"status": "offline", "http_status": None, "latencia_ms": 0.0},
            }
        else:
            servicos = {
                "banco_dados": _sonda(_check_db),
                "autenticacao": _sonda(_check_auth),
                "storage": _sonda(_check_storage),
            }

        todos_online = all(s["status"] == "online" for s in servicos.values())
        algum_online = any(s["status"] == "online" for s in servicos.values())
        status_geral = "online" if todos_online else ("degraded" if algum_online else "offline")

        is_vercel = os.environ.get("VERCEL") == "1"
        is_render = os.environ.get("RENDER", "").lower() == "true"
        ambiente = (
            os.environ.get("VERCEL_ENV")
            or ("vercel" if is_vercel else ("render" if is_render else "local"))
        )
        regiao = (
            os.environ.get("VERCEL_REGION")
            or os.environ.get("RENDER_REGION")
            or ("render" if is_render else "local")
        )
        commit_raw = (
            os.environ.get("VERCEL_GIT_COMMIT_SHA")
            or os.environ.get("RENDER_GIT_COMMIT")
            or ""
        )

        return {
            "status_geral": status_geral,
            "hospedado_vercel": is_vercel,
            "hospedado_render": is_render,
            "ambiente": ambiente,
            "regiao": regiao,
            "commit_sha": commit_raw[:7] or None,
            "python_versao": platform.python_version(),
            "latencia_total_ms": round((time.perf_counter() - t_ini) * 1000, 1),
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "servicos": servicos,
        }


    def list_vistorias_para_acervo(self, concessao: Optional[str] = None) -> List[Dict[str, Any]]:
        self._require_configured()
        params: Dict[str, str] = {
            "status_handoff": "in.(aguardando_web,em_revisao,emitida)",
            "select": "id,id_fiscalizacao,autor_id,concessao,modalidade,status_handoff,payload_json,total_fotos,atualizado_em,perfis(usuario,nome_completo,role)",
            "order": "atualizado_em.desc",
        }
        if concessao:
            params["concessao"] = f"eq.{concessao}"
        res = self._client.get(
            f"{self.base_url}/rest/v1/vistorias_transito",
            headers=self._admin_headers(),
            params=params,
            timeout=10.0,
        )
        if res.status_code != 200:
            raise SupabaseGatewayError("Erro ao listar acervo de monitoramento.", 502)
        rows = res.json()
        for row in rows:
            perfil_emb = row.pop("perfis", None)
            if isinstance(perfil_emb, list):
                perfil_emb = perfil_emb[0] if perfil_emb else {}
            info_autor = perfil_emb if isinstance(perfil_emb, dict) else {}
            row["autor_usuario"] = str(info_autor.get("usuario", ""))
            row["autor_nome"] = str(info_autor.get("nome_completo", ""))
            row["autor_role"] = str(info_autor.get("role", "analista"))
        return rows

    def list_fotos_temp_by_vistorias(self, vistoria_ids: List[str]) -> Dict[str, List[Dict[str, Any]]]:
        self._require_configured()
        ids_limpos = [str(vid).strip() for vid in vistoria_ids if str(vid).strip()]
        if not ids_limpos:
            return {}
        res = self._client.get(
            f"{self.base_url}/rest/v1/vistorias_fotos_temp",
            headers=self._admin_headers(),
            params={
                "vistoria_id": f"in.({','.join(ids_limpos)})",
                "select": "id,vistoria_id,storage_key,nome_arquivo,tamanho_kb,ocorrencia_numero,criado_em",
                "order": "criado_em.asc",
            },
            timeout=10.0,
        )
        if res.status_code != 200:
            return {}
        agrupado: Dict[str, List[Dict[str, Any]]] = {}
        for f in res.json():
            vid = str(f.get("vistoria_id") or "")
            if vid:
                agrupado.setdefault(vid, []).append(f)
        return agrupado

    def get_config_sistema(self, chave: str) -> Optional[Any]:
        if not self.is_configured():
            return None
        try:
            res = self._client.get(
                f"{self.base_url}/rest/v1/config_sistema",
                headers=self._admin_headers(),
                params={"chave": f"eq.{chave}", "select": "valor"},
                timeout=6.0,
            )
            if res.status_code != 200:
                return None
            rows = res.json()
            if isinstance(rows, list) and rows:
                return rows[0].get("valor")
            return None
        except httpx.HTTPError:
            return None

    def upsert_config_sistema(self, chave: str, valor: Any) -> bool:
        if not self.is_configured():
            return False
        try:
            res = self._client.post(
                f"{self.base_url}/rest/v1/config_sistema",
                headers=self._admin_headers(prefer="resolution=merge-duplicates"),
                json={
                    "chave": chave,
                    "valor": valor,
                    "atualizado_em": datetime.now(timezone.utc).isoformat(),
                },
                timeout=6.0,
            )
            return res.status_code in (200, 201, 204)
        except httpx.HTTPError:
            return False


_default_gateway = HttpSupabaseGateway()


def get_supabase_gateway() -> HttpSupabaseGateway:
    return _default_gateway

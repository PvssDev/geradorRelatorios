# -*- coding: utf-8 -*-
"""Serviço de controle de cota e Circuit Breaker global para Cloud Storage (R2/B2)."""

from datetime import datetime, timezone
import logging
import os
import threading
import time
from typing import Any, Dict, Optional

from core.rules.storage_quota_rules import (
    DEFAULT_CLASS_A_LIMIT,
    DEFAULT_CLASS_B_LIMIT,
    DEFAULT_STORAGE_BYTES_LIMIT,
    STORAGE_QUOTA_CONFIG_KEY,
    StorageQuotaLimits,
    avaliar_consumo_cota,
    mes_atual_utc,
    normalizar_estado_cota,
)

logger = logging.getLogger(__name__)


class StorageQuotaLockedError(Exception):
    """Exceção disparada quando a trava de segurança do Storage está ativa."""

    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


def _ler_limites_env() -> StorageQuotaLimits:
    def _int_env(nome: str, default: int) -> int:
        raw = os.environ.get(nome, "").strip()
        if not raw:
            return default
        try:
            val = int(raw)
            return val if val > 0 else default
        except ValueError:
            return default

    return StorageQuotaLimits(
        class_a_limit=_int_env("STORAGE_QUOTA_CLASS_A_LIMIT", DEFAULT_CLASS_A_LIMIT),
        class_b_limit=_int_env("STORAGE_QUOTA_CLASS_B_LIMIT", DEFAULT_CLASS_B_LIMIT),
        storage_bytes_limit=_int_env("STORAGE_QUOTA_BYTES_LIMIT", DEFAULT_STORAGE_BYTES_LIMIT),
    )


class StorageQuotaGuard:
    """Mantém contadores preventivos e trava global em memória + config_sistema."""

    def __init__(self, gateway: Any, limits: Optional[StorageQuotaLimits] = None):
        self._gateway = gateway
        self._limits = limits or _ler_limites_env()
        self._lock = threading.Lock()
        self._state: Optional[Dict[str, Any]] = None
        self._last_read_ts: float = 0.0
        self._last_flush_ts: float = 0.0
        self._ops_since_flush: int = 0

    def _carregar_estado_locked(self, force_remote: bool = False) -> Dict[str, Any]:
        mes_ref = mes_atual_utc()
        agora = time.monotonic()
        if (
            not force_remote
            and self._state is not None
            and (agora - self._last_read_ts) < 15.0
        ):
            self._state = normalizar_estado_cota(self._state, mes_ref, self._limits)
            return self._state

        raw = None
        if getattr(self._gateway, "is_configured", lambda: False)():
            raw = self._gateway.get_config_sistema(STORAGE_QUOTA_CONFIG_KEY)
        self._state = normalizar_estado_cota(raw or self._state, mes_ref, self._limits)
        self._last_read_ts = agora
        return self._state

    def _persistir_locked(self, force: bool = False) -> None:
        if self._state is None:
            return
        if not getattr(self._gateway, "is_configured", lambda: False)():
            return
        agora = time.monotonic()
        if not force and self._ops_since_flush < 10 and (agora - self._last_flush_ts) < 20.0:
            return
        ok = self._gateway.upsert_config_sistema(STORAGE_QUOTA_CONFIG_KEY, self._state)
        if ok:
            self._last_flush_ts = agora
            self._ops_since_flush = 0

    def ensure_and_consume(
        self,
        delta_class_a: int = 0,
        delta_class_b: int = 0,
        delta_bytes: int = 0,
    ) -> None:
        """Verifica se a trava está livre e contabiliza a operação antes de tocar no Cloud."""
        with self._lock:
            estado = self._carregar_estado_locked()
            agora_iso = datetime.now(timezone.utc).isoformat()
            permitido, motivo, novo_estado = avaliar_consumo_cota(
                estado,
                delta_class_a=delta_class_a,
                delta_class_b=delta_class_b,
                delta_bytes=delta_bytes,
                limits=self._limits,
                agora_iso=agora_iso,
            )
            estava_travado = bool(estado.get("travado"))
            self._state = novo_estado
            if not permitido:
                if not estava_travado:
                    logger.error("TRAVA DE COTA ATIVADA: %s", motivo)
                    self._persistir_locked(force=True)
                raise StorageQuotaLockedError(
                    f"STORAGE_QUOTA_LOCKED: {motivo}",
                    status_code=503,
                )

            self._ops_since_flush += 1
            self._persistir_locked(force=False)

    def trip_circuit_breaker(self, motivo: str, motivo_tipo: str = "provider_cap") -> None:
        """Ativa imediatamente a trava global ao receber erro de limite do provedor."""
        with self._lock:
            estado = self._carregar_estado_locked()
            self._state = {
                **estado,
                "travado": True,
                "motivo": motivo,
                "motivo_tipo": motivo_tipo,
                "travado_em": datetime.now(timezone.utc).isoformat(),
            }
            logger.error("CIRCUIT BREAKER DO STORAGE ATIVADO: %s", motivo)
            self._persistir_locked(force=True)

    def get_status(self, force_remote: bool = False) -> Dict[str, Any]:
        """Retorna o estado atual da cota e limites configurados."""
        with self._lock:
            estado = self._carregar_estado_locked(force_remote=force_remote)
            return {
                **estado,
                "limits": {
                    "class_a_limit": self._limits.class_a_limit,
                    "class_b_limit": self._limits.class_b_limit,
                    "storage_bytes_limit": self._limits.storage_bytes_limit,
                },
            }

    def unlock(self, reset_monthly_counters: bool = False) -> Dict[str, Any]:
        """Desbloqueia manualmente a trava (uso exclusivo ADM)."""
        with self._lock:
            estado = self._carregar_estado_locked(force_remote=True)
            novo = {
                **estado,
                "travado": False,
                "motivo": "",
                "motivo_tipo": "",
                "travado_em": "",
            }
            if reset_monthly_counters:
                novo["class_a"] = 0
                novo["class_b"] = 0
            self._state = novo
            self._persistir_locked(force=True)
            return self.get_status(force_remote=False)

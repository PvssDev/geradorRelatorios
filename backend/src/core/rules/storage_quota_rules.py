# -*- coding: utf-8 -*-
"""Regras puras de domínio para controle de cota e trava de segurança (Circuit Breaker) do Storage R2/S3."""

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple

STORAGE_QUOTA_CONFIG_KEY = "storage_r2_quota_guard_v1"

DEFAULT_CLASS_A_LIMIT = 800_000
DEFAULT_CLASS_B_LIMIT = 8_000_000
DEFAULT_STORAGE_BYTES_LIMIT = 8 * 1024 * 1024 * 1024  # 8 GB (80% de 10 GB)

_PROVIDER_QUOTA_TOKENS = (
    "transaction cap exceeded",
    "capexceeded",
    "quotaexceeded",
    "storagequotaexceeded",
    "toomanyrequests",
    "slowdown",
    "rate limit",
)


@dataclass(frozen=True)
class StorageQuotaLimits:
    """Limites preventivos de segurança abaixo do Free Tier do Cloudflare R2."""

    class_a_limit: int = DEFAULT_CLASS_A_LIMIT
    class_b_limit: int = DEFAULT_CLASS_B_LIMIT
    storage_bytes_limit: int = DEFAULT_STORAGE_BYTES_LIMIT


def mes_atual_utc(now_utc: Optional[datetime] = None) -> str:
    """Retorna o identificador YYYY-MM no fuso UTC."""
    ref = now_utc or datetime.now(timezone.utc)
    return ref.strftime("%Y-%m")


def estado_cota_inicial(mes_ref: str) -> Dict[str, Any]:
    """Cria estado zerado para o mês informado."""
    return {
        "mes": mes_ref,
        "class_a": 0,
        "class_b": 0,
        "storage_bytes": 0,
        "travado": False,
        "motivo": "",
        "motivo_tipo": "",
        "travado_em": "",
    }


def normalizar_estado_cota(
    raw: Optional[Dict[str, Any]],
    mes_ref: str,
    limits: StorageQuotaLimits = StorageQuotaLimits(),
) -> Dict[str, Any]:
    """Normaliza o estado persistido e aplica virada mensal para Class A/B preservando storage_bytes."""
    if not isinstance(raw, dict):
        return estado_cota_inicial(mes_ref)

    storage_bytes = max(0, int(raw.get("storage_bytes") or 0))
    mes_salvo = str(raw.get("mes") or "").strip()
    travado = bool(raw.get("travado"))
    motivo = str(raw.get("motivo") or "")
    motivo_tipo = str(raw.get("motivo_tipo") or "")
    travado_em = str(raw.get("travado_em") or "")

    if mes_salvo != mes_ref:
        class_a = 0
        class_b = 0
        if travado and motivo_tipo in ("class_a", "class_b", "provider_cap"):
            travado = storage_bytes >= limits.storage_bytes_limit
            if not travado:
                motivo = ""
                motivo_tipo = ""
                travado_em = ""
    else:
        class_a = max(0, int(raw.get("class_a") or 0))
        class_b = max(0, int(raw.get("class_b") or 0))

    return {
        "mes": mes_ref,
        "class_a": class_a,
        "class_b": class_b,
        "storage_bytes": storage_bytes,
        "travado": travado,
        "motivo": motivo,
        "motivo_tipo": motivo_tipo,
        "travado_em": travado_em,
    }


def avaliar_consumo_cota(
    estado: Dict[str, Any],
    delta_class_a: int = 0,
    delta_class_b: int = 0,
    delta_bytes: int = 0,
    limits: StorageQuotaLimits = StorageQuotaLimits(),
    agora_iso: str = "",
) -> Tuple[bool, Optional[str], Dict[str, Any]]:
    """Avalia se a operação cabe nos limites; se exceder ou já estiver travado, ativa/mantém trava."""
    if estado.get("travado"):
        motivo_atual = str(estado.get("motivo") or "Trava de segurança do Cloud R2 ativada.")
        return False, motivo_atual, dict(estado)

    novo_a = max(0, int(estado.get("class_a") or 0) + max(0, int(delta_class_a)))
    novo_b = max(0, int(estado.get("class_b") or 0) + max(0, int(delta_class_b)))
    novo_bytes = max(0, int(estado.get("storage_bytes") or 0) + int(delta_bytes))

    motivo_excesso = ""
    tipo_excesso = ""
    if delta_class_a > 0 and novo_a > limits.class_a_limit:
        tipo_excesso = "class_a"
        motivo_excesso = (
            f"Trava de segurança Cloud R2: limite preventivo de operações Class A atingido "
            f"({novo_a:,}/{limits.class_a_limit:,}). Nuvem pausada para evitar cobranças."
        )
    elif delta_class_b > 0 and novo_b > limits.class_b_limit:
        tipo_excesso = "class_b"
        motivo_excesso = (
            f"Trava de segurança Cloud R2: limite preventivo de operações Class B atingido "
            f"({novo_b:,}/{limits.class_b_limit:,}). Nuvem pausada para evitar cobranças."
        )
    elif delta_bytes > 0 and novo_bytes > limits.storage_bytes_limit:
        tipo_excesso = "storage_bytes"
        gb_usado = novo_bytes / (1024 ** 3)
        gb_lim = limits.storage_bytes_limit / (1024 ** 3)
        motivo_excesso = (
            f"Trava de segurança Cloud R2: limite preventivo de armazenamento atingido "
            f"({gb_usado:.2f} GB/{gb_lim:.2f} GB). Nuvem pausada para evitar cobranças."
        )

    if motivo_excesso:
        travado_state = {
            **estado,
            "travado": True,
            "motivo": motivo_excesso,
            "motivo_tipo": tipo_excesso,
            "travado_em": agora_iso or str(estado.get("travado_em") or ""),
        }
        return False, motivo_excesso, travado_state

    atualizado = {
        **estado,
        "class_a": novo_a,
        "class_b": novo_b,
        "storage_bytes": novo_bytes,
    }
    return True, None, atualizado


def is_provider_quota_error(
    code: str = "",
    message: str = "",
    status_code: Optional[int] = None,
) -> bool:
    """Identifica se o erro vindo do provedor S3/B2/R2 indica estouro de cota ou rate limit."""
    if status_code in (402, 429):
        return True
    texto = f"{code} {message}".lower()
    return any(tok in texto for tok in _PROVIDER_QUOTA_TOKENS)

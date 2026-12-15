# -*- coding: utf-8 -*-
"""
Regras de Negócio Puras e Compartilhadas para Relatórios de Monitoramento (CRA, CRC, SOCICAM).
Módulo agnóstico de infraestrutura: sem dependências de python-docx, FastAPI ou I/O de disco.
"""
import re
from typing import Any, Dict, List, Optional

from core.rules.socicam_rules import normalizar_nome_terminal_rodoviario

_UNIDADES_FEM: Dict[int, str] = {
    0: "zero",
    1: "uma",
    2: "duas",
    3: "três",
    4: "quatro",
    5: "cinco",
    6: "seis",
    7: "sete",
    8: "oito",
    9: "nove",
    10: "dez",
    11: "onze",
    12: "doze",
    13: "treze",
    14: "quatorze",
    15: "quinze",
    16: "dezesseis",
    17: "dezessete",
    18: "dezoito",
    19: "dezenove",
}

_DEZENAS_FEM: Dict[int, str] = {
    20: "vinte",
    30: "trinta",
    40: "quarenta",
    50: "cinquenta",
    60: "sessenta",
    70: "setenta",
    80: "oitenta",
    90: "noventa",
}

_CENTENAS_FEM: Dict[int, str] = {
    100: "cento",
    200: "duzentas",
    300: "trezentas",
    400: "quatrocentas",
    500: "quinhentas",
    600: "seiscentas",
    700: "setecentas",
    800: "oitocentas",
    900: "novecentas",
}


def numero_feminino_por_extenso(n: int) -> str:
    """
    Converte um inteiro não-negativo em numeral cardinal feminino por extenso
    (ex: 1 -> 'uma', 2 -> 'duas', 9 -> 'nove', 14 -> 'quatorze', 21 -> 'vinte e uma').
    """
    val = max(0, int(n or 0))
    if val in _UNIDADES_FEM:
        return _UNIDADES_FEM[val]
    if val < 100:
        dez = (val // 10) * 10
        resto = val % 10
        if resto == 0:
            return _DEZENAS_FEM[dez]
        return f"{_DEZENAS_FEM[dez]} e {_UNIDADES_FEM[resto]}"
    if val == 100:
        return "cem"
    if val < 1000:
        cent = (val // 100) * 100
        resto = val % 100
        if resto == 0:
            return _CENTENAS_FEM[cent]
        return f"{_CENTENAS_FEM[cent]} e {numero_feminino_por_extenso(resto)}"
    return str(val)


def normalizar_situacao_monitoramento(raw_sit: Any) -> str:
    """
    Normaliza o texto de situação de uma NC auditada para um dos três estados canônicos:
    'Sanada', 'Parcialmente Sanada' ou 'Pendente'.
    """
    s = re.sub(r"\s+", " ", str(raw_sit or "")).strip().lower()
    if not s:
        return "Pendente"
    if "parcial" in s:
        return "Parcialmente Sanada"
    if "não sanad" in s or "nao sanad" in s or "pendente" in s:
        return "Pendente"
    if "sanad" in s or "resolvid" in s or "atendid" in s or "conclu" in s:
        return "Sanada"
    return "Pendente"


def calcular_contagens_situacao_monitoramento(
    registros: List[Dict[str, Any]],
) -> Dict[str, int]:
    """
    Calcula os totais canônicos das ocorrências de monitoramento:
    total, sanadas, parciais, pendentes e acompanhamento (parciais + pendentes).
    """
    sanadas = 0
    parciais = 0
    pendentes = 0

    for rec in registros or []:
        sit = normalizar_situacao_monitoramento(rec.get("Situação", "Pendente"))
        if sit == "Sanada":
            sanadas += 1
        elif sit == "Parcialmente Sanada":
            parciais += 1
        else:
            pendentes += 1

    total = sanadas + parciais + pendentes
    return {
        "total": total,
        "sanadas": sanadas,
        "parciais": parciais,
        "pendentes": pendentes,
        "acompanhamento": parciais + pendentes,
    }


def formatar_sintese_pos_quadro1(contagens: Dict[str, int]) -> str:
    """
    Formata o período quantitativo pós-Quadro 1 conforme o padrão regulatório:
    ex: 'uma ocorrência sanada; três parcialmente sanadas; e cinco restaram pendentes'
    """
    sanadas = int(contagens.get("sanadas", 0))
    parciais = int(contagens.get("parciais", 0))
    pendentes = int(contagens.get("pendentes", 0))

    t_san = (
        "nenhuma ocorrência sanada"
        if sanadas == 0
        else (
            "uma ocorrência sanada"
            if sanadas == 1
            else f"{numero_feminino_por_extenso(sanadas)} ocorrências sanadas"
        )
    )
    t_parc = (
        "nenhuma parcialmente sanada"
        if parciais == 0
        else (
            "uma parcialmente sanada"
            if parciais == 1
            else f"{numero_feminino_por_extenso(parciais)} parcialmente sanadas"
        )
    )
    t_pend = (
        "nenhuma restou pendente"
        if pendentes == 0
        else (
            "uma restou pendente"
            if pendentes == 1
            else f"{numero_feminino_por_extenso(pendentes)} restaram pendentes"
        )
    )
    return f"{t_san}; {t_parc}; e {t_pend}"


def formatar_equipe_especialistas(raw_resp: Any) -> str:
    """
    Formata a lista de Especialistas em Regulação separando por '; ' e ' e ' no último nome.
    Ex: 'André, Enildo, Eulina' -> 'André; Enildo; e Eulina'.
    """
    s = str(raw_resp or "").strip()
    if not s or s.lower() in ("nan", "none"):
        return ""
    nomes = [
        n.strip()
        for n in re.split(r"[;,]", s)
        if n.strip() and n.strip().lower() not in ("nan", "none")
    ]
    if not nomes:
        return ""
    if len(nomes) == 1:
        return nomes[0]
    if len(nomes) == 2:
        return f"{nomes[0]} e {nomes[1]}"
    return "; ".join(nomes[:-1]) + f"; e {nomes[-1]}"


def formatar_datas_vistoria_monitoramento(row: Any) -> str:
    """
    Obtém a string de data(s) da vistoria priorizando 'Período' (ex: '17 e 18/11/2026')
    e fazendo fallback seguro para 'Data' no formato DD/MM/AAAA.
    """
    def _get_field(key: str) -> str:
        if row is None:
            return ""
        val = None
        if hasattr(row, "get"):
            val = row.get(key, "")
        elif isinstance(row, dict) or hasattr(row, "__getitem__"):
            try:
                val = row[key]
            except Exception:
                val = ""
        txt = str(val or "").strip()
        return "" if txt.lower() in ("nan", "none", "nat") else txt

    periodo = _get_field("Período")
    if periodo and re.search(r"\d", periodo):
        return periodo

    data_raw = _get_field("Data")
    if not data_raw:
        return "XX/XX/XXXX"

    m_iso = re.match(r"^(\d{4})-(\d{2})-(\d{2})", data_raw)
    if m_iso:
        return f"{m_iso.group(3)}/{m_iso.group(2)}/{m_iso.group(1)}"
    return data_raw


def normalizar_faixa_grupo_quadro1(
    concessao: str,
    pista_ou_local: Any,
    fallback_local: Any = "",
) -> Optional[str]:
    """
    Retorna o rótulo em caixa alta da faixa separadora mesclada do Quadro 1,
    ou None quando não houver agrupamento aplicável.
    """
    conc = str(concessao or "").upper()
    raw = re.sub(r"\s+", " ", str(pista_ou_local or "")).strip()
    if raw.lower() in ("nan", "none", ""):
        raw = ""

    if "SOCICAM" in conc:
        alvo = raw or re.sub(r"\s+", " ", str(fallback_local or "")).strip()
        if not alvo or alvo.lower() in ("nan", "none", "=local=", "terminais rodoviários"):
            return None
        return normalizar_nome_terminal_rodoviario(alvo).upper()

    rodovia = "PE-024" if "CRC" in conc else "PE–009"
    if not raw or raw.upper() in ("ÚNICA", "UNICA"):
        if "CRA" in conc and raw.upper() in ("ÚNICA", "UNICA"):
            return f"{rodovia} – PISTA ÚNICA"
        return None

    up = raw.upper()
    if "SUL" in up:
        sufixo = " (CRESCENTE)" if "CRA" in conc and "CRESCENTE" not in up else ""
        base = up if "PISTA" in up else f"PISTA SENTIDO SUL"
        return f"{rodovia} – {base}{sufixo}" if rodovia.replace("–", "-") not in base.replace("–", "-") else f"{base}{sufixo}"
    if "NORTE" in up:
        sufixo = " (DECRESCENTE)" if "CRA" in conc and "DECRESCENTE" not in up else ""
        base = up if "PISTA" in up else f"PISTA SENTIDO NORTE"
        return f"{rodovia} – {base}{sufixo}" if rodovia.replace("–", "-") not in base.replace("–", "-") else f"{base}{sufixo}"

    base = up if up.startswith("PISTA") else f"PISTA {up}"
    return f"{rodovia} – {base}"

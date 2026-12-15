# -*- coding: utf-8 -*-
"""
Templates, textos regulatórios e configurações estáticas do Relatório CRC Monitoramento.
Concessionária Rota dos Coqueiros (Contrato de Concessão Patrocinada CGPE nº 001/2006).
Sistema Viário da Praia do Paiva (PE-024 / Ponte sobre o Rio Jaboatão).
"""
from typing import Any, Dict, List, Tuple
from docx.shared import Inches

from core.rules.monitoramento_rules import numero_feminino_por_extenso

CRC_MONITORAMENTO_KEY = "CRC_MONITORAMENTO"
CRC_MONITORAMENTO_DISPLAY_NAME = "CRC (Monitoramento)"
CRC_MONITORAMENTO_DEFAULT_CONTRATO = "CGPE – 001/2006"

CRC_MONITORAMENTO_CAPA_TITULO = (
    "RELATÓRIO DO {n_curr_str} MONITORAMENTO DO PROCESSO DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL"
)
CRC_MONITORAMENTO_CAPA_CTR_NUMBER_TEMPLATE = (
    "COORDENADORIA DE TRANSPORTES E RODOVIAS\n"
    "RELATÓRIO DO {n_curr_str} MONITORAMENTO DO PROCESSO\n"
    "DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL CTR Nº {ctr_num}"
)

CRC_MONITORAMENTO_ABBREVIATIONS: List[Tuple[str, str]] = [
    ("ABNT", "Associação Brasileira de Normas Técnicas"),
    ("ARPE", "Agência de Regulação de Pernambuco"),
    ("CRC", "Concessionária Rota dos Coqueiros S. A."),
    ("CTR", "Coordenadoria de Transportes e Rodovias"),
    ("DTO", "Diretoria Técnico-Operacional"),
    ("NC", "Não Conformidade"),
    ("PER", "Programa de Exploração da Rodovia, anexo ao Contrato de Concessão Patrocinada CGPE-001/2006"),
    ("SEPPE", "Secretaria Executiva de Parcerias e Projetos Estratégicos"),
]

CRC_MONITORAMENTO_QUADRO1_COL_WIDTHS = [
    Inches(2.53),
    Inches(1.60),
    Inches(1.56),
    Inches(1.60),
]

CRC_MONITORAMENTO_QUADRO1_NOTA = (
    "(*) ID. NC: Identificação da Não Conformidade, composta com o Segmento Homogêneo (SH) "
    "e a quilometragem do ponto fiscalizado (KM)."
)


def get_crc_monitoramento_quadro1_headers(
    datas_vistoria: str = "",
    carta_ref: str = "",
) -> List[str]:
    """Retorna os cabeçalhos das 4 colunas do Quadro 1 padrão de monitoramento para CRC."""
    c_clean = (carta_ref or "").strip()
    col_manif = (
        f"MANIFESTAÇÃO CRC\n(Carta CRC/REG nº {c_clean})"
        if c_clean and "xxxx" not in c_clean.lower()
        else "MANIFESTAÇÃO CRC"
    )
    d_clean = (datas_vistoria or "").strip()
    col_const = (
        f"CONSTATAÇÃO ARPE\n({d_clean})"
        if d_clean and "xx/" not in d_clean.lower()
        else "CONSTATAÇÃO ARPE"
    )
    return [
        "NÃO CONFORMIDADE (*)",
        col_manif,
        col_const,
        "AVALIAÇÃO ARPE",
    ]


def get_crc_monitoramento_intro_paragraphs(
    is_fiscalizacao: bool,
    ctr_num: str,
    data_vist_prev: str,
    val_ncs: int,
    processo_sei_prev: str,
    oficio_num_prev: str,
    oficio_data_prev: str,
    carta_num_prev: str,
    carta_data_prev: str,
    carta_sei_prev: str,
    n_prev_str: str = "1º",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera os parágrafos estruturados para a Seção 1 (Introdução) do CRC Monitoramento."""
    qtd_ext = numero_feminino_por_extenso(val_ncs) if val_ncs > 0 else "uma"
    if val_ncs <= 1:
        nc_phrase = (
            "uma Não Conformidade foi apontada"
            if is_fiscalizacao
            else "uma Não Conformidade restou pendente"
        )
    else:
        nc_phrase = (
            f"{qtd_ext} Não Conformidades foram apontadas"
            if is_fiscalizacao
            else f"{qtd_ext} Não Conformidades restaram pendentes"
        )

    sei_ok = processo_sei_prev and "xxxx" not in processo_sei_prev.lower()
    oficio_ok = oficio_num_prev and "xxx" not in oficio_num_prev.lower()
    data_prev_ok = data_vist_prev and "xx/" not in data_vist_prev.lower()
    trecho_data_prev = f" em {data_vist_prev}" if data_prev_ok else ""
    trecho_sei = f" (Processo SEI nº {processo_sei_prev})" if sei_ok else ""
    trecho_oficio = (
        f" por meio do Ofício ARPE/DTO nº {oficio_num_prev}, de {oficio_data_prev},"
        if oficio_ok
        else ""
    )

    if is_fiscalizacao:
        p1 = (
            f"O Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}, referente à vistoria realizada na Rodovia Rota dos "
            f"Coqueiros{trecho_data_prev}, verificou que {nc_phrase}, sendo encaminhado à Concessionária Rota dos Coqueiros (CRC)"
            f"{trecho_oficio}{trecho_sei} para manifestação e providências."
        )
    else:
        p1 = (
            f"Verificou-se no Relatório do {n_prev_str} Monitoramento do Processo de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}"
            f"{trecho_data_prev}{trecho_sei} que {nc_phrase}, tendo sido encaminhado à Concessionária Rota dos Coqueiros (CRC)"
            f"{trecho_oficio} para continuidade das tratativas."
        )

    carta_ok = carta_num_prev and "xxxx" not in carta_num_prev.lower()
    if carta_ok:
        trecho_data_c = f", de {carta_data_prev}" if (carta_data_prev and "xx/" not in carta_data_prev.lower()) else ""
        trecho_sei_c = f" (Doc. SEI nº {carta_sei_prev})" if (carta_sei_prev and "xxxx" not in carta_sei_prev.lower()) else ""
        p2 = (
            f"Posteriormente, por meio da Carta CRC/REG nº {carta_num_prev}{trecho_data_c}{trecho_sei_c}, "
            "a Concessionária apresentou sua manifestação informando as ações executadas e programadas referentes às Não Conformidades pendentes."
        )
    else:
        p2 = (
            "Em sequência, a Concessionária Rota dos Coqueiros (CRC) encaminhou sua manifestação técnica informando "
            "as intervenções realizadas e programadas para o saneamento das Não Conformidades pendentes."
        )

    return [
        [(p1, False, False, None)],
        [(p2, False, False, None)],
    ]


def get_crc_monitoramento_objective_paragraphs(
    n_curr_str: str,
    ctr_num: str,
    datas_vistoria: str,
    equipe_formatada: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera o parágrafo da Seção 2 (Objetivo) do CRC Monitoramento no padrão unificado."""
    if equipe_formatada:
        plural = ";" in equipe_formatada or " e " in equipe_formatada
        trecho_eq = (
            f"pelos Especialistas em Regulação {equipe_formatada}"
            if plural
            else f"pelo(a) Especialista em Regulação {equipe_formatada}"
        )
    else:
        trecho_eq = "pela equipe de Especialistas em Regulação da ARPE"

    p = (
        f"Este {n_curr_str} Relatório de Monitoramento tem como objetivo apresentar os resultados das vistorias "
        f"realizadas {trecho_eq}, em {datas_vistoria}, no Sistema Viário da Praia do Paiva (Rodovia PE-024) "
        f"referentes às Não Conformidades pendentes do Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}."
    )
    return [[(p, False, False, None)]]


def get_crc_monitoramento_conclusions_paragraphs(
    contagens: Dict[str, int],
    n_curr_str: str,
    ctr_num: str,
    recomendacoes_extras: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera os parágrafos da Seção 4 (Conclusão e Recomendação) do CRC Monitoramento."""
    acomp = int(contagens.get("acompanhamento", 0))
    parciais = int(contagens.get("parciais", 0))
    pendentes = int(contagens.get("pendentes", 0))

    if acomp == 0:
        p1 = (
            "O monitoramento demonstrou que todas as Não Conformidades avaliadas foram integralmente sanadas, "
            "conforme registrado no Quadro 1, não restando pendências técnicas para acompanhamento neste processo."
        )
    else:
        acomp_ext = numero_feminino_por_extenso(acomp)
        detalhes = []
        if parciais > 0:
            detalhes.append(
                "uma parcialmente sanada"
                if parciais == 1
                else f"{numero_feminino_por_extenso(parciais)} parcialmente sanadas"
            )
        if pendentes > 0:
            detalhes.append(
                "uma pendente"
                if pendentes == 1
                else f"{numero_feminino_por_extenso(pendentes)} pendentes"
            )
        trecho_det = f", sendo {' e '.join(detalhes)}" if detalhes else ""
        verbo_nc = (
            "uma Não Conformidade ainda demanda"
            if acomp == 1
            else f"{acomp_ext} Não Conformidades ainda demandam"
        )
        p1 = (
            f"O monitoramento demonstrou que {verbo_nc} acompanhamento pela ARPE{trecho_det}, conforme registrado no Quadro 1. "
            "Recomenda-se que a Concessionária mantenha a ARPE informada sobre a execução definitiva dos serviços nos trechos apontados."
        )

    rec_clean = (recomendacoes_extras or "").strip()
    if rec_clean and rec_clean.lower() not in ("nan", "none"):
        p1 += f" {rec_clean.rstrip('.')}."

    p2 = (
        f"Por fim, solicita-se dar conhecimento deste {n_curr_str} Relatório de Monitoramento do Relatório de Fiscalização "
        f"Técnico-Operacional ARPE/CTR {ctr_num} à Concessionária Rota dos Coqueiros (CRC) e à Secretaria Executiva de "
        "Parcerias e Projetos Estratégicos (SEPPE) para as devidas providências, no âmbito do Contrato de Concessão Patrocinada CGPE nº 001/2006."
    )
    return [
        [(p1, False, False, None)],
        [(p2, False, False, None)],
    ]

# -*- coding: utf-8 -*-
"""
Templates, textos regulatórios e configurações estáticas do Relatório SOCICAM Monitoramento.
Concessionária SOCICAM - Administração, Projetos e Representações Ltda.
Contrato de Concessão de Serviço Público Nº 1.041.080/08 (Terminais de Recife/TIP, Caruaru, Garanhuns, Petrolina).
"""
from typing import Any, Dict, List, Tuple
from docx.shared import Inches

from core.rules.monitoramento_rules import numero_feminino_por_extenso
from core.rules.socicam_rules import (
    normalizar_nome_terminal_rodoviario,
    normalizar_nome_terminal_passageiros_municipio,
)

SOCICAM_MONITORAMENTO_KEY = "SOCICAM_MONITORAMENTO"
SOCICAM_MONITORAMENTO_DISPLAY_NAME = "SOCICAM (Monitoramento)"
SOCICAM_MONITORAMENTO_DEFAULT_CONTRATO = "CT. nº 1.041.080/08"
SOCICAM_MONITORAMENTO_CONTRATO_NUMERO = "1.041.080/08"

SOCICAM_MONITORAMENTO_ABBREVIATIONS: List[Tuple[str, str]] = [
    ("ABNT", "Associação Brasileira de Normas Técnicas"),
    ("ARPE", "Agência de Regulação de Pernambuco"),
    ("CTR", "Coordenadoria de Transportes e Rodovias"),
    ("DTO", "Diretoria Técnico-Operacional"),
    ("EPTI", "Empresa Pernambucana de Transporte Coletivo Intermunicipal"),
    ("NC", "Não Conformidade"),
    ("PCD", "Pessoa com Deficiência"),
    ("SOCICAM", "SOCICAM - Administração, Projetos e Representações Ltda"),
    ("TIP", "Terminal Rodoviário de Passageiros do Recife"),
]

SOCICAM_MONITORAMENTO_QUADRO1_COL_WIDTHS = [
    Inches(2.53),
    Inches(1.60),
    Inches(1.56),
    Inches(1.60),
]


def get_socicam_monitoramento_quadro1_headers(
    datas_vistoria: str = "",
    carta_ref: str = "",
) -> List[str]:
    """Retorna os cabeçalhos das 4 colunas do Quadro 1 padrão de monitoramento para SOCICAM."""
    c_clean = (carta_ref or "").strip()
    col_manif = (
        f"MANIFESTAÇÃO SOCICAM\n(Carta nº {c_clean})"
        if c_clean and "xxxx" not in c_clean.lower()
        else "MANIFESTAÇÃO SOCICAM"
    )
    d_clean = (datas_vistoria or "").strip()
    col_const = (
        f"CONSTATAÇÃO ARPE\n({d_clean})"
        if d_clean and "xx/" not in d_clean.lower()
        else "CONSTATAÇÃO ARPE"
    )
    return [
        "NÃO CONFORMIDADE",
        col_manif,
        col_const,
        "AVALIAÇÃO ARPE",
    ]


SOCICAM_MONITORAMENTO_QUADRO1_HEADERS = get_socicam_monitoramento_quadro1_headers()


def get_socicam_monitoramento_intro_paragraphs(
    n_curr_str: str,
    ctr_num: str,
    data_extenso: str,
    local_val: Any = None,
    is_fiscalizacao: bool = True,
    n_prev_str: str = "1º",
    val_ncs: int = 0,
    processo_sei_prev: str = "",
    oficio_num_prev: str = "",
    oficio_data_prev: str = "",
    carta_num_prev: str = "",
    carta_data_prev: str = "",
    carta_sei_prev: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera os parágrafos estruturados para a Seção 1 (Introdução) do SOCICAM Monitoramento."""
    local_str = str(local_val or "").strip()
    if local_str and local_str.lower() not in ("nan", "none", "=local=", "terminais rodoviários"):
        terminal_nome = normalizar_nome_terminal_rodoviario(local_str)
        trecho_local = f"no {terminal_nome}"
    else:
        trecho_local = "nos Terminais Rodoviários de Passageiros concedidos à SOCICAM"

    qtd_ext = numero_feminino_por_extenso(val_ncs) if val_ncs > 0 else ""
    sei_ok = processo_sei_prev and "xxxx" not in processo_sei_prev.lower()
    oficio_ok = oficio_num_prev and "xxx" not in oficio_num_prev.lower()
    carta_ok = carta_num_prev and "xxxx" not in carta_num_prev.lower()

    trecho_sei = f" (Processo SEI nº {processo_sei_prev})" if sei_ok else ""
    trecho_oficio = (
        f", encaminhado por meio do Ofício ARPE/DTO nº {oficio_num_prev}, de {oficio_data_prev},"
        if oficio_ok
        else ""
    )

    if is_fiscalizacao:
        trecho_qtd = (
            f"registrou {qtd_ext} {'Não Conformidade' if val_ncs == 1 else 'Não Conformidades'}"
            if qtd_ext
            else "registrou as Não Conformidades identificadas"
        )
        p1 = (
            f"O Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num} {trecho_qtd} {trecho_local}"
            f"{trecho_oficio}{trecho_sei}, visando ao acompanhamento contratual junto à SOCICAM e à EPTI."
        )
    else:
        trecho_qtd = (
            f"que {'restou uma Não Conformidade pendente' if val_ncs == 1 else f'restaram {qtd_ext} Não Conformidades pendentes'}"
            if qtd_ext
            else "a permanência de Não Conformidades pendentes"
        )
        p1 = (
            f"Verificou-se no Relatório do {n_prev_str} Monitoramento do Processo de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}"
            f"{trecho_sei} {trecho_qtd} {trecho_local}{trecho_oficio}."
        )

    if carta_ok:
        trecho_data_c = f", de {carta_data_prev}" if (carta_data_prev and "xx/" not in carta_data_prev.lower()) else ""
        trecho_sei_c = f" (Doc. SEI nº {carta_sei_prev})" if (carta_sei_prev and "xxxx" not in carta_sei_prev.lower()) else ""
        p2 = (
            f"Posteriormente, por meio da Carta nº {carta_num_prev}{trecho_data_c}{trecho_sei_c}, "
            "a Concessionária SOCICAM apresentou sua manifestação e o cronograma de adequação das ocorrências apontadas."
        )
    else:
        p2 = (
            "As informações e o cronograma disponibilizados pela Concessionária SOCICAM foram considerados como referência "
            f"para as vistorias técnicas realizadas pela ARPE em {data_extenso} {trecho_local}."
        )

    p3 = (
        f"Nesse contexto, este {n_curr_str} Relatório de Monitoramento consolida a avaliação das vistorias realizadas em {data_extenso} "
        f"{trecho_local} referentes às Não Conformidades pendentes do Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}."
    )
    return [
        [(p1, False, False, None)],
        [(p2, False, False, None)],
        [(p3, False, False, None)],
    ]


def get_socicam_monitoramento_objective_paragraphs(
    n_curr_str: str,
    ctr_num: str,
    local_val: Any = None,
    datas_vistoria: str = "",
    equipe_formatada: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera o parágrafo da Seção 2 (Objetivo) do SOCICAM Monitoramento no padrão unificado."""
    local_str = str(local_val or "").strip()
    if local_str and local_str.lower() not in ("nan", "none", "=local=", "terminais rodoviários"):
        terminal_nome = normalizar_nome_terminal_rodoviario(local_str)
        trecho_local = f"no {terminal_nome}"
    else:
        trecho_local = "nos Terminais Rodoviários de Passageiros concedidos à SOCICAM"

    if equipe_formatada:
        plural = ";" in equipe_formatada or " e " in equipe_formatada
        trecho_eq = (
            f"pelos Especialistas em Regulação {equipe_formatada}"
            if plural
            else f"pelo(a) Especialista em Regulação {equipe_formatada}"
        )
    else:
        trecho_eq = "pela equipe de Especialistas em Regulação da ARPE"

    trecho_data = f", em {datas_vistoria}," if (datas_vistoria and "xx/" not in datas_vistoria.lower()) else ""
    p = (
        f"Este {n_curr_str} Relatório de Monitoramento tem como objetivo apresentar os resultados das vistorias "
        f"realizadas {trecho_eq}{trecho_data} {trecho_local} referentes às Não Conformidades pendentes do "
        f"Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}."
    )
    return [[(p, False, False, None)]]


def get_socicam_monitoramento_conclusions_paragraphs(
    contagens: Dict[str, int],
    n_curr_str: str = "1º",
    ctr_num: str = "04/2025",
    local_val: Any = "Recife",
    recomendacoes_socicam: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera os parágrafos da Seção 4 (Conclusão e Recomendação) do SOCICAM Monitoramento."""
    acomp = int(contagens.get("acompanhamento", 0))
    parciais = int(contagens.get("parciais", 0))
    pendentes = int(contagens.get("pendentes", 0))
    terminal_str = normalizar_nome_terminal_passageiros_municipio(local_val)

    if acomp == 0:
        p1 = (
            f"O monitoramento realizado no {terminal_str} demonstrou que todas as Não Conformidades avaliadas foram "
            "integralmente sanadas, conforme registrado no Quadro 1, não restando pendências para acompanhamento neste processo."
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
            f"O monitoramento realizado no {terminal_str} demonstrou que {verbo_nc} acompanhamento pela ARPE{trecho_det}, "
            "conforme registrado no Quadro 1"
        )
        rec_clean = str(recomendacoes_socicam or "").strip()
        if rec_clean and rec_clean.lower() not in ("nan", "none"):
            rec_sem_ponto = rec_clean.rstrip(".")
            if rec_sem_ponto and rec_sem_ponto[0] in (",", ";", ":", "-"):
                p1 += f"{rec_sem_ponto}."
            else:
                p1 += f". {rec_sem_ponto}."
        else:
            p1 += "."

    p2 = (
        f"Por fim, solicita-se dar conhecimento deste {n_curr_str} Relatório de Monitoramento do Relatório de Fiscalização "
        f"Técnico-Operacional ARPE/CTR {ctr_num} à Empresa Pernambucana de Transporte Coletivo Intermunicipal (EPTI) e à "
        "Concessionária SOCICAM para as devidas providências, em atendimento à Lei nº 13.254, de 2007 e alterações, "
        f"e ao Contrato de Concessão nº {SOCICAM_MONITORAMENTO_CONTRATO_NUMERO}."
    )
    return [
        [(p1, False, False, None)],
        [(p2, False, False, None)],
    ]

# -*- coding: utf-8 -*-
"""
Templates, textos regulatórios e configurações estáticas do Relatório CRA Monitoramento.
Complexo Viário e Logístico de SUAPE – Express Way (Contrato CT Nº 043/2011 e Convênio ARPE/Suape).
"""
from typing import Any, Dict, List, Tuple
from docx.shared import Inches

from core.rules.monitoramento_rules import numero_feminino_por_extenso

CRA_MONITORAMENTO_KEY = "CRA_MONITORAMENTO"
CRA_MONITORAMENTO_DISPLAY_NAME = "CRA (Monitoramento)"
CRA_MONITORAMENTO_DEFAULT_CONTRATO = "CT. nº 043/2011"
CRA_MONITORAMENTO_CONVENIO = "Convênio ARPE/Suape nº 003/2021"

CRA_MONITORAMENTO_CAPA_TITULO = (
    "RELATÓRIO DO 1° MONITORAMENTO DO PROCESSO DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL"
)
CRA_MONITORAMENTO_CAPA_CTR_NUMBER_TEMPLATE = (
    "COORDENADORIA DE TRANSPORTES E RODOVIAS\n"
    "RELATÓRIO DO 1° MONITORAMENTO DO PROCESSO\n"
    "DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL CTR Nº {id_fisc}"
)

CRA_MONITORAMENTO_ABBREVIATIONS: List[Tuple[str, str]] = [
    ("ARPE", "Agência de Regulação de Pernambuco"),
    ("CRA", "Concessionária Rota do Atlântico"),
    ("CTR", "Coordenadoria de Transportes e Rodovias"),
    ("DTO", "Diretoria Técnico-Operacional"),
    ("NC", "Não Conformidade"),
    ("SUAPE", "Poder Concedente e Regulador do Contrato de Concessão CT Nº 043/2011, firmado com a CRA"),
]

CRA_MONITORAMENTO_QUADRO1_COL_WIDTHS = [
    Inches(2.53),
    Inches(1.60),
    Inches(1.56),
    Inches(1.60),
]


def get_cra_monitoramento_quadro1_headers(
    carta_ref: str = "",
    datas_vistoria: str = "",
) -> List[str]:
    """Retorna os cabeçalhos das 4 colunas do Quadro 1 padrão de monitoramento para CRA."""
    c_clean = (carta_ref or "").strip()
    col_manif = (
        f"MANIFESTAÇÃO CRA\n(Carta CRA/REG nº {c_clean})"
        if c_clean and "xxxx" not in c_clean.lower()
        else "MANIFESTAÇÃO CRA"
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


def get_cra_monitoramento_objective_paragraphs() -> List[List[Tuple[str, bool, bool, Any]]]:
    """Retorna parágrafo objetivo fallback."""
    return [
        [(
            "Este Relatório de Monitoramento tem como objetivo apresentar os resultados das vistorias realizadas pela ARPE "
            "no Sistema Viário Express Way referentes às Não Conformidades pendentes.",
            False, False, None,
        )]
    ]


def get_cra_monitoramento_intro_paragraphs(
    ctr_num: str,
    n_curr_str: str,
    data_extenso: str,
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
    """Gera parágrafos da Seção 1. Introdução do CRA Monitoramento conforme novo padrão regulatório."""
    qtd_ext = numero_feminino_por_extenso(val_ncs) if val_ncs > 0 else ""
    sei_ok = processo_sei_prev and "xxxx" not in processo_sei_prev.lower()
    oficio_ok = oficio_num_prev and "xxx" not in oficio_num_prev.lower()
    carta_ok = carta_num_prev and "xxxx" not in carta_num_prev.lower()

    if is_fiscalizacao:
        trecho_qtd = (
            f"registrou {qtd_ext} {'Não Conformidade' if val_ncs == 1 else 'Não Conformidades'}"
            if qtd_ext
            else "registrou as Não Conformidades identificadas"
        )
        trecho_oficio = (
            f", encaminhado à SUAPE e à Concessionária Rota do Atlântico (CRA) por meio do Ofício ARPE/DTO nº {oficio_num_prev}, de {oficio_data_prev}"
            if oficio_ok
            else ", encaminhado à SUAPE e à Concessionária Rota do Atlântico (CRA) para as providências cabíveis"
        )
        trecho_sei = f" (Processo SEI nº {processo_sei_prev})" if sei_ok else ""
        p1 = f"O Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num} {trecho_qtd}{trecho_oficio}{trecho_sei}."
    else:
        p1 = (
            f"O Processo de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num} encontra-se em acompanhamento contínuo "
            f"pela Coordenadoria de Transportes e Rodovias (CTR) junto à SUAPE e à Concessionária Rota do Atlântico (CRA)."
        )
        trecho_sei = f" (Processo SEI nº {processo_sei_prev})" if sei_ok else ""
        trecho_qtd = (
            f"que {'restou uma Não Conformidade pendente' if val_ncs == 1 else f'restaram {qtd_ext} Não Conformidades pendentes'}"
            if qtd_ext
            else "a existência de Não Conformidades pendentes de solução integral"
        )
        p2_mon = f"Verificou-se no Relatório do {n_prev_str} Monitoramento do Processo{trecho_sei} {trecho_qtd}."
        if carta_ok:
            trecho_data_c = f", de {carta_data_prev}" if (carta_data_prev and "xx/" not in carta_data_prev.lower()) else ""
            trecho_sei_c = f" (Doc. SEI nº {carta_sei_prev})" if (carta_sei_prev and "xxxx" not in carta_sei_prev.lower()) else ""
            p2_mon += (
                f" Posteriormente, na Carta CRA/REG nº {carta_num_prev}{trecho_data_c}{trecho_sei_c}, "
                "a CRA apresentou sua manifestação acerca das ações e cronogramas de intervenção no pavimento e infraestrutura viária."
            )
        p3 = (
            f"Nesse contexto, a equipe técnica da ARPE realizou novas vistorias em {data_extenso} no Sistema Viário Express Way "
            f"para aferir em campo a evolução das Não Conformidades pendentes do Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}."
        )
        return [
            [(p1, False, False, None)],
            [(p2_mon, False, False, None)],
            [(p3, False, False, None)],
        ]

    if carta_ok:
        trecho_data_c = f", de {carta_data_prev}" if (carta_data_prev and "xx/" not in carta_data_prev.lower()) else ""
        trecho_sei_c = f" (Doc. SEI nº {carta_sei_prev})" if (carta_sei_prev and "xxxx" not in carta_sei_prev.lower()) else ""
        p2 = (
            f"Em resposta, por meio da Carta CRA/REG nº {carta_num_prev}{trecho_data_c}{trecho_sei_c}, "
            "a Concessionária Rota do Atlântico (CRA) apresentou seu posicionamento e o cronograma físico das intervenções previstas para os trechos apontados."
        )
    else:
        p2 = (
            "A Concessionária Rota do Atlântico (CRA) apresentou suas informações e o cronograma das intervenções "
            "previstas para o tratamento das Não Conformidades apontadas nos trechos concedidos."
        )

    p3 = (
        f"Nesse contexto, este {n_curr_str} Relatório de Monitoramento consolida a avaliação das vistorias realizadas em {data_extenso} "
        f"no Sistema Viário Express Way referentes às Não Conformidades pendentes do Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}."
    )
    return [
        [(p1, False, False, None)],
        [(p2, False, False, None)],
        [(p3, False, False, None)],
    ]


def get_cra_monitoramento_objective_section_paragraphs(
    ctr_num: str,
    n_curr_str: str,
    datas_vistoria: str,
    equipe_formatada: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera o parágrafo da Seção 2. Objetivo no padrão regulatório unificado."""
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
        f"realizadas {trecho_eq}, em {datas_vistoria}, no Sistema Viário Express Way referentes às Não Conformidades "
        f"pendentes do Relatório de Fiscalização Técnico-Operacional ARPE/CTR {ctr_num}."
    )
    return [[(p, False, False, None)]]


def get_cra_monitoramento_conclusions_paragraphs(
    n_curr_str: str,
    ctr_num: str,
    contagens: Dict[str, int],
    recomendacoes_extras: str = "",
) -> List[List[Tuple[str, bool, bool, Any]]]:
    """Gera os parágrafos da Seção 4. Conclusão e Recomendação do CRA Monitoramento."""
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
            "Recomenda-se que a Concessionária mantenha atualizado o cronograma de intervenções e conservação dos trechos com defeitos remanescentes."
        )

    rec_clean = (recomendacoes_extras or "").strip()
    if rec_clean and rec_clean.lower() not in ("nan", "none"):
        p1 += f" {rec_clean.rstrip('.')}."

    p2 = (
        f"Por fim, solicita-se dar conhecimento deste {n_curr_str} Relatório de Monitoramento do Relatório de Fiscalização "
        f"Técnico-Operacional ARPE/CTR {ctr_num} à Diretoria de Desenvolvimento e Gestão Portuária de SUAPE para as devidas "
        f"providências, em atendimento ao {CRA_MONITORAMENTO_CONVENIO}."
    )
    return [
        [(p1, False, False, None)],
        [(p2, False, False, None)],
    ]

# -*- coding: utf-8 -*-
"""
Especialização do Relatório para o CRC Monitoramento (Rota dos Coqueiros - Paiva).
Contrato de Concessão Patrocinada CGPE nº 001/2006 (PE-024 / Ponte sobre o Rio Jaboatão).
Utiliza o esqueleto estrutural unificado de Monitoramento em BaseMonitoramentoMixin.
"""
from typing import Any, Dict, List, Optional, Tuple

from reports.base import BaseMonitoramentoMixin
from reports.crc import CrcReport
from core.interfaces.report_contracts import IReportContract
from core.rules.monitoramento_rules import calcular_contagens_situacao_monitoramento
from services.previous_report.previous_report_audit_service import extrair_linhas_quadro1_anterior
from reports.templates.crc_monitoramento_templates import (
    CRC_MONITORAMENTO_KEY,
    CRC_MONITORAMENTO_DISPLAY_NAME,
    CRC_MONITORAMENTO_DEFAULT_CONTRATO,
    CRC_MONITORAMENTO_ABBREVIATIONS,
    CRC_MONITORAMENTO_QUADRO1_COL_WIDTHS,
    CRC_MONITORAMENTO_QUADRO1_NOTA,
    get_crc_monitoramento_quadro1_headers,
    get_crc_monitoramento_intro_paragraphs,
    get_crc_monitoramento_objective_paragraphs,
    get_crc_monitoramento_conclusions_paragraphs,
)


class CrcMonitoramentoReport(BaseMonitoramentoMixin, CrcReport, IReportContract):
    """Relatório Técnico-Operacional de Monitoramento da Concessionária Rota dos Coqueiros (CRC)."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.N_prev = 0
        self.N_curr = 1
        self.ctr_num = "XX/XXXX"
        self.processo_sei_prev = "xxxxxxxx-xxx"
        self.data_vistoria_prev = "XX/XX/XXXX"
        self.oficio_num_prev = "xxx/xxxx"
        self.oficio_data_prev = "xx/xx/xxxx"
        self.carta_num_prev = "xxxx/xxxx"
        self.carta_data_prev = "xx/xx/xxxx"
        self.carta_sei_prev = "xxxxxxxx-xxx"
        self.N_ncs_pendentes_prev = 0
        self.documento_anterior = None

    @property
    def key(self) -> str:
        return CRC_MONITORAMENTO_KEY

    @property
    def display_name(self) -> str:
        return CRC_MONITORAMENTO_DISPLAY_NAME

    @property
    def default_contrato(self) -> str:
        return CRC_MONITORAMENTO_DEFAULT_CONTRATO

    @property
    def default_ctr_fallback(self) -> str:
        return "05/2025"

    @property
    def default_local_apendice(self) -> str:
        return "Rota dos Coqueiros"

    @property
    def quadro1_nota_rodape(self) -> str:
        return CRC_MONITORAMENTO_QUADRO1_NOTA

    @property
    def sumario_before_abreviaturas(self) -> bool:
        return False

    @property
    def signatures_before_apendices(self) -> bool:
        return True

    def get_abbreviations(self) -> List[Tuple[str, str]]:
        return list(CRC_MONITORAMENTO_ABBREVIATIONS)

    def get_capa_contrato_linhas(self, row: Any) -> List[str]:
        return [
            "CONTRATO DE CONCESSÃO PATROCINADA – CGPE Nº 001/2006",
            "EXPLORAÇÃO DA PONTE DE ACESSO E SISTEMA VIÁRIO",
            "DO DESTINO DE TURISMO E LAZER PRAIA DO PAIVA",
        ]

    def get_sumario_linhas(self, row: Any, nc_df: Any = None) -> List[str]:
        return self.get_sumario_linhas_monitoramento(row, nc_df=nc_df)

    def get_quadro1_headers_monitoramento(self, datas_vistoria: str, carta_ref: str) -> List[str]:
        return get_crc_monitoramento_quadro1_headers(datas_vistoria=datas_vistoria, carta_ref=carta_ref)

    def get_quadro1_col_widths_monitoramento(self) -> List[Any]:
        return list(CRC_MONITORAMENTO_QUADRO1_COL_WIDTHS)

    def get_resultados_distribuicao_complemento(self, row: Any, ncs_reais: Any) -> str:
        return " no Sistema Viário da Praia do Paiva (Rodovia PE-024)"

    def _obter_paragrafos_intro_monitoramento(
        self,
        row: Any,
        ctr_num: str,
        n_curr_str: str,
        n_prev_str: str,
        is_fiscalizacao: bool,
        data_extenso: str,
        val_ncs: int,
    ) -> List[Any]:
        return get_crc_monitoramento_intro_paragraphs(
            is_fiscalizacao=is_fiscalizacao,
            ctr_num=ctr_num,
            data_vist_prev=getattr(self, "data_vistoria_prev", "XX/XX/XXXX"),
            val_ncs=val_ncs,
            processo_sei_prev=getattr(self, "processo_sei_prev", "xxxxxxxx-xxx"),
            oficio_num_prev=getattr(self, "oficio_num_prev", "xxx/xxxx"),
            oficio_data_prev=getattr(self, "oficio_data_prev", "xx/xx/xxxx"),
            carta_num_prev=getattr(self, "carta_num_prev", "xxxx/xxxx"),
            carta_data_prev=getattr(self, "carta_data_prev", "xx/xx/xxxx"),
            carta_sei_prev=getattr(self, "carta_sei_prev", "xxxxxxxx-xxx"),
            n_prev_str=n_prev_str,
        )

    def _obter_paragrafos_objetivo_monitoramento(
        self,
        row: Any,
        ctr_num: str,
        n_curr_str: str,
        datas_vistoria: str,
        equipe_formatada: str,
    ) -> List[Any]:
        return get_crc_monitoramento_objective_paragraphs(
            n_curr_str=n_curr_str,
            ctr_num=ctr_num,
            datas_vistoria=datas_vistoria,
            equipe_formatada=equipe_formatada,
        )

    @property
    def quadros_section_title(self) -> str:
        return ""

    def render_quadros(self, doc: Any, row: Any, nc_df: Any, criar_tabela_quadros_fn: Any) -> None:
        self.render_quadros_monitoramento(doc, row, nc_df)

    @property
    def finalizacao_sections_config(self) -> Dict[str, str]:
        return {"4": "conclusoes_monitoramento"}

    def get_conclusions_paragraphs(self, total_ncs: int, local_val: Any) -> List[Any]:
        return []

    def get_conclusions_monitoramento_paragraphs(
        self,
        total_ncs: int,
        data_extenso: str,
        row: Any = None,
        nc_df: Any = None,
    ) -> List[Any]:
        n_curr_str = f"{self.N_curr}º" if self.N_curr else "1º"
        ctr_num = self.ctr_num if self.ctr_num != "XX/XXXX" else self.default_ctr_fallback
        ncs_reais = self._filtrar_ncs_monitoramento(row, nc_df)
        if not ncs_reais.empty:
            contagens = calcular_contagens_situacao_monitoramento(ncs_reais.to_dict("records"))
        else:
            itens_prev = extrair_linhas_quadro1_anterior(getattr(self, "documento_anterior", None))
            qtd_fb = len(itens_prev) if itens_prev else max(0, int(total_ncs or 0))
            contagens = {
                "total": qtd_fb,
                "sanadas": 0,
                "parciais": 0,
                "pendentes": qtd_fb,
                "acompanhamento": qtd_fb,
            }
        rec_extra = ""
        if row is not None and hasattr(row, "get"):
            rec_extra = str(row.get("Recomendação Geral", "") or "").strip()
        return get_crc_monitoramento_conclusions_paragraphs(
            contagens=contagens,
            n_curr_str=n_curr_str,
            ctr_num=ctr_num,
            recomendacoes_extras=rec_extra,
        )

    def render_apendices(
        self,
        doc: Any,
        row: Any,
        ncs_reais: Any,
        pas_reais: Any,
        fotos_dir: Any,
        data_fisc: Any,
        ano: Any,
        criar_grade_fotos_fn: Any,
    ) -> None:
        self.render_apendices_monitoramento(
            doc, row, ncs_reais, fotos_dir, data_fisc, criar_grade_fotos_fn
        )

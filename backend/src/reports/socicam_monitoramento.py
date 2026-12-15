# -*- coding: utf-8 -*-
"""
Especialização do Relatório para o SOCICAM Monitoramento (Terminais Rodoviários).
Contrato de Concessão de Serviço Público Nº 1.041.080/08 (TIP, Caruaru, Garanhuns, Petrolina).
Utiliza o esqueleto estrutural unificado de Monitoramento em BaseMonitoramentoMixin.
"""
import re
from typing import Any, Dict, List, Optional, Tuple
import pandas as pd

from reports.base import BaseMonitoramentoMixin
from reports.socicam import SocicamReport
from core.interfaces.report_contracts import IReportContract
from core.rules.monitoramento_rules import calcular_contagens_situacao_monitoramento
from core.rules.socicam_rules import normalizar_nome_terminal_rodoviario
from services.previous_report.previous_report_audit_service import extrair_linhas_quadro1_anterior
from reports.templates.socicam_monitoramento_templates import (
    SOCICAM_MONITORAMENTO_KEY,
    SOCICAM_MONITORAMENTO_DISPLAY_NAME,
    SOCICAM_MONITORAMENTO_DEFAULT_CONTRATO,
    SOCICAM_MONITORAMENTO_ABBREVIATIONS,
    SOCICAM_MONITORAMENTO_QUADRO1_COL_WIDTHS,
    get_socicam_monitoramento_quadro1_headers,
    get_socicam_monitoramento_intro_paragraphs,
    get_socicam_monitoramento_objective_paragraphs,
    get_socicam_monitoramento_conclusions_paragraphs,
)


class SocicamMonitoramentoReport(BaseMonitoramentoMixin, SocicamReport, IReportContract):
    """Relatório Técnico-Operacional de Monitoramento da Concessionária SOCICAM."""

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
        return SOCICAM_MONITORAMENTO_KEY

    @property
    def display_name(self) -> str:
        return SOCICAM_MONITORAMENTO_DISPLAY_NAME

    @property
    def default_contrato(self) -> str:
        return SOCICAM_MONITORAMENTO_DEFAULT_CONTRATO

    @property
    def default_ctr_fallback(self) -> str:
        return "04/2025"

    @property
    def default_local_apendice(self) -> str:
        return "Terminais Rodoviários"

    @property
    def capa_titulo(self) -> str:
        return "RELATÓRIO DE MONITORAMENTO TÉCNICO-OPERACIONAL"

    @property
    def capa_ctr_number_template(self) -> str:
        n_curr_str = f"{self.N_curr}º" if self.N_curr else "1º"
        return (
            "COORDENADORIA DE TRANSPORTES E RODOVIAS\n"
            f"RELATÓRIO DO {n_curr_str} MONITORAMENTO DO PROCESSO\n"
            "DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL CTR Nº {id_fisc}"
        )

    @property
    def sumario_before_abreviaturas(self) -> bool:
        return False

    @property
    def signatures_before_apendices(self) -> bool:
        return True

    def get_abbreviations(self, row: Any = None) -> List[Tuple[str, str]]:
        from core.rules.socicam_rules import obter_abreviatura_terminal

        base_abbr = [item for item in SOCICAM_MONITORAMENTO_ABBREVIATIONS if item[0] != "TIP"]
        local_val = "TIP"
        if row is not None:
            raw_local = None
            if hasattr(row, "get"):
                raw_local = row.get("Local") or row.get("Terminal")
            elif isinstance(row, dict) or hasattr(row, "__getitem__"):
                try:
                    raw_local = row["Local"]
                except (KeyError, IndexError):
                    try:
                        raw_local = row["Terminal"]
                    except (KeyError, IndexError):
                        pass
            if raw_local is not None and not (isinstance(raw_local, float) and pd.isna(raw_local)) and str(raw_local).strip():
                local_val = str(raw_local).strip()
        terminal_abbr = obter_abreviatura_terminal(local_val)
        base_abbr.append(terminal_abbr)
        return sorted(base_abbr, key=lambda x: x[0])

    def get_capa_contrato_linhas(self, row: Any) -> List[str]:
        return [
            "CONTRATO DE CONCESSÃO DE SERVIÇO PÚBLICO Nº 1.041.080/08",
            "TERMINAIS RODOVIÁRIOS CONCEDIDOS À SOCICAM - ADMINISTRAÇÃO, PROJETOS E REPRESENTAÇÕES LTDA",
        ]

    def get_sumario_linhas(self, row: Any, nc_df: Any = None) -> List[str]:
        return self.get_sumario_linhas_monitoramento(row, nc_df=nc_df)

    def _filtrar_ncs_monitoramento(self, row: Any, nc_df: Any) -> Any:
        df = super()._filtrar_ncs_monitoramento(row, nc_df)
        return self._sanitizar_ncs_socicam(df, row)

    def get_quadro1_headers_monitoramento(self, datas_vistoria: str, carta_ref: str) -> List[str]:
        return get_socicam_monitoramento_quadro1_headers(datas_vistoria=datas_vistoria, carta_ref=carta_ref)

    def get_quadro1_col_widths_monitoramento(self) -> List[Any]:
        return list(SOCICAM_MONITORAMENTO_QUADRO1_COL_WIDTHS)

    def get_resultados_distribuicao_complemento(self, row: Any, ncs_reais: Any) -> str:
        local_val = ""
        if row is not None:
            local_val = str(row.get("Local", "") if hasattr(row, "get") else (row["Local"] if "Local" in row else "")).strip()
        if local_val and local_val.lower() not in ("nan", "none", "=local=", "terminais rodoviários"):
            return f" no {normalizar_nome_terminal_rodoviario(local_val)}"
        return " nos Terminais Rodoviários concedidos à SOCICAM"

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
        local_val = row.get("Local", "") if hasattr(row, "get") else row["Local"]
        return get_socicam_monitoramento_intro_paragraphs(
            n_curr_str=n_curr_str,
            ctr_num=ctr_num,
            data_extenso=data_extenso,
            local_val=local_val,
            is_fiscalizacao=is_fiscalizacao,
            n_prev_str=n_prev_str,
            val_ncs=val_ncs,
            processo_sei_prev=getattr(self, "processo_sei_prev", ""),
            oficio_num_prev=getattr(self, "oficio_num_prev", ""),
            oficio_data_prev=getattr(self, "oficio_data_prev", ""),
            carta_num_prev=getattr(self, "carta_num_prev", ""),
            carta_data_prev=getattr(self, "carta_data_prev", ""),
            carta_sei_prev=getattr(self, "carta_sei_prev", ""),
        )

    def _obter_paragrafos_objetivo_monitoramento(
        self,
        row: Any,
        ctr_num: str,
        n_curr_str: str,
        datas_vistoria: str,
        equipe_formatada: str,
    ) -> List[Any]:
        local_val = row.get("Local", "") if hasattr(row, "get") else row["Local"]
        return get_socicam_monitoramento_objective_paragraphs(
            n_curr_str=n_curr_str,
            ctr_num=ctr_num,
            local_val=local_val,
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

    def get_conclusions_monitoramento_paragraphs(
        self,
        total_ncs: int,
        data_extenso: str,
        row: Any = None,
        nc_df: Any = None,
    ) -> List[Any]:
        n_curr_str = f"{self.N_curr}º" if self.N_curr else "1º"
        ctr_num = self.ctr_num if self.ctr_num != "XX/XXXX" else self.default_ctr_fallback

        local_val = "Recife"
        recomendacoes = ""
        if row is not None:
            if hasattr(row, "get"):
                local_val = str(row.get("Local", "") or "Recife").strip()
                recomendacoes = str(
                    row.get("Recomendações à SOCICAM", "")
                    or row.get("Recomendação Geral", "")
                    or ""
                ).strip()
            elif isinstance(row, dict) or hasattr(row, "__getitem__"):
                try:
                    local_val = str(row["Local"] or "Recife").strip()
                except Exception:
                    local_val = "Recife"
                try:
                    recomendacoes = str(row["Recomendações à SOCICAM"] or "").strip()
                except Exception:
                    recomendacoes = ""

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

        return get_socicam_monitoramento_conclusions_paragraphs(
            contagens=contagens,
            n_curr_str=n_curr_str,
            ctr_num=ctr_num,
            local_val=local_val,
            recomendacoes_socicam=recomendacoes,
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

    def _sanitizar_ncs_socicam(self, ncs_df: Any, row: Any) -> Any:
        """Corrige identificações corrompidas (ex: 'GARANHUNS') e descrições de cabeçalho de apêndice."""
        if ncs_df is None or ncs_df.empty:
            return ncs_df

        df = ncs_df.copy()

        def _eh_ident_valida(val: str) -> bool:
            s = re.sub(r"\s+", " ", str(val or "")).strip()
            if not s or s.lower() in ("nan", "none"):
                return False
            up = s.upper()
            if up.startswith(("GARANHUNS", "CARUARU", "PETROLINA", "ARCOVERDE", "RECIFE", "TERMINAL", "FOTO")):
                return False
            return bool(re.search(r"\d", s))

        prefixo = "SOCICAM_2026_"
        for val in df.get("Identificação", []):
            s = str(val or "").strip()
            if _eh_ident_valida(s):
                m = re.match(r"^(.*?)(\d+)$", s)
                if m:
                    prefixo = m.group(1)
                    break
        else:
            local_txt = str(row.get("Local", "") if hasattr(row, "get") else "").upper()
            sigla = "GAR" if "GARANHUNS" in local_txt else ("CAR" if "CARUARU" in local_txt else ("PET" if "PETROLINA" in local_txt else "TIP"))
            prefixo = f"{sigla}_2026_"

        usados = {
            str(v or "").strip().upper()
            for v in df.get("Identificação", [])
            if _eh_ident_valida(str(v or ""))
        }

        prox_num = 1
        novos_idents: List[str] = []
        novas_ncs: List[str] = []

        for _, r in df.iterrows():
            ident = re.sub(r"\s+", " ", str(r.get("Identificação", "") or "")).strip()
            if not _eh_ident_valida(ident):
                while f"{prefixo}{prox_num:02d}".upper() in usados:
                    prox_num += 1
                ident = f"{prefixo}{prox_num:02d}"
                usados.add(ident.upper())
                prox_num += 1
            novos_idents.append(ident)

            nc_txt = re.sub(r"\s+", " ", str(r.get("Não Conformidade", "") or "")).strip()
            if nc_txt.upper().startswith(("REGISTROS FOTOGRÁFICOS", "REGISTROS FOTOGRAFICOS", "MEMORIAL FOTOGRÁFICO", "MEMORIAL FOTOGRAFICO")):
                obs = re.sub(r"\s+", " ", str(r.get("Observações", "") or "")).strip()
                leg_ant = re.sub(r"\s+", " ", str(r.get("Legenda Anterior", "") or "")).strip()
                leg_ant = re.sub(r"^foto\s*\d+\s*[–\-:]\s*", "", leg_ant, flags=re.IGNORECASE).strip()
                nc_txt = leg_ant or obs or ident
            novas_ncs.append(nc_txt)

        df["Identificação"] = novos_idents
        df["Não Conformidade"] = novas_ncs
        return df

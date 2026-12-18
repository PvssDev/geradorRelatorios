from abc import ABC, abstractmethod

PROCESSO_SEI_PLACEHOLDER = "XXXXXXXXXXXX"

class BaseReport(ABC):
    @property
    @abstractmethod
    def key(self) -> str:
        """Chave única do relatório (ex: 'CRA', 'CRC', 'SOCICAM')."""
        pass

    @property
    @abstractmethod
    def display_name(self) -> str:
        """Nome de exibição do relatório."""
        pass

    @property
    @abstractmethod
    def default_contrato(self) -> str:
        """Número do contrato padrão do relatório."""
        pass
    
    # Capa / Header
    @property
    @abstractmethod
    def capa_orgao_concedente(self) -> str:
        pass

    @property
    @abstractmethod
    def capa_secretaria(self) -> str:
        pass

    @property
    @abstractmethod
    def capa_titulo(self) -> str:
        pass

    @property
    @abstractmethod
    def capa_ctr_number_template(self) -> str:
        """Template do número do CTR na capa (ex: 'PROCESSO ADMINISTRATIVO CTR Nº {mes_ano}')."""
        pass

    @property
    @abstractmethod
    def capa_prestador_label(self) -> str:
        pass

    @property
    @abstractmethod
    def capa_contrato_label(self) -> str:
        pass

    @property
    @abstractmethod
    def capa_regulador_label(self) -> str:
        pass

    @abstractmethod
    def get_capa_titulos(self, row, ano) -> list:
        """Retorna os títulos da capa."""
        pass

    @property
    @abstractmethod
    def sumario_before_abreviaturas(self) -> bool:
        """Define se o sumário vem antes da lista de abreviaturas na paginação."""
        pass

    @property
    def signatures_before_apendices(self) -> bool:
        """Define se as assinaturas devem ser inseridas antes dos apêndices."""
        return False

    # Abreviaturas
    @abstractmethod
    def get_abbreviations(self) -> list:
        """Retorna uma lista de tuplas (sigla, definicao) para a seção de abreviaturas."""
        pass

    # Sumário
    @abstractmethod
    def get_sumario_linhas(self, row) -> list:
        """Retorna a lista de linhas formatadas com tabulações para o sumário."""
        pass

    # Introdução (Seção 1)
    @abstractmethod
    def get_intro_paragraphs(self, row, ano, data_extenso) -> list:
        """
        Retorna os parágrafos de introdução.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        color_rgb é uma tupla (R, G, B) ou None.
        """
        pass

    # Objetivo (Seção 2)
    @abstractmethod
    def get_objective_paragraphs(self, row) -> list:
        """
        Retorna os parágrafos de objetivo.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    # Informações Gerais (Seção 3 / Tabela 1)
    @abstractmethod
    def get_general_info_rows(self, row, responsaveis_formatted, periodo_val) -> list:
        """Retorna as linhas (nome_campo, valor, is_header, val_bold) para a tabela de Informações Gerais."""
        pass

    @property
    @abstractmethod
    def general_info_col_widths(self) -> list:
        """Retorna as larguras das duas colunas da tabela de Informações Gerais."""
        pass

    @property
    @abstractmethod
    def general_info_headers_indices(self) -> list:
        """Retorna os índices das linhas de cabeçalho na tabela de Informações Gerais."""
        pass

    # Metodologia (Seção 3 ou 4)
    @abstractmethod
    def get_methodology_paragraphs(self, data_extenso) -> list:
        """
        Retorna os parágrafos de metodologia.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    @abstractmethod
    def get_references_bullets(self) -> list:
        """Retorna as referências de Metodologia como tuplas (texto, recuado, is_bullet)."""
        pass

    @property
    @abstractmethod
    def references_left_indent_pt(self) -> float:
        """Retorna o recuo esquerdo em pontos para os bullets de referências."""
        pass

    @abstractmethod
    def get_post_methodology_paragraphs(self, total_ncs) -> list:
        """
        Retorna os parágrafos que ficam logo após as referências de metodologia.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    @abstractmethod
    def get_levels_data(self) -> dict:
        """
        Retorna os dados de níveis de NC e exemplo para relatórios rodoviários,
        ou None para outros relatórios.
        Retorno esperado: {"niveis": list[str], "ex_str": str, "ex_desc": str} ou None.
        """
        pass

    @abstractmethod
    def get_post_metodologia_extra_paragraphs(self, row, data_extenso, total_achados) -> tuple:
        """
        Retorna uma tupla (titulo_secao_ou_None, lista_de_paragrafos_como_runs) 
        para seções extras logo após a metodologia (como a seção 4 do CRA).
        """
        pass

    # Quadros / Fiscalização (Seção 4 ou 5)
    @abstractmethod
    def render_quadros(self, doc, row, nc_df, criar_tabela_quadros_fn) -> None:
        """Renderiza a seção de Quadros/Fiscalização completa, incluindo títulos e tabelas."""
        pass

    @property
    @abstractmethod
    def quadros_section_title(self) -> str:
        """Título da seção de Fiscalização (ex: '4. FISCALIZAÇÃO')."""
        pass

    @abstractmethod
    def get_quadro_intro_paragraphs(self, row, data_extenso, responsaveis_formatted) -> list:
        """
        Retorna os parágrafos de introdução da seção de Fiscalização.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    @property
    @abstractmethod
    def quadro_title_template(self) -> str:
        """Template do título do Quadro 1."""
        pass

    # Tabela de Não Conformidades (Quadro 1)
    @property
    @abstractmethod
    def nc_table_headers(self) -> list:
        """Lista de cabeçalhos das colunas do Quadro 1."""
        pass

    @property
    @abstractmethod
    def nc_table_col_widths(self) -> list:
        """Lista de larguras das colunas do Quadro 1."""
        pass

    @abstractmethod
    def format_nc_table_total_row(self, table, row_idx, total_ncs, col_widths=None) -> None:
        """Formata a linha de TOTAL do Quadro para este relatório."""
        pass

    # Seções Finais
    @property
    @abstractmethod
    def finalizacao_sections_config(self) -> dict:
        """Configuração das seções finais (número -> tipo)."""
        pass

    @abstractmethod
    def get_determinations_paragraphs(self, total_ncs) -> list:
        """
        Retorna os parágrafos da seção de determinações.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    @abstractmethod
    def get_recommendations_paragraphs(self) -> list:
        """
        Retorna as recomendações listadas.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    @abstractmethod
    def get_conclusions_paragraphs(self, total_ncs, local_val) -> list:
        """
        Retorna os parágrafos da seção de conclusões.
        Cada parágrafo é uma lista de tuplas (texto, bold, italic, color_rgb).
        """
        pass

    @abstractmethod
    def render_apendices(self, doc, row, ncs_reais, pas_reais, fotos_dir, data_fisc, ano, criar_grade_fotos_fn) -> None:
        """Renderiza os apêndices de fotos específicos de cada relatório."""
        pass

    # Assinaturas e Rodapé
    @property
    @abstractmethod
    def analyst_title(self) -> str:
        """Título padrão do analista/especialista para assinaturas da capa."""
        pass

    @abstractmethod
    def get_process_sei_texts(self, row, ano=None) -> list:
        """Retorna a lista de textos do rodapé da capa (Processo/SEI)."""
        pass

    def _replace_raw_text(self, text: str) -> str:
        from core.utils.text_transformer import transformar_para_monitoramento
        return transformar_para_monitoramento(text)

    def _replace_text(self, paragraphs_list) -> list:
        from core.utils.text_transformer import transformar_paragrafos_monitoramento
        return transformar_paragrafos_monitoramento(paragraphs_list)



class BaseMonitoramentoMixin:
    """
    Mixin reutilizável para relatórios de monitoramento.
    Aplica as transformações sistemáticas de termos de fiscalização para monitoramento
    em todas as seções textuais, sumário, quadros e tabelas padrão.
    """

    def get_sumario_linhas(self, row) -> list:
        base_linhas = super().get_sumario_linhas(row)
        return [l.replace("FISCALIZAÇÃO", "MONITORAMENTO") for l in base_linhas]

    @property
    def quadros_section_title(self) -> str:
        return super().quadros_section_title.replace("FISCALIZAÇÃO", "MONITORAMENTO")

    def get_intro_paragraphs(self, row, ano, data_extenso) -> list:
        return self._replace_text(super().get_intro_paragraphs(row, ano, data_extenso))

    def get_objective_paragraphs(self, row) -> list:
        return self._replace_text(super().get_objective_paragraphs(row))

    def get_quadro_intro_paragraphs(self, row, data_extenso, responsaveis_formatted) -> list:
        return self._replace_text(super().get_quadro_intro_paragraphs(row, data_extenso, responsaveis_formatted))

    def get_determinations_paragraphs(self, total_ncs) -> list:
        return self._replace_text(super().get_determinations_paragraphs(total_ncs))

    def get_recommendations_paragraphs(self) -> list:
        return self._replace_text(super().get_recommendations_paragraphs())

    def get_conclusions_paragraphs(self, total_ncs, local_val) -> list:
        return self._replace_text(super().get_conclusions_paragraphs(total_ncs, local_val))

    def get_general_info_rows(self, row, responsaveis_formatted, periodo_val) -> list:
        base_rows = super().get_general_info_rows(row, responsaveis_formatted, periodo_val)
        res = []
        for campo, valor, is_header, val_bold in base_rows:
            new_campo = (campo.replace("fiscalização", "monitoramento")
                              .replace("Fiscalização", "Monitoramento")
                              .replace("FISCALIZADOR", "MONITORADOR")
                              .replace("fiscalizador", "monitorador")
                              .replace("Fiscalizador", "Monitorador"))
            new_valor = (valor.replace("fiscalização", "monitoramento")
                              .replace("Fiscalização", "Monitoramento")
                              .replace("fiscalizações", "monitoramentos")
                              .replace("Fiscalizações", "Monitoramentos")
                              .replace("fiscalizado", "monitorado")
                              .replace("fiscalizados", "monitorados")
                              .replace("Fiscalizados", "Monitorados"))
            res.append((new_campo, new_valor, is_header, val_bold))
        return res

    def get_abbreviations(self) -> list:
        base_abbr = super().get_abbreviations()
        res = []
        for sigla, definicao in base_abbr:
            new_def = (definicao.replace("fiscalização", "monitoramento")
                                .replace("Fiscalização", "Monitoramento")
                                .replace("fiscalizações", "monitoramentos")
                                .replace("Fiscalizações", "Monitoramentos")
                                .replace("fiscalizar", "monitorar")
                                .replace("Fiscalizar", "Monitorar"))
            res.append((sigla, new_def))
        return res

    def get_methodology_paragraphs(self, data_extenso) -> list:
        return self._replace_text(super().get_methodology_paragraphs(data_extenso))

    def get_post_methodology_paragraphs(self, total_ncs) -> list:
        return self._replace_text(super().get_post_methodology_paragraphs(total_ncs))

    def get_references_bullets(self) -> list:
        base_bullets = super().get_references_bullets()
        return [(self._replace_raw_text(text), recuado, is_bullet) for text, recuado, is_bullet in base_bullets]

    def get_levels_data(self) -> dict:
        base_data = super().get_levels_data()
        if not base_data:
            return None
        return {
            "niveis": [n.replace("fiscalizada", "monitorada")
                        .replace("fiscalização", "monitoramento")
                        .replace("Fiscalização", "Monitoramento") for n in base_data["niveis"]],
            "ex_str": base_data["ex_str"],
            "ex_desc": (base_data["ex_desc"].replace("fiscalizada", "monitorada")
                                            .replace("fiscalização", "monitoramento")
                                            .replace("Fiscalização", "Monitoramento")
                                            .replace("fiscalizado", "monitorado")
                                            .replace("fiscalizados", "monitorados")
                                            .replace("Fiscalizados", "Monitorados")
                                            .replace("fiscalizadora", "monitoradora"))
        }

    def _resolver_id_monitoramento(self, row, fallback: str = "") -> str:
        """Extrai o ID do monitoramento informado na linha de cabeçalho, com fallback seguro."""
        raw_id = ""
        if row is not None:
            if hasattr(row, "get"):
                val = row.get("ID da Fiscalização", "")
                raw_id = "" if val is None else str(val).strip()
            elif isinstance(row, dict) or hasattr(row, "__getitem__"):
                try:
                    val = row["ID da Fiscalização"]
                    raw_id = "" if val is None else str(val).strip()
                except (KeyError, IndexError, TypeError):
                    raw_id = ""
        if raw_id and raw_id.lower() not in ("nan", "none"):
            return raw_id
        return fallback

    def _renderizar_bloco_nc_monitoramento(
        self,
        doc,
        ident: str,
        nc_desc: str,
        label_concessionaria: str,
        determinacao: str,
        observacoes: str,
        situacao: str,
        analise_arpe: str,
    ) -> None:
        """Renderiza um bloco padronizado de NC na Seção 3 do Monitoramento sem subitem 3.X por NC."""
        from docx.shared import Pt
        from docx.enum.text import WD_ALIGN_PARAGRAPH

        def _add_p(text: str, bold: bool = False, space_after: int = 6):
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            p.paragraph_format.space_after = Pt(space_after)
            p.paragraph_format.line_spacing = 1.15
            run = p.add_run(text)
            run.font.name = "Aptos"
            run.font.size = Pt(11)
            run.bold = bold
            return p

        def _add_label_text(label: str, text: str):
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            p.paragraph_format.space_after = Pt(4)
            p.paragraph_format.line_spacing = 1.15
            run_l = p.add_run(label)
            run_l.bold = True
            run_l.font.name = "Aptos"
            run_l.font.size = Pt(11)
            run_t = p.add_run(text)
            run_t.font.name = "Aptos"
            run_t.font.size = Pt(11)
            return p

        import re as _re

        def _clean_txt(val: str) -> str:
            return _re.sub(r"\s+", " ", (val or "")).strip()

        ident_val = _clean_txt(ident)
        desc_val = _clean_txt(nc_desc)
        has_valid_ident = bool(ident_val) and not ident_val.lower().startswith("foto")

        if has_valid_ident:
            header_text = ident_val
        elif desc_val:
            header_text = desc_val
        else:
            header_text = "Não Conformidade"

        _add_p(header_text, bold=True)
        det_clean = _clean_txt(determinacao)
        obs_clean = _clean_txt(observacoes)
        _add_label_text(
            label_concessionaria,
            det_clean if det_clean else "A ser preenchido.",
        )
        _add_label_text(
            "Constatação: ",
            obs_clean if obs_clean else "A ser preenchido.",
        )

        sit_val = _clean_txt(situacao)
        analise_val = _clean_txt(analise_arpe)
        if analise_val:
            if sit_val and not analise_val.lower().startswith("não conformidade") and not analise_val.lower().startswith("nao conformidade"):
                texto_analise = f"Não conformidade {sit_val}. {analise_val}"
            else:
                texto_analise = analise_val
        elif sit_val:
            texto_analise = f"Não conformidade {sit_val}."
        else:
            texto_analise = "A ser preenchido."

        _add_label_text("Análise da ARPE: ", texto_analise)
        doc.add_paragraph()

    def get_post_metodologia_extra_paragraphs(self, row, data_extenso, total_achados) -> tuple:
        title, paragraphs = super().get_post_metodologia_extra_paragraphs(row, data_extenso, total_achados)
        new_title = title.replace("FISCALIZAÇÃO", "MONITORAMENTO") if title else None
        return (new_title, self._replace_text(paragraphs))

    # =========================================================================
    # ESQUELETO ESTRUTURAL UNIFICADO DE MONITORAMENTO (CRA / CRC / SOCICAM)
    # =========================================================================

    @property
    def default_ctr_fallback(self) -> str:
        return "01/2026"

    @property
    def quadro1_nota_rodape(self) -> str:
        return ""

    @property
    def default_local_apendice(self) -> str:
        return "Concessão"

    def get_capa_contrato_linhas(self, row) -> list:
        return [f"CONTRATO {self.default_contrato}"]

    def get_process_sei_texts(self, row, ano=None) -> list:
        from utils import extrair_mes_ano_numerico, extrair_ano

        if isinstance(row, (str, int)) and ano is None:
            ano_str = str(row)
            mes_ano = f"01/{ano_str}"
            id_fallback = mes_ano
        else:
            data_val = ""
            if row is not None:
                data_val = row.get("Data", "") if hasattr(row, "get") else (row["Data"] if "Data" in row else "")
            ano = ano or extrair_ano(data_val)
            mes_ano = extrair_mes_ano_numerico(data_val)
            id_fallback = self._resolver_id_monitoramento(row, "") or mes_ano or self.default_ctr_fallback

        n_curr_str = f"{self.N_curr}º" if getattr(self, "N_curr", None) else "1º"
        ctr_val = id_fallback
        sei_raw = str(getattr(self, "processo_sei_prev", "") or "").strip()
        sei_val = (
            sei_raw
            if (sei_raw and "xxxx" not in sei_raw.lower())
            else PROCESSO_SEI_PLACEHOLDER
        )
        return [
            f"RELATÓRIO DO {n_curr_str} MONITORAMENTO DO PROCESSO DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL CTR Nº {ctr_val}",
            f"PROCESSO SEI Nº {sei_val}",
        ]

    def get_quadro1_headers_monitoramento(self, datas_vistoria: str, carta_ref: str) -> list:
        return [
            "NÃO CONFORMIDADE",
            "MANIFESTAÇÃO CONCESSIONÁRIA",
            f"CONSTATAÇÃO ARPE\n({datas_vistoria})" if datas_vistoria else "CONSTATAÇÃO ARPE",
            "AVALIAÇÃO ARPE",
        ]

    def get_quadro1_col_widths_monitoramento(self) -> list:
        from docx.shared import Inches
        return [Inches(2.53), Inches(1.60), Inches(1.56), Inches(1.60)]

    def get_resultados_distribuicao_complemento(self, row, ncs_reais) -> str:
        return ""

    def get_pos_quadro1_complemento(self, contagens: dict) -> str:
        if int(contagens.get("acompanhamento", 0)) > 0:
            return (
                " Nos itens ainda não solucionados integralmente, permanecem registros que "
                "demandam continuidade das intervenções corretivas e acompanhamento técnico."
            )
        return ""

    def _hidratar_metadados_anteriores(self, documento_anterior) -> object:
        from services.previous_report.previous_report_audit_service import extrair_metadados_anterior

        if documento_anterior is not None:
            self.documento_anterior = documento_anterior
        meta = extrair_metadados_anterior(getattr(self, "documento_anterior", None))
        if documento_anterior is not None or getattr(self, "ctr_num", "XX/XXXX") == "XX/XXXX":
            self.N_prev = meta.n_prev
            self.N_curr = meta.n_curr
            self.ctr_num = meta.ctr_num if meta.ctr_num != "XX/XXXX" else (
                self.ctr_num if getattr(self, "ctr_num", "XX/XXXX") != "XX/XXXX" else self.default_ctr_fallback
            )
            self.processo_sei_prev = (
                meta.processo_sei_prev
                if meta.processo_sei_prev not in ("XXXXXXXX", "xxxxxxxx", "xxxxxxxx-xxx", "")
                else getattr(self, "processo_sei_prev", "xxxxxxxx-xxx")
            )
            self.data_vistoria_prev = meta.data_vistoria_prev
            self.oficio_num_prev = meta.oficio_num_prev
            self.oficio_data_prev = meta.oficio_data_prev
            self.carta_num_prev = meta.carta_num_prev
            self.carta_data_prev = meta.carta_data_prev
            self.carta_sei_prev = meta.carta_sei_prev
            self.N_ncs_pendentes_prev = meta.n_ncs_pendentes_prev
        return meta

    def _filtrar_ncs_monitoramento(self, row, nc_df):
        import pandas as pd

        if nc_df is None or nc_df.empty:
            return pd.DataFrame()

        id_fisc = self._resolver_id_monitoramento(row, "")
        current_ncs = nc_df.copy()
        if id_fisc and "ID da Fiscalização" in nc_df.columns:
            mask_id = nc_df["ID da Fiscalização"].astype(str).str.strip() == id_fisc
            filtradas = nc_df[mask_id].copy()
            if not filtradas.empty:
                current_ncs = filtradas

        cols_check = [
            c
            for c in [
                "Não Conformidade",
                "Identificação",
                "Observações",
                "Legenda da Foto",
                "Determinação",
                "Foto",
                "Fotos",
            ]
            if c in current_ncs.columns
        ]
        if cols_check:
            mask_nc = (
                current_ncs[cols_check]
                .fillna("")
                .astype(str)
                .apply(lambda r_c: any(v.strip() != "" for v in r_c), axis=1)
            )
            return current_ncs[mask_nc].copy()
        return current_ncs

    def gerar_capa_monitoramento(self, doc, logo_path: str, row, documento_anterior) -> None:
        """Renderiza a capa padronizada de Monitoramento (CRA, CRC e SOCICAM)."""
        import os
        from docx.shared import Pt, Inches
        from docx.enum.text import WD_ALIGN_PARAGRAPH

        style = doc.styles["Normal"]
        style.font.name = "Aptos"

        section = doc.sections[0]
        section.page_width = Inches(8.27)
        section.page_height = Inches(11.69)
        section.top_margin = Inches(0.5)
        section.bottom_margin = Inches(0.5)
        section.left_margin = Inches(0.5)
        section.right_margin = Inches(0.5)

        meta = self._hidratar_metadados_anteriores(documento_anterior)
        n_curr_str = f"{self.N_curr}º" if getattr(self, "N_curr", None) else "1º"
        ctr_display = (
            self.ctr_num
            if meta.ctr_num != "XX/XXXX"
            else self._resolver_id_monitoramento(row, self.ctr_num)
        )

        def add_cover_p(text: str, bold: bool = True, size_pt: int = 12, space_after: int = 6):
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_after = Pt(space_after)
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            if text:
                run = p.add_run(text)
                run.font.name = "Aptos"
                run.font.size = Pt(size_pt)
                run.bold = bold
            return p

        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        logo_cabecalho_mon = os.path.join(base_dir, "assets", "cabecalho_monitoramento.png")
        if os.path.exists(logo_cabecalho_mon):
            doc.add_picture(logo_cabecalho_mon, width=Inches(2.606))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
            doc.paragraphs[-1].paragraph_format.space_before = Pt(0)
            doc.paragraphs[-1].paragraph_format.space_after = Pt(6)
        else:
            add_cover_p("", bold=False, size_pt=12, space_after=6)
            add_cover_p("", bold=False, size_pt=12, space_after=6)

        add_cover_p("COORDENADORIA DE TRANSPORTES E RODOVIAS", bold=True, size_pt=12, space_after=4)
        add_cover_p(f"RELATÓRIO DO {n_curr_str} MONITORAMENTO DO PROCESSO", bold=True, size_pt=12, space_after=4)
        add_cover_p(f"DE FISCALIZAÇÃO TÉCNICO-OPERACIONAL CTR Nº {ctr_display}", bold=True, size_pt=12, space_after=12)

        capa_mon = os.path.join(base_dir, "assets", "capa_monitoramento.png")
        if not os.path.exists(capa_mon):
            capa_mon = os.path.join(base_dir, "assets", "capa_1.png")
        if not os.path.exists(capa_mon):
            capa_mon = logo_path

        if capa_mon and os.path.exists(capa_mon):
            doc.add_picture(capa_mon, width=Inches(5.90))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
            doc.paragraphs[-1].paragraph_format.space_after = Pt(14)
            doc.paragraphs[-1].paragraph_format.space_before = Pt(12)

        add_cover_p("", bold=False, size_pt=11, space_after=6)
        for linha_ct in self.get_capa_contrato_linhas(row):
            add_cover_p(linha_ct, bold=True, size_pt=11, space_after=4)

        sei_raw = str(getattr(self, "processo_sei_prev", "") or "").strip()
        sei_display = (
            sei_raw
            if (sei_raw and "xxxx" not in sei_raw.lower())
            else PROCESSO_SEI_PLACEHOLDER
        )
        add_cover_p("", bold=False, size_pt=11, space_after=6)
        add_cover_p(f"PROCESSO SEI Nº {sei_display}", bold=True, size_pt=11, space_after=6)

    def get_sumario_linhas_monitoramento(self, row, nc_df=None) -> list:
        from utils import formatar_mes_ano
        from core.rules.monitoramento_rules import formatar_datas_vistoria_monitoramento

        try:
            data_val = row.get("Data", "") if hasattr(row, "get") else row["Data"]
            mes_ano = formatar_mes_ano(data_val).upper().replace(", ", "/")
        except Exception:
            mes_ano = "NOVEMBRO/2026"

        datas_vistoria = formatar_datas_vistoria_monitoramento(row)
        return [
            "1.\tINTRODUÇÃO\t4",
            "2.\tOBJETIVO\t4",
            f"3.\tRESULTADOS DO MONITORAMENTO – {mes_ano}\t5",
            "4.\tCONCLUSÃO E RECOMENDAÇÃO\t7",
            f"\tAPÊNDICE - MEMORIAL FOTOGRÁFICO - VISTORIAS REALIZADAS EM {datas_vistoria}\t8",
        ]

    def gerar_secoes_monitoramento(self, doc, row, nc_df, total_achados: int, documento_anterior=None) -> None:
        """Gera as Seções 1, 2 e o cabeçalho/introdução da Seção 3 no padrão unificado."""
        from docx.shared import Pt
        from docx.enum.text import WD_ALIGN_PARAGRAPH
        from utils import adicionar_titulo_secao, formatar_data_extenso, formatar_mes_ano
        from services.previous_report.previous_report_audit_service import extrair_linhas_quadro1_anterior
        from core.rules.monitoramento_rules import (
            numero_feminino_por_extenso,
            formatar_datas_vistoria_monitoramento,
            formatar_equipe_especialistas,
        )

        if documento_anterior is not None:
            self._hidratar_metadados_anteriores(documento_anterior)

        N_prev = getattr(self, "N_prev", 0)
        N_curr = getattr(self, "N_curr", 1)
        ctr_num = getattr(self, "ctr_num", self.default_ctr_fallback)
        n_prev_str = f"{N_prev}º" if N_prev else "1º"
        n_curr_str = f"{N_curr}º"

        data_raw = row.get("Data", "") if hasattr(row, "get") else row["Data"]
        data_extenso = formatar_data_extenso(data_raw)
        datas_vistoria = formatar_datas_vistoria_monitoramento(row)
        try:
            mes_ano_cap = formatar_mes_ano(data_raw).upper().replace(", ", "/")
        except Exception:
            mes_ano_cap = "NOVEMBRO/2026"

        itens_prev = extrair_linhas_quadro1_anterior(getattr(self, "documento_anterior", None))
        ncs_reais = self._filtrar_ncs_monitoramento(row, nc_df)

        qtd_analisadas = (
            len(ncs_reais)
            if not ncs_reais.empty
            else (getattr(self, "N_ncs_pendentes_prev", 0) or len(itens_prev) or int(total_achados or 0))
        )

        raw_resp = row.get("Pessoal Responsável", "") if hasattr(row, "get") else ""
        equipe_fmt = formatar_equipe_especialistas(raw_resp)

        def add_p(text: str, bold: bool = False):
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            p.paragraph_format.space_after = Pt(6)
            p.paragraph_format.line_spacing = 1.15
            run = p.add_run(text)
            run.font.name = "Aptos"
            run.font.size = Pt(11)
            run.bold = bold
            return p

        # 1. INTRODUÇÃO
        adicionar_titulo_secao(doc, "1. INTRODUÇÃO")
        doc.add_paragraph()
        for p_runs in self._obter_paragrafos_intro_monitoramento(
            row=row,
            ctr_num=ctr_num,
            n_curr_str=n_curr_str,
            n_prev_str=n_prev_str,
            is_fiscalizacao=(N_prev == 0),
            data_extenso=data_extenso,
            val_ncs=getattr(self, "N_ncs_pendentes_prev", 0) or qtd_analisadas,
        ):
            add_p(p_runs[0][0])

        # 2. OBJETIVO
        adicionar_titulo_secao(doc, "2. OBJETIVO")
        doc.add_paragraph()
        for p_runs in self._obter_paragrafos_objetivo_monitoramento(
            row=row,
            ctr_num=ctr_num,
            n_curr_str=n_curr_str,
            datas_vistoria=datas_vistoria,
            equipe_formatada=equipe_fmt,
        ):
            add_p(p_runs[0][0])

        # 3. RESULTADOS DO MONITORAMENTO – MÊS/ANO
        adicionar_titulo_secao(doc, f"3. RESULTADOS DO MONITORAMENTO – {mes_ano_cap}")
        doc.add_paragraph()
        complemento_dist = self.get_resultados_distribuicao_complemento(row, ncs_reais)
        if qtd_analisadas <= 0:
            add_p(
                "Não há não conformidades pendentes registradas para análise neste ciclo de monitoramento."
            )
        elif qtd_analisadas == 1:
            add_p(
                f"Foi analisada uma não conformidade ainda pendente{complemento_dist}. "
                "O Quadro 1, a seguir, reúne o registro e a avaliação correspondente."
            )
        else:
            qtd_ext = numero_feminino_por_extenso(qtd_analisadas)
            add_p(
                f"Foram analisadas as {qtd_ext} não conformidades ainda pendentes{complemento_dist}. "
                "O Quadro 1, a seguir, reúne os principais registros e a avaliação correspondente."
            )

    def render_quadros_monitoramento(self, doc, row, nc_df) -> None:
        """Renderiza o Quadro 1 (4 colunas) + nota opcional + parágrafo síntese quantitativo pós-Quadro 1."""
        from docx.shared import Pt
        from docx.enum.text import WD_ALIGN_PARAGRAPH
        from services.previous_report.previous_report_audit_service import extrair_linhas_quadro1_anterior
        from monitoramento_utils import criar_tabela_quadro1_monitoramento
        from core.rules.monitoramento_rules import (
            calcular_contagens_situacao_monitoramento,
            formatar_sintese_pos_quadro1,
            formatar_datas_vistoria_monitoramento,
        )

        ncs_reais = self._filtrar_ncs_monitoramento(row, nc_df)
        itens_prev = extrair_linhas_quadro1_anterior(getattr(self, "documento_anterior", None))
        ncs_from_prev = [
            {"id_nc": it.id_nc, "info_ou_constatacao": it.info_ou_constatacao}
            for it in itens_prev
        ]

        p_q = doc.add_paragraph()
        p_q.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_q.paragraph_format.space_before = Pt(4)
        p_q.paragraph_format.space_after = Pt(6)
        r_q = p_q.add_run("Quadro 1 – Análise das Não Conformidades Pendentes")
        r_q.bold = True
        r_q.font.name = "Aptos"
        r_q.font.size = Pt(11)

        datas_vistoria = formatar_datas_vistoria_monitoramento(row)
        carta_ref = getattr(self, "carta_num_prev", "")
        headers = self.get_quadro1_headers_monitoramento(datas_vistoria, carta_ref)
        col_widths = self.get_quadro1_col_widths_monitoramento()
        local_val = ""
        if row is not None:
            local_val = str(row.get("Local", "") if hasattr(row, "get") else (row["Local"] if "Local" in row else "")).strip()

        criar_tabela_quadro1_monitoramento(
            doc,
            headers,
            ncs_from_prev,
            ncs_reais,
            col_widths,
            concessao=self.key,
            fallback_local=local_val,
        )

        if self.quadro1_nota_rodape:
            p_nota = doc.add_paragraph()
            p_nota.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            p_nota.paragraph_format.space_before = Pt(4)
            p_nota.paragraph_format.space_after = Pt(6)
            p_nota.paragraph_format.line_spacing = 1.15
            run_nota = p_nota.add_run(self.quadro1_nota_rodape)
            run_nota.font.name = "Aptos"
            run_nota.font.size = Pt(10)
            run_nota.italic = True
        else:
            doc.add_paragraph()

        registros_list = (
            ncs_reais.to_dict("records")
            if not ncs_reais.empty
            else [{"Situação": "Pendente"} for _ in ncs_from_prev]
        )
        contagens = calcular_contagens_situacao_monitoramento(registros_list)
        if contagens["total"] > 0:
            sintese = formatar_sintese_pos_quadro1(contagens)
            comp = self.get_pos_quadro1_complemento(contagens)
            p_pos = doc.add_paragraph()
            p_pos.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            p_pos.paragraph_format.space_before = Pt(4)
            p_pos.paragraph_format.space_after = Pt(6)
            p_pos.paragraph_format.line_spacing = 1.15
            r_pos = p_pos.add_run(f"A análise da ARPE, conforme o Quadro 1, indica {sintese}.{comp}")
            r_pos.font.name = "Aptos"
            r_pos.font.size = Pt(11)

    def render_apendices_monitoramento(
        self,
        doc,
        row,
        ncs_reais,
        fotos_dir,
        data_fisc,
        criar_grade_fotos_fn,
    ) -> None:
        """Renderiza o Apêndice comparativo no padrão unificado mantendo a grade fotográfica."""
        from docx.shared import Pt
        from docx.enum.text import WD_ALIGN_PARAGRAPH
        from utils import adicionar_titulo_secao
        from core.rules.monitoramento_rules import formatar_datas_vistoria_monitoramento

        datas_vistoria = formatar_datas_vistoria_monitoramento(row)
        if datas_vistoria == "XX/XX/XXXX" and data_fisc:
            datas_vistoria = str(data_fisc)

        p_ap = adicionar_titulo_secao(
            doc,
            f"APÊNDICE - MEMORIAL FOTOGRÁFICO - VISTORIAS REALIZADAS EM {datas_vistoria}",
        )
        p_ap.paragraph_format.page_break_before = True

        n_prev = getattr(self, "N_prev", 0)
        n_curr = getattr(self, "N_curr", 1) or 1
        origem_esq = (
            "na fiscalização inicial"
            if not n_prev or n_prev <= 0
            else f"no {n_prev}º monitoramento"
        )
        n_curr_str = f"{n_curr}º"

        p_desc = doc.add_paragraph()
        p_desc.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p_desc.paragraph_format.space_before = Pt(6)
        p_desc.paragraph_format.space_after = Pt(12)
        p_desc.paragraph_format.line_spacing = 1.15
        r_desc = p_desc.add_run(
            f"Apresentam-se, a seguir, os registros fotográficos das não conformidades identificadas durante o monitoramento, "
            f"mediante comparação entre as evidências coletadas {origem_esq} (Foto à esquerda) e no {n_curr_str} monitoramento "
            f"(Foto à direita). As imagens permitem visualizar a evolução das condições observadas, corroborando as constatações "
            "descritas no Quadro 1."
        )
        r_desc.font.name = "Aptos"
        r_desc.font.size = Pt(11)

        local_val = ""
        if row is not None:
            local_val = str(
                row.get("Local", "")
                if hasattr(row, "get")
                else (row["Local"] if "Local" in row else "")
            ).strip()
        if not local_val or local_val in ("=Local=", "nan", "None"):
            local_val = self.default_local_apendice

        ncs_filtradas = self._filtrar_ncs_monitoramento(row, ncs_reais)
        if not ncs_filtradas.empty:
            criar_grade_fotos_fn(doc, ncs_filtradas, local_val, fotos_dir, data_fisc, self.key)
        else:
            p_empty = doc.add_paragraph()
            r_empty = p_empty.add_run("Nenhuma foto de não conformidade anexada.")
            r_empty.font.name = "Aptos"
            r_empty.font.size = Pt(11)



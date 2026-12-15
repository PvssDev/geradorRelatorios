# -*- coding: utf-8 -*-
import os
import re
import tempfile
import unicodedata
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph

def strip_accents(s):
    if not s:
        return ""
    return ''.join(c for c in unicodedata.normalize('NFD', str(s)) if unicodedata.category(c) != 'Mn').upper()

def encontrar_quadro1_table(doc):
    """Localiza a tabela do Quadro 1 em um documento Word (.docx)."""
    if not doc or len(doc.tables) == 0:
        return None
    for t in doc.tables:
        header_text = ' '.join([c.text.upper() for r in t.rows[:min(2, len(t.rows))] for c in r.cells])
        if any(k in header_text for k in ['IDENTIFICAÇÃO', 'ID.NC', 'REGISTRO FOTOGRÁFICO', 'NÃO CONFORMIDADE', 'REFERÊNCIA', 'REFERENCIA']):
            return t
    return doc.tables[0]

def extrair_metadados_anterior(documento_anterior):
    """
    Extrai metadados do documento anterior (.docx):
    N_prev, N_curr, ctr_num, processo_sei_prev, data_vistoria_prev, oficio_num_prev, oficio_data_prev, carta_num_prev, etc.
    """
    meta = {
        "N_prev": "X",
        "N_curr": "X",
        "ctr_num": "XX/XXXX",
        "processo_sei_prev": "xxxxxxxx-xxx",
        "data_vistoria_prev": "XX/XX/XXXX",
        "oficio_num_prev": "xxx/xxxx",
        "oficio_data_prev": "xx/xx/xxxx",
        "carta_num_prev": "xxxx/xxxx",
        "carta_data_prev": "xx/xx/xxxx",
        "carta_sei_prev": "xxxxxxxx-xxx",
        "is_fiscalizacao": False
    }
    if not documento_anterior:
        return meta

    try:
        if hasattr(documento_anterior, "seek"):
            try:
                documento_anterior.seek(0)
            except Exception:
                pass

        filename = getattr(documento_anterior, "name", str(documento_anterior)).lower()
        if "fiscaliza" in filename:
            meta["is_fiscalizacao"] = True
            meta["N_prev"] = 0

        doc = Document(documento_anterior)

        if not meta["is_fiscalizacao"]:
            pattern = re.compile(r'(\d+)(?:\u00ba|\u00b0)?\s*monitoramento', re.IGNORECASE)
            for p in doc.paragraphs:
                m = pattern.search(p.text)
                if m:
                    meta["N_prev"] = int(m.group(1))
                    break

        if not meta["is_fiscalizacao"] and meta["N_prev"] == "X":
            for p in doc.paragraphs[:25]:
                if "FISCALIZACAO" in strip_accents(p.text):
                    meta["is_fiscalizacao"] = True
                    meta["N_prev"] = 0
                    break

        pattern_ctr = re.compile(r'CTR\s*(?:N\u00ba|n\u00ba|N\u00ba)?\s*(\d+/\d+)', re.IGNORECASE)
        for p in doc.paragraphs:
            m = pattern_ctr.search(p.text)
            if m:
                meta["ctr_num"] = m.group(1)
                break

        pattern_sei = re.compile(r'PROCESSO SEI\s*(?:N\u00ba|n\u00ba|N\u00ba)?\s*([\d\./-]+)', re.IGNORECASE)
        for p in doc.paragraphs:
            m = pattern_sei.search(p.text)
            if m:
                meta["processo_sei_prev"] = m.group(1)
                break

        pattern_vist = re.compile(r'(?:realizada|vistorias).*em\s*(\d{2}/\d{2}/\d{4})', re.IGNORECASE)
        for p in doc.paragraphs:
            m = pattern_vist.search(p.text)
            if m:
                meta["data_vistoria_prev"] = m.group(1)
                break

        pattern_oficio = re.compile(r'Of(?:í|i)cio\s+ARPE\s+DTO\s+(?:n|N)(?:º|o)?\s*([\w/.-]+),\s*de\s*(\d{2}/\d{2}/\d{4})', re.IGNORECASE)
        for p in doc.paragraphs:
            m = pattern_oficio.search(p.text)
            if m:
                meta["oficio_num_prev"] = m.group(1)
                meta["oficio_data_prev"] = m.group(2)
                break

        pattern_carta = re.compile(r'Carta\s+(?:CRC/REG|SAP/PER/ARPE|CRA/REG)\s+(?:n|N)(?:º|o)?\s*([\w/.-]+),\s*de\s*(\d{2}/\d{2}/\d{4})\s*\(\s*Doc\.\s*SEI\s*(?:n|N)(?:º|o)?\s*([\w/.-]+)\)', re.IGNORECASE)
        for p in doc.paragraphs:
            m = pattern_carta.search(p.text)
            if m:
                meta["carta_num_prev"] = m.group(1)
                meta["carta_data_prev"] = m.group(2)
                meta["carta_sei_prev"] = m.group(3)
                break
    except Exception as e:
        print(f"Erro ao extrair metadados do documento anterior: {e}")

    if isinstance(meta["N_prev"], int):
        meta["N_curr"] = meta["N_prev"] + 1

    return meta

_QUADRO_HEADER_TOKENS = (
    'REFERÊNCIA', 'REFERENCIA', 'IDENTIFICAÇÃO', 'IDENTIFICACAO',
    'CODIFICAÇÃO', 'CODIFICACAO', 'ID.NC', 'ID NC', 'ID_NC',
    'TOTAL', 'QUADRO', 'NÃO CONFORMIDADE', 'NAO CONFORMIDADE',
    'PONTO DE ATENÇÃO', 'PONTO DE ATENCAO', 'EVIDÊNCIA', 'EVIDENCIA',
    'PISTA SENTIDO', 'PISTA ÚNICA', 'PISTA UNICA',
)


def _extrair_linhas_tabela_quadro(table):
    """Extrai as linhas válidas (id_nc, info_ou_constatacao) de uma tabela de quadro."""
    itens = []
    if not table or len(table.rows) < 2:
        return itens

    col_id = 0
    col_desc = 1
    if len(table.columns) >= 2:
        for r_idx in range(min(2, len(table.rows))):
            for c_idx, cell in enumerate(table.rows[r_idx].cells):
                txt = cell.text.strip().upper()
                if any(k in txt for k in ('CODIFICAÇÃO', 'CODIFICACAO', 'REFERÊNCIA', 'REFERENCIA', 'IDENTIFICAÇÃO', 'IDENTIFICACAO', 'ID.NC', 'ID NC', 'ID_NC', 'ITEM')):
                    col_id = c_idx
                elif any(k in txt for k in ('CONSTATAÇÃO', 'CONSTATACAO', 'DESCRIÇÃO', 'DESCRICAO', 'INFORMAÇÃO', 'INFORMACAO', 'NÃO CONFORMIDADE', 'NAO CONFORMIDADE')):
                    if c_idx != col_id:
                        col_desc = c_idx

    for row_item in table.rows[1:]:
        cells = row_item.cells
        if len(cells) <= max(col_id, col_desc):
            continue
        txt0 = cells[col_id].text.strip()
        txt1 = cells[col_desc].text.strip()
        txt0_upper = txt0.upper()
        if not txt0 or any(h in txt0_upper for h in _QUADRO_HEADER_TOKENS):
            continue
        if txt0 == txt1:
            continue
        itens.append({
            "id_nc": txt0,
            "info_ou_constatacao": txt1
        })
    return itens


def extrair_linhas_quadro1_anterior(documento_anterior):
    """
    Extrai as NCs e descrições do Quadro 1 do documento anterior.
    Retorna uma lista de dicionários [{"id_nc": ..., "info_ou_constatacao": ...}].
    """
    ncs = []
    if not documento_anterior:
        return ncs
    try:
        if hasattr(documento_anterior, "seek"):
            try:
                documento_anterior.seek(0)
            except Exception:
                pass
        doc = Document(documento_anterior)
        quadro1 = encontrar_quadro1_table(doc)
        if quadro1:
            ncs = _extrair_linhas_tabela_quadro(quadro1)
    except Exception as e:
        print(f"Erro ao extrair linhas do Quadro 1 anterior: {e}")
    return ncs


def contar_registros_quadros_anterior(documento_anterior):
    """
    Conta o total de registros (NCs + PAs) em todos os quadros de achados do documento anterior,
    ignorando linhas de cabeçalho (como 'CODIFICAÇÃO') e rodapé ('TOTAL').
    """
    if not documento_anterior:
        return 0
    total = 0
    try:
        if hasattr(documento_anterior, "seek"):
            try:
                documento_anterior.seek(0)
            except Exception:
                pass
        doc = Document(documento_anterior)
        for t in doc.tables:
            if len(t.rows) < 2 or len(t.columns) < 2:
                continue
            header_text = ' '.join(
                c.text.strip().upper()
                for r in t.rows[:min(2, len(t.rows))]
                for c in r.cells
            )
            if 'SIGLA' in header_text and 'DEFINIÇÃO' in header_text:
                continue
            if any(k in header_text for k in (
                'CODIFICAÇÃO', 'CODIFICACAO', 'IDENTIFICAÇÃO', 'IDENTIFICACAO',
                'ID.NC', 'REFERÊNCIA', 'REFERENCIA', 'NÃO CONFORMIDADE', 'PONTO DE ATENÇÃO',
            )):
                total += len(_extrair_linhas_tabela_quadro(t))
    except Exception as e:
        print(f"Erro ao contar registros dos quadros: {e}")
    return total

def criar_tabela_quadro1_monitoramento(
    doc,
    headers,
    ncs_from_prev,
    ncs_reais,
    col_widths=None,
    concessao: str = "",
    fallback_local: str = "",
):
    """
    Cria a tabela comparativa do Quadro 1 para relatórios de monitoramento.
    Suporta o padrão unificado de 4 colunas (NÃO CONFORMIDADE | MANIFESTAÇÃO | CONSTATAÇÃO ARPE | AVALIAÇÃO ARPE)
    com faixas separadoras mescladas por sentido/terminal, mantendo retrocompatibilidade caso 3 cabeçalhos sejam passados.
    """
    import re
    import pandas as pd
    from docx.shared import Pt, Inches
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
    from sections.quadros.quadros import set_cell_shading, set_cell_margins, set_table_borders
    from core.rules.monitoramento_rules import (
        normalizar_situacao_monitoramento,
        normalizar_faixa_grupo_quadro1,
    )

    ncs_prev_clean = [
        item for item in (ncs_from_prev or [])
        if isinstance(item, dict) and item.get("type") != "section" and item.get("id_nc")
    ]

    num_cols = len(headers) if headers else 4

    # Monta linhas normalizadas combinando ncs_reais e fallback de ncs_prev_clean
    rows_data = []
    if ncs_reais is not None and not ncs_reais.empty:
        for row_idx, (_, nc_row) in enumerate(ncs_reais.reset_index(drop=True).iterrows()):
            def _s(col_name: str) -> str:
                val = nc_row.get(col_name, "")
                if val is None or (isinstance(val, float) and pd.isna(val)):
                    return ""
                txt = re.sub(r"\s+", " ", str(val)).strip()
                return "" if txt.lower() in ("nan", "none") else txt

            ident = _s("Identificação")
            prev_match = None
            if ident and not ident.lower().startswith("foto"):
                for p_it in ncs_prev_clean:
                    pid = str(p_it.get("id_nc", "")).strip()
                    if pid and (ident.lower() == pid.lower() or ident.lower() in pid.lower()):
                        prev_match = p_it
                        break
            if not prev_match and row_idx < len(ncs_prev_clean):
                prev_match = ncs_prev_clean[row_idx]
                if not ident or ident.lower().startswith("foto"):
                    raw_pid = str(prev_match.get("id_nc", "")).strip()
                    ident = raw_pid.splitlines()[0].strip() if raw_pid else ""

            nc_desc = _s("Não Conformidade")
            if not nc_desc and prev_match:
                raw_pid = str(prev_match.get("id_nc", "")).strip()
                if "\n" in raw_pid:
                    nc_desc = " ".join(l.strip() for l in raw_pid.splitlines()[1:] if l.strip())
                else:
                    nc_desc = str(prev_match.get("info_ou_constatacao", "")).strip()

            manifestacao = _s("Determinação")
            constatacao = _s("Observações") or _s("Legenda da Foto")
            if not constatacao and prev_match:
                constatacao = str(prev_match.get("info_ou_constatacao", "")).strip()

            situacao_canon = normalizar_situacao_monitoramento(_s("Situação") or "Pendente")
            analise = _s("Análise ARPE")
            pista_ou_term = _s("Terminal") if "SOCICAM" in str(concessao).upper() else _s("Pista")

            rows_data.append({
                "ident": ident,
                "nc_desc": nc_desc,
                "manifestacao": manifestacao,
                "constatacao": constatacao,
                "situacao": situacao_canon,
                "analise": analise,
                "grupo": normalizar_faixa_grupo_quadro1(concessao, pista_ou_term, fallback_local) if concessao else None,
            })
    elif ncs_prev_clean:
        for p_it in ncs_prev_clean:
            raw_pid = str(p_it.get("id_nc", "")).strip()
            lines_pid = [l.strip() for l in raw_pid.splitlines() if l.strip()]
            ident = lines_pid[0] if lines_pid else raw_pid
            nc_desc = " ".join(lines_pid[1:]) if len(lines_pid) > 1 else ""
            rows_data.append({
                "ident": ident,
                "nc_desc": nc_desc,
                "manifestacao": "",
                "constatacao": str(p_it.get("info_ou_constatacao", "")).strip(),
                "situacao": "Pendente",
                "analise": "",
                "grupo": None,
            })

    if not rows_data:
        p_empty = doc.add_paragraph()
        p_empty.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p_empty.add_run("Nenhuma Não Conformidade registrada.")
        run.font.name = "Aptos"
        run.font.size = Pt(10)
        return None

    # Constrói sequência de linhas (intercalando faixas de grupo quando houver mudança)
    render_sequence = []
    ultimo_grupo = None
    grupos_distintos = [r["grupo"] for r in rows_data if r.get("grupo")]
    usar_faixas = num_cols == 4 and len(grupos_distintos) > 0 and (
        "SOCICAM" not in str(concessao).upper() or len(set(grupos_distintos)) > 1
    )

    for r_item in rows_data:
        grp = r_item.get("grupo")
        if usar_faixas and grp and grp != ultimo_grupo:
            render_sequence.append({"type": "group", "label": grp})
            ultimo_grupo = grp
        render_sequence.append({"type": "data", "data": r_item})

    table = doc.add_table(rows=1 + len(render_sequence), cols=num_cols)
    table.style = "Table Grid"
    set_table_borders(table)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.allow_autofit = False

    if not col_widths:
        if num_cols == 4:
            col_widths = [Inches(2.53), Inches(1.60), Inches(1.56), Inches(1.60)]
        else:
            col_widths = [Inches(2.50), Inches(3.80), Inches(1.27)]

    for r in table.rows:
        for c_idx, width in enumerate(col_widths):
            if c_idx < len(r.cells):
                r.cells[c_idx].width = width

    # Cabeçalho
    for c_idx, text in enumerate(headers):
        cell = table.cell(0, c_idx)
        set_cell_shading(cell, "BEBEBE")
        set_cell_margins(cell, top=100, bottom=100, left=120, right=120)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.05
        run = p.add_run(text)
        run.font.name = "Aptos"
        run.font.size = Pt(10.5)
        run.bold = True

    total_width = sum((w for w in col_widths), Inches(0))

    for idx, entry in enumerate(render_sequence, 1):
        if entry["type"] == "group":
            c_first = table.cell(idx, 0)
            c_last = table.cell(idx, num_cols - 1)
            merged = c_first.merge(c_last)
            merged.width = total_width
            set_cell_shading(merged, "E5E5E5")
            set_cell_margins(merged, top=80, bottom=80, left=120, right=120)
            merged.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            pg = merged.paragraphs[0]
            pg.alignment = WD_ALIGN_PARAGRAPH.CENTER
            pg.paragraph_format.space_before = Pt(0)
            pg.paragraph_format.space_after = Pt(0)
            rg = pg.add_run(entry["label"])
            rg.font.name = "Aptos"
            rg.font.size = Pt(10.5)
            rg.bold = True
            continue

        d = entry["data"]
        ident = d["ident"]
        nc_desc = d["nc_desc"]
        manifestacao = d["manifestacao"]
        constatacao = d["constatacao"]
        situacao_upper = d["situacao"].upper()
        analise = d["analise"]

        if num_cols == 3:
            c0, c1, c2 = table.cell(idx, 0), table.cell(idx, 1), table.cell(idx, 2)
            for c in (c0, c1, c2):
                set_cell_margins(c, top=100, bottom=100, left=120, right=120)
                c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            p0 = c0.paragraphs[0]
            p0.alignment = WD_ALIGN_PARAGRAPH.LEFT
            r0 = p0.add_run(f"{ident} - {nc_desc}" if (ident and nc_desc and nc_desc != ident) else (ident or nc_desc))
            r0.font.name = "Aptos"
            r0.font.size = Pt(10)

            p1 = c1.paragraphs[0]
            p1.alignment = WD_ALIGN_PARAGRAPH.LEFT
            r1 = p1.add_run(constatacao or manifestacao or "—")
            r1.font.name = "Aptos"
            r1.font.size = Pt(10)

            p2 = c2.paragraphs[0]
            p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r2 = p2.add_run(situacao_upper)
            r2.font.name = "Aptos"
            r2.font.size = Pt(10)
            r2.bold = True
            continue

        # Modo Padrão Unificado de 4 Colunas
        c0, c1, c2, c3 = (
            table.cell(idx, 0),
            table.cell(idx, 1),
            table.cell(idx, 2),
            table.cell(idx, 3),
        )
        for c in (c0, c1, c2, c3):
            set_cell_margins(c, top=100, bottom=100, left=120, right=120)
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER

        # Coluna 0: NÃO CONFORMIDADE (ID em negrito + descrição abaixo)
        p0 = c0.paragraphs[0]
        p0.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p0.paragraph_format.space_before = Pt(0)
        p0.paragraph_format.space_after = Pt(2 if (ident and nc_desc and nc_desc != ident) else 0)
        p0.paragraph_format.line_spacing = 1.12
        if ident:
            r0_id = p0.add_run(ident)
            r0_id.font.name = "Aptos"
            r0_id.font.size = Pt(10.5)
            r0_id.bold = True
        if nc_desc and nc_desc != ident:
            p0_desc = c0.add_paragraph() if ident else p0
            p0_desc.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p0_desc.paragraph_format.space_before = Pt(0)
            p0_desc.paragraph_format.space_after = Pt(0)
            p0_desc.paragraph_format.line_spacing = 1.12
            r0_d = p0_desc.add_run(nc_desc)
            r0_d.font.name = "Aptos"
            r0_d.font.size = Pt(10.5)

        # Coluna 1: MANIFESTAÇÃO DA CONCESSIONÁRIA
        p1 = c1.paragraphs[0]
        p1.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p1.paragraph_format.space_before = Pt(0)
        p1.paragraph_format.space_after = Pt(0)
        p1.paragraph_format.line_spacing = 1.12
        r1 = p1.add_run(manifestacao or "—")
        r1.font.name = "Aptos"
        r1.font.size = Pt(10.5)

        # Coluna 2: CONSTATAÇÃO ARPE
        p2 = c2.paragraphs[0]
        p2.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(0)
        p2.paragraph_format.line_spacing = 1.12
        r2 = p2.add_run(constatacao or "—")
        r2.font.name = "Aptos"
        r2.font.size = Pt(10.5)

        # Coluna 3: AVALIAÇÃO ARPE (SITUAÇÃO. em negrito + complemento opcional)
        p3 = c3.paragraphs[0]
        p3.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p3.paragraph_format.space_before = Pt(0)
        p3.paragraph_format.space_after = Pt(2 if analise else 0)
        p3.paragraph_format.line_spacing = 1.12
        r3_sit = p3.add_run(f"{situacao_upper}.")
        r3_sit.font.name = "Aptos"
        r3_sit.font.size = Pt(10.5)
        r3_sit.bold = True

        analise_clean = re.sub(
            r"^(?:n[ãa]o\s+conformidade\s+)?(?:parcialmente\s+sanada|sanada|pendente)[\s\.:;-]*",
            "",
            analise,
            flags=re.IGNORECASE,
        ).strip()
        if analise_clean:
            p3_an = c3.add_paragraph()
            p3_an.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p3_an.paragraph_format.space_before = Pt(0)
            p3_an.paragraph_format.space_after = Pt(0)
            p3_an.paragraph_format.line_spacing = 1.12
            r3_an = p3_an.add_run(analise_clean)
            r3_an.font.name = "Aptos"
            r3_an.font.size = Pt(10.5)

    return table

def extrair_ncs_e_fotos_anterior(documento_anterior, output_dir=None):
    """
    Lê o documento do monitoramento ou fiscalização anterior (.docx),
    extrai as NCs e suas respectivas fotos da tabela do apêndice.
    
    Retorna uma lista de dicionários com as fotos extraídas.
    """
    result = []
    if not documento_anterior:
        return result

    try:
        # Garante o reposicionamento do ponteiro do arquivo (BytesIO)
        if hasattr(documento_anterior, "seek"):
            try:
                documento_anterior.seek(0)
            except Exception:
                pass

        doc = Document(documento_anterior)
        body = doc.element.body
        is_monitoring_doc = any(
            "MONITORAMENTO" in strip_accents(p.text)
            for p in doc.paragraphs[:20]
            if p.text.strip()
        )

        # Regex para IDs de NC (evitando capturar palavras como 'FOTO')
        nc_pattern = r'\b((?:CRC|CRA|SOCICAM|CAR|GAR|TIP|NC|PET|PETRO)(?:[\s_\.-]*[A-Z0-9\+\-/]+)+)\b'

        # 1. Localizar dinamicamente o Quadro 1 no documento
        quadro1 = None
        for t in doc.tables:
            header_text = ' '.join([c.text.upper() for r in t.rows[:min(2, len(t.rows))] for c in r.cells])
            if 'IDENTIFICAÇÃO' in header_text or 'ID.NC' in header_text or 'REGISTRO FOTOGRÁFICO' in header_text or 'NÃO CONFORMIDADE' in header_text:
                quadro1 = t
                break

        status_ncs = {}
        nc_details = {}
        foto_to_id_map = {}

        if quadro1:
            col_id = 0
            col_desc = 1
            col_foto = 2
            col_det = -1
            
            for r_idx in range(min(2, len(quadro1.rows))):
                for c_idx, cell in enumerate(quadro1.rows[r_idx].cells):
                    txt = cell.text.strip().upper()
                    if 'IDENTIFICAÇÃO' in txt or 'ID.NC' in txt:
                        col_id = c_idx
                    elif 'DESCRIÇÃO' in txt or 'CONSTATAÇÃO' in txt:
                        col_desc = c_idx
                    elif 'REGISTRO FOTOGRÁFICO' in txt:
                        col_foto = c_idx
                    elif 'DETERMINAÇÃO' in txt or 'SITUAÇÃO' in txt:
                        col_det = c_idx

            for r_idx, row in enumerate(quadro1.rows):
                cells = [c.text.strip() for c in row.cells]
                if not cells or len(cells) <= max(col_id, col_desc):
                    continue
                
                txt_id = cells[col_id]
                if not txt_id or any(h in txt_id.upper() for h in ['IDENTIFICAÇÃO', 'ID.NC', 'NÃO CONFORMIDADE', 'TOTAL']):
                    continue
                
                txt_desc = cells[col_desc]
                txt_foto = cells[col_foto] if col_foto < len(cells) else ""
                txt_det = cells[col_det] if col_det != -1 and col_det < len(cells) else "Pendente"
                
                status_ncs[txt_id] = txt_det
                nc_details[txt_id] = {
                    "constatacao": txt_desc,
                    "foto_ref": txt_foto
                }
                
                if txt_foto:
                    foto_to_id_map[txt_foto.upper().strip()] = txt_id
                    m = re.search(r'FOTO\s*0*(\d+)', txt_foto.upper())
                    if m:
                        num = int(m.group(1))
                        foto_to_id_map[f"FOTO {num}"] = txt_id
                        foto_to_id_map[f"FOTO {num:02d}"] = txt_id

        # 2. Varrer o corpo do documento para encontrar as fotos do apêndice
        if output_dir:
            extracted_dir = output_dir
        else:
            temp_dir = tempfile.gettempdir()
            extracted_dir = os.path.join(temp_dir, "arpe_extracted_photos")
        os.makedirs(extracted_dir, exist_ok=True)

        current_trecho = "PE-024"
        current_pista = "SUL"
        current_nc_id = None
        current_nc_desc = ""
        
        in_appendix = False
        photo_count_per_nc = {}
        photo_counter_global = 0

        # Loop pelos elementos do corpo
        for child in body:
            tag = child.tag.split('}')[-1]
            if tag == 'p':
                p_text = Paragraph(child, doc).text.strip()
                if not p_text:
                    continue
                
                norm_p = strip_accents(p_text)
                
                # Detecta início do Apêndice com insensibilidade a acentos
                if any(kw in norm_p for kw in ["APENDICE", "MEMORIAL", "FOTOGRAFICO", "REGISTRO FOTOGRAFICO", "EVIDENCIAS FOTOGRAFICAS", "FOTOGRAFIAS", "ANEXO FOTOGRAFICO"]):
                    in_appendix = True
                
                if in_appendix:
                    # Detecta pista ou trecho
                    if "PISTA" in norm_p or "SENTIDO" in norm_p:
                        pista_m = re.search(r'PISTA\s*(?:SENTIDO)?\s*([A-Za-z\s]+)', p_text, re.IGNORECASE)
                        if pista_m:
                            current_pista = pista_m.group(1).strip().upper()
                        trecho_m = re.search(r'(RODOVIA(?:\s+ESTADUAL)?\s*[A-Za-z0-9\s-]+)', p_text, re.IGNORECASE)
                        if trecho_m:
                            current_trecho = trecho_m.group(1).strip()
                    
                    # Detecta ID de NC ou Mapeamento por Foto XX
                    m_foto = re.search(r'(FOTO\s*\d+)', p_text, re.IGNORECASE)
                    if m_foto and m_foto.group(1).upper() in foto_to_id_map:
                        current_nc_id = foto_to_id_map[m_foto.group(1).upper()]
                    else:
                        m_nc = re.search(nc_pattern, p_text, re.IGNORECASE)
                        if m_nc and not m_nc.group(1).upper().startswith("FOTO"):
                            current_nc_id = m_nc.group(1).upper()
                            parts = p_text.split('–', 2) if '–' in p_text else p_text.split('-', 2)
                            if len(parts) >= 2:
                                current_nc_desc = parts[-1].strip()
                            else:
                                current_nc_desc = p_text

            elif tag == 'tbl':
                t = Table(child, doc)
                
                # Detecta início do Apêndice caso esteja na tabela banner
                if not in_appendix:
                    for r in t.rows:
                        for cell in r.cells:
                            c_txt = strip_accents(cell.text)
                            if any(kw in c_txt for kw in ["APENDICE", "MEMORIAL", "FOTOGRAFICO"]):
                                in_appendix = True
                                break
                        if in_appendix:
                            break
                
                if in_appendix:
                    # Seleciona pares (célula_imagem, célula_legenda) usando row.cells com checagem
                    # de limites para evitar IndexError em tabelas com células mescladas/irregulares.
                    try:
                        image_legend_pairs = []
                        rows = list(t.rows)
                        num_rows = len(rows)

                        if num_rows == 2 and len(rows[0].cells) == 2 and len(rows[1].cells) == 2:
                            r0_cells = rows[0].cells
                            r1_cells = rows[1].cells
                            embeds_left = r0_cells[0]._element.xpath('.//@r:embed')
                            embeds_right = r0_cells[1]._element.xpath('.//@r:embed')
                            if is_monitoring_doc and embeds_right:
                                image_legend_pairs.append((r0_cells[1], r1_cells[1]))
                            else:
                                if embeds_left:
                                    image_legend_pairs.append((r0_cells[0], r1_cells[0]))
                                if embeds_right:
                                    image_legend_pairs.append((r0_cells[1], r1_cells[1]))
                        else:
                            for r_idx, row in enumerate(rows):
                                row_cells = row.cells
                                next_cells = rows[r_idx + 1].cells if r_idx + 1 < num_rows else None
                                for c_idx, cell_candidate in enumerate(row_cells):
                                    if cell_candidate._element.xpath('.//@r:embed'):
                                        leg_candidate = (
                                            next_cells[c_idx]
                                            if next_cells is not None and c_idx < len(next_cells)
                                            else cell_candidate
                                        )
                                        image_legend_pairs.append((cell_candidate, leg_candidate))
                    except Exception:
                        image_legend_pairs = []

                    for cell_img, cell_leg in image_legend_pairs:
                        legend_text = cell_leg.text.strip() if cell_leg else ""
                        m_foto_cell = re.search(r'(FOTO\s*\d+)', legend_text, re.IGNORECASE)
                        if m_foto_cell and m_foto_cell.group(1).upper() in foto_to_id_map:
                            active_id = foto_to_id_map[m_foto_cell.group(1).upper()]
                        elif current_nc_id:
                            active_id = current_nc_id
                        else:
                            photo_counter_global += 1
                            active_id = f"NC_{photo_counter_global:02d}"

                        status = status_ncs.get(active_id, "Pendente")
                        if status.strip().lower() == "sanada":
                            continue

                        embeds = cell_img._element.xpath('.//@r:embed')
                        for rId in embeds:
                            if rId in doc.part.related_parts:
                                img_part = doc.part.related_parts[rId]
                                img_bytes = img_part.image.blob

                                ext = ".jpg"
                                if "png" in img_part.content_type:
                                    ext = ".png"

                                idx = photo_count_per_nc.get(active_id, 0) + 1
                                photo_count_per_nc[active_id] = idx

                                safe_id = re.sub(r'[/\\:*?"<>|]', '_', active_id)
                                photo_name = f"{safe_id}_{idx}{ext}"
                                photo_path = os.path.join(extracted_dir, photo_name)

                                with open(photo_path, "wb") as f:
                                    f.write(img_bytes)

                                existing_ids = {item["id_nc"].strip().lower() for item in result}
                                unique_id = active_id
                                if unique_id.strip().lower() in existing_ids:
                                    n = 1
                                    while f"{active_id}({n})".strip().lower() in existing_ids:
                                        n += 1
                                    unique_id = f"{active_id}({n})"

                                result.append({
                                    "id_nc": unique_id,
                                    "constatacao": nc_details.get(active_id, {}).get("constatacao", current_nc_desc),
                                    "pista": current_pista,
                                    "trecho": current_trecho,
                                    "old_photo_path": photo_path,
                                    "old_legend": legend_text
                                })
                                break
                                    
    except Exception as e:
        print(f"Erro ao extrair NCs e fotos do documento anterior: {e}")
        
    return result

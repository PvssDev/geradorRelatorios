from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import pandas as pd

MAP_SIGLAS = {
    "FI": "Fissuras",
    "TTC": "Trincas isoladas transversais curtas",
    "TTL": "Trincas isoladas transversais longas",
    "TLC": "Trincas isoladas longitudinais curtas",
    "TLL": "Trincas isoladas longitudinais longas",
    "J": "Trincas interligadas",
    "JE": "Trincas interligadas com erosão acentuada nas bordas das trincas",
    "TRR": "Trincas isoladas no revestimento",
    "TB": "Trincas interligadas",
    "TBE": "Trincas interligadas com erosão acentuada nas bordas das trincas",
    "ALP": "Afundamento local plástico",
    "ATP": "Afundamento da trilha plástico",
    "ALC": "Afundamento local de consolidação",
    "ATC": "Afundamento da trilha de consolidação",
    "O": "Ondulação, caracterizada por ondulações transversais",
    "E": "Escorregamento do revestimento betuminoso",
    "EX": "Exsudação do ligante betuminoso no revestimento",
    "D": "Desgaste acentuado na superfície do revestimento",
    "P": "buracos decorrentes da desagregação do revestimento",
    "R": "Remendo"
}

def expandir_siglas(siglas_str):
    if not siglas_str or pd.isna(siglas_str):
        return ""
    parts = [p.strip() for p in str(siglas_str).split(",") if p.strip()]
    
    # Load custom NCs and merge into local map
    local_map = MAP_SIGLAS.copy()
    try:
        import os
        import json
        quadros_dir = os.path.dirname(os.path.abspath(__file__))
        custom_ncs_path = os.path.abspath(os.path.join(quadros_dir, "..", "..", "database", "custom_ncs.json"))
        if os.path.exists(custom_ncs_path):
            with open(custom_ncs_path, "r", encoding="utf-8") as f:
                custom_list = json.load(f)
                for item in custom_list:
                    sigla = item.get("sigla", "")
                    desc = item.get("descricao", "")
                    if sigla:
                        local_map[sigla] = desc
    except Exception as e:
        print(f"Error loading custom NCs in expandir_siglas: {e}")
        
    expanded = []
    for p in parts:
        if p in local_map:
            expanded.append(f"{local_map[p]} ({p})")
        else:
            expanded.append(p)
    return ", ".join(expanded)

def set_cell_shading(cell, color_hex):
    tcPr = cell._tc.get_or_add_tcPr()
    for shd in tcPr.findall(qn('w:shd')):
        tcPr.remove(shd)
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), color_hex)
    tcPr.append(shd)

def set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
    tcPr = cell._tc.get_or_add_tcPr()
    for tcMar in tcPr.findall(qn('w:tcMar')):
        tcPr.remove(tcMar)
    tcMar = OxmlElement('w:tcMar')
    for m, val in [('w:top', top), ('w:bottom', bottom), ('w:left', left), ('w:right', right)]:
        node = OxmlElement(m)
        node.set(qn('w:w'), str(val))
        node.set(qn('w:type'), 'dxa')
        tcMar.append(node)
    tcPr.append(tcMar)

def set_table_borders(table):
    """Aplica bordas pretas e mais grossas (2.5 pt = sz 20) na tabela para maior legibilidade."""
    tblPr = table._tbl.tblPr
    tblBorders = tblPr.find(qn('w:tblBorders'))
    if tblBorders is not None:
        tblPr.remove(tblBorders)
        
    tblBorders = OxmlElement('w:tblBorders')
    
    # sz='20' significa 2.5 pt (cada unidade é 1/8 pt).
    borders = {
        'top': {'val': 'single', 'sz': '20', 'space': '0', 'color': '000000'},
        'left': {'val': 'single', 'sz': '20', 'space': '0', 'color': '000000'},
        'bottom': {'val': 'single', 'sz': '20', 'space': '0', 'color': '000000'},
        'right': {'val': 'single', 'sz': '20', 'space': '0', 'color': '000000'},
        'insideH': {'val': 'single', 'sz': '20', 'space': '0', 'color': '000000'},
        'insideV': {'val': 'single', 'sz': '20', 'space': '0', 'color': '000000'}
    }
    
    for border_name, border_attrs in borders.items():
        border = OxmlElement(f'w:{border_name}')
        for attr, val in border_attrs.items():
            border.set(qn(f'w:{attr}'), val)
        tblBorders.append(border)
        
    tblPr.append(tblBorders)

def _limpar_valor_campo(val):
    if val is None or pd.isna(val):
        return ""
    s = str(val).strip()
    return "" if s.lower() in ["nan", "none", "null"] else s

def _formatar_num_foto(n):
    if n is None or pd.isna(n):
        return ""
    try:
        n_float = float(n)
        n_int = int(n_float)
        if n_float == n_int:
            return f"{n_int:02d}"
        return str(n).strip()
    except (ValueError, TypeError):
        s = str(n).strip()
        return "" if s.lower() in ["nan", "none", "null"] else s

def agrupar_registros(df, report_config=None):
    """
    Agrupa registros que possuem as mesmas características de infração,
    combinando seus números de fotos na mesma linha.
    """
    if df.empty:
        return []
        
    is_cra = False
    if isinstance(report_config, str):
        is_cra = (report_config.upper() == "CRA")
    elif report_config is not None:
        is_cra = (getattr(report_config, "key", "").upper() == "CRA")

    records = df.to_dict('records')
    
    if is_cra:
        from core.rules.cra_rules import combinar_faixas_relacionadas_cra

        # 1. Agrupar fotos e combinar faixas por grupo_relacao
        grupo_fotos = {}
        grupo_faixa_sigla = {}
        for rec in records:
            grp = _limpar_valor_campo(rec.get("grupo_relacao", ""))
            if not grp:
                grp = f"{_limpar_valor_campo(rec.get('Direção (faixa)', ''))}_{_limpar_valor_campo(rec.get('Fundamento da infração', ''))}_{_limpar_valor_campo(rec.get('Determinação', ''))}"
            num_foto = rec.get("Nº")
            faixa_item = _limpar_valor_campo(rec.get("Direção (faixa)", ""))
            if grp not in grupo_fotos:
                grupo_fotos[grp] = []
                grupo_faixa_sigla[grp] = ""
            if num_foto not in grupo_fotos[grp]:
                grupo_fotos[grp].append(num_foto)
            if faixa_item:
                grupo_faixa_sigla[grp] = combinar_faixas_relacionadas_cra(grupo_faixa_sigla[grp], faixa_item)
        
        # 2. Formatar string de fotos de cada grupo
        grupo_fotos_str = {}
        for grp, raw_nums in grupo_fotos.items():
            valid_nums = [n for n in raw_nums if n is not None and not pd.isna(n) and str(n).strip().lower() not in ["", "nan", "none", "null"]]
            try:
                sorted_nums = sorted(valid_nums, key=lambda x: (float(x) if str(x).replace('.', '', 1).isdigit() else 999999, str(x)))
            except Exception:
                sorted_nums = valid_nums
            nums_formatted = [_formatar_num_foto(n) for n in sorted_nums if _formatar_num_foto(n)]
            if not nums_formatted:
                s = ""
            elif len(nums_formatted) == 1:
                s = f"Foto {nums_formatted[0]}"
            elif len(nums_formatted) == 2:
                s = f"Fotos {nums_formatted[0]} e {nums_formatted[1]}"
            else:
                s = f"Fotos {', '.join(nums_formatted[:-1])} e {nums_formatted[-1]}"
            grupo_fotos_str[grp] = s

        faixa_extenso_map = {
            "FE": "Esquerda",
            "FD": "Direita",
            "FED": "Esquerda e Direita",
        }

        # 3. Preparar registros da tabela para o CRA: registros com mesma Codificação e mesma NC são desduplicados; codificações diferentes permanecem em linhas separadas
        grouped = []
        for rec in records:
            found = False
            rec_cod = _limpar_valor_campo(rec.get("Codificação", "")) or _limpar_valor_campo(rec.get("Identificação", ""))
            rec_nc = _limpar_valor_campo(rec.get("Não Conformidade", "")) or _limpar_valor_campo(rec.get("Não conformidade", ""))
            rec_pa = _limpar_valor_campo(rec.get("Ponto de Atenção", ""))
            rec_grp = _limpar_valor_campo(rec.get("grupo_relacao", ""))

            for g_rec in grouped:
                g_cod = _limpar_valor_campo(g_rec.get("Codificação", "")) or _limpar_valor_campo(g_rec.get("Identificação", ""))
                g_nc = _limpar_valor_campo(g_rec.get("Não Conformidade", "")) or _limpar_valor_campo(g_rec.get("Não conformidade", ""))
                g_pa = _limpar_valor_campo(g_rec.get("Ponto de Atenção", ""))
                g_grp = _limpar_valor_campo(g_rec.get("grupo_relacao", ""))

                if (rec_grp == g_grp) and (rec_nc == g_nc) and (rec_pa == g_pa) and (rec_cod == g_cod):
                    found = True
                    break
            if not found:
                new_g = rec.copy()
                if rec_cod:
                    if not new_g.get("Codificação"):
                        new_g["Codificação"] = rec_cod
                    if not new_g.get("Identificação"):
                        new_g["Identificação"] = rec_cod
                grp = _limpar_valor_campo(rec.get("grupo_relacao", ""))
                if not grp:
                    grp = f"{_limpar_valor_campo(rec.get('Direção (faixa)', ''))}_{_limpar_valor_campo(rec.get('Fundamento da infração', ''))}_{_limpar_valor_campo(rec.get('Determinação', ''))}"
                fotos_str = grupo_fotos_str.get(grp, "")
                sigla_f_grp = grupo_faixa_sigla.get(grp, "")
                faixa = faixa_extenso_map.get(sigla_f_grp) or _limpar_valor_campo(rec.get("Direção (faixa)", ""))
                new_g["Direção (faixa)"] = faixa
                new_g["localizacao_formatada"] = f"{faixa}/\n{fotos_str}" if (faixa and fotos_str) else (faixa or fotos_str)
                new_g["_resolved_grupo"] = grp
                grouped.append(new_g)

        # Garante que registros do mesmo grupo fiquem contíguos na tabela para mesclagem vertical
        grupos_ordenados = []
        grupos_map = {}
        for r in grouped:
            g_id = r.get("_resolved_grupo", "")
            if g_id not in grupos_map:
                grupos_map[g_id] = []
                grupos_ordenados.append(g_id)
            grupos_map[g_id].append(r)

        grouped_contiguo = []
        for g_id in grupos_ordenados:
            grouped_contiguo.extend(grupos_map[g_id])
        return grouped_contiguo

    grouped = []
    
    is_socicam = (
        (isinstance(report_config, str) and report_config.upper() == "SOCICAM")
        or (getattr(report_config, "key", "").upper() == "SOCICAM")
    )

    chaves = [
        "Não Conformidade", "Não conformidade", "Ponto de Atenção",
        "Pista", "Trecho", "Observações",
        "Fundamento da infração", "Determinação"
    ]
    if not is_socicam:
        chaves.extend(["Codificação", "Identificação"])
    if is_cra:
        chaves.append("Direção (faixa)")
    
    for rec in records:
        found = False
        for g_rec in grouped:
            match = True
            for key in chaves:
                val1 = _limpar_valor_campo(rec.get(key, ""))
                val2 = _limpar_valor_campo(g_rec.get(key, ""))
                if val1 != val2:
                    match = False
                    break
            
            if match:
                num_foto = rec.get("Nº")
                if num_foto not in g_rec["foto_numeros"]:
                    g_rec["foto_numeros"].append(num_foto)
                found = True
                break
                
        if not found:
            new_g_rec = rec.copy()
            new_g_rec["foto_numeros"] = [rec.get("Nº")]
            grouped.append(new_g_rec)
            
    # Formatar o texto de localização/foto de cada grupo
    for g_rec in grouped:
        raw_nums = g_rec.get("foto_numeros", [])
        valid_nums = []
        for n in raw_nums:
            if n is not None and not pd.isna(n):
                s = str(n).strip()
                if s and s.lower() not in ["nan", "none", "null"]:
                    valid_nums.append(n)
        
        try:
            sorted_nums = sorted(valid_nums, key=lambda x: (float(x) if str(x).replace('.', '', 1).isdigit() else 999999, str(x)))
        except Exception:
            sorted_nums = valid_nums
            
        nums_formatted = [_formatar_num_foto(n) for n in sorted_nums if _formatar_num_foto(n)]
        if not nums_formatted:
            fotos_str = ""
        elif len(nums_formatted) == 1:
            fotos_str = f"Foto {nums_formatted[0]}"
        elif len(nums_formatted) == 2:
            fotos_str = f"Fotos {nums_formatted[0]} e {nums_formatted[1]}"
        else:
            fotos_str = f"Fotos {', '.join(nums_formatted[:-1])} e {nums_formatted[-1]}"
            
        if is_cra:
            faixa = _limpar_valor_campo(g_rec.get("Direção (faixa)", ""))
            g_rec["localizacao_formatada"] = f"{faixa}/ {fotos_str}" if (faixa and fotos_str) else (faixa or fotos_str)
        else:
            g_rec["localizacao_formatada"] = fotos_str
        
    return grouped

def criar_tabela_quadros(doc, df_dados, is_pa, report_config):
    """Cria a tabela formatada de acordo com o padrão do documento de referência."""
    grouped_records = agrupar_registros(df_dados, report_config=report_config)
    num_rows = len(grouped_records)
    if num_rows == 0:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run("Nenhum registro encontrado.")
        run.font.name = 'Aptos'
        run.font.size = Pt(10)
        return
        
    table = doc.add_table(rows=2 + num_rows, cols=5)
        
    table.style = 'Table Grid'
    set_table_borders(table)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.allow_autofit = False
    
    # 1. Mesclar células do cabeçalho
    table.cell(0, 0).merge(table.cell(0, 1))
    table.cell(0, 2).merge(table.cell(1, 2))
    table.cell(0, 3).merge(table.cell(1, 3))
    table.cell(0, 4).merge(table.cell(1, 4))
    
    # 2. Definir os textos do cabeçalho
    if not is_pa:
        if report_config.key == "CRA":
            table.cell(0, 0).text = "NÃO CONFORMIDADE (NC)"
            table.cell(1, 0).text = "CODIFICAÇÃO"
            table.cell(1, 1).text = "DESCRIÇÃO"
            table.cell(0, 2).text = "LOCALIZAÇÃO/\nREGISTRO FOTOGRÁFICO"
            table.cell(0, 3).text = "FUNDAMENTO DA INFRAÇÃO (PDCL)"
            table.cell(0, 4).text = "DETERMINAÇÃO"
            header_color = "D9D9D9"  # Cinza Quadro 2
            col_widths = [Inches(1.40), Inches(1.40), Inches(1.22), Inches(1.69), Inches(1.56)]
        elif report_config.key == "SOCICAM":
            table.cell(0, 0).text = "NÃO CONFORMIDADE (NC)"
            table.cell(1, 0).text = "IDENTIFICAÇÃO"
            table.cell(1, 1).text = "DESCRIÇÃO"
            table.cell(0, 2).text = "REGISTRO FOTOGRÁFICO"
            table.cell(0, 3).text = "FUNDAMENTO DA INFRAÇÃO\n(ANEXO V CONTRATO DE CONCESSÃO)"
            table.cell(0, 4).text = "DETERMINAÇÃO"
            header_color = "D9D9D9"
            col_widths = report_config.nc_table_col_widths
        else:
            table.cell(0, 0).text = "NÃO CONFORMIDADE (NC)"
            table.cell(1, 0).text = "IDENTIFICAÇÃO"
            table.cell(1, 1).text = "DESCRIÇÃO"
            table.cell(0, 2).text = "REGISTRO FOTOGRÁFICO"
            table.cell(0, 3).text = "FUNDAMENTO DA INFRAÇÃO (PER ANEXO IV - CONTRATO DE CONCESSÃO)"
            table.cell(0, 4).text = "DETERMINAÇÃO"
            header_color = "D9D9D9"
            col_widths = report_config.nc_table_col_widths
    else:
        table.cell(0, 0).text = "PONTOS DE ATENÇÃO"
        if report_config.key == "CRA":
            table.cell(1, 0).text = "CODIFICAÇÃO"
        else:
            table.cell(1, 0).text = "IDENTIFICAÇÃO"
        table.cell(1, 1).text = "DESCRIÇÃO DA EVIDÊNCIA"
        table.cell(0, 2).text = "LOCALIZAÇÃO/\nREGISTRO FOTOGRÁFICO" if report_config.key == "CRA" else "REGISTRO FOTOGRÁFICO"
        table.cell(0, 3).text = "JUSTIFICATIVA PARA PONTOS DE ATENÇÃO"
        table.cell(0, 4).text = "SOLICITAÇÃO"
        header_color = "E7E6E6"  # Cinza Claro Quadro 3
        col_widths = [Inches(1.18), Inches(1.74), Inches(1.14), Inches(1.81), Inches(1.40)] if report_config.key == "CRA" else report_config.nc_table_col_widths
        
    # Formatar cabeçalhos
    header_rows = [0, 1]
    for r_idx in header_rows:
        row = table.rows[r_idx]
        for c_idx, cell in enumerate(row.cells):
            set_cell_shading(cell, header_color)
            set_cell_margins(cell, top=100, bottom=100, left=150, right=150)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            
            if cell.paragraphs:
                p = cell.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.line_spacing = 1.0
                
                # O python-docx ao atribuir text pode limpar runs, garantimos estilo nos runs gerados
                for run in p.runs:
                    run.font.name = 'Aptos'
                    run.font.size = Pt(10)
                    run.bold = True
                    
    # Preencher dados
    start_r_idx = 2
    for idx, rec in enumerate(grouped_records):
        r_idx = idx + start_r_idx
        row = table.rows[r_idx]
        
        ident = _limpar_valor_campo(rec.get("Identificação", ""))
        
        siglas_col = "Não Conformidade" if not is_pa else "Ponto de Atenção"
        siglas_str = _limpar_valor_campo(rec.get(siglas_col, ""))
        if not siglas_str and not is_pa:
            siglas_str = (
                _limpar_valor_campo(rec.get("Não conformidade", "")) 
                or _limpar_valor_campo(rec.get("Observações", "")) 
                or _limpar_valor_campo(rec.get("Legenda da Foto", ""))
            )
        codigo_final = (
            _limpar_valor_campo(rec.get("Codificação", ""))
            or ident
        )
        if codigo_final and siglas_str.strip().upper() == codigo_final.strip().upper():
            desc = ""
        else:
            desc = expandir_siglas(siglas_str)

        localizacao = _limpar_valor_campo(rec.get("localizacao_formatada", ""))

        fund = _limpar_valor_campo(rec.get("Fundamento da infração", ""))
        det = _limpar_valor_campo(rec.get("Determinação", ""))
        row.cells[0].text = str(codigo_final if codigo_final else (siglas_str if siglas_str else f"{idx + 1:02d}"))
        row.cells[1].text = str(desc)
        row.cells[2].text = str(localizacao)
        row.cells[3].text = str(fund)
        row.cells[4].text = str(det)
        
        for c_idx, cell in enumerate(row.cells):
            set_cell_margins(cell, top=100, bottom=100, left=150, right=150)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            
            if cell.paragraphs:
                p = cell.paragraphs[0]
                if c_idx == 2:
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                elif c_idx in [0, 3, 4]:
                    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
                else:
                    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.line_spacing = 1.0
                
                for run in p.runs:
                    run.font.name = 'Aptos'
                    run.font.size = Pt(10)
                    
    # Aplicar larguras fixas de forma robusta
    for row in table.rows:
        for c_idx, cell in enumerate(row.cells):
            cell.width = col_widths[c_idx]

    # Mesclar verticalmente as colunas 2, 3 e 4 para grupos com mais de uma NC (relação N:1:1)
    if report_config.key in ["CRA", "CRC", "SOCICAM"]:
        groups = []
        curr_grp = None
        curr_start = None
        for i, rec in enumerate(grouped_records):
            grp = rec.get("_resolved_grupo") or rec.get("grupo_relacao") or f"row_{i}"
            if grp != curr_grp:
                if curr_grp is not None:
                    groups.append((curr_start, i - 1))
                curr_grp = grp
                curr_start = i
        if curr_grp is not None:
            groups.append((curr_start, len(grouped_records) - 1))

        for g_start, g_end in groups:
            if g_end > g_start:
                tbl_r_start = g_start + start_r_idx
                tbl_r_end = g_end + start_r_idx
                for col_idx in [2, 3, 4]:
                    top_cell = table.cell(tbl_r_start, col_idx)
                    bot_cell = table.cell(tbl_r_end, col_idx)
                    merged = top_cell.merge(bot_cell)
                    while len(merged.paragraphs) > 1:
                        p_elem = merged.paragraphs[-1]._p
                        p_elem.getparent().remove(p_elem)
                    merged.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
                    if merged.paragraphs:
                        p_m = merged.paragraphs[0]
                        if col_idx == 2:
                            p_m.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        else:
                            p_m.alignment = WD_ALIGN_PARAGRAPH.LEFT
                        p_m.paragraph_format.space_before = Pt(0)
                        p_m.paragraph_format.space_after = Pt(0)
                        p_m.paragraph_format.line_spacing = 1.0
                        for r_m in p_m.runs:
                            r_m.font.name = 'Aptos'
                            r_m.font.size = Pt(10)

    if report_config.key in ["CRC", "SOCICAM", "CRA"]:
        # Add TOTAL row
        r_total = table.add_row()
        report_config.format_nc_table_total_row(table, len(table.rows) - 1, num_rows, col_widths=col_widths)
        
        # Format the cells
        seen_cells = set()
        for cell in r_total.cells:
            if cell._tc in seen_cells:
                continue
            seen_cells.add(cell._tc)
            set_cell_shading(cell, header_color)
            set_cell_margins(cell, top=100, bottom=100, left=150, right=150)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            for run in p.runs:
                run.font.name = 'Aptos'
                run.font.size = Pt(10)
                run.bold = True

def gerar_secao_quadros(doc: Document, row, nc_df, report_config):
    """Gera a seção com as descrições e títulos dos Quadros (Quadros 1 a 5)."""
    report_config.render_quadros(doc, row, nc_df, criar_tabela_quadros)

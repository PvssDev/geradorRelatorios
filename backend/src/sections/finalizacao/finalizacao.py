from docx import Document
from docx.shared import Pt, Inches, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import os
import re
import pandas as pd
from datetime import datetime
from utils import (
    adicionar_titulo_secao,
    extrair_ano,
    formatar_data_extenso,
    formatar_codificacoes_contraidas,
    fotos_tem_mesmas_ncs,
    formatar_legenda_foto,
    converter_faixa_para_sigla,
    combinar_faixas_relacionadas,
    extrair_primeira_data_vistoria
)
from database.manager import carregar_responsaveis, carregar_coordenadores
from services.image_service import extrair_data_original_foto
from core.rules.cra_rules import consolidar_dados_legenda_grupo_cra

def formatar_data_dd_mm_yyyy(data_val):
    if pd.isna(data_val) or not data_val:
        return ""
    try:
        if hasattr(data_val, "to_pydatetime"):
            dt = data_val.to_pydatetime()
        elif isinstance(data_val, datetime):
            dt = data_val
        else:
            data_str = str(data_val).strip()
            for fmt in ("%d/%m/%Y", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
                try:
                    dt = datetime.strptime(data_str, fmt)
                    break
                except ValueError:
                    continue
            else:
                return data_str
        return dt.strftime("%d/%m/%Y")
    except Exception:
        return str(data_val)

def _impedir_quebra_linha_tabela(row) -> None:
    """Impede que uma linha de tabela seja partida ao meio entre páginas."""
    trPr = row._tr.get_or_add_trPr()
    if trPr.find(qn("w:cantSplit")) is None:
        trPr.append(OxmlElement("w:cantSplit"))


def _safe_str(val) -> str:
    if val is None or (isinstance(val, float) and pd.isna(val)) or pd.isna(val):
        return ""
    txt = re.sub(r"\s+", " ", str(val)).strip()
    return "" if txt.lower() in ("nan", "none", "null") else txt


def _obter_caminho_foto_valido(foto_val, fotos_dir):
    """
    Resolve o caminho físico de um arquivo de imagem tanto relativo a fotos_dir
    quanto absoluto no sistema de arquivos.
    """
    if foto_val is None or pd.isna(foto_val):
        return None
    f_str = str(foto_val).strip()
    if not f_str or f_str.lower() in ("nan", "none", ""):
        return None
        
    # 1. Se já for um caminho absoluto existente
    if os.path.isabs(f_str) and os.path.exists(f_str):
        return f_str
        
    # 2. Se o caminho direto existir no sistema
    if os.path.exists(f_str):
        return f_str
        
    # 3. Se estiver dentro de fotos_dir
    if fotos_dir and os.path.isdir(fotos_dir):
        # Tenta com o nome completo
        c1 = os.path.join(fotos_dir, f_str)
        if os.path.exists(c1):
            return c1
        # Tenta com o basename (caso f_str tenha vindo com separadores de caminho)
        c2 = os.path.join(fotos_dir, os.path.basename(f_str))
        if os.path.exists(c2):
            return c2
            
        # Tenta correspondência insensível a maiúsculas/minúsculas
        f_base = os.path.basename(f_str).lower()
        try:
            for arq in os.listdir(fotos_dir):
                if arq.lower() == f_base:
                    return os.path.join(fotos_dir, arq)
        except Exception:
            pass

    return None

def _obter_texto_localizacao_cra(rec: dict) -> str:
    val = str(rec.get("Codificação") or rec.get("Identificação") or rec.get("Trecho", "")).strip()
    return val

def _formatar_trecho_caption(rec: dict, tipo_relatorio: str, obs_text: str = "", cod_custom: str = None) -> str:
    if str(tipo_relatorio).upper() != "CRA":
        return ""
    val = cod_custom if cod_custom else _obter_texto_localizacao_cra(rec)
    if not val:
        return ""
    apresentando_suffix = " apresentando " if str(obs_text).strip() else ""
    if val.lower().startswith("trecho") or any(val.upper().startswith(p) for p in ["CRA", "CRC", "NC"]):
        return f"{val}{apresentando_suffix}"
    return f"Trecho {val}{apresentando_suffix}"

def criar_grade_fotos(doc, df_fotos, terminal_nc, fotos_dir, data_fisc, tipo_relatorio="CRA"):
    if df_fotos is None or df_fotos.empty:
        return
    
    data_fallback = extrair_primeira_data_vistoria(data_fisc)

    # Compatibilidade com planilhas antigas
    df_fotos = df_fotos.copy()
    for col in ["Pista", "Trecho", "Codificação", "Foto", "Fotos", "Foto Anterior", "Legenda Anterior", "Observações", "Legenda da Foto", "Não Conformidade", "Identificação", "Data da Foto"]:
        if col not in df_fotos.columns:
            df_fotos[col] = ""
        
    records = df_fotos.to_dict('records')
    
    if "MONITORAMENTO" in str(tipo_relatorio).upper():
        # Agrupa por Pista mantendo a ordem de inserção
        pistas_unicas = []
        for p in df_fotos["Pista"].tolist():
            p_str = str(p).strip() if not pd.isna(p) else ""
            if not p_str:
                p_str = "Única"
            if p_str not in pistas_unicas:
                pistas_unicas.append(p_str)

        table = doc.add_table(rows=0, cols=2)
        table.style = "Table Grid"
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.autofit = False
        table.allow_autofit = False
        table.columns[0].width = Inches(3.635)
        table.columns[1].width = Inches(3.635)

        global_idx = 0
        for pista_val in pistas_unicas:
            mask = df_fotos["Pista"].apply(
                lambda x: (str(x).strip() if not pd.isna(x) else "")
                == (pista_val if pista_val != "Única" else "")
            )
            df_pista = df_fotos[mask].copy()
            if df_pista.empty:
                continue

            for rec in df_pista.to_dict("records"):
                ident = _safe_str(rec.get("Identificação", ""))
                trecho_val = _safe_str(rec.get("Trecho", ""))
                desc_nc = _safe_str(rec.get("Não Conformidade", ""))

                parts = []
                if "CRA" in str(tipo_relatorio).upper():
                    cod_val = _obter_texto_localizacao_cra(rec)
                    parts.append(cod_val if cod_val else "Codificação Não Informada")
                else:
                    if ident:
                        parts.append(ident)
                    if trecho_val:
                        parts.append(trecho_val)
                    if desc_nc and desc_nc != ident:
                        parts.append(desc_nc)

                # Linha 1 (mesclada nas 2 colunas): Codificação dentro da tabela
                row_cod = table.add_row()
                _impedir_quebra_linha_tabela(row_cod)
                cell_cod = row_cod.cells[0].merge(row_cod.cells[1])
                cell_cod.width = Inches(7.27)
                p_cod = cell_cod.paragraphs[0]
                p_cod.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p_cod.paragraph_format.left_indent = Inches(0)
                p_cod.paragraph_format.first_line_indent = Inches(0)
                p_cod.paragraph_format.space_before = Pt(4)
                p_cod.paragraph_format.space_after = Pt(4)
                p_cod.paragraph_format.keep_with_next = True
                run_nc_desc = p_cod.add_run(" – ".join(parts))
                run_nc_desc.bold = True
                run_nc_desc.font.name = "Aptos"
                run_nc_desc.font.size = Pt(10.5)

                # Linha 2: Fotos (Anterior à esquerda | Nova à direita)
                row_imgs = table.add_row()
                _impedir_quebra_linha_tabela(row_imgs)
                row_imgs.cells[0].width = Inches(3.635)
                row_imgs.cells[1].width = Inches(3.635)

                p_img_left = row_imgs.cells[0].paragraphs[0]
                p_img_left.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p_img_left.paragraph_format.left_indent = Inches(0)
                p_img_left.paragraph_format.first_line_indent = Inches(0)
                p_img_left.paragraph_format.space_before = Pt(4)
                p_img_left.paragraph_format.space_after = Pt(4)
                p_img_left.paragraph_format.keep_with_next = True

                foto_ant = rec.get("Foto Anterior", "")
                foto_path_left = _obter_caminho_foto_valido(foto_ant, fotos_dir)
                if foto_path_left:
                    try:
                        run_img_left = p_img_left.add_run()
                        run_img_left.add_picture(
                            foto_path_left, width=Inches(2.708), height=Inches(2.708)
                        )
                    except Exception:
                        pass

                p_img_right = row_imgs.cells[1].paragraphs[0]
                p_img_right.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p_img_right.paragraph_format.left_indent = Inches(0)
                p_img_right.paragraph_format.first_line_indent = Inches(0)
                p_img_right.paragraph_format.space_before = Pt(4)
                p_img_right.paragraph_format.space_after = Pt(4)
                p_img_right.paragraph_format.keep_with_next = True

                foto_new = rec.get("Foto") or rec.get("Fotos") or rec.get("foto") or ""
                foto_path_right = _obter_caminho_foto_valido(foto_new, fotos_dir)
                if foto_path_right:
                    try:
                        run_img_right = p_img_right.add_run()
                        run_img_right.add_picture(
                            foto_path_right, width=Inches(2.708), height=Inches(2.708)
                        )
                    except Exception:
                        pass

                # Linha 3: Legendas (Anterior à esquerda | Nova à direita)
                row_caps = table.add_row()
                _impedir_quebra_linha_tabela(row_caps)
                row_caps.cells[0].width = Inches(3.635)
                row_caps.cells[1].width = Inches(3.635)

                p_caption_left = row_caps.cells[0].paragraphs[0]
                p_caption_left.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p_caption_left.paragraph_format.left_indent = Inches(0)
                p_caption_left.paragraph_format.first_line_indent = Inches(0)
                p_caption_left.paragraph_format.space_before = Pt(4)
                p_caption_left.paragraph_format.space_after = Pt(4)

                num_left = str(2 * global_idx + 1).zfill(2)
                legenda_ant = str(rec.get("Legenda Anterior", "")).strip()
                if legenda_ant:
                    legenda_ant_clean = re.sub(
                        r"^foto\s*\d+\s*(?:[–\-:]\s*)?",
                        "",
                        legenda_ant,
                        flags=re.IGNORECASE,
                    ).strip()
                    legenda_ant = (
                        f"Foto {num_left} – {legenda_ant_clean}"
                        if legenda_ant_clean
                        else f"Foto {num_left}"
                    )
                    run_caption_left = p_caption_left.add_run(legenda_ant)
                    run_caption_left.font.name = "Aptos"
                    run_caption_left.font.size = Pt(10)

                p_caption_right = row_caps.cells[1].paragraphs[0]
                p_caption_right.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p_caption_right.paragraph_format.left_indent = Inches(0)
                p_caption_right.paragraph_format.first_line_indent = Inches(0)
                p_caption_right.paragraph_format.space_before = Pt(4)
                p_caption_right.paragraph_format.space_after = Pt(4)

                num_right = str(2 * global_idx + 2).zfill(2)
                obs_text = str(
                    rec.get("Observações") or rec.get("Legenda da Foto") or ""
                ).strip().rstrip(".")
                data_foto_r = rec.get("Data da Foto")
                if not data_foto_r or data_foto_r == "xx/xx/xxxx":
                    data_foto_r = extrair_data_original_foto(
                        foto_path_right or foto_new,
                        fallback=data_fallback or "xx/xx/xxxx",
                    )
                if (not data_foto_r or data_foto_r == "xx/xx/xxxx") and data_fallback:
                    data_foto_r = data_fallback
                caption_right_text = (
                    f"Foto {num_right} – {obs_text}, em {data_foto_r}."
                    if obs_text
                    else f"Foto {num_right}, em {data_foto_r}."
                )
                run_caption_right = p_caption_right.add_run(caption_right_text)
                run_caption_right.font.name = "Aptos"
                run_caption_right.font.size = Pt(10)

                global_idx += 1
        return

    # Nova lógica unificada para todas as Fiscalizações (CRA, CRC, SOCICAM)
    from sections.quadros.quadros import _limpar_valor_campo
    
    records = df_fotos.to_dict('records')
    grouped = []
    
    chaves = [
        "Não Conformidade", "Ponto de Atenção",
        "Pista", "Trecho", "Observações",
        "Fundamento da infração", "Determinação", "Identificação"
    ]
    
    for rec in records:
        found = False
        for g_rec in grouped:
            rec_grupo = _limpar_valor_campo(rec.get("grupo_relacao", ""))
            g_rec_grupo = _limpar_valor_campo(g_rec.get("grupo_relacao", ""))
            
            if rec_grupo and g_rec_grupo:
                if rec_grupo == g_rec_grupo:
                    g_rec["related_records"].append(rec)
                    found = True
                    break
            else:
                match = True
                for key in chaves:
                    val1 = _limpar_valor_campo(rec.get(key, ""))
                    val2 = _limpar_valor_campo(g_rec.get(key, ""))
                    if val1 != val2:
                        match = False
                        break
                if match:
                    g_rec["related_records"].append(rec)
                    found = True
                    break
                
        if not found:
            new_g_rec = rec.copy()
            new_g_rec["related_records"] = [rec]
            grouped.append(new_g_rec)
            
    def _limpar_pista_para_agrupamento(p_val):
        if pd.isna(p_val):
            return "Única"
        s = str(p_val).strip()
        if not s or s.lower() in ("nan", "none", "null"):
            return "Única"
        return s

    pistas_unicas = []
    for p in df_fotos["Pista"].tolist():
        p_str = _limpar_pista_para_agrupamento(p)
        if p_str not in pistas_unicas:
            pistas_unicas.append(p_str)
            
    for idx_pista, pista_val in enumerate(pistas_unicas):
        grupos_pista = [g for g in grouped if _limpar_pista_para_agrupamento(g.get("Pista")) == pista_val]
        if not grupos_pista:
            continue
            
        if pista_val != "Única":
            table_h = doc.add_table(rows=1, cols=1)
            table_h.style = 'Table Grid'
            table_h.alignment = WD_TABLE_ALIGNMENT.CENTER
            table_h.autofit = False
            table_h.columns[0].width = Inches(7.27)
            p_h = table_h.rows[0].cells[0].paragraphs[0]
            p_h.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_h.paragraph_format.space_before = Pt(6)
            p_h.paragraph_format.space_after = Pt(6)
            
            if pista_val.lower().startswith("pista"):
                header_text = f"{terminal_nc}, {pista_val}"
            else:
                header_text = f"{terminal_nc}, Pista sentido {pista_val}"
            
            run_h = p_h.add_run(header_text)
            run_h.bold = True
            run_h.font.name = 'Aptos'
            run_h.font.size = Pt(11)
            doc.add_paragraph()

        for g in grupos_pista:
            related = g["related_records"]
            rec_main = related[0]
            
            obs_text = str(rec_main.get("Observações") or rec_main.get("Legenda da Foto") or "").strip()
            ident = str(rec_main.get("Identificação", "")).strip()
            nc_txt = str(rec_main.get("Não Conformidade", "")).strip()

            cod_grupo_cra, siglas_grupo_cra, faixa_grupo_cra = ("", [], "")
            if str(tipo_relatorio).upper() in ["CRA", "SOCICAM"]:
                cod_grupo_cra, siglas_grupo_cra, faixa_grupo_cra = consolidar_dados_legenda_grupo_cra(related)
            
            if str(tipo_relatorio).upper() == "CRC":
                p_nc_desc = doc.add_paragraph()
                p_nc_desc.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p_nc_desc.paragraph_format.space_before = Pt(12)
                p_nc_desc.paragraph_format.space_after = Pt(6)
                p_nc_desc.paragraph_format.line_spacing = 1.15
                
                if obs_text.lower().startswith("foto ") or obs_text.lower().startswith("foto\xa0"):
                    label_item = ident or nc_txt or "Item"
                else:
                    label_item = f"{ident} – {obs_text}" if ident and obs_text else (ident or nc_txt or obs_text or "Item")
                    
                run_nc_desc = p_nc_desc.add_run(label_item)
                run_nc_desc.bold = True
                run_nc_desc.font.name = 'Aptos'
                run_nc_desc.font.size = Pt(11)
            
            # Desduplica fotos no grupo para que uma foto com múltiplas NCs não seja renderizada repetida lado a lado
            distinct_related = []
            seen_fotos = set()
            for r in related:
                f_val = str(r.get("Foto") or r.get("Fotos") or r.get("foto") or "").strip().lower()
                if f_val and f_val not in seen_fotos:
                    seen_fotos.add(f_val)
                    distinct_related.append(r)
            if not distinct_related:
                distinct_related = related[:1]

            if len(distinct_related) == 1:
                rec = distinct_related[0]
                    
                table = doc.add_table(rows=2, cols=1)
                table.style = 'Table Grid'
                table.alignment = WD_TABLE_ALIGNMENT.CENTER
                table.autofit = False
                table.allow_autofit = False
                
                tbl_width = Inches(3.635)
                table.rows[0].cells[0].width = tbl_width
                table.rows[1].cells[0].width = tbl_width
                
                p_img = table.rows[0].cells[0].paragraphs[0]
                p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p_img.paragraph_format.space_before = Pt(4)
                p_img.paragraph_format.space_after = Pt(4)
                foto = rec.get("Foto") or rec.get("Fotos") or rec.get("foto") or ""
                foto_path = _obter_caminho_foto_valido(foto, fotos_dir)
                if foto_path:
                    try:
                        run_img = p_img.add_run()
                        img_dim = Inches(3.15)
                        run_img.add_picture(foto_path, width=img_dim, height=img_dim)
                    except Exception:
                        pass
                        
                p_caption = table.rows[1].cells[0].paragraphs[0]
                p_caption.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p_caption.paragraph_format.space_before = Pt(4)
                p_caption.paragraph_format.space_after = Pt(4)
                num = str(rec.get("Nº", "")).zfill(2)
                if num == "00" or num == "":
                    num_val = records.index(rec) + 1
                    num = str(num_val).zfill(2)
                data_foto = rec.get("Data da Foto")
                if not data_foto or data_foto == "xx/xx/xxxx":
                    data_foto = extrair_data_original_foto(foto_path or rec.get("Foto"), fallback=data_fallback or "xx/xx/xxxx")
                if (not data_foto or data_foto == "xx/xx/xxxx") and data_fallback:
                    data_foto = data_fallback
                data_str = f", em {data_foto}"
                
                obs_text_clean = str(obs_text).strip()
                if str(tipo_relatorio).upper() in ["CRA", "SOCICAM"]:
                    cod_val = cod_grupo_cra or _obter_texto_localizacao_cra(rec)
                    faixa_val = faixa_grupo_cra or rec.get("Direção (faixa)", "")
                    siglas_target = (
                        siglas_grupo_cra
                        or _limpar_valor_campo(rec.get("Não Conformidade") or rec.get("Não conformidade") or rec.get("Ponto de Atenção") or "")
                        or obs_text_clean
                    )
                    if cod_val:
                        if isinstance(siglas_target, list):
                            siglas_target = [
                                s for s in siglas_target
                                if str(s).strip().upper() != str(cod_val).strip().upper()
                            ]
                        elif isinstance(siglas_target, str) and siglas_target.strip().upper() == str(cod_val).strip().upper():
                            siglas_target = ""
                    caption_text = formatar_legenda_foto(
                        num=num,
                        codificacao=cod_val,
                        siglas_ou_ncs=siglas_target,
                        faixa=faixa_val,
                        data_foto=data_foto
                    )
                elif obs_text_clean.lower().startswith("foto ") or obs_text_clean.lower().startswith("foto\xa0"):
                    caption_text = obs_text_clean
                else:
                    data_str = f", em {data_foto}"
                    obs_text_strip = obs_text_clean.rstrip(".")
                    trecho_txt = _formatar_trecho_caption(rec, tipo_relatorio, obs_text_strip)
                    caption_text = f"Foto {num} – {trecho_txt}{obs_text_strip}{data_str}."
                    if str(tipo_relatorio).upper() in ["CRC", "SOCICAM"] or not trecho_txt:
                        caption_text = f"Foto {num} – {obs_text_strip}{data_str}."
                    
                run_caption = p_caption.add_run(caption_text)
                run_caption.font.name = 'Aptos'
                run_caption.font.size = Pt(10)
                
                doc.add_paragraph()
            else:
                table = doc.add_table(rows=0, cols=2)
                table.style = 'Table Grid'
                table.alignment = WD_TABLE_ALIGNMENT.CENTER
                table.autofit = False
                table.columns[0].width = Inches(3.635)
                table.columns[1].width = Inches(3.635)
                
                # No CRA e SOCICAM, todas as fotos relacionadas no mesmo grupo compartilham a mesma codificação contraída,
                # as mesmas Não Conformidades / Pontos de Atenção consolidados e a mesma faixa combinada.
                cod_custom_rel = cod_grupo_cra if str(tipo_relatorio).upper() in ["CRA", "SOCICAM"] and cod_grupo_cra else None
                faixa_custom_rel = faixa_grupo_cra if str(tipo_relatorio).upper() in ["CRA", "SOCICAM"] and faixa_grupo_cra else None

                for i in range(0, len(distinct_related), 2):
                    rec_left = distinct_related[i]
                    rec_right = distinct_related[i+1] if i+1 < len(distinct_related) else None
                    
                    row_img = table.add_row()
                    row_img.cells[0].width = Inches(3.635)
                    row_img.cells[1].width = Inches(3.635)
                    
                    p_img_left = row_img.cells[0].paragraphs[0]
                    p_img_left.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    p_img_left.paragraph_format.space_before = Pt(4)
                    p_img_left.paragraph_format.space_after = Pt(4)
                    foto_left = rec_left.get("Foto") or rec_left.get("Fotos") or rec_left.get("foto") or ""
                    f_path_left = _obter_caminho_foto_valido(foto_left, fotos_dir)
                    if f_path_left:
                        try:
                            p_img_left.add_run().add_picture(f_path_left, width=Inches(3.15), height=Inches(3.15))
                        except Exception:
                            pass
                            
                    p_img_right = row_img.cells[1].paragraphs[0]
                    p_img_right.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    p_img_right.paragraph_format.space_before = Pt(4)
                    p_img_right.paragraph_format.space_after = Pt(4)
                    if rec_right:
                        foto_right = rec_right.get("Foto") or rec_right.get("Fotos") or rec_right.get("foto") or ""
                        f_path_right = _obter_caminho_foto_valido(foto_right, fotos_dir)
                        if f_path_right:
                            try:
                                p_img_right.add_run().add_picture(f_path_right, width=Inches(3.15), height=Inches(3.15))
                            except Exception:
                                pass
                    else:
                        row_img.cells[1].width = Inches(3.635)
                        
                    row_desc = table.add_row()
                    row_desc.cells[0].width = Inches(3.635)
                    row_desc.cells[1].width = Inches(3.635)
                    
                    p_desc_left = row_desc.cells[0].paragraphs[0]
                    p_desc_left.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    p_desc_left.paragraph_format.space_before = Pt(4)
                    p_desc_left.paragraph_format.space_after = Pt(4)
                    num_l = str(rec_left.get("Nº", "")).zfill(2)
                    if num_l == "00" or num_l == "":
                        num_l_val = records.index(rec_left) + 1
                        num_l = str(num_l_val).zfill(2)
                    obs_l = str(rec_left.get("Observações") or rec_left.get("Legenda da Foto") or "").strip()
                    data_foto_l = rec_left.get("Data da Foto")
                    if not data_foto_l or data_foto_l == "xx/xx/xxxx":
                        data_foto_l = extrair_data_original_foto(f_path_left or rec_left.get("Foto"), fallback=data_fallback or "xx/xx/xxxx")
                    if (not data_foto_l or data_foto_l == "xx/xx/xxxx") and data_fallback:
                        data_foto_l = data_fallback
                    if str(tipo_relatorio).upper() in ["CRA", "SOCICAM"]:
                        cod_l = cod_custom_rel or _obter_texto_localizacao_cra(rec_left)
                        faixa_l = faixa_custom_rel or rec_left.get("Direção (faixa)", "")
                        siglas_target_l = (
                            siglas_grupo_cra
                            or _limpar_valor_campo(rec_left.get("Não Conformidade") or rec_left.get("Não conformidade") or rec_left.get("Ponto de Atenção") or "")
                            or obs_l
                        )
                        desc_text_l = formatar_legenda_foto(
                            num=num_l,
                            codificacao=cod_l,
                            siglas_ou_ncs=siglas_target_l,
                            faixa=faixa_l,
                            data_foto=data_foto_l
                        )
                    elif obs_l.lower().startswith("foto ") or obs_l.lower().startswith("foto\xa0"):
                        desc_text_l = obs_l
                    else:
                        obs_l_strip = obs_l.rstrip(".")
                        trecho_txt_l = _formatar_trecho_caption(rec_left, tipo_relatorio, obs_l_strip, cod_custom=cod_custom_rel)
                        desc_text_l = f"Foto {num_l} – {trecho_txt_l}{obs_l_strip}, em {data_foto_l}."
                    run_l = p_desc_left.add_run(desc_text_l)
                    run_l.font.name = 'Aptos'
                    run_l.font.size = Pt(10)
                    
                    p_desc_right = row_desc.cells[1].paragraphs[0]
                    p_desc_right.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    p_desc_right.paragraph_format.space_before = Pt(4)
                    p_desc_right.paragraph_format.space_after = Pt(4)
                    if rec_right:
                        num_r = str(rec_right.get("Nº", "")).zfill(2)
                        if num_r == "00" or num_r == "":
                            num_r_val = records.index(rec_right) + 1
                            num_r = str(num_r_val).zfill(2)
                        obs_r = str(rec_right.get("Observações") or rec_right.get("Legenda da Foto") or "").strip()
                        data_foto_r = rec_right.get("Data da Foto")
                        if not data_foto_r or data_foto_r == "xx/xx/xxxx":
                            data_foto_r = extrair_data_original_foto(f_path_right or rec_right.get("Foto"), fallback=data_fallback or "xx/xx/xxxx")
                        if (not data_foto_r or data_foto_r == "xx/xx/xxxx") and data_fallback:
                            data_foto_r = data_fallback
                        if str(tipo_relatorio).upper() in ["CRA", "SOCICAM"]:
                            cod_r = cod_custom_rel or _obter_texto_localizacao_cra(rec_right)
                            faixa_r = faixa_custom_rel or rec_right.get("Direção (faixa)", "")
                            siglas_target_r = (
                                siglas_grupo_cra
                                or _limpar_valor_campo(rec_right.get("Não Conformidade") or rec_right.get("Não conformidade") or rec_right.get("Ponto de Atenção") or "")
                                or obs_r
                            )
                            desc_text_r = formatar_legenda_foto(
                                num=num_r,
                                codificacao=cod_r,
                                siglas_ou_ncs=siglas_target_r,
                                faixa=faixa_r,
                                data_foto=data_foto_r
                            )
                        elif obs_r.lower().startswith("foto ") or obs_r.lower().startswith("foto\xa0"):
                            desc_text_r = obs_r
                        else:
                            obs_r_strip = obs_r.rstrip(".")
                            trecho_txt_r = _formatar_trecho_caption(rec_right, tipo_relatorio, obs_r_strip, cod_custom=cod_custom_rel)
                            desc_text_r = f"Foto {num_r} – {trecho_txt_r}{obs_r_strip}, em {data_foto_r}."
                        run_r = p_desc_right.add_run(desc_text_r)
                        run_r.font.name = 'Aptos'
                        run_r.font.size = Pt(10)
                        
                    row_img.cells[0].width = Inches(3.635)
                    row_img.cells[1].width = Inches(3.635)
                    row_desc.cells[0].width = Inches(3.635)
                    row_desc.cells[1].width = Inches(3.635)
                    
                doc.add_paragraph()


def numero_por_extenso(n):
    extenso_map = {
        0: "zero", 1: "um", 2: "dois", 3: "três", 4: "quatro", 5: "cinco",
        6: "seis", 7: "sete", 8: "oito", 9: "nove", 10: "dez",
        11: "onze", 12: "doze", 13: "treze", 14: "quatorze", 15: "quinze",
        16: "dezesseis", 17: "dezessete", 18: "dezoito", 19: "dezenove", 20: "vinte",
        21: "vinte e um", 22: "vinte e dois", 23: "vinte e três", 24: "vinte e quatro",
        25: "vinte e cinco", 26: "vinte e seis", 27: "vinte e sete", 28: "vinte e oito",
        29: "vinte e nove", 30: "trinta", 31: "trinta e um", 32: "trinta e dois",
        33: "trinta e três", 34: "trinta e quatro", 35: "trinta e cinco",
        36: "trinta e seis", 37: "trinta e sete", 38: "trinta e oito", 39: "trinta e nove",
        40: "quarenta", 41: "quarenta e um", 42: "quarenta e dois", 43: "quarenta e três",
        44: "quarenta e quatro", 45: "quarenta e cinco", 46: "quarenta e seis",
    }
    return extenso_map.get(n, str(n))
def gerar_secao_finalizacao(doc: Document, row, total_ncs, nc_df=None, fotos_dir=None, report_config=None):
    """Gera o restante do relatório a partir da seção 5 (Determinações Gerais) até as assinaturas finais e apêndices com fotos."""
    
    ano = extrair_ano(row["Data"])
    local_val = str(row.get("Local", "Terminal Rodoviário de Passageiros do Recife (TIP)"))

    # Helper function to append paragraph runs
    def add_formatted_paragraph(paragraph_runs):
        if not paragraph_runs:
            doc.add_paragraph()
            return
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.line_spacing = 1.15
        
        for text, bold, italic, color_rgb in paragraph_runs:
            run = p.add_run(text)
            run.font.name = 'Aptos'
            run.font.size = Pt(11)
            if bold:
                run.bold = True
            if italic:
                run.italic = True
            if color_rgb:
                run.font.color.rgb = RGBColor(*color_rgb)

    # ----------------------------------------------------
    # DYNAMIC SECTIONS (Determinações, Recomendações, Conclusões)
    # ----------------------------------------------------
    sections_config = report_config.finalizacao_sections_config
    
    # Render sections in order
    for num_str, sec_type in sorted(sections_config.items(), key=lambda x: int(x[0])):
        if sec_type == "determinações":
            doc.add_paragraph()  # Espaço
            adicionar_titulo_secao(doc, f"{num_str}. DETERMINAÇÕES GERAIS")
            doc.add_paragraph()  # Pula linha abaixo do título
            for runs in report_config.get_determinations_paragraphs(total_ncs):
                add_formatted_paragraph(runs)
                
        elif sec_type == "recomendações":
            doc.add_paragraph()  # Espaço
            adicionar_titulo_secao(doc, f"{num_str}. RECOMENDAÇÕES")
            doc.add_paragraph()  # Pula linha abaixo do título
            
            # Special formatting for bullets
            recoms = report_config.get_recommendations_paragraphs()
            # The first paragraph is the introduction
            if recoms:
                add_formatted_paragraph(recoms[0])
                for runs in recoms[1:]:
                    p = doc.add_paragraph()
                    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    p.paragraph_format.space_after = Pt(6)
                    p.paragraph_format.line_spacing = 1.15
                    p.paragraph_format.left_indent = Pt(18.0)
                    p.paragraph_format.first_line_indent = Pt(-18.0)
                    
                    run_bullet = p.add_run("•\t")
                    run_bullet.font.name = 'Aptos'
                    run_bullet.font.size = Pt(11)
                    
                    for text, bold, italic, color_rgb in runs:
                        run = p.add_run(text)
                        run.font.name = 'Aptos'
                        run.font.size = Pt(11)
                        if bold:
                            run.bold = True
                        if italic:
                            run.italic = True
                            
        elif sec_type == "conclusões":
            doc.add_paragraph()  # Espaço
            adicionar_titulo_secao(doc, f"{num_str}. CONCLUSÕES")
            doc.add_paragraph()  # Pula linha abaixo do título
            for runs in report_config.get_conclusions_paragraphs(total_ncs, local_val):
                # Replace placeholder template strings if present
                resolved_runs = []
                for text, bold, italic, color_rgb in runs:
                    resolved_text = text.replace("{ano}", ano).replace("{ano_anterior}", str(int(ano) - 1))
                    resolved_runs.append((resolved_text, bold, italic, color_rgb))
                add_formatted_paragraph(resolved_runs)

        elif sec_type in ("conclusões_monitoramento", "conclusoes_monitoramento"):
            data_extenso = formatar_data_extenso(row["Data"])
            doc.add_paragraph()  # Espaço
            adicionar_titulo_secao(doc, f"{num_str}. CONCLUSÃO E RECOMENDAÇÃO")
            doc.add_paragraph()  # Pula linha abaixo do título
            try:
                concl_paragraphs = report_config.get_conclusions_monitoramento_paragraphs(
                    total_ncs, data_extenso, row=row, nc_df=nc_df
                )
            except TypeError:
                concl_paragraphs = report_config.get_conclusions_monitoramento_paragraphs(
                    total_ncs, data_extenso
                )
            for runs in concl_paragraphs:
                resolved_runs = []
                for text, bold, italic, color_rgb in runs:
                    resolved_text = text.replace("{ano}", ano).replace("{ano_anterior}", str(int(ano) - 1))
                    resolved_runs.append((resolved_text, bold, italic, color_rgb))
                add_formatted_paragraph(resolved_runs)

    # ----------------------------------------------------
    # APÊNDICES E ASSINATURAS FINAIS
    # ----------------------------------------------------
    id_fisc = row["ID da Fiscalização"]
    data_fisc = formatar_data_dd_mm_yyyy(row["Data"])
    
    if nc_df is not None and not nc_df.empty and "ID da Fiscalização" in nc_df.columns:
        mask_id = nc_df["ID da Fiscalização"].astype(str).str.strip() == str(id_fisc).strip()
        current_ncs = nc_df[mask_id].copy()
        if current_ncs.empty:
            current_ncs = nc_df.copy()
    elif nc_df is not None and not nc_df.empty:
        current_ncs = nc_df.copy()
    else:
        current_ncs = pd.DataFrame()    
    ncs_reais = pd.DataFrame()
    pas_reais = pd.DataFrame()
    if not current_ncs.empty:
        is_monitoring = "MONITORAMENTO" in getattr(report_config, "key", "").upper() or getattr(report_config, "is_monitoramento", False)
        if is_monitoring:
            cols_check = [c for c in ["Não Conformidade", "Identificação", "Observações", "Legenda da Foto", "Determinação", "Foto", "Fotos"] if c in current_ncs.columns]
            if cols_check:
                mask_nc = current_ncs[cols_check].fillna("").astype(str).apply(lambda r_c: any(v.strip() != "" for v in r_c), axis=1)
                ncs_reais = current_ncs[mask_nc].copy()
            else:
                ncs_reais = current_ncs.copy()
        else:
            # Em Fiscalização:
            # 1. Pontos de Atenção (específico para CRA)
            if "Ponto de Atenção" in current_ncs.columns:
                mask_pa = current_ncs["Ponto de Atenção"].fillna("").astype(str).str.strip() != ""
                pas_reais = current_ncs[mask_pa].copy()
            
            # 2. Não Conformidades:
            # Se tiver coluna 'Não Conformidade', pega os preenchidos
            if "Não Conformidade" in current_ncs.columns:
                mask_nc = current_ncs["Não Conformidade"].fillna("").astype(str).str.strip() != ""
                ncs_reais = current_ncs[mask_nc].copy()
                
            # Se ncs_reais ficou vazio ou não tem a coluna, busca qualquer linha que tenha Foto/Observação/Identificação
            if ncs_reais.empty:
                cols_fisc = [c for c in ["Foto", "Fotos", "Observações", "Legenda da Foto", "Identificação", "Não Conformidade"] if c in current_ncs.columns]
                if cols_fisc:
                    mask_any = current_ncs[cols_fisc].fillna("").astype(str).apply(lambda r_c: any(v.strip() != "" for v in r_c), axis=1)
                    # Não duplicar com pas_reais
                    if not pas_reais.empty:
                        mask_any = mask_any & (~current_ncs.index.isin(pas_reais.index))
                    ncs_reais = current_ncs[mask_any].copy()
                else:
                    ncs_reais = current_ncs.copy()

    def render_apendices_fn():
        report_config.render_apendices(doc, row, ncs_reais, pas_reais, fotos_dir, data_fisc, ano, criar_grade_fotos)

    def render_assinaturas_fn():
        doc.add_paragraph()
        p_loc1 = doc.add_paragraph()
        p_loc1.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_loc1.paragraph_format.space_before = Pt(12)
        p_loc1.paragraph_format.space_after = Pt(24)
        run_loc1 = p_loc1.add_run("Recife, data da assinatura eletrônica.")
        run_loc1.font.name = 'Aptos'
        run_loc1.font.size = Pt(11)
        
        doc.add_paragraph()
        
        raw_resp = row.get("Pessoal Responsável", "")
        if pd.isna(raw_resp) or str(raw_resp).strip().lower() in ["", "nan", "none"]:
            responsaveis_list = []
        else:
            responsaveis_list = [
                r.strip() for r in str(raw_resp).split(",") 
                if r.strip() and r.strip().lower() not in ["nan", "none"]
            ]
        db_resp = carregar_responsaveis()
        
        for nome in responsaveis_list:
            match = next((d for d in db_resp if d["nome"].strip().lower() == nome.lower()), None)
            if match:
                r_nome = match["nome"]
                r_funcao = report_config.analyst_title if hasattr(report_config, "analyst_title") else match.get("funcao", "Especialista em Regulação")
                r_matr = match["matricula"]
            else:
                r_nome = nome
                r_funcao = report_config.analyst_title if hasattr(report_config, "analyst_title") else "Especialista em Regulação"
                r_matr = "xxxxxxx/xx"
                
            p_ass = doc.add_paragraph()
            p_ass.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_ass.paragraph_format.space_after = Pt(0)
            run_ass = p_ass.add_run(r_nome)
            run_ass.bold = True
            run_ass.font.name = 'Aptos'
            run_ass.font.size = Pt(11)
            
            p_carg = doc.add_paragraph()
            p_carg.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_carg.paragraph_format.space_after = Pt(0)
            run_carg = p_carg.add_run(f"{r_funcao}, Matrícula nº {r_matr}" if report_config.key == "SOCICAM" else r_funcao)
            run_carg.font.name = 'Aptos'
            run_carg.font.size = Pt(11)
            
            if report_config.key != "SOCICAM":
                p_mat = doc.add_paragraph()
                p_mat.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p_mat.paragraph_format.space_after = Pt(12)
                run_mat = p_mat.add_run(f"Matrícula nº {r_matr}")
                run_mat.font.name = 'Aptos'
                run_mat.font.size = Pt(11)
            else:
                p_carg.paragraph_format.space_after = Pt(18)
            
            doc.add_paragraph()  # Espaço entre assinaturas
            
        # Ciente e de acordo (Coordenador)
        p_ciente = doc.add_paragraph()
        p_ciente.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_ciente.paragraph_format.space_before = Pt(36)
        p_ciente.paragraph_format.space_after = Pt(36)
        run_ciente = p_ciente.add_run("Ciente e de acordo.")
        run_ciente.font.name = 'Aptos'
        run_ciente.font.size = Pt(11)
        
        db_coord = carregar_coordenadores()
        raw_coord = row.get("Coordenador", "")
        if pd.isna(raw_coord) or str(raw_coord).strip().lower() in ["", "nan", "none"]:
            coord_name = db_coord[0]["nome"] if db_coord else ""
        else:
            coord_name = str(raw_coord).strip()

        match_coord = next((c for c in db_coord if c["nome"].strip().lower() == coord_name.lower()), None)
        if match_coord:
            c_nome = match_coord["nome"]
            c_funcao = match_coord["funcao"]
            c_matr = match_coord["matricula"]
        else:
            c_nome = coord_name
            c_funcao = "Coordenador(a) de Transportes e Rodovias"
            c_matr = "xxxxxxx/xx"
            
        p_ass3 = doc.add_paragraph()
        p_ass3.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_ass3.paragraph_format.space_after = Pt(0)
        run_ass3 = p_ass3.add_run(c_nome)
        run_ass3.bold = True
        run_ass3.font.name = 'Aptos'
        run_ass3.font.size = Pt(11)
        
        p_carg3 = doc.add_paragraph()
        p_carg3.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_carg3.paragraph_format.space_after = Pt(0)
        run_carg3 = p_carg3.add_run(c_funcao)
        run_carg3.font.name = 'Aptos'
        run_carg3.font.size = Pt(11)
        
        p_mat3 = doc.add_paragraph()
        p_mat3.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_mat3.paragraph_format.space_after = Pt(12)
        run_mat3 = p_mat3.add_run(f"Matrícula nº {c_matr}")
        run_mat3.font.name = 'Aptos'
        run_mat3.font.size = Pt(11)

    # Por definição padrão de design, as assinaturas sempre vêm antes dos apêndices de fotos
    render_assinaturas_fn()
    render_apendices_fn()

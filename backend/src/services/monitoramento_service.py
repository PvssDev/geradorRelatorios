# -*- coding: utf-8 -*-
import base64
import io
import os
import tempfile
from typing import Any, BinaryIO, Dict, List
from monitoramento_utils import (
    contar_registros_quadros_anterior,
    extrair_metadados_anterior,
    extrair_ncs_e_fotos_anterior,
)
from services.previous_report.previous_report_audit_service import (
    extrair_ncs_e_fotos_anterior as extrair_itens_completos_docx,
)
from services.image_service import comprimir_imagem_para_word


def _calcular_display_labels(items: List[Dict[str, Any]]) -> None:
    """
    Adiciona o rótulo 'display_label' desambiguado ("{id_nc} - {trecho}" ou "{id_nc} - {trecho} (N)")
    em cada item extraído do monitoramento anterior.
    """
    label_counts: Dict[str, int] = {}
    for item in items:
        id_nc = str(item.get("id_nc", "")).strip()
        t = str(item.get("trecho", "")).strip()
        if len(t) > 35:
            t = t[:32] + "..."
        base_label = f"{id_nc} - {t}"
        label_counts[base_label] = label_counts.get(base_label, 0) + 1

    label_current_indices: Dict[str, int] = {}
    for item in items:
        id_nc = str(item.get("id_nc", "")).strip()
        t = str(item.get("trecho", "")).strip()
        if len(t) > 35:
            t = t[:32] + "..."
        base_label = f"{id_nc} - {t}"
        total = label_counts[base_label]
        if total > 1:
            idx_l = label_current_indices.get(base_label, 0) + 1
            label_current_indices[base_label] = idx_l
            item["display_label"] = f"{base_label} ({idx_l})"
        else:
            item["display_label"] = base_label


def processar_documento_monitoramento_anterior(file_bytes: bytes, filename: str = "anterior.docx") -> Dict[str, Any]:
    """
    Processa um arquivo .docx de monitoramento/fiscalização anterior de forma 100% stateless e
    aderente à LGPD (em diretório temporário autodestrutivo), retornando:
    - metadados extraídos (N_prev, N_curr, ctr_num, processo_sei_prev, etc.)
    - itens_pendentes com foto antiga convertida em Base64 data URL e nome determinístico.
    """
    stream = io.BytesIO(file_bytes)
    stream.name = filename

    metadados = extrair_metadados_anterior(stream)
    total_registros_quadros = contar_registros_quadros_anterior(stream)
    itens_serializados: List[Dict[str, Any]] = []

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp_dir:
        raw_items = extrair_ncs_e_fotos_anterior(stream, output_dir=temp_dir)
        _calcular_display_labels(raw_items)
        # Orçamento dinâmico por foto para manter o JSON de resposta < 4.5 MB na Vercel
        max_kb_per_photo = min(120, max(18, 2500 // max(1, len(raw_items))))
        thumb_max_dim = 560 if len(raw_items) > 20 else 900

        for item in raw_items:
            photo_path = item.get("old_photo_path", "")
            photo_name = os.path.basename(photo_path) if photo_path else ""
            photo_b64_url = ""

            if photo_path and os.path.exists(photo_path):
                with open(photo_path, "rb") as f:
                    raw_bytes = f.read()
                try:
                    compressed_bytes = comprimir_imagem_para_word(
                        raw_bytes, max_kb=max_kb_per_photo, max_dim=thumb_max_dim
                    )
                    mime = "image/jpeg"
                except Exception:
                    compressed_bytes = raw_bytes
                    ext = os.path.splitext(photo_name)[1].lower()
                    mime = "image/png" if ext == ".png" else "image/jpeg"
                b64_str = base64.b64encode(compressed_bytes).decode("utf-8")
                photo_b64_url = f"data:{mime};base64,{b64_str}"

            itens_serializados.append({
                "id_nc": item.get("id_nc", ""),
                "constatacao": item.get("constatacao", ""),
                "pista": item.get("pista", ""),
                "trecho": item.get("trecho", ""),
                "old_legend": item.get("old_legend", ""),
                "old_photo_path": photo_name,
                "old_photo_b64": photo_b64_url,
                "display_label": item.get("display_label", item.get("id_nc", "Sem Identificação"))
            })

    if metadados.get("is_fiscalizacao"):
        tipo_doc = "Fiscalização"
    elif isinstance(metadados.get("N_prev"), int):
        tipo_doc = "Monitoramento"
    else:
        tipo_doc = "Não identificado"

    metadados["tipo_documento"] = tipo_doc
    metadados["total_registros_encontrados"] = total_registros_quadros
    metadados["total_pendencias_extraidas"] = len(itens_serializados)
    metadados["total_fotos_extraidas"] = sum(
        1 for it in itens_serializados if it.get("old_photo_b64")
    )

    return {
        "metadados": metadados,
        "itens_pendentes": itens_serializados
    }


def _bytes_para_data_url(raw_bytes: bytes | None, filename: str, max_kb: int, max_dim: int) -> str:
    if not raw_bytes:
        return ""
    try:
        compressed = comprimir_imagem_para_word(raw_bytes, max_kb=max_kb, max_dim=max_dim)
        mime = "image/jpeg"
    except Exception:
        compressed = raw_bytes
        ext = os.path.splitext(filename)[1].lower()
        mime = "image/png" if ext == ".png" else "image/jpeg"
    b64 = base64.b64encode(compressed).decode("utf-8")
    return f"data:{mime};base64,{b64}"


def extrair_vistoria_fechada_de_docx(file_bytes: bytes, filename: str = "relatorio.docx") -> Dict[str, Any]:
    """Extrai resumo completo (NCs, PAs, fotos anterior e posterior) de um .docx para importação em Vistorias Fechadas."""
    stream = io.BytesIO(file_bytes)
    stream.name = filename
    metadados = extrair_metadados_anterior(stream)
    eh_monitoramento = bool(
        isinstance(metadados.get("N_prev"), int) and not metadados.get("is_fiscalizacao")
    )
    stream.seek(0)
    raw_items = extrair_itens_completos_docx(
        stream,
        incluir_sanadas=True,
        extrair_par_anterior_posterior=eh_monitoramento,
    )

    if not eh_monitoramento:
        dedup_items: List[Dict[str, Any]] = []
        idx_por_id: Dict[str, int] = {}
        for it in raw_items:
            id_key = str(it.get("id_nc") or "").strip().upper()
            eh_codigo_real = bool(id_key) and not id_key.startswith("NC_")
            if eh_codigo_real and id_key in idx_por_id:
                # Em fiscalização com fotos relacionadas, mantém a última/direita daquela NC
                dedup_items[idx_por_id[id_key]] = it
            else:
                if eh_codigo_real:
                    idx_por_id[id_key] = len(dedup_items)
                dedup_items.append(it)
        raw_items = dedup_items

    _calcular_display_labels(raw_items)

    max_kb = min(110, max(16, 2200 // max(1, len(raw_items))))
    max_dim = 560 if len(raw_items) > 20 else 900

    itens: List[Dict[str, Any]] = []
    total_ncs = 0
    total_pas = 0
    total_fotos = 0

    for item in raw_items:
        id_nc = str(item.get("id_nc", "")).strip()
        constatacao = str(item.get("constatacao", "")).strip()
        leg_post = str(item.get("old_legend", "")).strip()
        leg_ant = str(item.get("anterior_legend", "")).strip()
        texto_tipo = f"{id_nc} {constatacao} {leg_post}".upper()
        eh_pa = (
            id_nc.upper().startswith("PA")
            or ".PA" in id_nc.upper()
            or "PONTO DE ATEN" in texto_tipo
        )
        if eh_pa:
            total_pas += 1
        else:
            total_ncs += 1

        post_nome = str(item.get("nome_arquivo") or item.get("old_photo_path") or "")
        post_b64 = _bytes_para_data_url(item.get("old_photo_bytes"), post_nome, max_kb, max_dim)
        ant_nome = str(item.get("anterior_photo_name") or "") if eh_monitoramento else ""
        ant_b64 = (
            _bytes_para_data_url(item.get("anterior_photo_bytes"), ant_nome, max_kb, max_dim)
            if eh_monitoramento
            else ""
        )

        if post_b64:
            total_fotos += 1
        if ant_b64:
            total_fotos += 1

        itens.append({
            "id_nc": id_nc,
            "tipo": "PA" if eh_pa else "NC",
            "constatacao": constatacao,
            "pista": str(item.get("pista", "")),
            "trecho": str(item.get("trecho", "")),
            "situacao": str(item.get("situacao", "Pendente")),
            "legenda_posterior": leg_post,
            "foto_posterior_nome": post_nome,
            "foto_posterior_b64": post_b64,
            "legenda_anterior": leg_ant if eh_monitoramento else "",
            "foto_anterior_nome": ant_nome,
            "foto_anterior_b64": ant_b64,
            "display_label": item.get("display_label", id_nc or "Sem Identificação"),
        })

    texto_conc = f"{filename} {' '.join(it['id_nc'] for it in itens[:5])}".upper()
    concessao_sugerida = "CRC" if "CRC" in texto_conc else ("SOCICAM" if ("SOCICAM" in texto_conc or "TIP" in texto_conc or "GAR" in texto_conc) else "CRA")

    metadados["tipo_documento"] = "Monitoramento" if eh_monitoramento else "Fiscalização"
    return {
        "metadados": metadados,
        "resumo": {
            "total_ncs": total_ncs,
            "total_pas": total_pas,
            "total_fotos": total_fotos,
            "eh_monitoramento": eh_monitoramento,
            "concessao_sugerida": concessao_sugerida,
            "modalidade_sugerida": "Monitoramento" if eh_monitoramento else "Fiscalização",
        },
        "itens": itens,
    }


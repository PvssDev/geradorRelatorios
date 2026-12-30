# -*- coding: utf-8 -*-
"""Serviço de orquestração de vistorias sincronizadas, mídia no Storage e ciclo de fechamento."""

import base64
from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from fastapi import HTTPException, Request

from core.rules.auth_sync_rules import (
    aplicar_nome_em_payload_json,
    eh_vistoria_fechada,
    identificar_fechadas_para_arquivar_midia,
    resolver_nome_unico_vistoria,
    sugerir_proximo_fechamento,
)
from server.auth_sync_schemas import ImportarVistoriaFechadaDocxSchema
from services.backup_service import normalizar_nome_pasta_vistoria
from services.supabase_gateway import HttpSupabaseGateway


def client_ip(request: Request) -> str:
    """Extrai o IP de origem considerando proxy reverso (X-Forwarded-For)."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


def garantir_nao_fechada(vistoria: Dict[str, Any]) -> None:
    """Impede mutações diretas em vistorias já fechadas."""
    if eh_vistoria_fechada(vistoria):
        raise HTTPException(
            status_code=409,
            detail="Vistoria fechada não pode ser aberta ou alterada. Solicite a quebra em Vistorias Fechadas.",
        )


def recuperar_fotos_storage_se_vazio(
    gateway: HttpSupabaseGateway,
    vistoria_id: str,
    vistoria: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Recupera fotos órfãs no Storage quando vistorias_fotos_temp estiver vazia."""
    fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
    if fotos:
        return fotos

    candidatos_prefix: List[str] = []
    id_fisc = str(vistoria.get("id_fiscalizacao") or "").strip()
    is_gdrive = bool(getattr(gateway, "is_gdrive_active", lambda: False)())
    if is_gdrive:
        nome_pasta = normalizar_nome_pasta_vistoria(id_fisc, vistoria_id)
        candidatos_prefix.extend(
            [
                f"abertas/{nome_pasta}/fotos",
                f"fechadas/{nome_pasta}/fotos",
                f"backup/abertas/{nome_pasta}/fotos",
                f"backup/fechadas/{nome_pasta}/fotos",
            ]
        )
        if id_fisc and id_fisc != nome_pasta:
            nome_fisc_safe = normalizar_nome_pasta_vistoria(id_fisc, id_fisc)
            candidatos_prefix.extend(
                [
                    f"abertas/{nome_fisc_safe}/fotos",
                    f"fechadas/{nome_fisc_safe}/fotos",
                    f"backup/abertas/{nome_fisc_safe}/fotos",
                    f"backup/fechadas/{nome_fisc_safe}/fotos",
                ]
            )
    candidatos_prefix.append(vistoria_id)
    if id_fisc and id_fisc != vistoria_id:
        candidatos_prefix.append(id_fisc)

    objetos: List[Dict[str, Any]] = []
    prefixo_usado = vistoria_id
    for pref in candidatos_prefix:
        encontrados = [
            o
            for o in gateway.list_storage_objects(pref)
            if str(o.get("mimeType") or "") != "application/vnd.google-apps.folder"
        ]
        if encontrados:
            objetos = sorted(
                encontrados,
                key=lambda o: str(o.get("created_at") or o.get("createdTime") or o.get("name") or ""),
            )
            prefixo_usado = pref
            break

    if not objetos:
        return []

    pj = vistoria.get("payload_json") or {}
    regs = pj.get("registros_nc") if isinstance(pj, dict) else None
    usa_padrao_foto_seq = isinstance(regs, list) and any(
        isinstance(r, dict) and str(r.get("Foto") or "").startswith("FOTO_")
        for r in regs
    )

    usou_gdrive_path = is_gdrive and prefixo_usado.startswith(("abertas/", "fechadas/", "backup/"))
    recuperadas: List[Dict[str, Any]] = []
    for idx, obj in enumerate(objetos, start=1):
        nome_obj = str(obj["name"])
        ext = nome_obj.rsplit(".", 1)[-1] if "." in nome_obj else "jpg"
        nome_arquivo = f"FOTO_{idx:03d}.{ext}" if usa_padrao_foto_seq else nome_obj
        tamanho_bytes = (obj.get("metadata") or {}).get("size") or 0
        storage_key = f"gdrive:{obj['id']}" if usou_gdrive_path else f"{prefixo_usado}/{nome_obj}"
        recuperadas.append(
            {
                "id": str(obj["id"]),
                "vistoria_id": vistoria_id,
                "storage_key": storage_key,
                "nome_arquivo": nome_arquivo,
                "tamanho_kb": max(1, int(tamanho_bytes // 1024)) if tamanho_bytes else 0,
                "ocorrencia_numero": None,
            }
        )

    try:
        gateway.upsert_fotos_temp(recuperadas)
    except Exception:
        pass
    return recuperadas


def _coletar_nomes_fotos_referenciadas(payload_json: Dict[str, Any]) -> set[str]:
    """Extrai nomes de arquivos de fotos referenciados em registros_nc, ocorrencias e old_photos_to_match."""
    referenciadas: set[str] = set()

    def _adicionar_valor(raw: Any) -> None:
        texto = str(raw or "").strip()
        if not texto:
            return
        for parte in re.split(r"[,;\n]+", texto):
            limpo = parte.strip().lower()
            if not limpo:
                continue
            referenciadas.add(limpo)
            base = limpo.replace("\\", "/").rsplit("/", 1)[-1].strip()
            if base:
                referenciadas.add(base)

    for reg in payload_json.get("registros_nc") or []:
        if not isinstance(reg, dict):
            continue
        for chave in ("Foto", "foto", "Foto Nova", "foto_nova", "Foto Anterior", "foto_anterior"):
            _adicionar_valor(reg.get(chave))
    for oc in payload_json.get("ocorrencias") or []:
        if not isinstance(oc, dict):
            continue
        for chave in ("foto_nome", "foto", "foto_nova"):
            _adicionar_valor(oc.get(chave))
    for old_it in payload_json.get("old_photos_to_match") or []:
        if isinstance(old_it, dict):
            _adicionar_valor(old_it.get("old_photo_path"))
    return referenciadas


def expurgar_fotos_sobrando_ao_fechar(
    gateway: HttpSupabaseGateway,
    vistoria_id: str,
    payload_json: Dict[str, Any],
) -> int:
    """Remove do Storage e de vistorias_fotos_temp fotos não vinculadas a NCs/PAs."""
    referenciadas = _coletar_nomes_fotos_referenciadas(payload_json)
    fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
    if not fotos:
        return 0

    # Segurança: se não houver nenhuma foto vinculada em registros_nc/ocorrencias
    # (ex.: monitoramento fechado antes de vincular ocorrências ou apenas com fotos),
    # não expurga todas as fotos para evitar zerar a vistoria fechada.
    if not referenciadas:
        return len(fotos)

    sobrando = [
        f
        for f in fotos
        if str(f.get("nome_arquivo") or "").strip().lower() not in referenciadas
    ]
    # Se nenhuma foto da lista bater com referenciadas (ex.: apenas old_photo_path listado),
    # preserva as fotos novas enviadas em vez de apagar tudo para 0.
    if len(sobrando) == len(fotos):
        return len(fotos)

    if sobrando:
        storage_keys = [str(f["storage_key"]) for f in sobrando if f.get("storage_key")]
        foto_ids = [str(f["id"]) for f in sobrando if f.get("id")]
        if storage_keys:
            gateway.delete_storage_objects(storage_keys)
        if foto_ids:
            gateway.delete_fotos_temp_by_ids(foto_ids)
    return max(0, len(fotos) - len(sobrando))


def arquivar_midia_fechadas_superadas(
    gateway: HttpSupabaseGateway,
    nova_fechada: Dict[str, Any],
    fechadas_existentes: Optional[List[Dict[str, Any]]] = None,
) -> int:
    """
    Expurga as fotos de vistorias fechadas que já possuem >= 2 monitoramentos posteriores,
    mantendo todos os dados/achados intactos para consulta e dashboard.
    """
    from services.backup_service import normalizar_nome_pasta_vistoria, salvar_dados_vistoria_raiz

    if fechadas_existentes is None:
        todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
        fechadas_existentes = [r for r in todas if eh_vistoria_fechada(r)]

    superadas = identificar_fechadas_para_arquivar_midia(fechadas_existentes, nova_fechada)
    arquivadas = 0
    for item in superadas:
        vid = str(item.get("id") or "")
        if not vid:
            continue
        id_fisc = str(item.get("id_fiscalizacao") or vid)
        fotos = gateway.list_fotos_temp_by_vistoria(vid)
        storage_keys = [str(f.get("storage_key") or "") for f in fotos if f.get("storage_key")]
        if storage_keys:
            gateway.delete_storage_objects(storage_keys)
        if getattr(gateway, "is_gdrive_active", lambda: False)():
            nome_pasta = normalizar_nome_pasta_vistoria(id_fisc, vid)
            try:
                fotos_fid = gateway._drive._find_folder_path(["fechadas", nome_pasta, "fotos"])
                if fotos_fid:
                    gateway._drive.delete_folder_by_id(
                        fotos_fid, cache_prefix=f"fechadas/{nome_pasta}/fotos"
                    )
            except Exception:
                pass
        gateway.delete_fotos_temp_by_vistoria(vid)

        payload_novo = dict(item.get("payload_json") or {})
        fech = dict(payload_novo.get("fechamento") or {})
        fech["midia_arquivada"] = True
        fech["midia_arquivada_em"] = datetime.now(timezone.utc).isoformat()
        payload_novo["fechamento"] = fech
        old_list = payload_novo.get("old_photos_to_match")
        if isinstance(old_list, list):
            payload_novo["old_photos_to_match"] = [
                {**it, "old_photo_b64": ""} if isinstance(it, dict) else it
                for it in old_list
            ]

        gateway.update_vistoria_nome(
            vid,
            id_fisc,
            payload_novo,
            status_handoff="emitida",
            total_fotos=0,
        )
        salvar_dados_vistoria_raiz(
            gateway,
            categoria="fechadas",
            nome_vistoria=id_fisc,
            vistoria_id=vid,
            vistoria={**item, "payload_json": payload_novo, "total_fotos": 0},
            fotos=[],
            autor_usuario=str(item.get("autor_usuario") or "usuario"),
        )
        arquivadas += 1
    return arquivadas


def executar_quebra_vistoria(
    gateway: HttpSupabaseGateway,
    vistoria: Dict[str, Any],
) -> str:
    """Reverte uma vistoria fechada para Vistorias Abertas, preservando cópia em backup/fechadas."""
    from services.backup_service import (
        arquivar_vistoria_para_backup,
        normalizar_nome_pasta_vistoria,
        salvar_dados_vistoria_raiz,
    )

    vistoria_id = str(vistoria["id"])
    nome_fechado_atual = str(vistoria.get("id_fiscalizacao") or vistoria_id)
    fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
    autor_usuario = str(vistoria.get("autor_usuario") or "usuario")

    # Cópia de segurança da fechada em backup/fechadas/<nome> (TTL 24h)
    arquivar_vistoria_para_backup(
        gateway,
        categoria="fechadas",
        nome_vistoria=nome_fechado_atual,
        vistoria_id=vistoria_id,
        vistoria=vistoria,
        fotos=fotos,
        autor_usuario=autor_usuario,
        mover_da_raiz=False,
    )

    payload_json = dict(vistoria.get("payload_json") or {})
    fech = payload_json.pop("fechamento", None)
    nome_base = str((fech or {}).get("nome_original") or vistoria.get("id_fiscalizacao") or vistoria_id)
    abertas = [
        r
        for r in gateway.list_vistorias_transito(autor_id_filter=None)
        if not eh_vistoria_fechada(r) and str(r.get("id")) != vistoria_id
    ]
    nomes_existentes = [str(r.get("id_fiscalizacao") or "") for r in abertas]
    nome_restaurado = resolver_nome_unico_vistoria(nome_base, nomes_existentes)
    payload_json = aplicar_nome_em_payload_json(payload_json, nome_restaurado)
    gateway.update_vistoria_nome(vistoria_id, nome_restaurado, payload_json)

    nome_fechado_pasta = normalizar_nome_pasta_vistoria(nome_fechado_atual, vistoria_id)
    nome_aberto_pasta = normalizar_nome_pasta_vistoria(nome_restaurado, vistoria_id)
    storage_keys = [str(f.get("storage_key") or "") for f in fotos if f.get("storage_key")]
    gateway.move_vistoria_media_folder(
        source_candidates=[["fechadas", nome_fechado_pasta], ["fechadas", vistoria_id]],
        target_parent_parts=["abertas"],
        target_name=nome_aberto_pasta,
        touch_ttl=False,
        storage_keys=storage_keys,
    )
    salvar_dados_vistoria_raiz(
        gateway,
        categoria="abertas",
        nome_vistoria=nome_restaurado,
        vistoria_id=vistoria_id,
        vistoria={**vistoria, "id_fiscalizacao": nome_restaurado, "payload_json": payload_json},
        fotos=fotos,
        autor_usuario=autor_usuario,
    )
    return nome_restaurado


def promover_substituicao(
    gateway: HttpSupabaseGateway,
    alvo: Dict[str, Any],
    nova: Dict[str, Any],
    caller: Dict[str, Any],
) -> str:
    """Substitui uma vistoria fechada por uma nova candidata mantendo o nome oficial."""
    alvo_id = str(alvo["id"])
    nova_id = str(nova["id"])
    alvo_payload = dict(alvo.get("payload_json") or {})
    fech_alvo = dict(alvo_payload.get("fechamento") or {})
    nome_fechado = str(fech_alvo.get("nome_fechado") or alvo.get("id_fiscalizacao") or alvo_id)

    nova_payload = dict(nova.get("payload_json") or {})
    nova_payload.pop("aguardando_substituicao_de", None)
    nova_payload = aplicar_nome_em_payload_json(nova_payload, nome_fechado)
    nova_payload["fechamento"] = {
        **fech_alvo,
        "fechada": True,
        "nome_fechado": nome_fechado,
        "nome_original": str(nova.get("id_fiscalizacao") or nova_id),
        "fechada_por_id": str(caller["id"]),
        "fechada_por_nome": str(caller.get("nome_completo") or caller.get("usuario") or ""),
        "fechada_em": datetime.now(timezone.utc).isoformat(),
        "midia_arquivada": False,
        "pending_break": None,
        "pending_replace": None,
    }
    total_restantes = expurgar_fotos_sobrando_ao_fechar(gateway, nova_id, nova_payload)
    gateway.update_vistoria_nome(
        nova_id,
        nome_fechado,
        nova_payload,
        status_handoff="emitida",
        total_fotos=total_restantes,
    )

    fotos_alvo = gateway.list_fotos_temp_by_vistoria(alvo_id)
    storage_keys = [str(f.get("storage_key", "")) for f in fotos_alvo if f.get("storage_key")]
    gateway.claim_and_delete_vistoria_transito(alvo_id)
    if storage_keys:
        gateway.delete_storage_objects(storage_keys)
    return nome_fechado


def _decodificar_data_url(data_url: str) -> Tuple[bytes, str]:
    if not data_url:
        return b"", "image/jpeg"
    header, _, b64_part = data_url.partition(",")
    if not b64_part:
        b64_part = data_url
    mime = "image/png" if "image/png" in header else "image/jpeg"
    return base64.b64decode(b64_part), mime


def importar_vistoria_fechada_docx(
    gateway: HttpSupabaseGateway,
    payload: ImportarVistoriaFechadaDocxSchema,
    caller: Dict[str, Any],
    ip: str,
) -> Dict[str, Any]:
    """Cria uma vistoria fechada na nuvem a partir de um .docx extraído."""
    vistoria_id = f"v-imp-{uuid4().hex[:12]}"
    todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
    fechadas = [r for r in todas if eh_vistoria_fechada(r)]

    sug = sugerir_proximo_fechamento(
        {"id": vistoria_id, "concessao": payload.concessao, "modalidade": payload.modalidade},
        fechadas,
        payload.fiscalizacao_origem,
    )
    nome_fechado = str(sug["nome_fechado"])
    now_iso = datetime.now(timezone.utc).isoformat()
    autor_nome = str(caller.get("nome_completo") or caller.get("usuario") or "")

    fotos_temp: List[Dict[str, Any]] = []
    registros_nc: List[Dict[str, Any]] = []
    old_photos_to_match: List[Dict[str, Any]] = []

    for idx, item in enumerate(payload.itens, start=1):
        eh_pa = item.tipo.upper() == "PA"
        foto_post_nome = item.foto_posterior_nome or f"FOTO_{idx:03d}.jpg"

        if item.foto_posterior_b64:
            raw_bytes, mime = _decodificar_data_url(item.foto_posterior_b64)
            if raw_bytes:
                ext = "png" if "png" in mime else "jpg"
                storage_key = f"{vistoria_id}/{uuid4().hex}.{ext}"
                gateway.upload_storage_object(storage_key, raw_bytes, mime)
                fotos_temp.append({
                    "id": f"imp_post_{uuid4().hex[:10]}",
                    "vistoria_id": vistoria_id,
                    "storage_key": storage_key,
                    "nome_arquivo": foto_post_nome,
                    "tamanho_kb": max(1, len(raw_bytes) // 1024),
                    "ocorrencia_numero": idx,
                })

        if item.foto_anterior_b64:
            raw_ant, mime_ant = _decodificar_data_url(item.foto_anterior_b64)
            if raw_ant:
                ext_ant = "png" if "png" in mime_ant else "jpg"
                ant_nome = item.foto_anterior_nome or f"FOTO_{idx:03d}_ant.{ext_ant}"
                storage_key_ant = f"{vistoria_id}/{uuid4().hex}.{ext_ant}"
                gateway.upload_storage_object(storage_key_ant, raw_ant, mime_ant)
                fotos_temp.append({
                    "id": f"imp_ant_{uuid4().hex[:10]}",
                    "vistoria_id": vistoria_id,
                    "storage_key": storage_key_ant,
                    "nome_arquivo": ant_nome,
                    "tamanho_kb": max(1, len(raw_ant) // 1024),
                    "ocorrencia_numero": idx,
                })

        registros_nc.append({
            "ID da Fiscalização": nome_fechado,
            "Nº": str(idx),
            "Não Conformidade": "" if eh_pa else (item.constatacao or item.id_nc),
            "Ponto de Atenção": (item.constatacao or item.id_nc) if eh_pa else "",
            "Codificação": item.id_nc,
            "Identificação": item.id_nc,
            "Observações": item.constatacao,
            "Trecho": item.trecho,
            "Pista": item.pista,
            "Foto": foto_post_nome if item.foto_posterior_b64 else "",
            "Legenda da Foto": item.legenda_posterior,
            "Foto Anterior": item.foto_anterior_nome if item.foto_anterior_b64 else "",
            "Legenda Anterior": item.legenda_anterior,
            "Situação": item.situacao or "Pendente",
            "Origem": "Importada (.docx)",
        })

        if item.foto_posterior_b64:
            old_photos_to_match.append({
                "id_nc": item.id_nc,
                "constatacao": item.constatacao,
                "pista": item.pista,
                "trecho": item.trecho,
                "old_legend": item.legenda_posterior,
                "old_photo_path": foto_post_nome,
                "old_photo_b64": item.foto_posterior_b64,
                "display_label": item.display_label or item.id_nc,
            })

    cabecalho = {
        "ID da Fiscalização": nome_fechado,
        "Cidade": "",
        "Local": payload.local or (payload.itens[0].trecho if payload.itens else ""),
        "Data da Fiscalização": now_iso[:10],
        "Hora da Fiscalização": "",
        "Responsável Técnico": autor_nome,
        "Coordenador": "",
        "Contrato": str(payload.metadados.get("ctr_num") or ""),
        "Tipo de Fiscalização": payload.modalidade,
    }

    payload_json = {
        "cabecalho": cabecalho,
        "registros_nc": registros_nc,
        "old_photos_to_match": old_photos_to_match,
        "metadados_docx": payload.metadados,
        "fechamento": {
            "fechada": True,
            "fechada_em": now_iso,
            "fechada_por_id": str(caller["id"]),
            "fechada_por_nome": autor_nome,
            "ano": sug["ano"],
            "numero_seq": sug.get("numero_seq"),
            "fiscalizacao_origem": sug.get("fiscalizacao_origem"),
            "ciclo": sug.get("ciclo"),
            "nome_fechado": nome_fechado,
            "nome_original": nome_fechado,
            "importada_docx": True,
        },
    }

    saved = gateway.upsert_vistoria_transito({
        "id": vistoria_id,
        "id_fiscalizacao": nome_fechado,
        "autor_id": str(caller["id"]),
        "concessao": payload.concessao,
        "modalidade": payload.modalidade,
        "status_handoff": "emitida",
        "payload_json": payload_json,
        "total_fotos": len(fotos_temp),
        "atualizado_em": now_iso,
    })

    if fotos_temp:
        gateway.upsert_fotos_temp(fotos_temp)

    arquivar_midia_fechadas_superadas(gateway, saved, fechadas)

    gateway.insert_audit_log(
        ator_id=str(caller["id"]),
        acao="VISTORIA_FECHADA_IMPORTADA_DOCX",
        alvo=vistoria_id,
        ip=ip,
        detalhes={
            "id_fiscalizacao": nome_fechado,
            "concessao": payload.concessao,
            "modalidade": payload.modalidade,
            "total_fotos": len(fotos_temp),
            "total_itens": len(registros_nc),
        },
    )
    return {
        "ok": True,
        "vistoria": saved,
        "id_fiscalizacao": nome_fechado,
        "total_fotos": len(fotos_temp),
    }

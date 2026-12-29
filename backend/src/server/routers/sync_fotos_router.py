# -*- coding: utf-8 -*-
"""Sub-router de mídia no Storage, notificações, push tokens e acervo de monitoramento."""

from concurrent.futures import ThreadPoolExecutor
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field

from core.rules.auth_sync_rules import (
    PRESIGN_EXPIRES_SECONDS,
    filtrar_e_formatar_notificacoes,
    gerar_storage_key_segura,
    montar_acervo_monitoramento_nuvem,
    pode_aprovar_acessos,
    validar_presign_upload,
)
from server.auth_sync_schemas import (
    ConcessaoLiteral,
    PresignUploadBatchRequestSchema,
    PresignUploadBatchResponseItemSchema,
    PresignUploadBatchResponseSchema,
    PresignUploadRequestSchema,
    PresignUploadResponseSchema,
    PushTokenRequestSchema,
)
from server.dependencies.auth_deps import get_authenticated_perfil, verificar_origem_confiavel
from services.backup_service import normalizar_nome_pasta_vistoria
from services.supabase_gateway import HttpSupabaseGateway, SupabaseGatewayError, get_supabase_gateway
from services.sync_vistorias_service import garantir_nao_fechada, recuperar_fotos_storage_se_vazio

router = APIRouter(prefix="/api/sync", tags=["sync-fotos-notificacoes"])


class NotificarAtualizacaoRequestSchema(BaseModel):
    versao: str = Field(..., min_length=3, max_length=32)
    resumo: Optional[str] = Field(default=None, max_length=240)


@router.post(
    "/presign-upload",
    response_model=PresignUploadResponseSchema,
    dependencies=[Depends(verificar_origem_confiavel)],
)
def emitir_presigned_upload(
    payload: PresignUploadRequestSchema,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    erro = validar_presign_upload(
        nome_arquivo=payload.nome_arquivo,
        content_type=payload.content_type,
        tamanho_kb=payload.tamanho_kb,
    )
    if erro:
        raise HTTPException(status_code=422, detail=erro)

    try:
        vistoria_existente = gateway.get_vistoria_transito(payload.vistoria_id)
        if (
            vistoria_existente
            and str(vistoria_existente.get("autor_id")) != str(caller["id"])
            and not pode_aprovar_acessos(caller["role"])
        ):
            raise HTTPException(status_code=403, detail="Sem permissão para anexar fotos nesta vistoria.")

        storage_key = gerar_storage_key_segura(payload.vistoria_id)
        try:
            upload_url = gateway.create_presigned_upload_url(storage_key, tamanho_kb=payload.tamanho_kb)
        except TypeError:
            upload_url = gateway.create_presigned_upload_url(storage_key)
        return PresignUploadResponseSchema(
            storage_key=storage_key,
            upload_url=upload_url,
            expires_in=PRESIGN_EXPIRES_SECONDS,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post(
    "/presign-upload-batch",
    response_model=PresignUploadBatchResponseSchema,
    dependencies=[Depends(verificar_origem_confiavel)],
)
def emitir_presigned_upload_lote(
    payload: PresignUploadBatchRequestSchema,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    for arq in payload.arquivos:
        erro = validar_presign_upload(
            nome_arquivo=arq.nome_arquivo,
            content_type=arq.content_type,
            tamanho_kb=arq.tamanho_kb,
        )
        if erro:
            raise HTTPException(status_code=422, detail=erro)

    try:
        vistoria_existente = gateway.get_vistoria_transito(payload.vistoria_id)
        if (
            vistoria_existente
            and str(vistoria_existente.get("autor_id")) != str(caller["id"])
            and not pode_aprovar_acessos(caller["role"])
        ):
            raise HTTPException(status_code=403, detail="Sem permissão para anexar fotos nesta vistoria.")

        gateway.restore_vistoria_media_from_backup(payload.vistoria_id)
        chaves = [gerar_storage_key_segura(payload.vistoria_id) for _ in payload.arquivos]
        total_bytes = sum(int(arq.tamanho_kb) for arq in payload.arquivos) * 1024
        batch_fn = getattr(gateway, "create_presigned_upload_urls_batch", None)
        if callable(batch_fn):
            try:
                urls_map = batch_fn(chaves, total_bytes=total_bytes)
            except TypeError:
                urls_map = batch_fn(chaves)
        else:
            urls_map = {k: gateway.create_presigned_upload_url(k) for k in chaves}

        itens = [
            PresignUploadBatchResponseItemSchema(
                nome_arquivo=arq.nome_arquivo,
                storage_key=key,
                upload_url=urls_map[key],
                expires_in=PRESIGN_EXPIRES_SECONDS,
            )
            for arq, key in zip(payload.arquivos, chaves)
        ]
        return PresignUploadBatchResponseSchema(itens=itens)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post(
    "/vistorias/{vistoria_id}/fotos-lote",
    dependencies=[Depends(verificar_origem_confiavel)],
)
async def upload_fotos_lote_proxy(
    vistoria_id: str,
    id_fiscalizacao: Optional[str] = Form(default=None),
    files: List[UploadFile] = File(...),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Recebe mini-lote de fotos comprimidas e envia ao provedor ativo (Google Drive/S3) via fila global."""
    if not files or len(files) > 12:
        raise HTTPException(status_code=422, detail="Envie entre 1 e 12 fotos por lote.")

    try:
        vistoria_existente = gateway.get_vistoria_transito(vistoria_id)
        if (
            vistoria_existente
            and str(vistoria_existente.get("autor_id")) != str(caller["id"])
            and not pode_aprovar_acessos(caller["role"])
        ):
            raise HTTPException(status_code=403, detail="Sem permissão para anexar fotos nesta vistoria.")

        nome_pasta = normalizar_nome_pasta_vistoria(
            id_fiscalizacao or (vistoria_existente or {}).get("id_fiscalizacao"),
            vistoria_id,
        )
        gateway.restore_vistoria_media_from_backup(
            vistoria_id, categoria="abertas", nome_vistoria=nome_pasta
        )
        itens_leitura: List[tuple[str, str, int, bytes, str]] = []
        for upload in files:
            nome_arq = str(upload.filename or "foto.jpg")
            content_type = str(upload.content_type or "image/jpeg")
            raw_bytes = await upload.read()
            if len(raw_bytes) > 500 * 1024:
                from services.image_service import comprimir_imagem_para_word

                raw_bytes = comprimir_imagem_para_word(raw_bytes, max_kb=480)
                content_type = "image/jpeg"
            tamanho_kb = max(1, (len(raw_bytes) + 1023) // 1024)
            erro = validar_presign_upload(
                nome_arquivo=nome_arq,
                content_type=content_type,
                tamanho_kb=tamanho_kb,
            )
            if erro:
                raise HTTPException(status_code=422, detail=erro)
            key_sugerida = (
                f"abertas/{nome_pasta}/fotos/{uuid.uuid4().hex}.jpg"
                if getattr(gateway, "is_gdrive_active", lambda: False)()
                else gerar_storage_key_segura(vistoria_id)
            )
            itens_leitura.append((nome_arq, content_type, tamanho_kb, raw_bytes, key_sugerida))

        def _enviar_uma(item: tuple[str, str, int, bytes, str]) -> Dict[str, Any]:
            nome_arq, ctype, tam_kb, dados, key_sugerida = item
            chave_final = gateway.upload_storage_object(key_sugerida, dados, content_type=ctype)
            return {
                "nome_arquivo": nome_arq,
                "storage_key": chave_final,
                "tamanho_kb": tam_kb,
            }

        with ThreadPoolExecutor(max_workers=min(8, len(itens_leitura))) as pool:
            resultados = list(pool.map(_enviar_uma, itens_leitura))

        return {"vistoria_id": vistoria_id, "itens": resultados}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias/{vistoria_id}/fotos-urls")
def obter_urls_assinadas_vistoria(
    vistoria_id: str,
    para_copia: bool = Query(default=False),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        if not para_copia:
            garantir_nao_fechada(vistoria)
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if para_copia:
            if vistoria.get("status_handoff") == "em_revisao" and not is_owner:
                raise HTTPException(
                    status_code=409,
                    detail="Vistoria está em edição no momento e não pode ser copiada.",
                )
        elif not is_owner and not pode_aprovar_acessos(caller["role"]):
            raise HTTPException(status_code=403, detail="Sem permissão para acessar as fotos desta vistoria.")

        fotos = recuperar_fotos_storage_se_vazio(gateway, vistoria_id, vistoria)
        storage_keys = [str(f["storage_key"]) for f in fotos if f.get("storage_key")]
        batch_fn = getattr(gateway, "create_presigned_download_urls_batch", None)
        if callable(batch_fn):
            urls_map = batch_fn(storage_keys, expires_in=PRESIGN_EXPIRES_SECONDS)
        else:
            urls_map = {
                k: gateway.create_presigned_download_url(k, expires_in=PRESIGN_EXPIRES_SECONDS)
                for k in storage_keys
            }
        assinadas = [
            {
                "id": f["id"],
                "nome_arquivo": f["nome_arquivo"],
                "ocorrencia_numero": f.get("ocorrencia_numero"),
                "tamanho_kb": f["tamanho_kb"],
                "download_url": urls_map[str(f["storage_key"])],
                "expires_in": PRESIGN_EXPIRES_SECONDS,
            }
            for f in fotos
            if f.get("storage_key") in urls_map
        ]
        return {"vistoria_id": vistoria_id, "fotos": assinadas}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias/{vistoria_id}/fotos/{foto_id}/conteudo")
def baixar_conteudo_foto_vistoria(
    vistoria_id: str,
    foto_id: str,
    para_copia: bool = Query(default=False),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        if not para_copia:
            garantir_nao_fechada(vistoria)
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if para_copia:
            if vistoria.get("status_handoff") == "em_revisao" and not is_owner:
                raise HTTPException(
                    status_code=409,
                    detail="Vistoria está em edição no momento e não pode ser copiada.",
                )
        elif not is_owner and not pode_aprovar_acessos(caller["role"]):
            raise HTTPException(status_code=403, detail="Sem permissão para acessar esta foto.")

        fotos = recuperar_fotos_storage_se_vazio(gateway, vistoria_id, vistoria)
        foto = next((f for f in fotos if str(f.get("id")) == str(foto_id)), None)
        if not foto or not foto.get("storage_key"):
            raise HTTPException(status_code=404, detail="Foto não encontrada.")

        conteudo, content_type = gateway.download_storage_object(str(foto["storage_key"]))
        return Response(
            content=conteudo,
            media_type=content_type,
            headers={"Cache-Control": "private, max-age=300"},
        )
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/notificacoes")
def listar_notificacoes_app(
    desde: Optional[str] = None,
    limit: int = 35,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        logs = gateway.list_audit_logs_notificacoes(limit=limit, desde_iso=desde)
        mapa = gateway.list_perfis_mapa()
        itens = filtrar_e_formatar_notificacoes(
            audit_logs=logs,
            mapa_perfis=mapa,
            caller_id=str(caller["id"]),
            caller_role=str(caller["role"]),
        )
        return {"notificacoes": itens}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/push-token")
def registrar_push_token(
    payload: PushTokenRequestSchema,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        gateway.upsert_push_token(
            user_id=str(caller["id"]),
            expo_push_token=payload.expo_push_token.strip(),
            plataforma=payload.plataforma.strip() or "android",
        )
        return {"ok": True}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/notificar-atualizacao")
def notificar_atualizacao_app(
    payload: NotificarAtualizacaoRequestSchema,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Dispara push FCM de alta prioridade para todos os dispositivos avisando de nova versão OTA."""
    if caller.get("role") != "adm":
        raise HTTPException(status_code=403, detail="Apenas o ADM pode notificar atualização do aplicativo.")
    try:
        tokens = gateway.list_push_tokens_by_roles()
        corpo = (
            payload.resumo.strip()
            if payload.resumo and payload.resumo.strip()
            else f"Nova versão v{payload.versao.strip()} disponível. Abra o app com internet para atualizar."
        )
        gateway.enviar_expo_push(
            tokens,
            f"Atualização v{payload.versao.strip()} disponível",
            corpo,
            {"tipo": "atualizacao", "versao": payload.versao.strip()},
        )
        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="APP_ATUALIZACAO_DISPONIVEL",
            alvo=payload.versao.strip(),
            ip="admin-push",
            detalhes={"versao": payload.versao.strip(), "tokens_notificados": len(tokens)},
        )
        return {"ok": True, "tokens_notificados": len(tokens)}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/monitoramento/acervo")
def listar_acervo_monitoramento(
    concessao: Optional[ConcessaoLiteral] = None,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Lista fiscalizações e monitoramentos da nuvem organizados com NCs e URLs assinadas."""
    try:
        vistorias = gateway.list_vistorias_para_acervo(concessao=concessao)
        ids = [str(v.get("id") or "") for v in vistorias if v.get("id")]
        fotos_map = gateway.list_fotos_temp_by_vistorias(ids)
        itens = montar_acervo_monitoramento_nuvem(
            vistorias=vistorias,
            fotos_por_vistoria=fotos_map,
            url_signer=lambda key: gateway.create_presigned_download_url(
                key, expires_in=PRESIGN_EXPIRES_SECONDS
            ),
        )
        return {"vistorias": itens}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/storage-quota")
def obter_status_cota_storage(
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Retorna o estado atual da trava preventiva de cota do Cloud Storage (R2/B2)."""
    _ = caller
    return gateway.get_storage_quota_status()


@router.post("/storage-quota/unlock")
def destravar_cota_storage(
    reset_counters: bool = Query(default=False),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Libera manualmente a trava preventiva do Cloud Storage (somente ADM)."""
    if str(caller.get("role") or "").lower() != "adm":
        raise HTTPException(status_code=403, detail="Apenas ADM pode destravar a cota do Storage.")
    status = gateway.unlock_storage_quota(reset_monthly_counters=reset_counters)
    gateway.insert_audit_log(
        ator_id=str(caller["id"]),
        acao="STORAGE_QUOTA_UNLOCK",
        alvo="storage_r2_quota_guard_v1",
        ip="admin-quota",
        detalhes={"reset_counters": reset_counters},
    )
    return status

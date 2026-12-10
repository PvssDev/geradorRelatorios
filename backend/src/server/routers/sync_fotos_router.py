# -*- coding: utf-8 -*-
"""Sub-router de mídia no Storage, notificações, push tokens e acervo de monitoramento."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response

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
    PresignUploadRequestSchema,
    PresignUploadResponseSchema,
    PushTokenRequestSchema,
)
from server.dependencies.auth_deps import get_authenticated_perfil, verificar_origem_confiavel
from services.supabase_gateway import HttpSupabaseGateway, SupabaseGatewayError, get_supabase_gateway
from services.sync_vistorias_service import garantir_nao_fechada, recuperar_fotos_storage_se_vazio

router = APIRouter(prefix="/api/sync", tags=["sync-fotos-notificacoes"])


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
        assinadas = [
            {
                "id": f["id"],
                "nome_arquivo": f["nome_arquivo"],
                "ocorrencia_numero": f.get("ocorrencia_numero"),
                "tamanho_kb": f["tamanho_kb"],
                "download_url": gateway.create_presigned_download_url(
                    str(f["storage_key"]),
                    expires_in=PRESIGN_EXPIRES_SECONDS,
                ),
                "expires_in": PRESIGN_EXPIRES_SECONDS,
            }
            for f in fotos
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
        return Response(content=conteudo, media_type=content_type)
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

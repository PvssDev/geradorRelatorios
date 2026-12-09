# -*- coding: utf-8 -*-
"""Router FastAPI de Sincronização Mobile <-> Web e Emissão de Presigned URLs
para o Bucket Privado (vistorias-temp) com validação dos 6 Estados Regulatórios.
"""

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from core.rules.auth_sync_rules import (
    PRESIGN_EXPIRES_SECONDS,
    extrair_registros_historico_achados,
    filtrar_e_formatar_notificacoes,
    gerar_storage_key_segura,
    montar_acervo_monitoramento_nuvem,
    pode_aprovar_acessos,
    resolver_nome_unico_vistoria,
    validar_payload_vistoria_seis_estados,
    validar_presign_upload,
)
from server.auth_sync_schemas import (
    AtribuirVistoriaRequestSchema,
    ConcessaoLiteral,
    ModalidadeLiteral,
    PresignUploadRequestSchema,
    PresignUploadResponseSchema,
    PushTokenRequestSchema,
    RenomearVistoriaRequestSchema,
    VistoriaSyncRequestSchema,
)
from server.dependencies.auth_deps import get_authenticated_perfil, verificar_origem_confiavel
from services.supabase_gateway import HttpSupabaseGateway, SupabaseGatewayError, get_supabase_gateway

router = APIRouter(prefix="/api/sync", tags=["sync"])


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


@router.post("/presign-upload", response_model=PresignUploadResponseSchema, dependencies=[Depends(verificar_origem_confiavel)])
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


@router.post("/vistorias", dependencies=[Depends(verificar_origem_confiavel)])
def sincronizar_vistoria_finalizada(
    payload: VistoriaSyncRequestSchema,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    erro_dominio = validar_payload_vistoria_seis_estados(
        concessao=payload.concessao,
        modalidade=payload.modalidade,
        payload_json=payload.payload_json,
    )
    if erro_dominio:
        raise HTTPException(status_code=422, detail=erro_dominio)

    prefixo_esperado = f"{payload.id}/"
    for foto in payload.fotos:
        if not foto.storage_key.startswith(prefixo_esperado) or ".." in foto.storage_key:
            raise HTTPException(
                status_code=422,
                detail=f"Chave de storage inválida para a vistoria ({foto.nome_arquivo}).",
            )

    try:
        existente = gateway.get_vistoria_transito(payload.id)
        if (
            existente
            and str(existente.get("autor_id")) != str(caller["id"])
            and not pode_aprovar_acessos(caller["role"])
        ):
            raise HTTPException(status_code=403, detail="Sem permissão para sobrescrever esta vistoria.")

        autor_id = str(existente["autor_id"]) if existente else str(caller["id"])
        todas_nuvem = gateway.list_vistorias_transito()
        nomes_outros = [
            str(item.get("id_fiscalizacao", ""))
            for item in todas_nuvem
            if str(item.get("id")) != payload.id
        ]
        id_fiscalizacao_final = resolver_nome_unico_vistoria(
            payload.id_fiscalizacao,
            nomes_outros,
        )

        payload_json_ajustado = dict(payload.payload_json)
        if id_fiscalizacao_final != payload.id_fiscalizacao:
            fisc_dict = payload_json_ajustado.get("fiscalizacao")
            if isinstance(fisc_dict, dict):
                payload_json_ajustado["fiscalizacao"] = {
                    **fisc_dict,
                    "ID da Fiscalização": id_fiscalizacao_final,
                }
            recs = payload_json_ajustado.get("registros_nc")
            if isinstance(recs, list):
                payload_json_ajustado["registros_nc"] = [
                    {**r, "ID da Fiscalização": id_fiscalizacao_final}
                    if isinstance(r, dict)
                    else r
                    for r in recs
                ]

        saved = gateway.upsert_vistoria_transito(
            {
                "id": payload.id,
                "id_fiscalizacao": id_fiscalizacao_final,
                "autor_id": autor_id,
                "concessao": payload.concessao,
                "modalidade": payload.modalidade,
                "status_handoff": "aguardando_web",
                "payload_json": payload_json_ajustado,
                "total_fotos": len(payload.fotos),
                "atualizado_em": datetime.now(timezone.utc).isoformat(),
            }
        )

        if payload.fotos:
            gateway.upsert_fotos_temp(
                [
                    {
                        "id": f.id,
                        "vistoria_id": payload.id,
                        "storage_key": f.storage_key,
                        "nome_arquivo": f.nome_arquivo,
                        "tamanho_kb": f.tamanho_kb,
                        "ocorrencia_numero": f.ocorrencia_numero,
                    }
                    for f in payload.fotos
                ]
            )

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_SINCRONIZADA",
            alvo=payload.id,
            ip=_client_ip(request),
            detalhes={
                "concessao": payload.concessao,
                "modalidade": payload.modalidade,
                "id_fiscalizacao": id_fiscalizacao_final,
                "total_fotos": len(payload.fotos),
            },
        )
        list_tokens = getattr(gateway, "list_push_tokens_by_roles", None)
        enviar_push = getattr(gateway, "enviar_expo_push", None)
        if callable(list_tokens) and callable(enviar_push):
            tokens = list_tokens(exclude_user_id=str(caller["id"]))
            enviar_push(
                tokens,
                "Nova vistoria na nuvem",
                f"@{caller.get('usuario', 'usuário')} enviou {payload.concessao} · {payload.modalidade} ({id_fiscalizacao_final})",
                {"tipo": "vistoria", "vistoria_id": payload.id},
            )
        return {
            "ok": True,
            "vistoria_id": saved.get("id", payload.id),
            "id_fiscalizacao": id_fiscalizacao_final,
            "total_fotos": len(payload.fotos),
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias")
def listar_vistorias_sincronizadas(
    concessao: Optional[ConcessaoLiteral] = Query(default=None),
    modalidade: Optional[ModalidadeLiteral] = Query(default=None),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        rows = gateway.list_vistorias_transito(autor_id_filter=None)
        if concessao:
            rows = [r for r in rows if r.get("concessao") == concessao]
        if modalidade:
            rows = [r for r in rows if r.get("modalidade") == modalidade]
        return {"vistorias": rows}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias/versao")
def verificar_versao_vistorias_sincronizadas(
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        return gateway.get_vistorias_transito_versao(autor_id_filter=None)
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias/{vistoria_id}")
def obter_vistoria_para_editor(
    vistoria_id: str,
    marcar_revisao: bool = Query(default=False),
    para_copia: bool = Query(default=False),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if para_copia:
            if vistoria.get("status_handoff") == "em_revisao" and not is_owner:
                raise HTTPException(
                    status_code=409,
                    detail="Vistoria está em edição no momento e não pode ser copiada.",
                )
        elif not is_owner and not pode_aprovar_acessos(caller["role"]):
            raise HTTPException(status_code=403, detail="Sem permissão para abrir esta vistoria.")

        if marcar_revisao and vistoria.get("status_handoff") == "aguardando_web":
            gateway.update_vistoria_status(vistoria_id, "em_revisao")
            vistoria["status_handoff"] = "em_revisao"
        return {"vistoria": vistoria}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias/{vistoria_id}/concluir", dependencies=[Depends(verificar_origem_confiavel)])
def concluir_e_expurgar_vistoria(
    vistoria_id: str,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Grava achados anônimos no histórico permanente e expurga fotos temporárias (LGPD)."""
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        if str(vistoria.get("autor_id")) != str(caller["id"]) and not pode_aprovar_acessos(caller["role"]):
            raise HTTPException(status_code=403, detail="Sem permissão para concluir esta vistoria.")

        id_fisc = str(vistoria.get("id_fiscalizacao") or vistoria_id)
        achados_inseridos = 0
        if not gateway.exists_historico_by_vistoria(id_fisc):
            registros = extrair_registros_historico_achados(
                id_vistoria=id_fisc,
                concessao=str(vistoria.get("concessao", "CRA")),
                modalidade=str(vistoria.get("modalidade", "Fiscalização")),
                payload_json=vistoria.get("payload_json") or {},
                fallback_iso=str(vistoria.get("atualizado_em") or ""),
            )
            achados_inseridos = gateway.insert_historico_achados(registros)

        fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
        storage_keys = [str(f.get("storage_key", "")) for f in fotos if f.get("storage_key")]
        if storage_keys:
            gateway.delete_storage_objects(storage_keys)
        gateway.delete_fotos_temp_by_vistoria(vistoria_id)
        gateway.update_vistoria_status(vistoria_id, "emitida", total_fotos=0)

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_CONCLUIDA_EXPURGADA",
            alvo=vistoria_id,
            ip=_client_ip(request),
            detalhes={
                "id_fiscalizacao": id_fisc,
                "fotos_expurgadas": len(storage_keys),
                "achados_historico": achados_inseridos,
            },
        )
        return {
            "ok": True,
            "vistoria_id": vistoria_id,
            "status_handoff": "emitida",
            "fotos_expurgadas": len(storage_keys),
            "achados_historico": achados_inseridos,
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.delete("/vistorias/{vistoria_id}")
def remover_vistoria_sincronizada(
    vistoria_id: str,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(
                status_code=404,
                detail="Vistoria não encontrada ou já removida/puxada da nuvem.",
            )
        is_adm = caller["role"] == "adm"
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if not is_adm and not is_owner:
            raise HTTPException(status_code=403, detail="Apenas o autor ou o ADM pode remover esta vistoria da nuvem.")

        fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
        storage_keys = [str(f.get("storage_key", "")) for f in fotos if f.get("storage_key")]

        deleted = gateway.claim_and_delete_vistoria_transito(vistoria_id)
        if not deleted:
            raise HTTPException(
                status_code=404,
                detail="Vistoria já foi puxada ou removida da nuvem por outro usuário.",
            )

        if storage_keys:
            gateway.delete_storage_objects(storage_keys)

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_REMOVIDA_NUVEM",
            alvo=vistoria_id,
            ip=_client_ip(request),
            detalhes={"fotos_removidas": len(storage_keys)},
        )
        return {"ok": True, "removida": True, "fotos_removidas": len(storage_keys)}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias/{vistoria_id}/puxar")
def puxar_vistoria_da_nuvem(
    vistoria_id: str,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada na nuvem.")

        autor_atual = gateway.get_perfil_by_id(str(vistoria.get("autor_id")))
        autor_role = str(autor_atual.get("role", "analista")) if autor_atual else "analista"
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if vistoria.get("status_handoff") == "em_revisao" and not is_owner:
            raise HTTPException(
                status_code=409,
                detail="Vistoria está em edição pelo proprietário e não pode ser puxada.",
            )
        if caller["role"] != "adm" and not is_owner:
            raise HTTPException(
                status_code=403,
                detail="Apenas o autor ou administradores podem puxar esta vistoria da nuvem.",
            )

        fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
        fotos_urls = [
            {
                "id": f["id"],
                "nome_arquivo": f["nome_arquivo"],
                "ocorrencia_numero": f.get("ocorrencia_numero"),
                "tamanho_kb": f["tamanho_kb"],
                "download_url": gateway.create_presigned_download_url(
                    str(f["storage_key"]),
                    expires_in=PRESIGN_EXPIRES_SECONDS,
                ),
            }
            for f in fotos
        ]

        # Remove atomicamente da nuvem para impedir que outro usuário puxe, altere ou baixe (race condition)
        deleted = gateway.claim_and_delete_vistoria_transito(vistoria_id)
        if not deleted:
            raise HTTPException(
                status_code=404,
                detail="Vistoria já foi puxada ou removida da nuvem por outro usuário.",
            )

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_PUXADA_NUVEM",
            alvo=vistoria_id,
            ip=_client_ip(request),
            detalhes={"autor_anterior_role": autor_role, "removida_da_nuvem": True},
        )
        return {"vistoria": vistoria, "fotos": fotos_urls}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.patch("/vistorias/{vistoria_id}/atribuir")
def redirecionar_vistoria_adm(
    vistoria_id: str,
    payload: AtribuirVistoriaRequestSchema,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    if caller["role"] != "adm":
        raise HTTPException(status_code=403, detail="Apenas o ADM pode redirecionar vistorias.")

    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")

        novo_autor = gateway.get_perfil_by_id(payload.novo_autor_id)
        if not novo_autor or not novo_autor.get("ativo"):
            raise HTTPException(status_code=404, detail="Usuário destino inativo ou não encontrado.")

        gateway.update_vistoria_autor(vistoria_id, str(novo_autor["id"]))
        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_REDIRECIONADA",
            alvo=vistoria_id,
            ip=_client_ip(request),
            detalhes={"novo_autor_id": str(novo_autor["id"]), "novo_autor_usuario": novo_autor.get("usuario")},
        )
        return {
            "ok": True,
            "vistoria_id": vistoria_id,
            "autor_id": str(novo_autor["id"]),
            "autor_usuario": str(novo_autor.get("usuario", "")),
            "autor_nome": str(novo_autor.get("nome_completo", "")),
            "autor_role": str(novo_autor.get("role", "analista")),
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias/{vistoria_id}/lock")
def bloquear_vistoria_edicao(
    vistoria_id: str,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        if str(vistoria.get("autor_id")) != str(caller["id"]) and caller["role"] != "adm":
            raise HTTPException(status_code=403, detail="Apenas o dono da vistoria pode editá-la.")
        gateway.update_vistoria_status(vistoria_id, "em_revisao")
        return {"ok": True, "status_handoff": "em_revisao"}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias/{vistoria_id}/unlock")
def desbloquear_vistoria_edicao(
    vistoria_id: str,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        if str(vistoria.get("autor_id")) != str(caller["id"]) and caller["role"] != "adm":
            raise HTTPException(status_code=403, detail="Sem permissão para desbloquear esta vistoria.")
        gateway.update_vistoria_status(vistoria_id, "aguardando_web")
        return {"ok": True, "status_handoff": "aguardando_web"}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.patch("/vistorias/{vistoria_id}/renomear")
def renomear_vistoria_nuvem(
    vistoria_id: str,
    payload: RenomearVistoriaRequestSchema,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        if str(vistoria.get("autor_id")) != str(caller["id"]) and caller["role"] != "adm":
            raise HTTPException(status_code=403, detail="Apenas o dono da vistoria pode renomeá-la.")

        todas_nuvem = gateway.list_vistorias_transito()
        nomes_outros = [
            str(item.get("id_fiscalizacao", ""))
            for item in todas_nuvem
            if str(item.get("id")) != vistoria_id
        ]
        nome_final = resolver_nome_unico_vistoria(payload.novo_id_fiscalizacao, nomes_outros)

        payload_json = dict(vistoria.get("payload_json") or {})
        cab = payload_json.get("cabecalho")
        if isinstance(cab, dict):
            payload_json["cabecalho"] = {**cab, "ID da Fiscalização": nome_final}
        fiscs = payload_json.get("fiscalizacoes")
        if isinstance(fiscs, list) and fiscs and isinstance(fiscs[0], dict):
            payload_json["fiscalizacoes"] = [{**fiscs[0], "ID da Fiscalização": nome_final}, *fiscs[1:]]
        recs = payload_json.get("registros_nc")
        if isinstance(recs, list):
            payload_json["registros_nc"] = [
                {**r, "ID da Fiscalização": nome_final} if isinstance(r, dict) else r
                for r in recs
            ]

        gateway.update_vistoria_nome(vistoria_id, nome_final, payload_json)
        return {"ok": True, "id_fiscalizacao": nome_final, "status_handoff": "aguardando_web"}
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
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if para_copia:
            if vistoria.get("status_handoff") == "em_revisao" and not is_owner:
                raise HTTPException(
                    status_code=409,
                    detail="Vistoria está em edição no momento e não pode ser copiada.",
                )
        elif not is_owner and not pode_aprovar_acessos(caller["role"]):
            raise HTTPException(status_code=403, detail="Sem permissão para acessar as fotos desta vistoria.")

        fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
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


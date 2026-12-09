# -*- coding: utf-8 -*-
"""Router FastAPI de Sincronização Mobile <-> Web e Emissão de Presigned URLs
para o Bucket Privado (vistorias-temp) com validação dos 6 Estados Regulatórios.
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel

from core.rules.auth_sync_rules import (
    PRESIGN_EXPIRES_SECONDS,
    aplicar_nome_em_payload_json,
    eh_vistoria_fechada,
    esta_aguardando_substituicao,
    extrair_registros_historico_achados,
    filtrar_e_formatar_notificacoes,
    gerar_storage_key_segura,
    montar_acervo_monitoramento_nuvem,
    pode_aprovar_acessos,
    resolver_nome_unico_vistoria,
    sugerir_proximo_fechamento,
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


class FecharVistoriaRequestSchema(BaseModel):
    fiscalizacao_origem: Optional[str] = None
    substituir_vistoria_id: Optional[str] = None


class DecidirPendenciaFechadaSchema(BaseModel):
    aceitar: bool


def _garantir_nao_fechada(vistoria: Dict[str, Any]) -> None:
    if eh_vistoria_fechada(vistoria):
        raise HTTPException(
            status_code=409,
            detail="Vistoria fechada não pode ser aberta ou alterada. Solicite a quebra em Vistorias Fechadas.",
        )


def _executar_quebra_vistoria(
    gateway: HttpSupabaseGateway,
    vistoria: Dict[str, Any],
) -> str:
    vistoria_id = str(vistoria["id"])
    payload_json = dict(vistoria.get("payload_json") or {})
    fech = payload_json.pop("fechamento", None)
    nome_base = str((fech or {}).get("nome_original") or vistoria.get("id_fiscalizacao") or vistoria_id)
    abertas = [
        r for r in gateway.list_vistorias_transito(autor_id_filter=None)
        if not eh_vistoria_fechada(r) and str(r.get("id")) != vistoria_id
    ]
    nomes_existentes = [str(r.get("id_fiscalizacao") or "") for r in abertas]
    nome_restaurado = resolver_nome_unico_vistoria(nome_base, nomes_existentes)
    payload_json = aplicar_nome_em_payload_json(payload_json, nome_restaurado)
    gateway.update_vistoria_nome(vistoria_id, nome_restaurado, payload_json)
    return nome_restaurado


def _promover_substituicao(
    gateway: HttpSupabaseGateway,
    alvo: Dict[str, Any],
    nova: Dict[str, Any],
    caller: Dict[str, Any],
) -> str:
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
        "pending_break": None,
        "pending_replace": None,
    }
    gateway.update_vistoria_nome(nova_id, nome_fechado, nova_payload)

    fotos_alvo = gateway.list_fotos_temp_by_vistoria(alvo_id)
    storage_keys = [str(f.get("storage_key", "")) for f in fotos_alvo if f.get("storage_key")]
    gateway.claim_and_delete_vistoria_transito(alvo_id)
    if storage_keys:
        gateway.delete_storage_objects(storage_keys)
    return nome_fechado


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
        rows = [
            r for r in rows
            if not eh_vistoria_fechada(r) and not esta_aguardando_substituicao(r)
        ]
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
        if not para_copia:
            _garantir_nao_fechada(vistoria)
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
        _garantir_nao_fechada(vistoria)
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
        _garantir_nao_fechada(vistoria)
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
        _garantir_nao_fechada(vistoria)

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
        _garantir_nao_fechada(vistoria)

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
        _garantir_nao_fechada(vistoria)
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
        _garantir_nao_fechada(vistoria)
        if str(vistoria.get("autor_id")) != str(caller["id"]) and caller["role"] != "adm":
            raise HTTPException(status_code=403, detail="Apenas o dono da vistoria pode renomeá-la.")

        todas_nuvem = gateway.list_vistorias_transito()
        nomes_outros = [
            str(item.get("id_fiscalizacao", ""))
            for item in todas_nuvem
            if str(item.get("id")) != vistoria_id
        ]
        nome_final = resolver_nome_unico_vistoria(payload.novo_id_fiscalizacao, nomes_outros)
        payload_json = aplicar_nome_em_payload_json(dict(vistoria.get("payload_json") or {}), nome_final)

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
        if not para_copia:
            _garantir_nao_fechada(vistoria)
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
            _garantir_nao_fechada(vistoria)
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if para_copia:
            if vistoria.get("status_handoff") == "em_revisao" and not is_owner:
                raise HTTPException(
                    status_code=409,
                    detail="Vistoria está em edição no momento e não pode ser copiada.",
                )
        elif not is_owner and not pode_aprovar_acessos(caller["role"]):
            raise HTTPException(status_code=403, detail="Sem permissão para acessar esta foto.")

        fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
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


@router.get("/vistorias-fechadas")
def listar_vistorias_fechadas(
    concessao: Optional[ConcessaoLiteral] = Query(default=None),
    modalidade: Optional[ModalidadeLiteral] = Query(default=None),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        rows = gateway.list_vistorias_transito(autor_id_filter=None)
        fechadas = [r for r in rows if eh_vistoria_fechada(r)]
        if concessao:
            fechadas = [r for r in fechadas if r.get("concessao") == concessao]
        if modalidade:
            fechadas = [r for r in fechadas if r.get("modalidade") == modalidade]
        return {"vistorias": fechadas}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias/{vistoria_id}/preview-fechamento")
def preview_fechamento_vistoria(
    vistoria_id: str,
    fiscalizacao_origem: Optional[str] = Query(default=None),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        _garantir_nao_fechada(vistoria)

        todas = gateway.list_vistorias_transito(autor_id_filter=None)
        fechadas = [r for r in todas if eh_vistoria_fechada(r)]
        sugestao = sugerir_proximo_fechamento(vistoria, fechadas, fiscalizacao_origem)

        concessao_v = str(vistoria.get("concessao") or "")
        modalidade_v = str(vistoria.get("modalidade") or "")
        substituiveis = [
            {
                "id": str(r["id"]),
                "id_fiscalizacao": str(r.get("id_fiscalizacao") or ""),
                "concessao": str(r.get("concessao") or ""),
                "modalidade": str(r.get("modalidade") or ""),
                "total_fotos": int(r.get("total_fotos") or 0),
                "atualizado_em": str(r.get("atualizado_em") or ""),
                "autor_nome": str(r.get("autor_nome") or r.get("autor_usuario") or ""),
                "fechamento": (r.get("payload_json") or {}).get("fechamento") or {},
            }
            for r in fechadas
            if str(r.get("concessao") or "") == concessao_v
            and str(r.get("modalidade") or "") == modalidade_v
        ]
        fiscalizacoes_base = [
            {
                "fiscalizacao_origem": str(((r.get("payload_json") or {}).get("fechamento") or {}).get("fiscalizacao_origem") or ""),
                "id_fiscalizacao": str(r.get("id_fiscalizacao") or ""),
            }
            for r in fechadas
            if str(r.get("concessao") or "") == concessao_v
            and str(r.get("modalidade") or "") == "Fiscalização"
        ]
        return {
            "sugestao": sugestao,
            "fechadas_substituiveis": substituiveis,
            "fiscalizacoes_base": fiscalizacoes_base,
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias/{vistoria_id}/fechar")
def fechar_vistoria_nuvem(
    vistoria_id: str,
    payload: FecharVistoriaRequestSchema,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        _garantir_nao_fechada(vistoria)

        is_adm = caller["role"] == "adm"
        now_iso = datetime.now(timezone.utc).isoformat()
        caller_nome = str(caller.get("nome_completo") or caller.get("usuario") or "")

        if payload.substituir_vistoria_id:
            alvo = gateway.get_vistoria_transito(payload.substituir_vistoria_id)
            if not alvo or not eh_vistoria_fechada(alvo):
                raise HTTPException(status_code=404, detail="Vistoria fechada alvo não encontrada.")
            if is_adm:
                nome_fechado = _promover_substituicao(gateway, alvo, vistoria, caller)
                gateway.insert_audit_log(
                    ator_id=str(caller["id"]),
                    acao="VISTORIA_FECHADA_SUBSTITUIDA",
                    alvo=vistoria_id,
                    ip=_client_ip(request),
                    detalhes={"substituiu_id": str(alvo["id"]), "nome_fechado": nome_fechado},
                )
                return {
                    "ok": True,
                    "fechada": True,
                    "pendente_substituicao": False,
                    "id_fiscalizacao": nome_fechado,
                }

            alvo_payload = dict(alvo.get("payload_json") or {})
            fech_alvo = dict(alvo_payload.get("fechamento") or {})
            if fech_alvo.get("pending_replace"):
                raise HTTPException(status_code=409, detail="Esta vistoria fechada já possui uma substituição pendente.")
            fech_alvo["pending_replace"] = {
                "nova_vistoria_id": vistoria_id,
                "nova_id_fiscalizacao": str(vistoria.get("id_fiscalizacao") or vistoria_id),
                "solicitante_id": str(caller["id"]),
                "solicitante_nome": caller_nome,
                "solicitado_em": now_iso,
            }
            alvo_payload["fechamento"] = fech_alvo
            gateway.update_vistoria_nome(str(alvo["id"]), str(alvo.get("id_fiscalizacao") or alvo["id"]), alvo_payload)

            nova_payload = dict(vistoria.get("payload_json") or {})
            nova_payload["aguardando_substituicao_de"] = {
                "alvo_vistoria_id": str(alvo["id"]),
                "solicitante_id": str(caller["id"]),
                "solicitante_nome": caller_nome,
                "solicitado_em": now_iso,
            }
            gateway.update_vistoria_nome(vistoria_id, str(vistoria.get("id_fiscalizacao") or vistoria_id), nova_payload)
            return {
                "ok": True,
                "fechada": False,
                "pendente_substituicao": True,
                "alvo_id": str(alvo["id"]),
            }

        todas = gateway.list_vistorias_transito(autor_id_filter=None)
        fechadas = [r for r in todas if eh_vistoria_fechada(r)]
        sug = sugerir_proximo_fechamento(vistoria, fechadas, payload.fiscalizacao_origem)
        nome_fechado = str(sug["nome_fechado"])

        payload_novo = aplicar_nome_em_payload_json(dict(vistoria.get("payload_json") or {}), nome_fechado)
        payload_novo.pop("aguardando_substituicao_de", None)
        payload_novo["fechamento"] = {
            **sug,
            "fechada": True,
            "nome_original": str(vistoria.get("id_fiscalizacao") or vistoria_id),
            "fechada_por_id": str(caller["id"]),
            "fechada_por_nome": caller_nome,
            "fechada_em": now_iso,
            "pending_break": None,
            "pending_replace": None,
        }
        gateway.update_vistoria_nome(vistoria_id, nome_fechado, payload_novo)
        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_FECHADA",
            alvo=vistoria_id,
            ip=_client_ip(request),
            detalhes={"id_fiscalizacao": nome_fechado},
        )
        return {
            "ok": True,
            "fechada": True,
            "pendente_substituicao": False,
            "id_fiscalizacao": nome_fechado,
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias-fechadas/{vistoria_id}/quebrar")
def solicitar_quebra_vistoria_fechada(
    vistoria_id: str,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria or not eh_vistoria_fechada(vistoria):
            raise HTTPException(status_code=404, detail="Vistoria fechada não encontrada.")

        if caller["role"] == "adm":
            nome_restaurado = _executar_quebra_vistoria(gateway, vistoria)
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_QUEBRADA_ADM",
                alvo=vistoria_id,
                ip=_client_ip(request),
                detalhes={"id_fiscalizacao": nome_restaurado},
            )
            return {"ok": True, "quebrada": True, "pendente": False, "id_fiscalizacao": nome_restaurado}

        payload_json = dict(vistoria.get("payload_json") or {})
        fech = dict(payload_json.get("fechamento") or {})
        fech["pending_break"] = {
            "solicitante_id": str(caller["id"]),
            "solicitante_nome": str(caller.get("nome_completo") or caller.get("usuario") or ""),
            "solicitado_em": datetime.now(timezone.utc).isoformat(),
        }
        payload_json["fechamento"] = fech
        gateway.update_vistoria_nome(vistoria_id, str(vistoria.get("id_fiscalizacao") or vistoria_id), payload_json)
        return {"ok": True, "quebrada": False, "pendente": True}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias-fechadas/{vistoria_id}/decidir-quebra")
def decidir_quebra_vistoria_fechada(
    vistoria_id: str,
    payload: DecidirPendenciaFechadaSchema,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria or not eh_vistoria_fechada(vistoria):
            raise HTTPException(status_code=404, detail="Vistoria fechada não encontrada.")
        payload_json = dict(vistoria.get("payload_json") or {})
        fech = dict(payload_json.get("fechamento") or {})
        pend = fech.get("pending_break")
        if not isinstance(pend, dict):
            raise HTTPException(status_code=400, detail="Não há solicitação de quebra pendente.")
        if caller["role"] != "adm" and str(pend.get("solicitante_id") or "") == str(caller["id"]):
            raise HTTPException(status_code=403, detail="Outro usuário precisa aceitar ou recusar a sua solicitação de quebra.")

        if payload.aceitar:
            nome_restaurado = _executar_quebra_vistoria(gateway, vistoria)
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_QUEBRADA_APROVADA",
                alvo=vistoria_id,
                ip=_client_ip(request),
                detalhes={"id_fiscalizacao": nome_restaurado},
            )
            return {"ok": True, "quebrada": True, "id_fiscalizacao": nome_restaurado}

        fech["pending_break"] = None
        payload_json["fechamento"] = fech
        gateway.update_vistoria_nome(vistoria_id, str(vistoria.get("id_fiscalizacao") or vistoria_id), payload_json)
        return {"ok": True, "quebrada": False}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias-fechadas/{vistoria_id}/decidir-substituicao")
def decidir_substituicao_vistoria_fechada(
    vistoria_id: str,
    payload: DecidirPendenciaFechadaSchema,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        alvo = gateway.get_vistoria_transito(vistoria_id)
        if not alvo or not eh_vistoria_fechada(alvo):
            raise HTTPException(status_code=404, detail="Vistoria fechada não encontrada.")
        alvo_payload = dict(alvo.get("payload_json") or {})
        fech = dict(alvo_payload.get("fechamento") or {})
        pend = fech.get("pending_replace")
        if not isinstance(pend, dict):
            raise HTTPException(status_code=400, detail="Não há solicitação de substituição pendente.")
        if caller["role"] != "adm" and str(pend.get("solicitante_id") or "") == str(caller["id"]):
            raise HTTPException(status_code=403, detail="Outro usuário precisa aceitar ou recusar a sua solicitação de substituição.")

        nova_id = str(pend.get("nova_vistoria_id") or "")
        nova = gateway.get_vistoria_transito(nova_id) if nova_id else None

        if payload.aceitar:
            if not nova:
                raise HTTPException(status_code=404, detail="A vistoria substituta não foi encontrada na nuvem.")
            nome_fechado = _promover_substituicao(gateway, alvo, nova, caller)
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_FECHADA_SUBSTITUIDA",
                alvo=nova_id,
                ip=_client_ip(request),
                detalhes={"substituiu_id": vistoria_id, "nome_fechado": nome_fechado},
            )
            return {"ok": True, "substituida": True, "id_fiscalizacao": nome_fechado}

        fech["pending_replace"] = None
        alvo_payload["fechamento"] = fech
        gateway.update_vistoria_nome(vistoria_id, str(alvo.get("id_fiscalizacao") or vistoria_id), alvo_payload)
        if nova:
            nova_payload = dict(nova.get("payload_json") or {})
            nova_payload.pop("aguardando_substituicao_de", None)
            gateway.update_vistoria_nome(nova_id, str(nova.get("id_fiscalizacao") or nova_id), nova_payload)
        return {"ok": True, "substituida": False}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


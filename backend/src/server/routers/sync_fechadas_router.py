# -*- coding: utf-8 -*-
"""Sub-router do ciclo de vida de Vistorias Fechadas (fechamento, quebra, substituição e importação .docx)."""

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Request, UploadFile

from core.rules.auth_sync_rules import (
    aplicar_nome_em_payload_json,
    eh_vistoria_fechada,
    resumir_vistorias_para_listagem,
    sugerir_proximo_fechamento,
    vistoria_esta_arquivada_historico,
)
from server.auth_sync_schemas import (
    ConcessaoLiteral,
    DecidirPendenciaFechadaSchema,
    FecharVistoriaRequestSchema,
    ImportarVistoriaFechadaDocxSchema,
    ModalidadeLiteral,
)
from server.dependencies.auth_deps import get_authenticated_perfil
from services.backup_service import (
    arquivar_vistoria_para_backup,
    executar_backup_fechadas_24h_silencioso,
    normalizar_nome_pasta_vistoria,
    salvar_dados_vistoria_raiz,
)
from services.monitoramento_service import extrair_vistoria_fechada_de_docx
from services.supabase_gateway import HttpSupabaseGateway, SupabaseGatewayError, get_supabase_gateway
from services.sync_vistorias_service import (
    arquivar_midia_fechadas_superadas,
    client_ip,
    executar_quebra_vistoria,
    expurgar_fotos_sobrando_ao_fechar,
    garantir_nao_fechada,
    importar_vistoria_fechada_docx,
    promover_substituicao,
)

router = APIRouter(prefix="/api/sync", tags=["sync-vistorias-fechadas"])


@router.get("/vistorias-fechadas")
def listar_vistorias_fechadas(
    concessao: Optional[ConcessaoLiteral] = Query(default=None),
    modalidade: Optional[ModalidadeLiteral] = Query(default=None),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        rows = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
        fechadas = [r for r in rows if eh_vistoria_fechada(r)]
        if concessao:
            fechadas = [r for r in fechadas if r.get("concessao") == concessao]
        if modalidade:
            fechadas = [r for r in fechadas if r.get("modalidade") == modalidade]
        return {"vistorias": resumir_vistorias_para_listagem(fechadas)}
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
        garantir_nao_fechada(vistoria)

        todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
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
    background_tasks: BackgroundTasks,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada.")
        garantir_nao_fechada(vistoria)

        is_adm = caller["role"] == "adm"
        if str(vistoria.get("autor_id")) != str(caller["id"]) and not is_adm:
            raise HTTPException(
                status_code=403,
                detail="Apenas o proprietário ou o ADM pode fechar esta vistoria.",
            )
        now_iso = datetime.now(timezone.utc).isoformat()
        caller_nome = str(caller.get("nome_completo") or caller.get("usuario") or "")

        if payload.substituir_vistoria_id:
            alvo = gateway.get_vistoria_transito(payload.substituir_vistoria_id)
            if not alvo or not eh_vistoria_fechada(alvo):
                raise HTTPException(status_code=404, detail="Vistoria fechada alvo não encontrada.")
            if is_adm:
                nome_fechado = promover_substituicao(gateway, alvo, vistoria, caller)
                gateway.insert_audit_log(
                    ator_id=str(caller["id"]),
                    acao="VISTORIA_FECHADA_SUBSTITUIDA",
                    alvo=vistoria_id,
                    ip=client_ip(request),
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

        todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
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
        total_fotos_restantes = expurgar_fotos_sobrando_ao_fechar(
            gateway, vistoria_id, payload_novo
        )
        gateway.update_vistoria_nome(
            vistoria_id,
            nome_fechado,
            payload_novo,
            status_handoff="emitida",
            total_fotos=total_fotos_restantes,
        )

        def _organizar_fechada_drive() -> None:
            nome_antigo = str(vistoria.get("id_fiscalizacao") or vistoria_id)
            nome_pasta_antigo = normalizar_nome_pasta_vistoria(nome_antigo, vistoria_id)
            nome_pasta_fechado = normalizar_nome_pasta_vistoria(nome_fechado, vistoria_id)
            fotos_rest = gateway.list_fotos_temp_by_vistoria(vistoria_id)
            storage_keys = [str(f.get("storage_key") or "") for f in fotos_rest if f.get("storage_key")]
            gateway.move_vistoria_media_folder(
                source_candidates=[
                    ["abertas", nome_pasta_antigo],
                    ["abertas", vistoria_id],
                    [vistoria_id],
                ],
                target_parent_parts=["fechadas"],
                target_name=nome_pasta_fechado,
                touch_ttl=False,
                storage_keys=storage_keys,
            )
            autor_user = str(vistoria.get("autor_usuario") or caller.get("usuario") or "usuario")
            vist_fechada = {
                **vistoria,
                "id_fiscalizacao": nome_fechado,
                "status_handoff": "emitida",
                "payload_json": payload_novo,
                "total_fotos": total_fotos_restantes,
            }
            salvar_dados_vistoria_raiz(
                gateway,
                categoria="fechadas",
                nome_vistoria=nome_fechado,
                vistoria_id=vistoria_id,
                vistoria=vist_fechada,
                fotos=fotos_rest,
                autor_usuario=autor_user,
            )
            arquivar_vistoria_para_backup(
                gateway,
                categoria="fechadas",
                nome_vistoria=nome_fechado,
                vistoria_id=vistoria_id,
                vistoria=vist_fechada,
                fotos=fotos_rest,
                autor_usuario=autor_user,
                mover_da_raiz=False,
            )
            arquivar_midia_fechadas_superadas(gateway, vist_fechada)

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_FECHADA",
            alvo=vistoria_id,
            ip=client_ip(request),
            detalhes={"id_fiscalizacao": nome_fechado},
        )
        background_tasks.add_task(_organizar_fechada_drive)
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
        todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
        fechadas = [r for r in todas if eh_vistoria_fechada(r)]
        if vistoria_esta_arquivada_historico(vistoria, fechadas):
            raise HTTPException(
                status_code=409,
                detail="Esta vistoria já está em modo histórico (após 2 monitoramentos posteriores) e não pode ser quebrada, apenas substituída.",
            )

        if caller["role"] == "adm":
            nome_restaurado = executar_quebra_vistoria(gateway, vistoria)
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_QUEBRADA_ADM",
                alvo=vistoria_id,
                ip=client_ip(request),
                detalhes={"id_fiscalizacao": nome_restaurado},
            )
            return {"ok": True, "quebrada": True, "id_fiscalizacao": nome_restaurado}

        payload_json = dict(vistoria.get("payload_json") or {})
        fech = dict(payload_json.get("fechamento") or {})
        if fech.get("pending_break"):
            raise HTTPException(status_code=409, detail="Já existe uma solicitação de quebra pendente para esta vistoria.")

        fech["pending_break"] = {
            "solicitante_id": str(caller["id"]),
            "solicitante_nome": str(caller.get("nome_completo") or caller.get("usuario") or ""),
            "solicitado_em": datetime.now(timezone.utc).isoformat(),
        }
        payload_json["fechamento"] = fech
        gateway.update_vistoria_nome(vistoria_id, str(vistoria.get("id_fiscalizacao") or vistoria_id), payload_json)
        return {"ok": True, "quebrada": False, "pendente_quebra": True}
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
        todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
        fechadas = [r for r in todas if eh_vistoria_fechada(r)]
        if vistoria_esta_arquivada_historico(vistoria, fechadas):
            raise HTTPException(
                status_code=409,
                detail="Esta vistoria já está em modo histórico (após 2 monitoramentos posteriores) e não pode ser quebrada, apenas substituída.",
            )
        payload_json = dict(vistoria.get("payload_json") or {})
        fech = dict(payload_json.get("fechamento") or {})
        pend = fech.get("pending_break")
        if not isinstance(pend, dict):
            raise HTTPException(status_code=400, detail="Não há solicitação de quebra pendente.")
        if caller["role"] != "adm" and str(pend.get("solicitante_id") or "") == str(caller["id"]):
            raise HTTPException(status_code=403, detail="Outro usuário precisa aceitar ou recusar a sua solicitação de quebra.")

        if payload.aceitar:
            nome_restaurado = executar_quebra_vistoria(gateway, vistoria)
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_QUEBRADA_APROVADA",
                alvo=vistoria_id,
                ip=client_ip(request),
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
            nome_fechado = promover_substituicao(gateway, alvo, nova, caller)
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_FECHADA_SUBSTITUIDA",
                alvo=nova_id,
                ip=client_ip(request),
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


@router.post("/vistorias-fechadas/parse-docx")
async def parse_docx_para_vistoria_fechada(
    arquivo: UploadFile = File(...),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
):
    if not arquivo.filename:
        raise HTTPException(status_code=400, detail="Arquivo .docx inválido.")
    file_bytes = await arquivo.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="O arquivo enviado está vazio.")
    try:
        return extrair_vistoria_fechada_de_docx(file_bytes, arquivo.filename)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Não foi possível extrair os dados do .docx: {str(exc)}",
        )


@router.post("/vistorias-fechadas/importar-docx")
def importar_vistoria_fechada_de_docx(
    payload: ImportarVistoriaFechadaDocxSchema,
    request: Request,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        return importar_vistoria_fechada_docx(gateway, payload, caller, client_ip(request))
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

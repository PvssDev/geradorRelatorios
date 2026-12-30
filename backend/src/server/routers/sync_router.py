# -*- coding: utf-8 -*-
"""Router FastAPI principal de Sincronização Mobile <-> Web (CRUD e handoff de vistorias)."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, UploadFile

from core.rules.auth_sync_rules import (
    PRESIGN_EXPIRES_SECONDS,
    aplicar_nome_em_payload_json,
    eh_vistoria_fechada,
    esta_aguardando_substituicao,
    extrair_registros_historico_achados,
    pode_aprovar_acessos,
    resolver_nome_unico_vistoria,
    resumir_vistorias_para_listagem,
    validar_payload_vistoria_seis_estados,
)
from server.auth_sync_schemas import (
    AtribuirVistoriaRequestSchema,
    BackupLocalPresignRequestSchema,
    BackupLocalRequestSchema,
    ConcessaoLiteral,
    ModalidadeLiteral,
    RenomearVistoriaRequestSchema,
    VistoriaSyncRequestSchema,
)
from server.dependencies.auth_deps import get_authenticated_perfil, verificar_origem_confiavel
from services.backup_service import (
    BACKUP_ABERTAS_PREFIX,
    _sanitizar_nome_arquivo_foto,
    arquivar_vistoria_para_backup,
    executar_backup_diario,
    executar_backup_fechadas_24h_silencioso,
    limpar_backups_daily_silencioso,
    listar_backups_por_usuario,
    normalizar_nome_pasta_vistoria,
    preparar_presign_fotos_backup_local,
    salvar_backup_vistoria_entrada,
    salvar_dados_vistoria_raiz,
    salvar_snapshot_lixeira,
)
from services.supabase_gateway import HttpSupabaseGateway, SupabaseGatewayError, get_supabase_gateway
from services.sync_vistorias_service import (
    client_ip,
    garantir_nao_fechada,
    recuperar_fotos_storage_se_vazio,
)

router = APIRouter(prefix="/api/sync", tags=["sync"])


@router.post("/vistorias", dependencies=[Depends(verificar_origem_confiavel)])
def sincronizar_vistoria_finalizada(
    payload: VistoriaSyncRequestSchema,
    request: Request,
    background_tasks: BackgroundTasks,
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
        sk = foto.storage_key or ""
        eh_gdrive_valido = sk.startswith("gdrive:") and len(sk) > 7 and "/" not in sk and ".." not in sk
        eh_s3_valido = sk.startswith(prefixo_esperado) and ".." not in sk
        if not (eh_gdrive_valido or eh_s3_valido):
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
        list_nomes_fn = getattr(gateway, "list_vistorias_transito_nomes", None)
        todas_nuvem = list_nomes_fn() if callable(list_nomes_fn) else gateway.list_vistorias_transito()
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

        def _pos_sync_bg() -> None:
            autor_perfil = (
                gateway.get_perfil_by_id(autor_id)
                if autor_id != str(caller["id"])
                else caller
            )
            autor_user = str((autor_perfil or caller).get("usuario") or "usuario")
            fotos_dicts = [f.model_dump() for f in payload.fotos]
            nome_pasta = normalizar_nome_pasta_vistoria(id_fiscalizacao_final, payload.id)
            gateway.restore_vistoria_media_from_backup(
                payload.id, categoria="abertas", nome_vistoria=nome_pasta
            )
            salvar_dados_vistoria_raiz(
                gateway,
                categoria="abertas",
                nome_vistoria=id_fiscalizacao_final,
                vistoria_id=payload.id,
                vistoria=saved,
                fotos=fotos_dicts,
                autor_usuario=autor_user,
            )
            gateway.insert_audit_log(
                ator_id=str(caller["id"]),
                acao="VISTORIA_SINCRONIZADA",
                alvo=payload.id,
                ip=client_ip(request),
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

        background_tasks.add_task(_pos_sync_bg)
        return {
            "ok": True,
            "vistoria_id": payload.id,
            "id_fiscalizacao": id_fiscalizacao_final,
            "status_handoff": "aguardando_web",
            "total_fotos": len(payload.fotos),
            "atualizado_em": saved.get("atualizado_em"),
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/vistorias")
def listar_vistorias_sincronizadas(
    background_tasks: BackgroundTasks,
    concessao: Optional[ConcessaoLiteral] = Query(default=None),
    modalidade: Optional[ModalidadeLiteral] = Query(default=None),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        background_tasks.add_task(limpar_backups_daily_silencioso, gateway)
        background_tasks.add_task(executar_backup_fechadas_24h_silencioso, gateway)
        rows = gateway.list_vistorias_transito(autor_id_filter=None)
        rows = [
            r for r in rows
            if not eh_vistoria_fechada(r) and not esta_aguardando_substituicao(r)
        ]
        if concessao:
            rows = [r for r in rows if r.get("concessao") == concessao]
        if modalidade:
            rows = [r for r in rows if r.get("modalidade") == modalidade]
        return {"vistorias": resumir_vistorias_para_listagem(rows)}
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


def _anexar_referencia_fechada_se_preciso(
    gateway: HttpSupabaseGateway,
    vistoria: Dict[str, Any],
) -> Dict[str, Any]:
    """Se um Monitoramento vier do App com fiscalizacao_origem mas sem vistoria_fechada_origem_id, resolve automaticamente."""
    if str(vistoria.get("modalidade") or "") != "Monitoramento":
        return vistoria
    payload = vistoria.get("payload_json")
    if not isinstance(payload, dict):
        return vistoria
    meta = payload.get("documento_anterior_meta") if isinstance(payload.get("documento_anterior_meta"), dict) else {}
    if payload.get("vistoria_fechada_origem_id") or meta.get("vistoria_fechada_origem_id"):
        return vistoria
    origem = str(payload.get("fiscalizacao_origem") or meta.get("fiscalizacao_origem") or "").strip()
    if not origem:
        return vistoria
    concessao = str(vistoria.get("concessao") or "").upper()
    try:
        todas = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
        candidatas = []
        for r in todas:
            if not eh_vistoria_fechada(r) or str(r.get("concessao") or "").upper() != concessao:
                continue
            p_r = r.get("payload_json") if isinstance(r.get("payload_json"), dict) else {}
            fech = p_r.get("fechamento") if isinstance(p_r.get("fechamento"), dict) else {}
            if fech.get("midia_arquivada"):
                continue
            r_origem = str(fech.get("fiscalizacao_origem") or (f"{fech.get('ano')}-{fech.get('numero_seq')}" if fech.get("ano") and fech.get("numero_seq") else ""))
            if r_origem == origem:
                ciclo = 0 if str(r.get("modalidade")) == "Fiscalização" else int(fech.get("ciclo") or 0)
                candidatas.append((ciclo, str(r.get("id") or "")))
        if candidatas:
            candidatas.sort(key=lambda x: x[0], reverse=True)
            vistoria_copia = dict(vistoria)
            vistoria_copia["payload_json"] = {**payload, "vistoria_fechada_origem_id": candidatas[0][1]}
            return vistoria_copia
    except Exception:
        pass
    return vistoria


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
            garantir_nao_fechada(vistoria)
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
        return {"vistoria": _anexar_referencia_fechada_se_preciso(gateway, vistoria)}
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
        garantir_nao_fechada(vistoria)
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
        if getattr(gateway, "is_gdrive_active", lambda: False)():
            gateway.delete_vistoria_media_folder(vistoria_id)
        gateway.delete_fotos_temp_by_vistoria(vistoria_id)
        gateway.update_vistoria_status(vistoria_id, "emitida", total_fotos=0)

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_CONCLUIDA_EXPURGADA",
            alvo=vistoria_id,
            ip=client_ip(request),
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
    background_tasks: BackgroundTasks,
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
        garantir_nao_fechada(vistoria)
        is_adm = caller["role"] == "adm"
        is_owner = str(vistoria.get("autor_id")) == str(caller["id"])
        if not is_adm and not is_owner:
            raise HTTPException(status_code=403, detail="Apenas o autor ou o ADM pode remover esta vistoria da nuvem.")

        fotos = gateway.list_fotos_temp_by_vistoria(vistoria_id)
        storage_keys = [str(f.get("storage_key", "")) for f in fotos if f.get("storage_key")]
        nome_vistoria = str(vistoria.get("id_fiscalizacao") or vistoria_id)
        autor_vistoria = str(vistoria.get("autor_usuario") or caller.get("usuario") or "usuario")

        deleted = gateway.claim_and_delete_vistoria_transito(vistoria_id)
        if not deleted:
            raise HTTPException(
                status_code=404,
                detail="Vistoria já foi puxada ou removida da nuvem por outro usuário.",
            )

        background_tasks.add_task(
            arquivar_vistoria_para_backup,
            gateway,
            "abertas",
            nome_vistoria,
            vistoria_id,
            vistoria,
            fotos,
            autor_vistoria,
            True,
        )
        if not getattr(gateway, "is_gdrive_active", lambda: False)() and storage_keys:
            background_tasks.add_task(gateway.delete_storage_objects, storage_keys)

        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_REMOVIDA_NUVEM",
            alvo=vistoria_id,
            ip=client_ip(request),
            detalhes={
                "fotos_removidas": len(storage_keys),
            },
        )
        return {"ok": True, "removida": True, "fotos_removidas": len(storage_keys)}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/vistorias/{vistoria_id}/puxar")
def puxar_vistoria_da_nuvem(
    vistoria_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        vistoria = gateway.get_vistoria_transito(vistoria_id)
        if not vistoria:
            raise HTTPException(status_code=404, detail="Vistoria não encontrada na nuvem.")
        garantir_nao_fechada(vistoria)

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
        fotos_urls = [
            {
                "id": f["id"],
                "nome_arquivo": f["nome_arquivo"],
                "ocorrencia_numero": f.get("ocorrencia_numero"),
                "tamanho_kb": f["tamanho_kb"],
                "download_url": urls_map[str(f["storage_key"])],
            }
            for f in fotos
            if f.get("storage_key") in urls_map
        ]

        deleted = gateway.claim_and_delete_vistoria_transito(vistoria_id)
        if not deleted:
            raise HTTPException(
                status_code=404,
                detail="Vistoria já foi puxada ou removida da nuvem por outro usuário.",
            )

        if getattr(gateway, "is_gdrive_active", lambda: False)():
            background_tasks.add_task(
                arquivar_vistoria_para_backup,
                gateway,
                "abertas",
                str(vistoria.get("id_fiscalizacao") or vistoria_id),
                vistoria_id,
                vistoria,
                fotos,
                str(vistoria.get("autor_usuario") or caller.get("usuario") or "usuario"),
                True,
            )
        elif storage_keys:
            background_tasks.add_task(gateway.delete_storage_objects, storage_keys)

        background_tasks.add_task(
            gateway.insert_audit_log,
            ator_id=str(caller["id"]),
            acao="VISTORIA_PUXADA_NUVEM",
            alvo=vistoria_id,
            ip=client_ip(request),
            detalhes={"autor_anterior_role": autor_role, "removida_da_nuvem": True},
        )
        return {"vistoria": _anexar_referencia_fechada_se_preciso(gateway, vistoria), "fotos": fotos_urls}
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
        garantir_nao_fechada(vistoria)

        novo_autor = gateway.get_perfil_by_id(payload.novo_autor_id)
        if not novo_autor or not novo_autor.get("ativo"):
            raise HTTPException(status_code=404, detail="Usuário destino inativo ou não encontrado.")

        gateway.update_vistoria_autor(vistoria_id, str(novo_autor["id"]))
        gateway.insert_audit_log(
            ator_id=str(caller["id"]),
            acao="VISTORIA_REDIRECIONADA",
            alvo=vistoria_id,
            ip=client_ip(request),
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
        garantir_nao_fechada(vistoria)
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
        eh_fechada = eh_vistoria_fechada(vistoria)
        if eh_fechada and caller["role"] != "adm":
            garantir_nao_fechada(vistoria)
        if str(vistoria.get("autor_id")) != str(caller["id"]) and caller["role"] != "adm":
            raise HTTPException(status_code=403, detail="Apenas o dono da vistoria pode renomeá-la.")

        from core.rules.auth_sync_rules import atualizar_metadados_fechamento_por_nome

        todas_nuvem = gateway.list_vistorias_transito_nomes(include_emitida=eh_fechada)
        nomes_outros = [
            str(item.get("id_fiscalizacao", ""))
            for item in todas_nuvem
            if str(item.get("id")) != vistoria_id
        ]
        nome_final = resolver_nome_unico_vistoria(payload.novo_id_fiscalizacao, nomes_outros)
        payload_json = aplicar_nome_em_payload_json(dict(vistoria.get("payload_json") or {}), nome_final)
        if eh_fechada:
            fech_atual = payload_json.get("fechamento") if isinstance(payload_json.get("fechamento"), dict) else {}
            payload_json["fechamento"] = atualizar_metadados_fechamento_por_nome(
                fech_atual,
                str(vistoria.get("modalidade") or ""),
                nome_final,
            )

        status_destino = str(vistoria.get("status_handoff") or "emitida") if eh_fechada else "aguardando_web"
        gateway.update_vistoria_nome(vistoria_id, nome_final, payload_json, status_handoff=status_destino)
        return {
            "ok": True,
            "id_fiscalizacao": nome_final,
            "status_handoff": status_destino,
            "fechamento": payload_json.get("fechamento") if eh_fechada else None,
        }
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/backup-diario", dependencies=[Depends(verificar_origem_confiavel)])
def forcar_backup_diario_adm(
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    if caller["role"] != "adm":
        raise HTTPException(status_code=403, detail="Apenas o ADM pode gerar backup manual.")
    try:
        return executar_backup_diario(gateway, force=True)
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/backup-local/presign-fotos", dependencies=[Depends(verificar_origem_confiavel)])
def presign_fotos_backup_local_usuario(
    payload: BackupLocalPresignRequestSchema,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    autor_user = str(caller.get("usuario") or "usuario")
    try:
        itens = preparar_presign_fotos_backup_local(
            gateway=gateway,
            autor_usuario=autor_user,
            vistoria_id=payload.vistoria_id,
            nomes_fotos=payload.nomes_fotos,
            id_fiscalizacao=payload.id_fiscalizacao,
        )
        return {"itens": itens}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/backup-local/fotos-lote", dependencies=[Depends(verificar_origem_confiavel)])
async def upload_fotos_backup_local_lote(
    vistoria_id: str = Form(...),
    id_fiscalizacao: Optional[str] = Form(default=None),
    files: List[UploadFile] = File(...),
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    """Recebe fotos novas do backup local e envia para backup/fotos/<nome_vistoria> no Drive."""
    if not files or len(files) > 12:
        raise HTTPException(status_code=422, detail="Envie entre 1 e 12 fotos por lote.")
    nome_pasta = normalizar_nome_pasta_vistoria(id_fiscalizacao, vistoria_id)
    prefixo = f"{BACKUP_ABERTAS_PREFIX}/{nome_pasta}/fotos"
    try:
        existentes_lower = {
            str(obj.get("name") or "").strip().lower()
            for obj in gateway.list_storage_objects(prefixo)
            if isinstance(obj, dict) and obj.get("name")
        }
        pendentes: List[tuple[str, bytes, str, str]] = []
        for upload in files:
            nome_arq = _sanitizar_nome_arquivo_foto(str(upload.filename or "foto.jpg"))
            if nome_arq.lower() in existentes_lower:
                continue
            raw_bytes = await upload.read()
            ctype = str(upload.content_type or "image/jpeg")
            storage_key = f"{prefixo}/{nome_arq}"
            pendentes.append((nome_arq, raw_bytes, ctype, storage_key))

        def _enviar(item: tuple[str, bytes, str, str]) -> Dict[str, Any]:
            nome_arq, dados, ctype, storage_key = item
            chave_final = gateway.upload_storage_object(storage_key, dados, content_type=ctype)
            return {"nome_arquivo": nome_arq, "storage_key": chave_final}

        itens: List[Dict[str, Any]] = []
        if pendentes:
            with ThreadPoolExecutor(max_workers=min(8, len(pendentes))) as pool:
                itens = list(pool.map(_enviar, pendentes))
        if hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active():
            try:
                gateway._drive.touch_folder(["backup", "abertas", nome_pasta])
            except Exception:
                pass
        return {"ok": True, "itens": itens}
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/backup-local", dependencies=[Depends(verificar_origem_confiavel)])
def registrar_backup_local_usuario(
    payload: BackupLocalRequestSchema,
    background_tasks: BackgroundTasks,
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    autor_user = str(caller.get("usuario") or "usuario")
    vistoria_dict = {
        "id": payload.id,
        "id_fiscalizacao": payload.id_fiscalizacao,
        "concessao": payload.concessao,
        "modalidade": payload.modalidade,
        "payload_json": payload.payload_json,
    }
    fotos_meta: List[Any] = payload.fotos if payload.fotos else payload.nomes_fotos
    background_tasks.add_task(
        salvar_backup_vistoria_entrada,
        gateway,
        vistoria_dict,
        fotos_meta,
        autor_user,
        "daily_local",
    )
    return {"ok": True}


@router.get("/backups")
def listar_backups_adm(
    caller: Dict[str, Any] = Depends(get_authenticated_perfil),
    gateway: HttpSupabaseGateway = Depends(get_supabase_gateway),
):
    try:
        usuario_filtro = None if caller["role"] == "adm" else str(caller.get("usuario") or "")
        return listar_backups_por_usuario(gateway, usuario_alvo=usuario_filtro)
    except SupabaseGatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

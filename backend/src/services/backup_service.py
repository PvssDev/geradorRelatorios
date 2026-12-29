# -*- coding: utf-8 -*-
"""Serviço de Backup Diário (TTL 24h) separado por usuário e origem (daily_nuvem / daily_local) e Lixeira."""

from datetime import datetime, timedelta, timezone
import json
import re
import threading
from typing import Any, Dict, List, Literal, Optional

from services.supabase_gateway import HttpSupabaseGateway, SupabaseGatewayError

TTL_BACKUP_SEGUNDOS = 24 * 3600
FECHADAS_BACKUP_INTERVAL_SEGUNDOS = 24 * 3600
BRT_TZ = timezone(timedelta(hours=-3))
BackupOrigemLiteral = Literal["daily_nuvem", "daily_local"]
_backup_lock = threading.Lock()
_ultima_limpeza_ts: float = 0.0
_ultima_execucao_fechadas_ts: float = 0.0


BACKUP_DADOS_PREFIX = "backup/dados"
BACKUP_FOTOS_PREFIX = "backup/fotos"
BACKUP_VISTORIAS_PREFIX = "backup/vistorias"
BACKUP_ABERTAS_PREFIX = "backup/abertas"
BACKUP_FECHADAS_PREFIX = "backup/fechadas"


def _sanitizar_segmento(raw: str, fallback: str = "item") -> str:
    limpo = re.sub(r"[^a-zA-Z0-9._-]+", "_", (raw or "").strip())
    return limpo.strip("_")[:64] or fallback


def normalizar_nome_pasta_vistoria(id_fiscalizacao: Optional[str], vistoria_id: str) -> str:
    """Gera nome legível e seguro para a pasta da vistoria em backup/fotos."""
    bruto = (id_fiscalizacao or "").strip() or (vistoria_id or "").strip() or "vistoria"
    limpo = re.sub(r"[/\\'\x00-\x1f]+", "_", bruto).strip(" .")
    return limpo[:80] or "vistoria"


def _sanitizar_nome_arquivo_foto(raw: str, fallback: str = "foto.jpg") -> str:
    limpo = re.sub(r"[/\\'\x00-\x1f]+", "_", (raw or "").strip())
    return limpo[:140] or fallback


def _sanitizar_usuario(raw: str) -> str:
    return _sanitizar_segmento((raw or "").lower(), fallback="usuario")


def _extrair_epoch_objeto(obj: Dict[str, Any]) -> Optional[float]:
    app_props = obj.get("appProperties")
    if isinstance(app_props, dict) and app_props.get("backup_updated_at"):
        try:
            return float(app_props["backup_updated_at"])
        except (TypeError, ValueError):
            pass
    name = str(obj.get("name") or "")
    m = re.match(r"^(\d{10,13})_", name)
    if m:
        return float(m.group(1))
    created = str(obj.get("updated_at") or obj.get("created_at") or "")
    if created:
        try:
            dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
            return dt.timestamp()
        except ValueError:
            return None
    return None


def _listar_usuarios_com_backup(gateway: HttpSupabaseGateway) -> List[str]:
    try:
        itens = gateway.list_storage_objects(f"{BACKUP_DADOS_PREFIX}/usuarios")
    except SupabaseGatewayError:
        return []
    usuarios: List[str] = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        nome = str(item.get("name") or "").strip()
        if nome and not nome.endswith(".json"):
            usuarios.append(nome)
    return usuarios


def _limpar_prefixo_expirado(gateway: HttpSupabaseGateway, prefixo: str, agora: float) -> int:
    try:
        objetos = gateway.list_storage_objects(prefixo)
    except SupabaseGatewayError:
        return 0
    expirados: List[str] = []
    for obj in objetos:
        if not isinstance(obj, dict):
            continue
        name = str(obj.get("name") or "")
        if not name.endswith(".json"):
            continue
        epoch = _extrair_epoch_objeto(obj)
        if epoch is not None and (agora - epoch) >= TTL_BACKUP_SEGUNDOS:
            expirados.append(f"{prefixo}/{name}")
    if expirados:
        try:
            gateway.delete_storage_objects(expirados)
        except SupabaseGatewayError:
            return 0
    return len(expirados)


def _limpar_fotos_backup_expiradas(gateway: HttpSupabaseGateway, prefixo_fotos: str, agora: float) -> int:
    try:
        subpastas = gateway.list_storage_objects(prefixo_fotos)
    except SupabaseGatewayError:
        return 0
    removidos = 0
    gdrive_ativo = hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active()
    for sub in subpastas:
        if not isinstance(sub, dict):
            continue
        sub_nome = str(sub.get("name") or "").strip()
        if not sub_nome:
            continue
        if gdrive_ativo and sub.get("is_folder") and sub.get("id"):
            epoch = _extrair_epoch_objeto(sub)
            if epoch is not None and (agora - epoch) >= TTL_BACKUP_SEGUNDOS:
                try:
                    gateway._drive.delete_folder_by_id(
                        str(sub["id"]),
                        cache_prefix=f"{prefixo_fotos}/{sub_nome}",
                    )
                    removidos += 1
                except Exception:
                    pass
            continue

        sub_prefixo = f"{prefixo_fotos}/{sub_nome}"
        try:
            arqs = gateway.list_storage_objects(sub_prefixo)
        except SupabaseGatewayError:
            continue
        expirados: List[str] = []
        for arq in arqs:
            if not isinstance(arq, dict):
                continue
            arq_nome = str(arq.get("name") or "")
            if not arq_nome:
                continue
            epoch = _extrair_epoch_objeto(arq)
            if epoch is not None and (agora - epoch) >= TTL_BACKUP_SEGUNDOS:
                expirados.append(f"{sub_prefixo}/{arq_nome}")
        if expirados:
            try:
                gateway.delete_storage_objects(expirados)
                removidos += len(expirados)
            except SupabaseGatewayError:
                pass
    return removidos


def limpar_backups_daily_expirados(gateway: HttpSupabaseGateway) -> int:
    """Remove automaticamente pastas em backup/abertas e backup/fechadas (>= 24h sem modificação)."""
    if not gateway.is_configured():
        return 0
    if hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active():
        try:
            gateway._drive.ensure_base_structure()
        except Exception:
            pass
    agora = datetime.now(timezone.utc).timestamp()
    removidos = _limpar_fotos_backup_expiradas(gateway, BACKUP_ABERTAS_PREFIX, agora)
    removidos += _limpar_fotos_backup_expiradas(gateway, BACKUP_FECHADAS_PREFIX, agora)
    # Limpeza de eventuais pastas legadas
    removidos += _limpar_prefixo_expirado(gateway, f"{BACKUP_DADOS_PREFIX}/snapshots_adm", agora)
    removidos += _limpar_fotos_backup_expiradas(gateway, BACKUP_VISTORIAS_PREFIX, agora)
    removidos += _limpar_fotos_backup_expiradas(gateway, BACKUP_FOTOS_PREFIX, agora)
    for usuario in _listar_usuarios_com_backup(gateway):
        removidos += _limpar_prefixo_expirado(gateway, f"{BACKUP_DADOS_PREFIX}/usuarios/{usuario}/daily_nuvem", agora)
        removidos += _limpar_prefixo_expirado(gateway, f"{BACKUP_DADOS_PREFIX}/usuarios/{usuario}/daily_local", agora)
    return removidos


def salvar_dados_vistoria_raiz(
    gateway: HttpSupabaseGateway,
    categoria: Literal["abertas", "fechadas"],
    nome_vistoria: str,
    vistoria_id: str,
    vistoria: Dict[str, Any],
    fotos: List[Any],
    autor_usuario: str,
) -> Optional[str]:
    """Grava <abertas|fechadas>/<nome_vistoria>/dados/vistoria.json na raiz do Drive."""
    if not gateway.is_configured():
        return None
    nome_pasta = normalizar_nome_pasta_vistoria(nome_vistoria, vistoria_id)
    chave = f"{categoria}/{nome_pasta}/dados/vistoria.json"
    doc = {
        "vistoria_id": vistoria_id,
        "id_fiscalizacao": nome_vistoria,
        "categoria": categoria,
        "autor_usuario": autor_usuario,
        "autor_id": vistoria.get("autor_id"),
        "atualizado_em": datetime.now(timezone.utc).isoformat(),
        "vistoria": vistoria,
        "fotos": fotos,
    }
    try:
        return gateway.upload_storage_object(
            chave,
            json.dumps(doc, ensure_ascii=False).encode("utf-8"),
            content_type="application/json",
        )
    except Exception:
        return None


def arquivar_vistoria_para_backup(
    gateway: HttpSupabaseGateway,
    categoria: Literal["abertas", "fechadas"],
    nome_vistoria: str,
    vistoria_id: str,
    vistoria: Dict[str, Any],
    fotos: List[Any],
    autor_usuario: str,
    mover_da_raiz: bool = True,
) -> Optional[str]:
    """
    Move (quando puxada/removida) ou copia (quando fechada/aberta do fechado) a vistoria
    para backup/<abertas|fechadas>/<nome_vistoria>/{dados,fotos} com TTL de 24h.
    """
    if not gateway.is_configured():
        return None
    nome_pasta = normalizar_nome_pasta_vistoria(nome_vistoria, vistoria_id)
    storage_keys = [
        str(f.get("storage_key") or "")
        for f in fotos
        if isinstance(f, dict) and f.get("storage_key")
    ]
    nomes_por_key = {
        str(f.get("storage_key")): str(f.get("nome_arquivo") or "")
        for f in fotos
        if isinstance(f, dict) and f.get("storage_key")
    }

    if hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active():
        moved = False
        if mover_da_raiz:
            moved = bool(
                gateway.move_vistoria_media_to_backup(
                    vistoria_id,
                    storage_keys=storage_keys,
                    categoria=categoria,
                    nome_vistoria=nome_pasta,
                )
            )
        if (not moved) and storage_keys:
            gateway.copy_vistoria_media_to_backup(
                backup_categoria=categoria,
                nome_vistoria=nome_pasta,
                storage_keys=storage_keys,
                nomes_por_key=nomes_por_key,
            )

    agora_utc = datetime.now(timezone.utc)
    chave = f"backup/{categoria}/{nome_pasta}/dados/vistoria.json"
    snapshot = {
        "vistoria_id": vistoria_id,
        "id_fiscalizacao": nome_vistoria,
        "categoria": categoria,
        "autor_usuario": autor_usuario,
        "autor_id": vistoria.get("autor_id"),
        "backup_em": agora_utc.isoformat(),
        "expira_em": (agora_utc + timedelta(seconds=TTL_BACKUP_SEGUNDOS)).isoformat(),
        "ttl_horas": 24,
        "vistoria": vistoria,
        "fotos": fotos,
    }
    try:
        gateway.upload_storage_object(
            chave,
            json.dumps(snapshot, ensure_ascii=False).encode("utf-8"),
            content_type="application/json",
        )
        if hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active():
            try:
                gateway._drive.touch_folder(["backup", categoria, nome_pasta])
            except Exception:
                pass
        return chave
    except Exception:
        return None


def sincronizar_fotos_backup_vistoria(
    gateway: HttpSupabaseGateway,
    vistoria_id: str,
    id_fiscalizacao: Optional[str],
    fotos: List[Dict[str, Any]],
) -> int:
    """
    Salva/acrescenta todas as fotos da vistoria em backup/fotos/<nome_vistoria> (append-only)
    e reinicia o prazo de 24h da pasta sempre que a vistoria for atualizada.
    """
    if not hasattr(gateway, "is_gdrive_active") or not gateway.is_gdrive_active():
        return 0
    nome_pasta = normalizar_nome_pasta_vistoria(id_fiscalizacao, vistoria_id)
    folder_parts = ["backup", "fotos", nome_pasta]
    prefixo = f"{BACKUP_FOTOS_PREFIX}/{nome_pasta}"

    existentes_lower = set()
    try:
        for obj in gateway.list_storage_objects(prefixo):
            if isinstance(obj, dict) and obj.get("name"):
                existentes_lower.add(str(obj["name"]).strip().lower())
    except SupabaseGatewayError:
        pass

    copiadas = 0
    for f in fotos:
        if not isinstance(f, dict):
            continue
        storage_key = str(f.get("storage_key") or "").strip()
        nome_arq = _sanitizar_nome_arquivo_foto(str(f.get("nome_arquivo") or ""), fallback="foto.jpg")
        if not storage_key or nome_arq.lower() in existentes_lower:
            continue
        if storage_key.startswith("gdrive:"):
            copiada = gateway._drive.copy_file_to_folder(storage_key, folder_parts, nome_arq)
            if copiada:
                existentes_lower.add(nome_arq.lower())
                copiadas += 1

    try:
        gateway._drive.touch_folder(folder_parts)
    except Exception:
        pass
    return copiadas


def preparar_presign_fotos_backup_local(
    gateway: HttpSupabaseGateway,
    autor_usuario: str,
    vistoria_id: str,
    nomes_fotos: List[str],
    id_fiscalizacao: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Emite URLs/indicadores apenas para fotos ainda não presentes em backup/abertas/<nome>/fotos."""
    if not gateway.is_configured():
        return []
    nome_pasta = normalizar_nome_pasta_vistoria(id_fiscalizacao, vistoria_id)
    prefixo = f"{BACKUP_ABERTAS_PREFIX}/{nome_pasta}/fotos"
    gdrive_ativo = hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active()

    existentes_lower = set()
    try:
        for obj in gateway.list_storage_objects(prefixo):
            if isinstance(obj, dict) and obj.get("name"):
                existentes_lower.add(str(obj["name"]).strip().lower())
    except SupabaseGatewayError:
        pass

    if gdrive_ativo:
        try:
            gateway._drive.touch_folder(["backup", "abertas", nome_pasta])
        except Exception:
            pass

    if not nomes_fotos:
        return []

    itens: List[Dict[str, Any]] = []
    chaves_para_assinar: List[str] = []
    for nome_raw in nomes_fotos:
        arq_seg = _sanitizar_nome_arquivo_foto(nome_raw, fallback="foto.jpg")
        storage_key = f"{prefixo}/{arq_seg}"
        ja_existe = arq_seg.lower() in existentes_lower
        itens.append(
            {
                "nome_arquivo": nome_raw,
                "storage_key": storage_key,
                "upload_url": "__gdrive_proxy__" if (gdrive_ativo and not ja_existe) else None,
                "_precisa": (not ja_existe) and (not gdrive_ativo),
            }
        )
        if not ja_existe and not gdrive_ativo:
            chaves_para_assinar.append(storage_key)

    if chaves_para_assinar:
        batch_fn = getattr(gateway, "create_presigned_upload_urls_batch", None)
        if callable(batch_fn):
            urls_map = batch_fn(chaves_para_assinar)
        else:
            urls_map = {k: gateway.create_presigned_upload_url(k) for k in chaves_para_assinar}
        for item in itens:
            if item["_precisa"]:
                item["upload_url"] = urls_map.get(item["storage_key"])

    return [
        {
            "nome_arquivo": item["nome_arquivo"],
            "storage_key": item["storage_key"],
            "upload_url": item["upload_url"],
        }
        for item in itens
    ]


def limpar_backups_daily_silencioso(gateway: HttpSupabaseGateway) -> None:
    """Executa limpeza periódica em background sem impactar a requisição."""
    global _ultima_limpeza_ts
    agora = datetime.now(timezone.utc).timestamp()
    if (agora - _ultima_limpeza_ts) < 60:
        return
    with _backup_lock:
        if (agora - _ultima_limpeza_ts) < 60:
            return
        _ultima_limpeza_ts = agora
        try:
            limpar_backups_daily_expirados(gateway)
        except Exception:
            pass


def salvar_backup_vistoria_entrada(
    gateway: HttpSupabaseGateway,
    vistoria: Dict[str, Any],
    fotos: List[Any],
    autor_usuario: str,
    origem: BackupOrigemLiteral = "daily_nuvem",
) -> Optional[str]:
    """Salva backup individual (sem substituição) na pasta do usuário (daily_nuvem ou daily_local) com TTL 24h."""
    if not gateway.is_configured():
        return None
    agora_utc = datetime.now(timezone.utc)
    agora_brt = agora_utc.astimezone(BRT_TZ)
    expira_utc = agora_utc + timedelta(seconds=TTL_BACKUP_SEGUNDOS)

    user_seg = _sanitizar_usuario(autor_usuario)
    id_fisc = str(vistoria.get("id_fiscalizacao") or vistoria.get("id") or "vistoria")
    nome_pasta = normalizar_nome_pasta_vistoria(id_fisc, str(vistoria.get("id") or id_fisc))
    horario_str = agora_brt.strftime("%H:%M:%S")
    nome_exibicao = f"{id_fisc} ({horario_str})"
    chave = f"{BACKUP_ABERTAS_PREFIX}/{nome_pasta}/dados/vistoria.json"

    snapshot = {
        "autor_usuario": user_seg,
        "origem": origem,
        "nome_exibicao": nome_exibicao,
        "criado_em": agora_utc.isoformat(),
        "expira_em": expira_utc.isoformat(),
        "ttl_horas": 24,
        "vistoria": vistoria,
        "fotos": fotos,
    }
    try:
        gateway.upload_storage_object(
            chave,
            json.dumps(snapshot, ensure_ascii=False).encode("utf-8"),
            content_type="application/json",
        )
        limpar_backups_daily_expirados(gateway)
        return chave
    except Exception:
        return None


def _formatar_lista_prefixo(
    gateway: HttpSupabaseGateway,
    prefixo: str,
    agora: float,
) -> List[Dict[str, Any]]:
    try:
        objetos = gateway.list_storage_objects(prefixo)
    except SupabaseGatewayError:
        return []
    ativos: List[Dict[str, Any]] = []
    for obj in objetos:
        if not isinstance(obj, dict):
            continue
        name = str(obj.get("name") or "")
        if not name.endswith(".json"):
            continue
        epoch = _extrair_epoch_objeto(obj) or agora
        restante = max(0, int(TTL_BACKUP_SEGUNDOS - (agora - epoch)))
        criado_brt = datetime.fromtimestamp(epoch, tz=timezone.utc).astimezone(BRT_TZ)
        expira_utc = datetime.fromtimestamp(epoch + TTL_BACKUP_SEGUNDOS, tz=timezone.utc)
        nome_legivel = name
        m = re.match(r"^\d{10,13}_(.+)_(\d{2}-\d{2}-\d{2})\.json$", name)
        if m:
            nome_legivel = f"{m.group(1)} ({m.group(2).replace('-', ':')})"
        ativos.append(
            {
                "arquivo": name,
                "nome": nome_legivel,
                "criado_em": criado_brt.isoformat(),
                "expira_em": expira_utc.isoformat(),
                "segundos_restantes": restante,
            }
        )
    ativos.sort(key=lambda x: x["criado_em"], reverse=True)
    return ativos


def listar_backups_por_usuario(
    gateway: HttpSupabaseGateway,
    usuario_alvo: Optional[str] = None,
) -> Dict[str, Any]:
    """Limpa expirados (>=24h) e retorna backups separados por usuário -> daily_nuvem e daily_local."""
    if not gateway.is_configured():
        return {"por_usuario": {}}
    limpar_backups_daily_expirados(gateway)
    agora = datetime.now(timezone.utc).timestamp()

    usuarios = (
        [_sanitizar_usuario(usuario_alvo)]
        if usuario_alvo
        else _listar_usuarios_com_backup(gateway)
    )
    por_usuario: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
    for u in usuarios:
        por_usuario[u] = {
            "daily_nuvem": _formatar_lista_prefixo(gateway, f"{BACKUP_DADOS_PREFIX}/usuarios/{u}/daily_nuvem", agora),
            "daily_local": _formatar_lista_prefixo(gateway, f"{BACKUP_DADOS_PREFIX}/usuarios/{u}/daily_local", agora),
        }
    return {"por_usuario": por_usuario}


def _buscar_tabela(
    gateway: HttpSupabaseGateway,
    tabela: str,
    select: str = "*",
) -> List[Dict[str, Any]]:
    res = gateway._client.get(
        f"{gateway.base_url}/rest/v1/{tabela}",
        headers=gateway._admin_headers(),
        params={"select": select},
        timeout=15.0,
    )
    if res.status_code != 200:
        return []
    dados = res.json()
    return dados if isinstance(dados, list) else []


def executar_backup_diario(
    gateway: HttpSupabaseGateway,
    force: bool = False,
) -> Dict[str, Any]:
    """Gera snapshot JSON manual/diário das tabelas e aplica limpeza de 24h."""
    if not gateway.is_configured():
        return {"ok": False, "motivo": "gateway_nao_configurado"}

    agora_utc = datetime.now(timezone.utc)
    agora_brt = agora_utc.astimezone(BRT_TZ)
    epoch = int(agora_utc.timestamp())
    chave = f"{BACKUP_DADOS_PREFIX}/snapshots_adm/{epoch}_snapshot_completo_{agora_brt.strftime('%H-%M-%S')}.json"

    vistorias = _buscar_tabela(gateway, "vistorias_transito", "*")
    fotos = _buscar_tabela(gateway, "vistorias_fotos_temp", "*")
    perfis = _buscar_tabela(gateway, "perfis", "id,usuario,nome_completo,role,ativo")
    historico = _buscar_tabela(gateway, "historico_achados", "*")

    snapshot = {
        "nome_exibicao": f"snapshot_completo ({agora_brt.strftime('%H:%M:%S')})",
        "criado_em": agora_utc.isoformat(),
        "expira_em": (agora_utc + timedelta(seconds=TTL_BACKUP_SEGUNDOS)).isoformat(),
        "ttl_horas": 24,
        "vistorias_transito": vistorias,
        "vistorias_fotos_temp": fotos,
        "perfis": perfis,
        "historico_achados": historico,
    }
    payload_bytes = json.dumps(snapshot, ensure_ascii=False).encode("utf-8")
    gateway.upload_storage_object(chave, payload_bytes, content_type="application/json")
    limpar_backups_daily_expirados(gateway)

    return {
        "ok": True,
        "chave": chave,
        "bytes": len(payload_bytes),
        "vistorias": len(vistorias),
        "fotos_meta": len(fotos),
        "perfis": len(perfis),
        "historico": len(historico),
    }


def salvar_snapshot_lixeira(
    gateway: HttpSupabaseGateway,
    vistoria: Dict[str, Any],
    fotos: List[Dict[str, Any]],
    ator_id: str,
    autor_usuario: str = "usuario",
) -> Optional[str]:
    """Salva cópia completa da vistoria na lixeira do usuário antes de removê-la do banco."""
    if not gateway.is_configured():
        return None
    user_seg = _sanitizar_usuario(autor_usuario)
    vid = str(vistoria.get("id") or "sem_id")
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    chave = f"{BACKUP_ABERTAS_PREFIX}/{normalizar_nome_pasta_vistoria(str(vistoria.get('id_fiscalizacao') or ''), vid)}/dados/vistoria.json"
    snapshot = {
        "excluida_em": datetime.now(timezone.utc).isoformat(),
        "excluida_por": ator_id,
        "vistoria": vistoria,
        "fotos": fotos,
    }
    try:
        gateway.upload_storage_object(
            chave,
            json.dumps(snapshot, ensure_ascii=False).encode("utf-8"),
            content_type="application/json",
        )
        return chave
    except Exception:
        return None


def _strip_b64_payload(payload: Any) -> Any:
    if not isinstance(payload, dict):
        return payload
    old_list = payload.get("old_photos_to_match")
    if not isinstance(old_list, list):
        return payload
    copia = dict(payload)
    copia["old_photos_to_match"] = [
        {**item, "old_photo_b64": ""} if isinstance(item, dict) else item
        for item in old_list
    ]
    return copia


def executar_backup_fechadas_24h_silencioso(
    gateway: HttpSupabaseGateway,
    force: bool = False,
) -> int:
    """
    Backup silencioso das vistorias fechadas a cada 24h (ou imediato com force=True).
    Salva apenas as vistorias fechadas cujo 'atualizado_em' mudou desde a última execução,
    mantendo chave única por vistoria (evita duplicação entre usuários).
    """
    global _ultima_execucao_fechadas_ts
    if not gateway.is_configured():
        return 0
    agora = datetime.now(timezone.utc).timestamp()
    if not force and (agora - _ultima_execucao_fechadas_ts) < FECHADAS_BACKUP_INTERVAL_SEGUNDOS:
        return 0

    with _backup_lock:
        if not force and (agora - _ultima_execucao_fechadas_ts) < FECHADAS_BACKUP_INTERVAL_SEGUNDOS:
            return 0
        _ultima_execucao_fechadas_ts = agora

        estado_key = f"{BACKUP_FECHADAS_PREFIX}/_estado_24h.json"
        estado: Dict[str, Any] = {"ultima_execucao_ts": 0.0, "versoes": {}}
        try:
            raw_bytes, _ = gateway.download_storage_object(estado_key)
            carregado = json.loads(raw_bytes.decode("utf-8"))
            if isinstance(carregado, dict):
                estado["ultima_execucao_ts"] = float(carregado.get("ultima_execucao_ts") or 0.0)
                if isinstance(carregado.get("versoes"), dict):
                    estado["versoes"] = dict(carregado["versoes"])
        except Exception:
            pass

        if not force and (agora - float(estado["ultima_execucao_ts"])) < FECHADAS_BACKUP_INTERVAL_SEGUNDOS:
            _ultima_execucao_fechadas_ts = float(estado["ultima_execucao_ts"])
            return 0

        try:
            from core.rules.auth_sync_rules import eh_vistoria_fechada
            rows = gateway.list_vistorias_transito(autor_id_filter=None, include_emitida=True)
            fechadas = [r for r in rows if eh_vistoria_fechada(r)]
        except Exception:
            return 0

        versoes_anteriores: Dict[str, str] = estado["versoes"]
        novas_versoes: Dict[str, str] = {}
        atualizadas = 0
        agora_iso = datetime.now(timezone.utc).isoformat()

        for v in fechadas:
            vid = str(v.get("id") or "").strip()
            if not vid:
                continue
            atualizado_em = str(v.get("atualizado_em") or "")
            novas_versoes[vid] = atualizado_em
            if versoes_anteriores.get(vid) == atualizado_em:
                continue
            vid_seg = _sanitizar_segmento(vid, fallback="fechada")
            vist_copia = dict(v)
            vist_copia["payload_json"] = _strip_b64_payload(v.get("payload_json"))
            snapshot = {
                "backup_em": agora_iso,
                "vistoria_id": vid,
                "atualizado_em": atualizado_em,
                "vistoria": vist_copia,
            }
            try:
                nome_pasta = normalizar_nome_pasta_vistoria(str(v.get("id_fiscalizacao") or ""), vid)
                gateway.upload_storage_object(
                    f"{BACKUP_FECHADAS_PREFIX}/{nome_pasta}/dados/vistoria.json",
                    json.dumps(snapshot, ensure_ascii=False).encode("utf-8"),
                    content_type="application/json",
                )
                if hasattr(gateway, "is_gdrive_active") and gateway.is_gdrive_active():
                    gateway._drive.touch_folder(["backup", "fechadas", nome_pasta])
                atualizadas += 1
            except Exception:
                pass

        try:
            gateway.upload_storage_object(
                estado_key,
                json.dumps(
                    {"ultima_execucao_ts": agora, "versoes": novas_versoes},
                    ensure_ascii=False,
                ).encode("utf-8"),
                content_type="application/json",
            )
        except Exception:
            pass

        return atualizadas

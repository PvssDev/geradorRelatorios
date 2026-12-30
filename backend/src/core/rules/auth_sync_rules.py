# -*- coding: utf-8 -*-
"""Regras puras de Domínio para Autenticação Sem E-mail, Criptografia Temporária,
Account Lockout, Presigned Upload e Paridade dos 6 Estados Regulatórios.

Zero dependências de FastAPI, HTTP ou banco de dados (SOLID - DIP / SRP).
"""

import base64
import hashlib
import hmac
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

USUARIO_REGEX = re.compile(r"^[a-z0-9._-]{3,32}$")
VISTORIA_ID_SAFE_REGEX = re.compile(r"^[a-zA-Z0-9._-]{3,80}$")
DOMINIO_INTERNO = "arpe.internal"
SENHA_DESCARTADA_SENTINEL = "REDACTED"

MAX_TENTATIVAS_LOGIN = 5
LOCKOUT_MINUTOS = 15
PRESIGN_EXPIRES_SECONDS = 600
MAX_FOTO_KB = 500


def normalizar_usuario(raw: str) -> str:
    return (raw or "").strip().lower()


def validar_formato_usuario(usuario: str) -> bool:
    return bool(USUARIO_REGEX.match(normalizar_usuario(usuario)))


def montar_email_sintetico(usuario: str) -> str:
    return f"{normalizar_usuario(usuario)}@{DOMINIO_INTERNO}"


def validar_forca_senha(senha: str, role: str = "analista") -> Optional[str]:
    min_len = 12 if role == "adm" else 8
    if len(senha or "") < min_len:
        return f"A senha deve ter no mínimo {min_len} caracteres."
    if not re.search(r"[A-Z]", senha) or not re.search(r"[a-z]", senha) or not re.search(r"[0-9]", senha):
        return "Use letras maiúsculas, minúsculas e ao menos um número."
    if role == "adm" and not re.search(r"[^A-Za-z0-9]", senha):
        return "Contas ADM exigem ao menos um caractere especial."
    return None


def pode_aprovar_acessos(role: str) -> bool:
    return role in ("adm", "coordenador")


def _agora_utc(agora: Optional[datetime] = None) -> datetime:
    if agora is None:
        return datetime.now(timezone.utc)
    if agora.tzinfo is None:
        return agora.replace(tzinfo=timezone.utc)
    return agora.astimezone(timezone.utc)


def esta_conta_bloqueada(bloqueado_ate_iso: Optional[str], agora: Optional[datetime] = None) -> bool:
    if not bloqueado_ate_iso:
        return False
    try:
        normalized = bloqueado_ate_iso.replace("Z", "+00:00")
        dt_bloqueio = datetime.fromisoformat(normalized)
        if dt_bloqueio.tzinfo is None:
            dt_bloqueio = dt_bloqueio.replace(tzinfo=timezone.utc)
        return dt_bloqueio > _agora_utc(agora)
    except ValueError:
        return False


def calcular_estado_pos_falha_login(
    tentativas_atuais: int,
    agora: Optional[datetime] = None,
) -> Tuple[int, Optional[str], bool]:
    """Retorna (novas_tentativas, bloqueado_ate_iso, bloqueou_agora)."""
    novas = max(0, int(tentativas_atuais)) + 1
    if novas >= MAX_TENTATIVAS_LOGIN:
        ate = (_agora_utc(agora) + timedelta(minutes=LOCKOUT_MINUTOS)).isoformat()
        return novas, ate, True
    return novas, None, False


def _derivar_chaves(secret: str, salt: bytes) -> Tuple[bytes, bytes]:
    if not secret or len(secret) < 16:
        raise ValueError("Chave secreta do servidor ausente ou curta demais para criptografia.")
    material = hashlib.pbkdf2_hmac("sha256", secret.encode("utf-8"), salt, 100_000, dklen=64)
    return material[:32], material[32:]


def _keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(
            enc_key,
            nonce + counter.to_bytes(4, "big"),
            hashlib.sha256,
        ).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def criptografar_senha_temporaria(senha: str, secret: str) -> str:
    """Encrypt-then-MAC (PBKDF2-SHA256 + Stream HMAC-SHA256) sem dependências nativas."""
    plaintext = senha.encode("utf-8")
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(16)
    enc_key, mac_key = _derivar_chaves(secret, salt)
    stream = _keystream(enc_key, nonce, len(plaintext))
    ciphertext = bytes(a ^ b for a, b in zip(plaintext, stream))
    tag = hmac.new(mac_key, b"ENCv1" + salt + nonce + ciphertext, hashlib.sha256).digest()
    blob = salt + nonce + tag + ciphertext
    return "ENCv1:" + base64.urlsafe_b64encode(blob).decode("ascii")


def descriptografar_senha_temporaria(token: str, secret: str) -> str:
    if not token or not token.startswith("ENCv1:"):
        raise ValueError("Formato de credencial temporária inválido ou já descartado.")
    raw = base64.urlsafe_b64decode(token[6:].encode("ascii"))
    if len(raw) < 64:
        raise ValueError("Credencial temporária corrompida.")
    salt = raw[:16]
    nonce = raw[16:32]
    tag = raw[32:64]
    ciphertext = raw[64:]
    enc_key, mac_key = _derivar_chaves(secret, salt)
    expected_tag = hmac.new(mac_key, b"ENCv1" + salt + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("Falha de integridade na credencial temporária.")
    stream = _keystream(enc_key, nonce, len(ciphertext))
    plaintext = bytes(a ^ b for a, b in zip(ciphertext, stream))
    return plaintext.decode("utf-8")


def validar_presign_upload(nome_arquivo: str, content_type: str, tamanho_kb: int) -> Optional[str]:
    ext = os.path.splitext((nome_arquivo or "").strip())[1].lower()
    if ext not in (".jpg", ".jpeg", ".png", ".webp"):
        return "Apenas imagens (.jpg, .jpeg, .png, .webp) são permitidas."
    ctype = (content_type or "").strip().lower()
    if ctype not in ("image/jpeg", "image/jpg", "image/png", "image/webp", "application/octet-stream"):
        return "Content-Type inválido: esperado imagem JPEG/PNG/WEBP."
    if tamanho_kb <= 0 or tamanho_kb > MAX_FOTO_KB:
        return f"Tamanho da foto inválido ({tamanho_kb} KB). Máximo permitido: {MAX_FOTO_KB} KB."
    return None


def gerar_storage_key_segura(vistoria_id: str) -> str:
    vid = (vistoria_id or "").strip()
    if not VISTORIA_ID_SAFE_REGEX.match(vid):
        raise ValueError("Identificador de vistoria inválido para caminho de armazenamento.")
    return f"{vid}/{uuid.uuid4().hex}.jpg"


_CONECTOR_CONTINUACAO_RE = re.compile(
    r"^(com|sem|para|por|em|no|na|nos|nas|de|do|da|dos|das|e|ou|que|onde|quando|mas|pois)\b"
)


def contar_itens_campo_achado(valor: Any) -> int:
    """Conta NCs ou PAs individuais em um campo textual (ex.: 'SH04, DR01' -> 2)."""
    texto = str(valor or "").strip()
    if not texto:
        return 0
    blocos = [b.strip() for b in re.split(r"[;\n]+", texto) if b.strip()]
    total = 0
    for bloco in blocos:
        partes = [p.strip() for p in bloco.split(",") if p.strip()]
        if len(partes) <= 1:
            total += len(partes)
            continue
        itens_bloco = 1
        for parte in partes[1:]:
            if not _CONECTOR_CONTINUACAO_RE.match(parte):
                itens_bloco += 1
        total += itens_bloco
    return total


def _extrair_itens_inspecao(payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
    itens: List[Dict[str, Any]] = []
    for chave in ("ocorrencias", "registros_nc", "achados"):
        val = payload_json.get(chave)
        if isinstance(val, list):
            itens.extend(item for item in val if isinstance(item, dict))
    return itens


def validar_payload_vistoria_seis_estados(
    concessao: str,
    modalidade: str,
    payload_json: Dict[str, Any],
) -> Optional[str]:
    if concessao not in ("CRA", "CRC", "SOCICAM"):
        return "Concessão inválida."
    if modalidade not in ("Fiscalização", "Monitoramento"):
        return "Modalidade inválida."
    if not isinstance(payload_json, dict) or not payload_json:
        return "O payload JSON da vistoria não pode estar vazio."

    if concessao == "SOCICAM":
        campos_proibidos = ("pista", "Pista", "faixa", "Faixa", "direcao_faixa", "Direção (faixa)")
        for campo in campos_proibidos:
            if str(payload_json.get(campo, "")).strip():
                return "Violação de domínio SOCICAM: terminais rodoviários não possuem Pista ou Faixa."
        for item in _extrair_itens_inspecao(payload_json):
            for campo in campos_proibidos:
                if str(item.get(campo, "")).strip():
                    return "Violação de domínio SOCICAM: ocorrências não podem conter Pista ou Faixa."
    return None


def resolver_nome_unico_vistoria(nome_desejado: str, nomes_existentes: List[str]) -> str:
    """Resolve conflitos de nome na nuvem aplicando sufixo incremental (1), (2)..."""
    base = (nome_desejado or "").strip() or "VISTORIA"
    ocupados = {n.strip().casefold() for n in nomes_existentes if n and n.strip()}
    if base.casefold() not in ocupados:
        return base

    indice = 1
    while True:
        candidato = f"{base} ({indice})"
        if candidato.casefold() not in ocupados:
            return candidato
        indice += 1


def extrair_data_vistoria_iso(
    payload_json: Dict[str, Any],
    fallback_iso: Optional[str] = None,
) -> str:
    """Converte data da vistoria (DD/MM/YYYY ou YYYY-MM-DD) para YYYY-MM-DD."""
    fisc = payload_json.get("fiscalizacao") if isinstance(payload_json, dict) else None
    candidatos = []
    if isinstance(fisc, dict):
        candidatos.extend([fisc.get("data"), fisc.get("Data"), fisc.get("periodo")])
    if isinstance(payload_json, dict):
        candidatos.extend([payload_json.get("data"), payload_json.get("data_vistoria")])

    for raw in candidatos:
        texto = str(raw or "").strip()
        if not texto:
            continue
        m_br = re.search(r"\b(\d{2})/(\d{2})/(\d{4})\b", texto)
        if m_br:
            return f"{m_br.group(3)}-{m_br.group(2)}-{m_br.group(1)}"
        m_iso = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", texto)
        if m_iso:
            return m_iso.group(1)

    if fallback_iso:
        m_fb = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", str(fallback_iso))
        if m_fb:
            return m_fb.group(1)
    return datetime.now(timezone.utc).date().isoformat()


def normalizar_situacao_historico(situacao_raw: Optional[str], modalidade: str) -> str:
    """Mapeia situação para o enum SQL de historico_achados."""
    val = (situacao_raw or "").strip().casefold()
    if val in ("sanada", "saneada", "resolvida"):
        return "Sanada"
    if "parcial" in val:
        return "Parcialmente Sanada"
    if val in ("pendente", "nao sanada", "não sanada"):
        return "Pendente"
    if modalidade == "Fiscalização" and not val:
        return "Nova"
    return "Nova" if val == "nova" else "Pendente"


def extrair_registros_historico_achados(
    id_vistoria: str,
    concessao: str,
    modalidade: str,
    payload_json: Dict[str, Any],
    fallback_iso: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Extrai registros analíticos anônimos (zero fotos, zero PII) para historico_achados."""
    data_iso = extrair_data_vistoria_iso(payload_json, fallback_iso=fallback_iso)
    fisc = payload_json.get("fiscalizacao") if isinstance(payload_json, dict) else None
    local_base = ""
    if isinstance(fisc, dict):
        local_base = str(fisc.get("local") or fisc.get("Local") or fisc.get("terminal") or "").strip()
    if not local_base and isinstance(payload_json, dict):
        local_base = str(payload_json.get("local") or payload_json.get("terminal") or "").strip()

    itens = _extrair_itens_inspecao(payload_json)
    registros: List[Dict[str, Any]] = []
    for item in itens:
        if item.get("is_relacionado"):
            continue
        tipo_raw = str(item.get("tipoAchado") or item.get("tipo") or item.get("Tipo") or "NC").strip().upper()
        tipo_achado = "PA" if tipo_raw == "PA" else "NC"

        qtd_nc = contar_itens_campo_achado(item.get("Não Conformidade") or item.get("nao_conformidade"))
        qtd_pa = contar_itens_campo_achado(item.get("Ponto de Atenção") or item.get("ponto_atencao"))
        if qtd_nc == 0 and qtd_pa == 0:
            qtd_nc = 1 if tipo_achado == "NC" else 0
            qtd_pa = 1 if tipo_achado == "PA" else 0

        categoria = str(
            item.get("constatacao")
            or item.get("categoria")
            or item.get("sigla")
            or item.get("identificacao")
            or item.get("Identificação")
            or "Não classificada"
        ).strip()[:120]

        local_item = str(
            item.get("setorPredial")
            or item.get("trecho")
            or item.get("terminal")
            or item.get("pista")
            or local_base
            or "Não informado"
        ).strip()[:140]

        situacao_raw = item.get("situacao") or item.get("Situação")
        situacao = normalizar_situacao_historico(
            str(situacao_raw) if situacao_raw is not None else None,
            modalidade,
        )

        for tipo_emitido, qtd in (("NC", qtd_nc), ("PA", qtd_pa)):
            for _ in range(qtd):
                registros.append(
                    {
                        "id_vistoria": id_vistoria,
                        "concessao": concessao,
                        "modalidade": modalidade,
                        "data_vistoria": data_iso,
                        "local_ou_trecho": local_item,
                        "tipo_achado": tipo_emitido,
                        "categoria_nc": categoria,
                        "situacao": situacao,
                    }
                )
    return registros


def agregar_resumo_historico(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Agrega métricas para gráficos do Painel Web sem expor dados individuais/PII."""
    total = len(rows)
    total_ncs = 0
    total_pas = 0
    sanadas = 0
    parciais = 0
    pendentes = 0
    novas = 0

    por_mes: Dict[str, Dict[str, Any]] = {}
    por_categoria: Dict[str, int] = {}
    por_concessao: Dict[str, int] = {"CRA": 0, "CRC": 0, "SOCICAM": 0}

    for r in rows:
        tipo = str(r.get("tipo_achado", "NC")).upper()
        if tipo == "PA":
            total_pas += 1
        else:
            total_ncs += 1

        sit = str(r.get("situacao", "Pendente"))
        if sit == "Sanada":
            sanadas += 1
        elif sit == "Parcialmente Sanada":
            parciais += 1
        elif sit == "Nova":
            novas += 1
        else:
            pendentes += 1

        mes = str(r.get("data_vistoria", ""))[:7] or "0000-00"
        bucket = por_mes.setdefault(
            mes,
            {"mes": mes, "ncs": 0, "pas": 0, "sanadas": 0, "pendentes": 0},
        )
        if tipo == "PA":
            bucket["pas"] += 1
        else:
            bucket["ncs"] += 1
        if sit == "Sanada":
            bucket["sanadas"] += 1
        elif sit in ("Pendente", "Parcialmente Sanada"):
            bucket["pendentes"] += 1

        cat = str(r.get("categoria_nc") or "Não classificada").strip()
        por_categoria[cat] = por_categoria.get(cat, 0) + 1

        conc = str(r.get("concessao") or "")
        if conc in por_concessao:
            por_concessao[conc] += 1

    base_saneamento = sanadas + parciais + pendentes
    taxa_saneamento = round((sanadas / base_saneamento) * 100, 1) if base_saneamento > 0 else 0.0

    serie_mensal = [por_mes[k] for k in sorted(por_mes.keys())]
    top_categorias = [
        {"categoria": cat, "quantidade": qtd}
        for cat, qtd in sorted(por_categoria.items(), key=lambda x: (-x[1], x[0]))[:5]
    ]

    return {
        "totais": {
            "total_achados": total,
            "total_ncs": total_ncs,
            "total_pas": total_pas,
            "sanadas": sanadas,
            "parcialmente_sanadas": parciais,
            "pendentes": pendentes,
            "novas": novas,
            "taxa_saneamento_pct": taxa_saneamento,
        },
        "serie_mensal": serie_mensal,
        "top_categorias": top_categorias,
        "por_concessao": por_concessao,
    }


PRESENCA_ACOES_ATIVAS = {"LOGIN_SUCESSO", "HEARTBEAT", "SESSAO_RENOVADA"}
PRESENCA_ACOES_TODAS = PRESENCA_ACOES_ATIVAS | {"LOGOUT"}


def _parse_iso_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def calcular_presenca_usuarios(
    audit_logs: List[Dict[str, Any]],
    agora: Optional[datetime] = None,
    janela_minutos: int = 5,
) -> Dict[str, Dict[str, Any]]:
    """Deriva presença online e canal (web/mobile) a partir dos logs de sessão mais recentes."""
    ref_agora = _agora_utc(agora)
    limite = ref_agora - timedelta(minutes=max(1, int(janela_minutos)))
    presenca: Dict[str, Dict[str, Any]] = {}

    for log in audit_logs:
        ator_id = str(log.get("ator_id") or "").strip()
        acao = str(log.get("acao") or "").strip()
        if not ator_id or acao not in PRESENCA_ACOES_TODAS:
            continue

        detalhes = log.get("detalhes") if isinstance(log.get("detalhes"), dict) else {}
        canal_raw = detalhes.get("client_type")
        canal = canal_raw if canal_raw in ("web", "mobile") else None

        if ator_id not in presenca:
            dt_evento = _parse_iso_utc(log.get("criado_em"))
            ativo_recente = (
                acao in PRESENCA_ACOES_ATIVAS
                and dt_evento is not None
                and dt_evento >= limite
            )
            presenca[ator_id] = {
                "online": ativo_recente,
                "canal": canal,
                "ultimo_visto_em": str(log.get("criado_em") or "") or None,
            }
        elif presenca[ator_id]["canal"] is None and canal is not None:
            presenca[ator_id]["canal"] = canal

    return presenca


_ACOES_ALTERACAO_USUARIO = {
    "ADM_CRIAR_USUARIO": ("Novo usuário cadastrado", "criou o usuário"),
    "ADM_EDITAR_USUARIO": ("Usuário atualizado", "alterou dados de"),
    "ADM_DELETAR_USUARIO": ("Usuário removido", "removeu o usuário"),
    "ADM_RESET_SENHA_USUARIO": ("Senha de usuário alterada", "redefiniu a senha de"),
    "ADM_DESBLOQUEAR_USUARIO": ("Usuário desbloqueado", "desbloqueou o acesso de"),
    "SOLICITACAO_APROVADA": ("Solicitação aprovada", "aprovou a conta de"),
    "SOLICITACAO_RECUSADA": ("Solicitação recusada", "recusou a conta de"),
}


def filtrar_e_formatar_notificacoes(
    audit_logs: List[Dict[str, Any]],
    mapa_perfis: Dict[str, Dict[str, str]],
    caller_id: str,
    caller_role: str,
) -> List[Dict[str, Any]]:
    """Filtra audit_logs por RBAC e formata notificações legíveis para o App."""
    notificacoes: List[Dict[str, Any]] = []
    is_adm = caller_role == "adm"
    is_coord_ou_adm = caller_role in ("adm", "coordenador")

    for row in audit_logs:
        acao = str(row.get("acao") or "").strip()
        ator_id = str(row.get("ator_id") or "").strip()
        alvo = str(row.get("alvo") or "").strip()
        detalhes = row.get("detalhes") if isinstance(row.get("detalhes"), dict) else {}
        criado_em = str(row.get("criado_em") or "")
        notif_id = str(row.get("id") or f"{acao}:{criado_em}:{alvo}")

        autor_info = mapa_perfis.get(ator_id, {})
        autor_usuario = autor_info.get("usuario") or alvo or "usuário"
        autor_label = f"@{autor_usuario}" if not autor_usuario.startswith("@") else autor_usuario

        if acao == "VISTORIA_SINCRONIZADA":
            if ator_id and ator_id == str(caller_id):
                continue
            concessao = str(detalhes.get("concessao") or "ARPE")
            modalidade = str(detalhes.get("modalidade") or "Vistoria")
            id_fisc = str(detalhes.get("id_fiscalizacao") or alvo or "")
            notificacoes.append({
                "id": notif_id,
                "tipo": "vistoria",
                "titulo": "Nova vistoria na nuvem",
                "mensagem": f"{autor_label} enviou {concessao} · {modalidade}" + (f" ({id_fisc})" if id_fisc else ""),
                "criado_em": criado_em,
            })
            continue

        if acao == "SOLICITACAO_ACESSO_CRIADA":
            if not is_coord_ou_adm:
                continue
            role_sol = str(detalhes.get("role_solicitado") or "analista")
            alvo_label = f"@{alvo}" if alvo and not alvo.startswith("@") else (alvo or "Novo usuário")
            notificacoes.append({
                "id": notif_id,
                "tipo": "solicitacao",
                "titulo": "Solicitação de nova conta",
                "mensagem": f"{alvo_label} pediu acesso como {role_sol}.",
                "criado_em": criado_em,
            })
            continue

        if acao == "LOGIN_SUCESSO":
            if not is_adm or (ator_id and ator_id == str(caller_id)):
                continue
            client_type = str(detalhes.get("client_type") or "web")
            canal_txt = "Site/Web" if client_type == "web" else "App Mobile"
            notificacoes.append({
                "id": notif_id,
                "tipo": "online",
                "titulo": f"Usuário online no {canal_txt}",
                "mensagem": f"{autor_label} ficou online no {canal_txt}.",
                "criado_em": criado_em,
            })
            continue

        if acao in _ACOES_ALTERACAO_USUARIO:
            if not is_adm:
                continue
            titulo_acao, verbo = _ACOES_ALTERACAO_USUARIO[acao]
            alvo_info = mapa_perfis.get(alvo, {})
            alvo_usuario = alvo_info.get("usuario") or alvo or "usuário"
            alvo_label = f"@{alvo_usuario}" if not alvo_usuario.startswith("@") else alvo_usuario
            extra = ""
            if acao == "ADM_EDITAR_USUARIO":
                if detalhes.get("ativo") is False:
                    extra = " (inativado)"
                elif detalhes.get("ativo") is True:
                    extra = " (ativado)"
            notificacoes.append({
                "id": notif_id,
                "tipo": "usuario",
                "titulo": titulo_acao,
                "mensagem": f"{autor_label} {verbo} {alvo_label}{extra}.",
                "criado_em": criado_em,
            })

    return notificacoes


def eh_vistoria_fechada(row: Dict[str, Any]) -> bool:
    payload = row.get("payload_json")
    if not isinstance(payload, dict):
        return False
    fech = payload.get("fechamento")
    return isinstance(fech, dict) and fech.get("fechada") is True


def extrair_cadeia_e_ciclo_fechada(row: Dict[str, Any]) -> Optional[Tuple[str, str, int]]:
    """Retorna (concessao, fiscalizacao_origem, ciclo) onde Fiscalização = ciclo 0 e Monitoramento = 1,2,..."""
    if not eh_vistoria_fechada(row):
        return None
    concessao = str(row.get("concessao") or "").upper()
    modalidade = str(row.get("modalidade") or "")
    payload = row.get("payload_json") if isinstance(row.get("payload_json"), dict) else {}
    fech = payload.get("fechamento") if isinstance(payload.get("fechamento"), dict) else {}
    if modalidade == "Fiscalização":
        ano = str(fech.get("ano") or "").strip()
        seq = str(fech.get("numero_seq") or "").strip()
        origem = str(fech.get("fiscalizacao_origem") or (f"{ano}-{seq}" if ano and seq else "")).strip()
        if not concessao or not origem:
            return None
        return concessao, origem, 0
    if modalidade == "Monitoramento":
        origem = str(fech.get("fiscalizacao_origem") or "").strip()
        try:
            ciclo = int(fech.get("ciclo") or 0)
        except (TypeError, ValueError):
            ciclo = 0
        if not concessao or not origem or ciclo < 1:
            return None
        return concessao, origem, ciclo
    return None


def identificar_fechadas_para_arquivar_midia(
    fechadas: List[Dict[str, Any]],
    nova_fechada: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """
    Regra dos 2 monitoramentos posteriores:
    Quando entra um Monitoramento fechado de ciclo C >= 2 para (concessao, fiscalizacao_origem),
    toda vistoria fechada anterior da mesma cadeia com ciclo <= C - 2 deve ter suas fotos expurgadas.
    """
    cadeia_nova = extrair_cadeia_e_ciclo_fechada(nova_fechada)
    if not cadeia_nova:
        return []
    conc_nova, origem_nova, ciclo_novo = cadeia_nova
    if ciclo_novo < 2:
        return []

    nova_id = str(nova_fechada.get("id") or "")
    alvo_max_ciclo = ciclo_novo - 2
    superadas: List[Dict[str, Any]] = []
    for item in fechadas:
        if str(item.get("id") or "") == nova_id:
            continue
        cadeia = extrair_cadeia_e_ciclo_fechada(item)
        if not cadeia:
            continue
        conc_i, origem_i, ciclo_i = cadeia
        if conc_i == conc_nova and origem_i == origem_nova and ciclo_i <= alvo_max_ciclo:
            payload_i = item.get("payload_json") if isinstance(item.get("payload_json"), dict) else {}
            fech_i = payload_i.get("fechamento") if isinstance(payload_i.get("fechamento"), dict) else {}
            if not fech_i.get("midia_arquivada"):
                superadas.append(item)
    return superadas


def vistoria_esta_arquivada_historico(
    row: Dict[str, Any],
    todas_fechadas: Optional[List[Dict[str, Any]]] = None,
) -> bool:
    """Indica se a vistoria já entrou em modo histórico (somente consulta/substituição)."""
    payload = row.get("payload_json") if isinstance(row.get("payload_json"), dict) else {}
    fech = payload.get("fechamento") if isinstance(payload.get("fechamento"), dict) else {}
    if fech.get("midia_arquivada") is True:
        return True
    if not todas_fechadas:
        return False
    cadeia = extrair_cadeia_e_ciclo_fechada(row)
    if not cadeia:
        return False
    conc, origem, ciclo = cadeia
    for item in todas_fechadas:
        c_item = extrair_cadeia_e_ciclo_fechada(item)
        if not c_item:
            continue
        if c_item[0] == conc and c_item[1] == origem and c_item[2] >= ciclo + 2:
            return True
    return False


def esta_aguardando_substituicao(row: Dict[str, Any]) -> bool:
    payload = row.get("payload_json")
    if not isinstance(payload, dict):
        return False
    return isinstance(payload.get("aguardando_substituicao_de"), dict)


def aplicar_nome_em_payload_json(payload_json: Dict[str, Any], novo_nome: str) -> Dict[str, Any]:
    out = dict(payload_json or {})
    cab = out.get("cabecalho")
    if isinstance(cab, dict):
        out["cabecalho"] = {**cab, "ID da Fiscalização": novo_nome}
    fiscs = out.get("fiscalizacoes")
    if isinstance(fiscs, list) and fiscs and isinstance(fiscs[0], dict):
        out["fiscalizacoes"] = [{**fiscs[0], "ID da Fiscalização": novo_nome}, *fiscs[1:]]
    recs = out.get("registros_nc")
    if isinstance(recs, list):
        out["registros_nc"] = [
            {**r, "ID da Fiscalização": novo_nome} if isinstance(r, dict) else r
            for r in recs
        ]
    return out


def _extrair_ano_e_numero(id_fisc: str, payload: Dict[str, Any], atualizado_em: str) -> Tuple[str, str]:
    ano_match = re.search(r"(20\d{2})", id_fisc or "")
    if not ano_match:
        data_raw = str(payload.get("data_vistoria") or payload.get("data") or atualizado_em or "")
        ano_match = re.search(r"(20\d{2})", data_raw)
    ano = ano_match.group(1) if ano_match else "2026"

    nums = re.findall(r"\d+", id_fisc or "")
    num_seq = "001"
    for n in reversed(nums):
        if n != ano:
            num_seq = n.zfill(3)[-3:]
            break
    return ano, num_seq


def sugerir_proximo_fechamento(
    vistoria: Dict[str, Any],
    fechadas_existentes: List[Dict[str, Any]],
    fiscalizacao_origem_override: Optional[str] = None,
) -> Dict[str, Any]:
    """Calcula o próximo nome fechado (FISC-CONC-ANO-SEQ ou MONx-CONC-ANO-SEQ) preenchendo lacunas."""
    concessao = str(vistoria.get("concessao") or "CRA").upper()
    modalidade = str(vistoria.get("modalidade") or "Fiscalização")
    id_fisc = str(vistoria.get("id_fiscalizacao") or "")
    atualizado_em = str(vistoria.get("atualizado_em") or "")
    payload = vistoria.get("payload_json") if isinstance(vistoria.get("payload_json"), dict) else {}
    fisc_obj = payload.get("fiscalizacao") if isinstance(payload.get("fiscalizacao"), dict) else {}
    ano, num_seq = _extrair_ano_e_numero(id_fisc, {**payload, "data": fisc_obj.get("Data") or payload.get("data")}, atualizado_em)

    if modalidade == "Monitoramento":
        doc_meta = payload.get("documento_anterior_meta") if isinstance(payload.get("documento_anterior_meta"), dict) else {}
        fisc_origem = str(
            fiscalizacao_origem_override
            or payload.get("fiscalizacao_origem")
            or doc_meta.get("fiscalizacao_origem")
            or f"{ano}-{num_seq}"
        ).strip()
        if not re.match(r"^20\d{2}-\d{3}$", fisc_origem):
            fisc_origem = f"{ano}-{num_seq}"
        ciclos_usados = set()
        for item in fechadas_existentes:
            if str(item.get("concessao") or "").upper() != concessao:
                continue
            if str(item.get("modalidade") or "") != "Monitoramento":
                continue
            p_item = item.get("payload_json") if isinstance(item.get("payload_json"), dict) else {}
            fech = p_item.get("fechamento") if isinstance(p_item.get("fechamento"), dict) else {}
            if str(fech.get("fiscalizacao_origem") or "") == fisc_origem:
                try:
                    ciclos_usados.add(int(fech.get("ciclo") or 0))
                except (TypeError, ValueError):
                    pass
        proximo_ciclo = 1
        while proximo_ciclo in ciclos_usados:
            proximo_ciclo += 1
        ano_base, seq_base = fisc_origem.split("-", 1)
        return {
            "tipo": "MON",
            "concessao": concessao,
            "ano": ano_base,
            "numero_seq": seq_base,
            "ciclo": proximo_ciclo,
            "fiscalizacao_origem": fisc_origem,
            "nome_fechado": f"MON{proximo_ciclo}-{concessao}-{fisc_origem}",
        }

    seqs_usadas = set()
    for item in fechadas_existentes:
        if str(item.get("concessao") or "").upper() != concessao:
            continue
        if str(item.get("modalidade") or "") != "Fiscalização":
            continue
        p_item = item.get("payload_json") if isinstance(item.get("payload_json"), dict) else {}
        fech = p_item.get("fechamento") if isinstance(p_item.get("fechamento"), dict) else {}
        if str(fech.get("ano") or "") == ano:
            try:
                seqs_usadas.add(int(fech.get("numero_seq") or 0))
            except (TypeError, ValueError):
                pass
    proximo_num = 1
    while proximo_num in seqs_usadas:
        proximo_num += 1
    seq_fmt = str(proximo_num).zfill(3)
    return {
        "tipo": "FISC",
        "concessao": concessao,
        "ano": ano,
        "numero_seq": seq_fmt,
        "ciclo": 0,
        "fiscalizacao_origem": f"{ano}-{seq_fmt}",
        "nome_fechado": f"FISC-{concessao}-{ano}-{seq_fmt}",
    }


def montar_acervo_monitoramento_nuvem(
    vistorias: List[Dict[str, Any]],
    fotos_por_vistoria: Dict[str, List[Dict[str, Any]]],
    url_signer: Optional[Any] = None,
    apenas_fechadas: bool = True,
) -> List[Dict[str, Any]]:
    """Organiza vistorias fechadas da nuvem para as gavetas de Fiscalização e Monitoramento."""
    acervo: List[Dict[str, Any]] = []

    for v in vistorias:
        if apenas_fechadas and not eh_vistoria_fechada(v):
            continue
        vid = str(v.get("id") or "")
        if not vid:
            continue
        id_fisc = str(v.get("id_fiscalizacao") or vid)
        concessao = str(v.get("concessao") or "CRA")
        modalidade = str(v.get("modalidade") or "Fiscalização")
        atualizado_em = str(v.get("atualizado_em") or "")
        payload = v.get("payload_json") if isinstance(v.get("payload_json"), dict) else {}
        fisc_obj = payload.get("fiscalizacao") if isinstance(payload.get("fiscalizacao"), dict) else {}
        fech = payload.get("fechamento") if isinstance(payload.get("fechamento"), dict) else {}

        if fech.get("fechada") is True:
            ano = str(fech.get("ano") or "2026")
            num_seq = str(fech.get("numero_seq") or "001").zfill(3)[-3:]
            fisc_origem = str(fech.get("fiscalizacao_origem") or f"{ano}-{num_seq}")
            ciclo = int(fech.get("ciclo") or (0 if modalidade == "Fiscalização" else 1))
        else:
            ano, num_seq = _extrair_ano_e_numero(id_fisc, {**payload, "data": fisc_obj.get("Data") or payload.get("data")}, atualizado_em)
            fisc_origem = str(payload.get("fiscalizacao_origem") or f"{ano}-{num_seq}")
            ciclo_raw = payload.get("ciclo")
            if modalidade == "Fiscalização":
                ciclo = 0
            elif isinstance(ciclo_raw, int) and ciclo_raw >= 1:
                ciclo = ciclo_raw
            else:
                ciclo_m = re.search(r"MON[-_ ]?(\d+)", id_fisc, re.IGNORECASE)
                ciclo = int(ciclo_m.group(1)) if ciclo_m else 1

        fotos_v = fotos_por_vistoria.get(vid, [])
        fotos_por_occ: Dict[int, Dict[str, Any]] = {}
        fotos_por_nome: Dict[str, Dict[str, Any]] = {}
        for f in fotos_v:
            occ_num = f.get("ocorrencia_numero")
            if isinstance(occ_num, int):
                fotos_por_occ[occ_num] = f
            nome_f = str(f.get("nome_arquivo") or "").strip()
            if nome_f:
                fotos_por_nome[nome_f] = f

        ocorrencias_raw = (
            payload.get("registros_nc")
            if isinstance(payload.get("registros_nc"), list)
            else payload.get("ocorrencias")
            if isinstance(payload.get("ocorrencias"), list)
            else []
        )
        ncs: List[Dict[str, Any]] = []
        for idx, occ in enumerate(ocorrencias_raw, start=1):
            if not isinstance(occ, dict):
                continue
            pa_txt = str(occ.get("Ponto de Atenção") or "").strip()
            nc_txt = str(occ.get("Não Conformidade") or "").strip()
            tipo_achado = str(occ.get("tipo_achado") or occ.get("tipoAchado") or "").upper()
            pa_normalizado = pa_txt.lower()
            pa_eh_neutro = pa_normalizado in ("", "-", "n/a", "na", "nao", "não", "false", "0", "nenhum", "nenhuma")
            eh_pa_explicito = tipo_achado == "PA" or (not pa_eh_neutro and not nc_txt)
            if eh_pa_explicito:
                continue

            situacao = str(occ.get("Situação") or occ.get("situacao") or "Pendente")

            numero_raw = occ.get("Nº") if occ.get("Nº") is not None else occ.get("numero")
            numero = numero_raw if isinstance(numero_raw, int) else idx
            identificacao = str(
                occ.get("Identificação")
                or occ.get("Codificação")
                or occ.get("identificacao")
                or occ.get("codificacao")
                or f"NC {numero:03d}"
            )
            foto_nome_occ = str(occ.get("Foto") or occ.get("foto_atual_nome") or "").strip()
            foto_ref = fotos_por_occ.get(numero) or (fotos_por_nome.get(foto_nome_occ) if foto_nome_occ else None)
            if not foto_ref and len(fotos_v) >= idx:
                foto_ref = fotos_v[idx - 1]

            download_url: Optional[str] = None
            foto_nome = str((foto_ref or {}).get("nome_arquivo") or foto_nome_occ or "")
            storage_key = str((foto_ref or {}).get("storage_key") or "")
            if storage_key and callable(url_signer):
                try:
                    download_url = url_signer(storage_key)
                except Exception:
                    download_url = None

            ncs.append({
                "nc_origem_id": str(occ.get("nc_origem_id") or f"{fisc_origem}:{identificacao}:{numero}"),
                "numero": numero,
                "identificacao": identificacao,
                "situacao": situacao,
                "legenda_anterior": str(
                    occ.get("Legenda da Foto")
                    or occ.get("Legenda Anterior")
                    or occ.get("legenda_anterior")
                    or ""
                ),
                "constatacao_anterior": str(
                    occ.get("Observações")
                    or nc_txt
                    or occ.get("constatacao")
                    or occ.get("descricao")
                    or ""
                ),
                "posicionamento_anterior": str(
                    occ.get("Determinação") or occ.get("determinacao_ou_info") or ""
                ),
                "analise_anterior": str(
                    occ.get("Análise ARPE") or occ.get("analise_arpe") or ""
                ),
                "foto_id": str((foto_ref or {}).get("id") or ""),
                "foto_nome": foto_nome,
                "download_url": download_url,
            })

        local_final = str(
            fisc_obj.get("Local")
            or fisc_obj.get("Cidade")
            or payload.get("local")
            or payload.get("terminal")
            or payload.get("trecho")
            or ""
        )
        data_final = str(
            fisc_obj.get("Data")
            or payload.get("data_vistoria")
            or payload.get("data")
            or atualizado_em[:10]
        )

        acervo.append({
            "id": vid,
            "id_fiscalizacao": id_fisc,
            "concessao": concessao,
            "modalidade": modalidade,
            "status_handoff": str(v.get("status_handoff") or "aguardando_web"),
            "ano": ano,
            "numero_sequencial": num_seq,
            "fiscalizacao_origem": fisc_origem,
            "ciclo": ciclo,
            "local": local_final,
            "data_vistoria": data_final,
            "autor_usuario": str(v.get("autor_usuario") or ""),
            "autor_nome": str(v.get("autor_nome") or ""),
            "atualizado_em": atualizado_em,
            "ncs": ncs,
        })

    return acervo


def _classificar_situacao_resumo(raw: Any) -> str:
    txt = str(raw or "").strip().lower()
    if "parcial" in txt:
        return "parcial"
    if "sanad" in txt or "resolvid" in txt or "atendid" in txt:
        if "não" in txt or "nao" in txt or "pendente" in txt:
            return "pendente"
        return "sanada"
    return "pendente"


def resumir_vistoria_para_listagem(row: Dict[str, Any]) -> Dict[str, Any]:
    """
    Projeta uma vistoria para listagens de cards e painel, removendo arrays pesados
    (registros_nc, ocorrencias, old_photos_to_match) e preservando apenas metadados
    de cabeçalho, fechamento e contagens agregadas (reduz drasticamente o egress).
    """
    payload = row.get("payload_json")
    if not isinstance(payload, dict):
        return dict(row)

    contagens = {
        "ncs": 0,
        "pas": 0,
        "ncs_sanadas": 0,
        "ncs_parciais": 0,
        "ncs_pendentes": 0,
        "pas_sanadas": 0,
        "pas_parciais": 0,
        "pas_pendentes": 0,
    }

    registros_nc = payload.get("registros_nc")
    ocorrencias = payload.get("ocorrencias")

    if isinstance(registros_nc, list):
        for r in registros_nc:
            if not isinstance(r, dict) or r.get("is_relacionado"):
                continue
            qtd_nc = contar_itens_campo_achado(r.get("Não Conformidade"))
            qtd_pa = contar_itens_campo_achado(r.get("Ponto de Atenção"))
            if qtd_nc == 0 and qtd_pa == 0:
                qtd_nc = 1
            sit = _classificar_situacao_resumo(r.get("Situação"))
            if qtd_nc > 0:
                contagens["ncs"] += qtd_nc
                contagens[f"ncs_{sit}s" if sit != "parcial" else "ncs_parciais"] += qtd_nc
            if qtd_pa > 0:
                contagens["pas"] += qtd_pa
                contagens[f"pas_{sit}s" if sit != "parcial" else "pas_parciais"] += qtd_pa
    elif isinstance(ocorrencias, list):
        for oc in ocorrencias:
            if not isinstance(oc, dict):
                continue
            qtd_nc = contar_itens_campo_achado(oc.get("nao_conformidade"))
            qtd_pa = contar_itens_campo_achado(oc.get("ponto_atencao"))
            if qtd_nc == 0 and qtd_pa == 0:
                eh_pa = str(oc.get("tipo_achado") or "").upper() == "PA"
                qtd_pa = 1 if eh_pa else 0
                qtd_nc = 0 if eh_pa else 1
            sit = _classificar_situacao_resumo(oc.get("situacao"))
            if qtd_nc > 0:
                contagens["ncs"] += qtd_nc
                contagens[f"ncs_{sit}s" if sit != "parcial" else "ncs_parciais"] += qtd_nc
            if qtd_pa > 0:
                contagens["pas"] += qtd_pa
                contagens[f"pas_{sit}s" if sit != "parcial" else "pas_parciais"] += qtd_pa

    cab = payload.get("cabecalho")
    if not isinstance(cab, dict):
        fiscs = payload.get("fiscalizacoes")
        cab = fiscs[0] if isinstance(fiscs, list) and fiscs and isinstance(fiscs[0], dict) else None

    payload_resumido: Dict[str, Any] = {"resumo_contagens": contagens}
    if cab is not None:
        payload_resumido["cabecalho"] = cab
    for campo_leve in ("fechamento", "quebra_solicitacao"):
        if campo_leve in payload and payload[campo_leve] is not None:
            payload_resumido[campo_leve] = payload[campo_leve]

    copia = dict(row)
    copia["payload_json"] = payload_resumido
    return copia


def resumir_vistorias_para_listagem(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Aplica resumir_vistoria_para_listagem em lote para respostas de listagem."""
    return [resumir_vistoria_para_listagem(r) for r in (rows or [])]


def atualizar_metadados_fechamento_por_nome(
    fechamento: Dict[str, Any],
    modalidade: str,
    novo_nome: str,
) -> Dict[str, Any]:
    """Atualiza ano, numero_seq, fiscalizacao_origem e ciclo a partir do novo nome fechado."""
    fech = dict(fechamento or {})
    nome = (novo_nome or "").strip()
    fech["nome_fechado"] = nome

    ano_atual = str(fech.get("ano") or "").strip()
    seq_atual = str(fech.get("numero_seq") or "").strip()

    m_ano_seq = re.search(r"\b(20\d{2})\s*[-/_]\s*(\d{1,4})\b", nome)
    if m_ano_seq:
        ano_novo = m_ano_seq.group(1)
        seq_raw = m_ano_seq.group(2)
        seq_novo = seq_raw.zfill(3) if len(seq_raw) <= 3 else seq_raw
        fech["ano"] = ano_novo
        fech["numero_seq"] = seq_novo
        fech["fiscalizacao_origem"] = f"{ano_novo}-{seq_novo}"
    else:
        m_ano = re.search(r"\b(20\d{2})\b", nome)
        if m_ano:
            ano_novo = m_ano.group(1)
            fech["ano"] = ano_novo
            if seq_atual:
                fech["fiscalizacao_origem"] = f"{ano_novo}-{seq_atual}"
            elif ano_atual and str(fech.get("fiscalizacao_origem") or "").startswith(f"{ano_atual}-"):
                fech["fiscalizacao_origem"] = str(fech["fiscalizacao_origem"]).replace(
                    f"{ano_atual}-", f"{ano_novo}-", 1
                )

    if str(modalidade or "").strip() == "Monitoramento":
        m_ciclo = (
            re.search(r"\bMON[-_ ]?(\d+)\b", nome, re.IGNORECASE)
            or re.search(r"\b(\d+)\s*[°ºo]?\s*mon(?:itoramento)?\b", nome, re.IGNORECASE)
        )
        if m_ciclo:
            ciclo_novo = int(m_ciclo.group(1))
            if ciclo_novo >= 1:
                fech["ciclo"] = ciclo_novo
    elif str(modalidade or "").strip() == "Fiscalização":
        fech["ciclo"] = 0

    return fech





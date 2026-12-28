# -*- coding: utf-8 -*-
"""Schemas Pydantic v2 estritos (extra='forbid') para Fase 1:
Auth Sem E-mail, Aprovações Individuais (ADM/Coordenador), Presigned URLs e Sync 6 Estados.
"""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

UserRoleLiteral = Literal["adm", "coordenador", "analista"]
RequestableRoleLiteral = Literal["coordenador", "analista"]
DecisaoLiteral = Literal["aprovada", "rejeitada"]
ClientTypeLiteral = Literal["mobile", "web"]
ConcessaoLiteral = Literal["CRA", "CRC", "SOCICAM"]
ModalidadeLiteral = Literal["Fiscalização", "Monitoramento"]
StatusHandoffLiteral = Literal["aguardando_web", "em_revisao", "emitida"]


class StrictBaseModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginRequestSchema(StrictBaseModel):
    usuario: str = Field(..., min_length=3, max_length=32)
    senha: str = Field(..., min_length=6, max_length=128)
    client_type: ClientTypeLiteral = "mobile"


class PerfilPublicoSchema(StrictBaseModel):
    id: str
    usuario: str
    nome_completo: str
    role: UserRoleLiteral
    ativo: bool


class SolicitarAcessoRequestSchema(StrictBaseModel):
    nome_completo: str = Field(..., min_length=3, max_length=120)
    usuario: str = Field(..., min_length=3, max_length=32)
    role_solicitado: RequestableRoleLiteral
    senha: str = Field(..., min_length=8, max_length=128)


class SolicitacaoItemResponseSchema(StrictBaseModel):
    id: str
    usuario: str
    nome_completo: str
    role_solicitado: RequestableRoleLiteral
    status: Literal["pendente", "aprovada", "rejeitada"]
    criado_em: str


class DecidirSolicitacaoRequestSchema(StrictBaseModel):
    decisao: DecisaoLiteral
    senha_confirmacao: Optional[str] = Field(default=None, max_length=128)


class UsuarioGerenciavelSchema(StrictBaseModel):
    id: str
    usuario: str
    nome_completo: str
    role: RequestableRoleLiteral
    ativo: bool
    bloqueado: bool = False
    criado_em: str
    online: bool = False
    canal: Optional[ClientTypeLiteral] = None
    ultimo_visto_em: Optional[str] = None


class HeartbeatRequestSchema(StrictBaseModel):
    client_type: ClientTypeLiteral = "web"


class RefreshRequestSchema(StrictBaseModel):
    refresh_token: Optional[str] = Field(default=None, max_length=4096)


class AdminConfirmacaoRequestSchema(StrictBaseModel):
    senha_confirmacao: str = Field(..., min_length=6, max_length=128)


class AuditLogItemSchema(StrictBaseModel):
    id: str
    ator_id: Optional[str] = None
    acao: str
    alvo: Optional[str] = None
    ip: Optional[str] = None
    detalhes: Dict[str, Any] = Field(default_factory=dict)
    criado_em: str


class AdminResetSenhaRequestSchema(StrictBaseModel):
    nova_senha: str = Field(..., min_length=8, max_length=128)
    senha_confirmacao: str = Field(..., min_length=6, max_length=128)


class AdminCriarUsuarioRequestSchema(StrictBaseModel):
    nome_completo: str = Field(..., min_length=3, max_length=120)
    usuario: str = Field(..., min_length=3, max_length=32)
    role: RequestableRoleLiteral
    senha: str = Field(..., min_length=8, max_length=128)
    senha_confirmacao: str = Field(..., min_length=6, max_length=128)


class AdminAtualizarUsuarioRequestSchema(StrictBaseModel):
    nome_completo: str = Field(..., min_length=3, max_length=120)
    role: RequestableRoleLiteral
    ativo: bool = True
    nova_senha: Optional[str] = Field(default=None, max_length=128)
    senha_confirmacao: str = Field(..., min_length=6, max_length=128)


class AdminDeletarUsuarioRequestSchema(StrictBaseModel):
    senha_confirmacao: str = Field(..., min_length=6, max_length=128)


class PresignUploadRequestSchema(StrictBaseModel):
    vistoria_id: str = Field(..., min_length=3, max_length=80)
    nome_arquivo: str = Field(..., min_length=5, max_length=120)
    content_type: str = Field(default="image/jpeg", max_length=40)
    tamanho_kb: int = Field(..., gt=0, le=500)


class PresignUploadResponseSchema(StrictBaseModel):
    storage_key: str
    upload_url: str
    expires_in: int


class PresignUploadBatchItemSchema(StrictBaseModel):
    nome_arquivo: str = Field(..., min_length=5, max_length=120)
    content_type: str = Field(default="image/jpeg", max_length=40)
    tamanho_kb: int = Field(..., gt=0, le=500)


class PresignUploadBatchRequestSchema(StrictBaseModel):
    vistoria_id: str = Field(..., min_length=3, max_length=80)
    arquivos: List[PresignUploadBatchItemSchema] = Field(..., min_length=1, max_length=150)


class PresignUploadBatchResponseItemSchema(StrictBaseModel):
    nome_arquivo: str
    storage_key: str
    upload_url: str
    expires_in: int


class PresignUploadBatchResponseSchema(StrictBaseModel):
    itens: List[PresignUploadBatchResponseItemSchema]


class BackupLocalPresignRequestSchema(StrictBaseModel):
    vistoria_id: str = Field(..., min_length=1, max_length=100)
    id_fiscalizacao: Optional[str] = Field(default=None, max_length=120)
    nomes_fotos: List[str] = Field(default_factory=list, max_length=200)


class BackupLocalRequestSchema(StrictBaseModel):
    id: str = Field(..., min_length=1, max_length=100)
    id_fiscalizacao: str = Field(..., min_length=1, max_length=120)
    concessao: ConcessaoLiteral
    modalidade: ModalidadeLiteral
    payload_json: Dict[str, Any] = Field(default_factory=dict)
    nomes_fotos: List[str] = Field(default_factory=list)
    fotos: List[Dict[str, Any]] = Field(default_factory=list)


class FotoTempSyncSchema(StrictBaseModel):
    id: str = Field(..., min_length=2, max_length=80)
    storage_key: str = Field(..., min_length=5, max_length=200)
    nome_arquivo: str = Field(..., min_length=5, max_length=120)
    tamanho_kb: int = Field(..., gt=0, le=500)
    ocorrencia_numero: Optional[int] = Field(default=None, ge=1)


class VistoriaSyncRequestSchema(StrictBaseModel):
    id: str = Field(..., min_length=3, max_length=80)
    id_fiscalizacao: str = Field(..., min_length=2, max_length=80)
    concessao: ConcessaoLiteral
    modalidade: ModalidadeLiteral
    payload_json: Dict[str, Any]
    fotos: List[FotoTempSyncSchema] = Field(default_factory=list)


class AtribuirVistoriaRequestSchema(StrictBaseModel):
    novo_autor_id: str = Field(..., min_length=3, max_length=80)


class RenomearVistoriaRequestSchema(StrictBaseModel):
    novo_id_fiscalizacao: str = Field(..., min_length=2, max_length=80)


class PushTokenRequestSchema(StrictBaseModel):
    expo_push_token: str = Field(..., min_length=15, max_length=255)
    plataforma: str = Field(default="android", max_length=20)


class FecharVistoriaRequestSchema(BaseModel):
    fiscalizacao_origem: Optional[str] = None
    substituir_vistoria_id: Optional[str] = None


class DecidirPendenciaFechadaSchema(BaseModel):
    aceitar: bool


class ImportarVistoriaFechadaItemSchema(BaseModel):
    id_nc: str = ""
    tipo: str = "NC"
    constatacao: str = ""
    pista: str = ""
    trecho: str = ""
    situacao: str = "Pendente"
    legenda_posterior: str = ""
    foto_posterior_nome: str = ""
    foto_posterior_b64: str = ""
    legenda_anterior: str = ""
    foto_anterior_nome: str = ""
    foto_anterior_b64: str = ""
    display_label: str = ""


class ImportarVistoriaFechadaDocxSchema(BaseModel):
    concessao: ConcessaoLiteral
    modalidade: ModalidadeLiteral
    local: str = ""
    fiscalizacao_origem: Optional[str] = None
    metadados: Dict[str, Any] = {}
    itens: List[ImportarVistoriaFechadaItemSchema] = []

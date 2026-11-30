export type UserRole = "adm" | "coordenador" | "analista";
export type RequestableRole = "analista" | "coordenador";
export type ClientType = "web" | "mobile";

export interface PerfilUsuario {
  readonly id: string;
  readonly usuario: string;
  readonly nome_completo: string;
  readonly role: UserRole;
  readonly ativo: boolean;
}

export interface UsuarioGerenciavel {
  readonly id: string;
  readonly usuario: string;
  readonly nome_completo: string;
  readonly role: RequestableRole;
  readonly ativo: boolean;
  readonly bloqueado: boolean;
  readonly criado_em: string;
  readonly online: boolean;
  readonly canal: ClientType | null;
  readonly ultimo_visto_em: string | null;
}

export interface AdminCriarUsuarioPayload {
  readonly nome_completo: string;
  readonly usuario: string;
  readonly role: RequestableRole;
  readonly senha: string;
  readonly senha_confirmacao: string;
}

export interface AdminAtualizarUsuarioPayload {
  readonly nome_completo: string;
  readonly role: RequestableRole;
  readonly ativo: boolean;
  readonly nova_senha?: string;
  readonly senha_confirmacao: string;
}

export interface AuditLogItem {
  readonly id: string;
  readonly ator_id: string | null;
  readonly acao: string;
  readonly alvo: string | null;
  readonly ip: string | null;
  readonly detalhes: Record<string, unknown>;
  readonly criado_em: string;
}

export type ServiceStatus = "online" | "degraded" | "offline";

export interface ServicoHealthItem {
  readonly status: ServiceStatus;
  readonly http_status: number | null;
  readonly latencia_ms: number;
}

export interface ServerHealthResponse {
  readonly status_geral: ServiceStatus;
  readonly hospedado_vercel: boolean;
  readonly ambiente: string;
  readonly regiao: string;
  readonly commit_sha: string | null;
  readonly python_versao: string;
  readonly latencia_total_ms: number;
  readonly timestamp_utc: string;
  readonly servicos: {
    readonly banco_dados: ServicoHealthItem;
    readonly autenticacao: ServicoHealthItem;
    readonly storage: ServicoHealthItem;
  };
  readonly rtt_cliente_ms?: number;
}

export interface LoginPayload {
  readonly usuario: string;
  readonly senha: string;
}

export interface SolicitarAcessoPayload {
  readonly nome_completo: string;
  readonly usuario: string;
  readonly role_solicitado: RequestableRole;
  readonly senha: string;
}

export interface SolicitacaoAcessoItem {
  readonly id: string;
  readonly usuario: string;
  readonly nome_completo: string;
  readonly role_solicitado: RequestableRole;
  readonly status: "pendente" | "aprovada" | "rejeitada";
  readonly criado_em: string;
}

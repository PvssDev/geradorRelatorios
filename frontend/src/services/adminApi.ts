import {
  AUTH_API_BASE,
  AuthApiError,
  authFetch,
  parseErrorDetail,
} from "./authApi";
import {
  AdminAtualizarUsuarioPayload,
  AdminCriarUsuarioPayload,
  AuditLogItem,
  PerfilUsuario,
  ServerHealthResponse,
  SolicitacaoAcessoItem,
  UsuarioGerenciavel,
} from "../types/auth.types";

const ADMIN_ENDPOINTS = Object.freeze({
  usuarios: `${AUTH_API_BASE}/api/auth/admin/usuarios`,
  serverHealth: `${AUTH_API_BASE}/api/auth/admin/server-health`,
  auditLogs: `${AUTH_API_BASE}/api/auth/admin/audit-logs`,
  solicitacoes: `${AUTH_API_BASE}/api/auth/solicitacoes`,
});

async function parseJsonOrThrow<T>(res: Response, fallbackMsg: string): Promise<T> {
  if (!res.ok) {
    throw new AuthApiError(await parseErrorDetail(res, fallbackMsg), res.status);
  }
  return (await res.json()) as T;
}

export async function listarUsuariosAdmApi(): Promise<UsuarioGerenciavel[]> {
  const res = await authFetch(ADMIN_ENDPOINTS.usuarios, { method: "GET" });
  return parseJsonOrThrow<UsuarioGerenciavel[]>(
    res,
    "Não foi possível carregar a lista de usuários."
  );
}

export async function criarUsuarioAdmApi(
  payload: AdminCriarUsuarioPayload
): Promise<PerfilUsuario> {
  const res = await authFetch(ADMIN_ENDPOINTS.usuarios, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; usuario: PerfilUsuario }>(
    res,
    "Não foi possível criar o usuário."
  );
  return data.usuario;
}

export async function atualizarUsuarioAdmApi(
  userId: string,
  payload: AdminAtualizarUsuarioPayload
): Promise<PerfilUsuario> {
  const res = await authFetch(
    `${ADMIN_ENDPOINTS.usuarios}/${encodeURIComponent(userId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  const data = await parseJsonOrThrow<{ ok: boolean; usuario: PerfilUsuario }>(
    res,
    "Não foi possível atualizar o usuário."
  );
  return data.usuario;
}

export async function deletarUsuarioAdmApi(
  userId: string,
  senhaConfirmacao: string
): Promise<string> {
  const res = await authFetch(
    `${ADMIN_ENDPOINTS.usuarios}/${encodeURIComponent(userId)}/deletar`,
    {
      method: "POST",
      body: JSON.stringify({ senha_confirmacao: senhaConfirmacao }),
    }
  );
  const data = await parseJsonOrThrow<{ ok: boolean; usuario: string }>(
    res,
    "Não foi possível excluir o usuário."
  );
  return data.usuario;
}

export async function resetarSenhaAdmApi(
  userId: string,
  novaSenha: string,
  senhaConfirmacao: string
): Promise<string> {
  const res = await authFetch(
    `${ADMIN_ENDPOINTS.usuarios}/${encodeURIComponent(userId)}/reset-senha`,
    {
      method: "POST",
      body: JSON.stringify({
        nova_senha: novaSenha,
        senha_confirmacao: senhaConfirmacao,
      }),
    }
  );
  const data = await parseJsonOrThrow<{ ok: boolean; usuario: string }>(
    res,
    "Não foi possível redefinir a senha."
  );
  return data.usuario;
}

export async function desbloquearUsuarioAdmApi(
  userId: string,
  senhaConfirmacao: string
): Promise<string> {
  const res = await authFetch(
    `${ADMIN_ENDPOINTS.usuarios}/${encodeURIComponent(userId)}/desbloquear`,
    {
      method: "POST",
      body: JSON.stringify({ senha_confirmacao: senhaConfirmacao }),
    }
  );
  const data = await parseJsonOrThrow<{ ok: boolean; usuario: string }>(
    res,
    "Não foi possível desbloquear o usuário."
  );
  return data.usuario;
}

export async function obterServerHealthAdmApi(): Promise<ServerHealthResponse> {
  const t0 = performance.now();
  const res = await authFetch(ADMIN_ENDPOINTS.serverHealth, { method: "GET" });
  const data = await parseJsonOrThrow<ServerHealthResponse>(
    res,
    "Não foi possível consultar a saúde do servidor."
  );
  return {
    ...data,
    rtt_cliente_ms: Math.round(performance.now() - t0),
  };
}

export async function listarAuditLogsAdmApi(
  limit: number = 100
): Promise<AuditLogItem[]> {
  const res = await authFetch(`${ADMIN_ENDPOINTS.auditLogs}?limit=${limit}`, {
    method: "GET",
  });
  return parseJsonOrThrow<AuditLogItem[]>(
    res,
    "Não foi possível carregar os logs de auditoria."
  );
}

export async function listarSolicitacoesAcessoApi(): Promise<
  SolicitacaoAcessoItem[]
> {
  const res = await authFetch(ADMIN_ENDPOINTS.solicitacoes, { method: "GET" });
  return parseJsonOrThrow<SolicitacaoAcessoItem[]>(
    res,
    "Não foi possível carregar as solicitações pendentes."
  );
}

export async function decidirSolicitacaoAcessoApi(
  solicitacaoId: string,
  decisao: "aprovada" | "rejeitada",
  senhaConfirmacao?: string
): Promise<string> {
  const res = await authFetch(
    `${ADMIN_ENDPOINTS.solicitacoes}/${encodeURIComponent(solicitacaoId)}/decidir`,
    {
      method: "POST",
      body: JSON.stringify({
        decisao,
        ...(senhaConfirmacao ? { senha_confirmacao: senhaConfirmacao } : {}),
      }),
    }
  );
  const data = await parseJsonOrThrow<{ ok: boolean; status: string }>(
    res,
    "Não foi possível registrar a decisão."
  );
  return data.status;
}

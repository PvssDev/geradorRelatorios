import {
  LoginPayload,
  PerfilUsuario,
  SolicitarAcessoPayload,
} from "../types/auth.types";

/**
 * Resolve e valida a base da API contra request/URL injection.
 * Aceita apenas caminho relativo ("") ou origem http(s) sem credenciais, query ou hash.
 */
function resolverBaseUrlSegura(raw?: string): string {
  const valor = (raw || "").trim();
  if (!valor) return "";
  try {
    const parsed = new URL(valor);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return "";
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

const API_BASE = resolverBaseUrlSegura(import.meta.env.VITE_API_URL);

export const AUTH_API_BASE = API_BASE;

const AUTH_ENDPOINTS = Object.freeze({
  login: `${API_BASE}/api/auth/login`,
  me: `${API_BASE}/api/auth/me`,
  refresh: `${API_BASE}/api/auth/refresh`,
  logout: `${API_BASE}/api/auth/logout`,
  heartbeat: `${API_BASE}/api/auth/heartbeat`,
  solicitarAcesso: `${API_BASE}/api/auth/solicitar-acesso`,
});

export class AuthApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function parseErrorDetail(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  if (body && typeof body.detail === "string" && body.detail.trim()) {
    return body.detail;
  }
  return fallback;
}

const WEB_ACCESS_TOKEN_KEY = "arpe_web_access_token";
const WEB_REFRESH_TOKEN_KEY = "arpe_web_refresh_token";

function getStoredAccessToken(): string {
  try {
    return window.sessionStorage.getItem(WEB_ACCESS_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function getStoredRefreshToken(): string {
  try {
    return window.sessionStorage.getItem(WEB_REFRESH_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function saveStoredTokens(accessToken?: string, refreshToken?: string): void {
  try {
    if (accessToken) {
      window.sessionStorage.setItem(WEB_ACCESS_TOKEN_KEY, accessToken);
    }
    if (refreshToken) {
      window.sessionStorage.setItem(WEB_REFRESH_TOKEN_KEY, refreshToken);
    }
  } catch {
    // Ignora falhas de sessionStorage em modos restritos
  }
}

function clearStoredTokens(): void {
  try {
    window.sessionStorage.removeItem(WEB_ACCESS_TOKEN_KEY);
    window.sessionStorage.removeItem(WEB_REFRESH_TOKEN_KEY);
  } catch {
    // Ignora falhas de sessionStorage
  }
}

let refreshInFlight: Promise<PerfilUsuario | null> | null = null;

async function tryRefreshOnce(): Promise<PerfilUsuario | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshSessionWebApi()
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

const NO_AUTO_REFRESH_URLS = new Set<string>([
  AUTH_ENDPOINTS.login,
  AUTH_ENDPOINTS.refresh,
  AUTH_ENDPOINTS.logout,
  AUTH_ENDPOINTS.me,
  AUTH_ENDPOINTS.solicitarAcesso,
]);

export async function authFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 20000,
  allowAutoRefresh: boolean = true
): Promise<Response> {
  const exec = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const storedAccess = getStoredAccessToken();
      const isFormData =
        typeof FormData !== "undefined" && init.body instanceof FormData;
      const baseHeaders: Record<string, string> = {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        "X-Requested-With": "XMLHttpRequest",
      };
      if (storedAccess) {
        baseHeaders.Authorization = `Bearer ${storedAccess}`;
      }
      return await fetch(url, {
        ...init,
        signal: controller.signal,
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        headers: {
          ...baseHeaders,
          ...(init.headers || {}),
        },
      });
    } catch (err: unknown) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException &&
          (err.name === "AbortError" || err.name === "TimeoutError"))
      ) {
        throw new AuthApiError(
          "Tempo limite de conexão com o servidor excedido. Tente novamente.",
          408
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const res = await exec();
  if (
    res.status === 401 &&
    allowAutoRefresh &&
    !NO_AUTO_REFRESH_URLS.has(url)
  ) {
    const renovado = await tryRefreshOnce();
    if (renovado) {
      return exec();
    }
  }
  return res;
}

export async function loginWebApi(payload: LoginPayload): Promise<PerfilUsuario> {
  const res = await authFetch(AUTH_ENDPOINTS.login, {
    method: "POST",
    body: JSON.stringify({
      usuario: payload.usuario,
      senha: payload.senha,
      client_type: "web",
    }),
  });
  if (!res.ok) {
    throw new AuthApiError(
      await parseErrorDetail(res, "Não foi possível autenticar."),
      res.status
    );
  }
  const data = (await res.json()) as {
    perfil: PerfilUsuario;
    access_token?: string;
    refresh_token?: string;
  };
  saveStoredTokens(data.access_token, data.refresh_token);
  return data.perfil;
}

export async function fetchCurrentUserApi(): Promise<PerfilUsuario | null> {
  const res = await authFetch(AUTH_ENDPOINTS.me, { method: "GET" }, 3500);
  if (res.status === 401 || res.status === 403) {
    clearStoredTokens();
    return null;
  }
  if (!res.ok) {
    throw new AuthApiError(
      await parseErrorDetail(res, "Falha ao verificar sessão."),
      res.status
    );
  }
  const data = (await res.json()) as { perfil: PerfilUsuario };
  return data.perfil;
}

export async function refreshSessionWebApi(): Promise<PerfilUsuario | null> {
  const storedRefresh = getStoredRefreshToken();
  const res = await authFetch(
    AUTH_ENDPOINTS.refresh,
    {
      method: "POST",
      ...(storedRefresh ? { body: JSON.stringify({ refresh_token: storedRefresh }) } : {}),
    },
    8000,
    false
  );
  if (!res.ok) {
    clearStoredTokens();
    return null;
  }
  const data = (await res.json()) as {
    perfil: PerfilUsuario;
    access_token?: string;
    refresh_token?: string;
  };
  saveStoredTokens(data.access_token, data.refresh_token);
  return data.perfil;
}

export async function logoutWebApi(): Promise<void> {
  await authFetch(AUTH_ENDPOINTS.logout, { method: "POST" }).catch(() => { });
  clearStoredTokens();
}

export async function sendHeartbeatWebApi(): Promise<void> {
  await authFetch(
    AUTH_ENDPOINTS.heartbeat,
    {
      method: "POST",
      body: JSON.stringify({ client_type: "web" }),
    },
    4000
  ).catch(() => { });
}

export async function solicitarAcessoApi(
  payload: SolicitarAcessoPayload
): Promise<{ id: string }> {
  const res = await authFetch(AUTH_ENDPOINTS.solicitarAcesso, {
    method: "POST",
    body: JSON.stringify({
      nome_completo: payload.nome_completo,
      usuario: payload.usuario,
      role_solicitado: payload.role_solicitado,
      senha: payload.senha,
    }),
  });
  if (!res.ok) {
    throw new AuthApiError(
      await parseErrorDetail(res, "Não foi possível enviar a solicitação."),
      res.status
    );
  }
  return (await res.json()) as { id: string };
}

import { create } from "zustand";
import {
  fetchCurrentUserApi,
  loginWebApi,
  logoutWebApi,
} from "../services/authApi";
import { LoginPayload, PerfilUsuario } from "../types/auth.types";

interface AuthState {
  perfil: PerfilUsuario | null;
  checkingSession: boolean;
  submitting: boolean;
  erroAuth: string | null;

  bootstrapSession: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<boolean>;
  logout: () => Promise<void>;
  limparErro: () => void;
}

const SESSION_HINT_KEY = "arpe_session_hint";

function readSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean): void {
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignora falhas de storage em modo privado restrito
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  perfil: null,
  checkingSession: readSessionHint(),
  submitting: false,
  erroAuth: null,

  bootstrapSession: async () => {
    const hadHint = readSessionHint();
    if (hadHint) {
      set({ checkingSession: true });
    }
    try {
      const atual = await fetchCurrentUserApi();
      writeSessionHint(Boolean(atual));
      set({ perfil: atual, checkingSession: false, erroAuth: null });
    } catch {
      writeSessionHint(false);
      set({ perfil: null, checkingSession: false });
    }
  },

  login: async (payload) => {
    set({ submitting: true, erroAuth: null });
    try {
      const perfil = await loginWebApi(payload);
      writeSessionHint(true);
      set({ perfil, checkingSession: false, submitting: false, erroAuth: null });
      return true;
    } catch (err) {
      const mensagem =
        err instanceof Error ? err.message : "Erro ao conectar ao servidor.";
      set({ submitting: false, erroAuth: mensagem });
      return false;
    }
  },

  logout: async () => {
    writeSessionHint(false);
    await logoutWebApi();
    set({ perfil: null, checkingSession: false, erroAuth: null });
  },

  limparErro: () => set({ erroAuth: null }),
}));

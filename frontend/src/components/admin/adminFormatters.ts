import { ServiceStatus } from "../../types/auth.types";

/**
 * Classe canônica de container/card do Gerador de Relatórios
 * (mesma sombra azul-marinho e elevação suave no hover de Card.tsx).
 */
export const GENERATOR_CARD_CLS =
  "border border-[#d2e2f3] bg-white shadow-[0_12px_32px_-8px_rgba(7,29,54,0.18)] transition-all duration-300 ease-out hover:shadow-[0_20px_42px_-10px_rgba(7,29,54,0.26)] hover:border-slate-300 hover:-translate-y-0.5";

export interface PendingAdminAction {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  execute: (senhaAdm: string) => Promise<void>;
}

export function formatarDataHoraPt(iso?: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function validarSenhaLocal(senha: string): string | null {
  if (senha.length < 10) return "A senha deve ter no mínimo 10 caracteres.";
  if (!/[A-Z]/.test(senha) || !/[a-z]/.test(senha) || !/[0-9]/.test(senha)) {
    return "Use letras maiúsculas, minúsculas e ao menos um número.";
  }
  return null;
}

export function statusBadgeCls(status: ServiceStatus): string {
  if (status === "online") return "border-ok/30 bg-ok-soft text-ok";
  if (status === "degraded") return "border-pa/30 bg-pa-soft text-pa";
  return "border-nc/30 bg-nc-soft text-nc";
}

export function statusLabel(status: ServiceStatus): string {
  if (status === "online") return "Operacional";
  if (status === "degraded") return "Degradado";
  return "Indisponível";
}

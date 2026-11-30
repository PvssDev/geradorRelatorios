import React, { useState } from "react";
import { Eye, EyeOff, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { ThemedModalShell } from "./ThemedModalShell";

interface AdminConfirmPasswordModalProps {
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  submitting?: boolean;
  errorMessage?: string | null;
  onConfirm: (senhaAdm: string) => void | Promise<void>;
  onClose: () => void;
}

/**
 * Confirmação obrigatória com a senha do usuário ADM antes de qualquer
 * criação, edição, redefinição de senha, desbloqueio ou exclusão de usuário.
 */
export const AdminConfirmPasswordModal: React.FC<AdminConfirmPasswordModalProps> = ({
  title,
  description,
  confirmLabel = "Confirmar Ação",
  danger = false,
  submitting = false,
  errorMessage = null,
  onConfirm,
  onClose,
}) => {
  const [senhaAdm, setSenhaAdm] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!senhaAdm.trim() || submitting) return;
    void onConfirm(senhaAdm);
  };

  return (
    <ThemedModalShell
      icon={
        danger ? (
          <ShieldAlert className="h-4 w-4 text-white" />
        ) : (
          <ShieldCheck className="h-4 w-4 text-white" />
        )
      }
      title={title}
      subtitle="Proteção administrativa · Reconfirme sua senha de ADM"
      maxWidthClass="max-w-md"
      accentColor={danger ? "#dc2626" : undefined}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div
          className={`rounded-2xl border p-3.5 text-xs leading-relaxed ${
            danger
              ? "border-nc/30 bg-nc-soft text-slate-800"
              : "border-border bg-secondary/45 text-slate-700"
          }`}
        >
          {description}
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Senha do Administrador (ADM)
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type={mostrarSenha ? "text" : "password"}
              value={senhaAdm}
              onChange={(e) => setSenhaAdm(e.target.value)}
              autoFocus
              required
              minLength={6}
              placeholder="Digite sua senha de ADM..."
              className="w-full rounded-xl border border-input bg-white py-2.5 pl-9 pr-10 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
            <button
              type="button"
              onClick={() => setMostrarSenha((v) => !v)}
              aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700"
            >
              {mostrarSenha ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="rounded-xl border border-nc/35 bg-nc-soft px-3.5 py-2.5 text-xs font-medium text-nc">
            {errorMessage}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-ghost-navy"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting || senhaAdm.trim().length < 6}
            className={danger ? "btn-danger-tactile" : "btn-tactile-primary"}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{submitting ? "Validando..." : confirmLabel}</span>
          </button>
        </div>
      </form>
    </ThemedModalShell>
  );
};

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutDashboard,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AdminConfirmPasswordModal } from "../modals/AdminConfirmPasswordModal";
import { SidebarToggleButton } from "../ui/SidebarToggleButton";
import {
  desbloquearUsuarioAdmApi,
  listarAuditLogsAdmApi,
  listarUsuariosAdmApi,
  obterServerHealthAdmApi,
} from "../../services/adminApi";
import { useReportStore } from "../../store/useReportStore";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import {
  AuditLogItem,
  ServerHealthResponse,
  UsuarioGerenciavel,
} from "../../types/auth.types";
import { AdminAuditTab } from "./AdminAuditTab";
import { AdminDashboardsTab } from "./AdminDashboardsTab";
import { PendingAdminAction } from "./adminFormatters";
import { AdminUsersTab } from "./AdminUsersTab";

interface AdminViewProps {
  sidebarExpanded?: boolean;
  onToggleDesktopMenu?: () => void;
  onToggleMobileMenu: () => void;
}

type AdminTab = "overview" | "users" | "audit";

export const AdminView: React.FC<AdminViewProps> = ({
  sidebarExpanded = false,
  onToggleDesktopMenu,
  onToggleMobileMenu,
}) => {
  const { tipoRelatorio, categoriaRelatorio } = useReportStore();
  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);
  const isPerf = isPerformanceModeActive();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [usuarios, setUsuarios] = useState<UsuarioGerenciavel[]>([]);
  const [health, setHealth] = useState<ServerHealthResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingHealth, setRefreshingHealth] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UsuarioGerenciavel | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAdminAction | null>(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const carregarTudo = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    try {
      const [uRes, hRes, lRes] = await Promise.allSettled([
        listarUsuariosAdmApi(),
        obterServerHealthAdmApi(),
        listarAuditLogsAdmApi(120),
      ]);
      if (uRes.status === "fulfilled") setUsuarios(uRes.value);
      else if (!silencioso) toast.error(uRes.reason?.message || "Erro ao listar usuários.");

      if (hRes.status === "fulfilled") setHealth(hRes.value);
      if (lRes.status === "fulfilled") setAuditLogs(lRes.value);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregarTudo();
    const timer = window.setInterval(() => void carregarTudo(true), 30_000);
    return () => window.clearInterval(timer);
  }, [carregarTudo]);

  const handleRefreshHealth = async () => {
    setRefreshingHealth(true);
    try {
      const h = await obterServerHealthAdmApi();
      setHealth(h);
      toast.success(`Sonda atualizada (${h.rtt_cliente_ms ?? h.latencia_total_ms} ms).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha na sonda do servidor.");
    } finally {
      setRefreshingHealth(false);
    }
  };

  const solicitarConfirmacao = (action: PendingAdminAction) => {
    setConfirmError(null);
    setPendingAction(action);
  };

  const handleExecutarConfirmado = async (senhaAdm: string) => {
    if (!pendingAction) return;
    setConfirmSubmitting(true);
    setConfirmError(null);
    try {
      await pendingAction.execute(senhaAdm);
      setPendingAction(null);
      await carregarTudo(true);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : "Erro ao confirmar ação administrativa."
      );
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const handleRequestUnlock = (u: UsuarioGerenciavel) => {
    solicitarConfirmacao({
      title: "Autorizar Desbloqueio",
      description: `Remover o bloqueio temporário de login de "${u.nome_completo}" (@${u.usuario}).`,
      confirmLabel: "Desbloquear Conta",
      execute: async (senhaAdm) => {
        await desbloquearUsuarioAdmApi(u.id, senhaAdm);
        toast.success(`Conta @${u.usuario} desbloqueada.`);
      },
    });
  };

  return (
    <div className="min-h-screen w-full">
      {/* Cabeçalho da Aba ADM */}
      <header className="sticky top-0 z-30 border-b border-[#d8e5f2]/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 lg:pl-16 py-4">
          <div className="flex items-center gap-3.5">
            <SidebarToggleButton
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={onToggleDesktopMenu}
              onToggleMobileMenu={onToggleMobileMenu}
            />
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-navy text-white shadow-card">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <div
                className="text-[10px] font-bold uppercase tracking-[0.2em]"
                style={{ color: theme.primary }}
              >
                ARPE · Administração do Sistema
              </div>
              <h1 className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
                Painel Administrativo
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void carregarTudo()}
              disabled={loading}
              className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Atualizar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingUser(null);
                setFormOpen(true);
                setTab("users");
              }}
              style={{ backgroundColor: theme.primary }}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition-all duration-200 hover:brightness-110 active:translate-y-[1px] active:scale-[0.98]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Novo Usuário</span>
            </button>
          </div>
        </div>

        {/* Subnavegação por Abas com Indicador Animado */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-6 pb-3">
          {(
            [
              { id: "overview", label: "Dashboards", icon: LayoutDashboard },
              { id: "users", label: `Usuários (${usuarios.length})`, icon: Users },
              { id: "audit", label: "Auditoria", icon: ScrollText },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const ativo = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-200 active:scale-[0.98] ${
                  ativo
                    ? "text-white shadow-sm"
                    : "border border-border bg-white text-slate-600 hover:border-accent hover:text-accent"
                }`}
              >
                {ativo && (
                  <motion.span
                    layoutId="adminTabPill"
                    transition={
                      isPerf
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 420, damping: 32 }
                    }
                    className="absolute inset-0 rounded-xl bg-navy"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Conteúdo Principal com Transição Animada entre Abas */}
      <div className="mx-auto max-w-6xl px-6 py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={isPerf ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={isPerf ? undefined : { opacity: 0, y: -8 }}
            transition={
              isPerf
                ? { duration: 0 }
                : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
            }
          >
            {tab === "overview" && (
              <AdminDashboardsTab
                usuarios={usuarios}
                health={health}
                auditLogs={auditLogs}
                refreshingHealth={refreshingHealth}
                onRefreshHealth={() => void handleRefreshHealth()}
                onOpenAuditTab={() => setTab("audit")}
                onRequestUnlock={handleRequestUnlock}
              />
            )}

            {tab === "users" && (
              <AdminUsersTab
                usuarios={usuarios}
                formOpen={formOpen}
                editingUser={editingUser}
                onCloseForm={() => {
                  setFormOpen(false);
                  setEditingUser(null);
                }}
                onOpenEdit={(u) => {
                  setEditingUser(u);
                  setFormOpen(true);
                }}
                onRequestConfirm={solicitarConfirmacao}
                onRequestUnlock={handleRequestUnlock}
              />
            )}

            {tab === "audit" && <AdminAuditTab logs={auditLogs} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {pendingAction && (
        <AdminConfirmPasswordModal
          title={pendingAction.title}
          description={pendingAction.description}
          confirmLabel={pendingAction.confirmLabel}
          danger={pendingAction.danger}
          submitting={confirmSubmitting}
          errorMessage={confirmError}
          onConfirm={handleExecutarConfirmado}
          onClose={() => {
            if (!confirmSubmitting) {
              setPendingAction(null);
              setConfirmError(null);
            }
          }}
        />
      )}
    </div>
  );
};

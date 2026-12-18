import React, { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  Check,
  FileSpreadsheet,
  RefreshCw,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "../auth/UserAvatar";
import { SidebarToggleButton } from "../ui/SidebarToggleButton";
import { AdminConfirmPasswordModal } from "../modals/AdminConfirmPasswordModal";
import {
  GENERATOR_CARD_CLS,
  PendingAdminAction,
  formatarDataHoraPt,
} from "../admin/adminFormatters";
import {
  decidirSolicitacaoAcessoApi,
  listarSolicitacoesAcessoApi,
} from "../../services/adminApi";
import { useAuthStore } from "../../store/useAuthStore";
import { SolicitacaoAcessoItem } from "../../types/auth.types";

interface GestionamentoViewProps {
  sidebarExpanded?: boolean;
  onToggleDesktopMenu?: () => void;
  onToggleMobileMenu: () => void;
  onOpenResponsaveisModal: () => void;
  onOpenCoordenadoresModal: () => void;
  onOpenContratosModal: () => void;
}

export const GestionamentoView: React.FC<GestionamentoViewProps> = ({
  sidebarExpanded = false,
  onToggleDesktopMenu,
  onToggleMobileMenu,
  onOpenResponsaveisModal,
  onOpenCoordenadoresModal,
  onOpenContratosModal,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const isAdm = perfil?.role === "adm";

  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoAcessoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAdminAction | null>(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    try {
      const lista = await listarSolicitacoesAcessoApi();
      setSolicitacoes(lista);
    } catch (err) {
      if (!silencioso) {
        toast.error(
          err instanceof Error ? err.message : "Erro ao carregar solicitações."
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const executarDecisao = async (
    sol: SolicitacaoAcessoItem,
    decisao: "aprovada" | "rejeitada",
    senhaAdm?: string
  ) => {
    setDecidingId(sol.id);
    try {
      await decidirSolicitacaoAcessoApi(sol.id, decisao, senhaAdm);
      toast.success(
        decisao === "aprovada"
          ? `Acesso de @${sol.usuario} aprovado.`
          : `Solicitação de @${sol.usuario} rejeitada.`
      );
      await carregar(true);
    } finally {
      setDecidingId(null);
    }
  };

  const handleDecidir = (
    sol: SolicitacaoAcessoItem,
    decisao: "aprovada" | "rejeitada"
  ) => {
    if (isAdm) {
      setConfirmError(null);
      setPendingAction({
        title:
          decisao === "aprovada"
            ? "Aprovar Solicitação de Acesso"
            : "Rejeitar Solicitação de Acesso",
        description: `${
          decisao === "aprovada" ? "Aprovar" : "Rejeitar"
        } o acesso de "${sol.nome_completo}" (@${sol.usuario}) como ${sol.role_solicitado.toUpperCase()}.`,
        confirmLabel: decisao === "aprovada" ? "Aprovar Acesso" : "Rejeitar Acesso",
        danger: decisao === "rejeitada",
        execute: async (senhaAdm) => {
          await executarDecisao(sol, decisao, senhaAdm);
        },
      });
      return;
    }
    void executarDecisao(sol, decisao).catch((err) => {
      toast.error(err instanceof Error ? err.message : "Erro ao decidir acesso.");
    });
  };

  const handleConfirmarAdm = async (senhaAdm: string) => {
    if (!pendingAction) return;
    setConfirmSubmitting(true);
    setConfirmError(null);
    try {
      await pendingAction.execute(senhaAdm);
      setPendingAction(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : "Erro ao confirmar ação."
      );
    } finally {
      setConfirmSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full">
      <header className="sticky top-0 z-30 border-b border-[#d8e5f2]/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 lg:pl-16 py-4">
          <div className="flex items-center gap-3.5">
            <SidebarToggleButton
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={onToggleDesktopMenu}
              onToggleMobileMenu={onToggleMobileMenu}
            />
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-navy text-white shadow-card">
              <Briefcase className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-navy/70">
                ARPE · Coordenação & Operação
              </div>
              <h1 className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
                Gestionamento
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void carregar()}
            disabled={loading}
            className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Bloco 1: Aprovações de Acesso */}
        <section className={`animate-reveal rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Solicitações de Acesso Pendentes ({solicitacoes.length})
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Aprove ou rejeite novos cadastros de analistas e coordenadores
              </p>
            </div>
            <UserCheck className="h-4 w-4 text-accent" />
          </div>

          {solicitacoes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-slate-50/70 p-6 text-center text-xs text-muted-foreground">
              Não há solicitações de acesso pendentes no momento.
            </div>
          ) : (
            <div className="space-y-2.5">
              {solicitacoes.map((sol) => (
                <div
                  key={sol.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-[#f8fbff] p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar
                      nomeCompleto={sol.nome_completo}
                      usuario={sol.usuario}
                      size={40}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-foreground">
                          {sol.nome_completo}
                        </span>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase text-navy">
                          {sol.role_solicitado}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        @{sol.usuario} · Solicitado em {formatarDataHoraPt(sol.criado_em)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={decidingId === sol.id}
                      onClick={() => handleDecidir(sol, "aprovada")}
                      className="btn-tactile-primary !py-1.5 !px-3.5 !text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Aprovar</span>
                    </button>
                    <button
                      type="button"
                      disabled={decidingId === sol.id}
                      onClick={() => handleDecidir(sol, "rejeitada")}
                      className="btn-danger-tactile !py-1.5 !px-3 !text-xs"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Rejeitar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Bloco 2: Cadastros Operacionais */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div
            className={`animate-reveal flex flex-col justify-between rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}
            style={{ animationDelay: "70ms" }}
          >
            <div>
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-navy">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-foreground">
                Equipe de Responsáveis
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Adicione, edite ou remova os técnicos responsáveis pelas vistorias em campo.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenResponsaveisModal}
              className="btn-tactile-navy mt-4 w-full"
            >
              Gerenciar Responsáveis
            </button>
          </div>

          <div className={`flex flex-col justify-between rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
            <div>
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-navy">
                <UserCheck className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-foreground">
                Coordenadores de Assinatura
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Atualize a lista de coordenadores disponíveis para seleção e assinatura dos relatórios.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCoordenadoresModal}
              className="btn-tactile-navy mt-4 w-full"
            >
              Gerenciar Coordenadores
            </button>
          </div>

          <div className={`flex flex-col justify-between rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
            <div>
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-navy">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-foreground">
                Contratos & Concessões
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Consulte e mantenha os contratos regulatórios vinculados às vistorias CRA, CRC e SOCICAM.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenContratosModal}
              className="btn-ghost-navy mt-4 w-full"
            >
              Gerenciar Contratos
            </button>
          </div>
        </section>
      </div>

      {pendingAction && (
        <AdminConfirmPasswordModal
          title={pendingAction.title}
          description={pendingAction.description}
          confirmLabel={pendingAction.confirmLabel}
          danger={pendingAction.danger}
          submitting={confirmSubmitting}
          errorMessage={confirmError}
          onConfirm={handleConfirmarAdm}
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

import React from "react";
import {
  Activity,
  Cloud,
  Database,
  HardDrive,
  Lock,
  Monitor,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
  Users,
} from "lucide-react";
import { UserAvatar } from "../auth/UserAvatar";
import {
  AuditLogItem,
  ServerHealthResponse,
  UsuarioGerenciavel,
} from "../../types/auth.types";
import {
  GENERATOR_CARD_CLS,
  formatarDataHoraPt,
  statusBadgeCls,
  statusLabel,
} from "./adminFormatters";

interface AdminDashboardsTabProps {
  usuarios: UsuarioGerenciavel[];
  health: ServerHealthResponse | null;
  auditLogs: AuditLogItem[];
  refreshingHealth: boolean;
  onRefreshHealth: () => void;
  onOpenAuditTab: () => void;
  onRequestUnlock: (u: UsuarioGerenciavel) => void;
}

export const AdminDashboardsTab: React.FC<AdminDashboardsTabProps> = ({
  usuarios,
  health,
  auditLogs,
  refreshingHealth,
  onRefreshHealth,
  onOpenAuditTab,
  onRequestUnlock,
}) => {
  const onlineUsers = usuarios.filter((u) => u.online);
  const webOnline = onlineUsers.filter((u) => u.canal === "web").length;
  const mobileOnline = onlineUsers.filter((u) => u.canal === "mobile").length;
  const bloqueados = usuarios.filter((u) => u.bloqueado);
  const inativos = usuarios.filter((u) => !u.ativo).length;
  const falhasRecentes = auditLogs.filter(
    (l) => l.acao.includes("FALHA") || l.acao.includes("LOCKOUT")
  ).length;

  return (
    <div className="space-y-5">
      {/* Linha de KPIs Executivos */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Online Agora
            </span>
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ok" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-foreground">
              {onlineUsers.length}
            </span>
            <span className="text-xs text-muted-foreground">
              de {usuarios.length} usuários
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2 py-0.5 text-navy">
              <Monitor className="h-3 w-3" /> {webOnline} Web
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-pa-soft px-2 py-0.5 text-pa">
              <Smartphone className="h-3 w-3" /> {mobileOnline} APK
            </span>
          </div>
        </div>

        <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Servidor Vercel
            </span>
            <Cloud className="h-4 w-4 text-accent" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xl font-extrabold text-foreground">
              {health ? statusLabel(health.status_geral) : "Verificando..."}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span>
              {health?.hospedado_vercel
                ? `${health.ambiente} · ${health.regiao}`
                : "Ambiente Local"}
            </span>
            {health?.rtt_cliente_ms !== undefined && (
              <span className="rounded bg-secondary px-1.5 py-0.5 font-semibold text-navy">
                {health.rtt_cliente_ms} ms
              </span>
            )}
          </div>
        </div>

        <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Contas & Status
            </span>
            <Users className="h-4 w-4 text-navy" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-foreground">
              {usuarios.length - inativos}
            </span>
            <span className="text-xs text-muted-foreground">contas ativas</span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] font-semibold">
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-600">
              {inativos} inativa(s)
            </span>
            <span
              className={`rounded-lg px-2 py-0.5 ${
                bloqueados.length > 0
                  ? "bg-nc-soft text-nc"
                  : "bg-ok-soft text-ok"
              }`}
            >
              {bloqueados.length} bloqueada(s)
            </span>
          </div>
        </div>

        <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Alertas de Segurança
            </span>
            <ShieldAlert className="h-4 w-4 text-pa" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-foreground">
              {falhasRecentes}
            </span>
            <span className="text-xs text-muted-foreground">
              falhas/bloqueios recentes
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAuditTab}
            className="mt-3 text-[11px] font-bold text-accent hover:underline"
          >
            Ver trilha de auditoria →
          </button>
        </div>
      </div>

      {/* Grid 2 Colunas: Sessões Online + Saúde Vercel */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-foreground">
                Sessões Ativas (Web vs APK)
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Usuários com atividade nos últimos 5 minutos
              </p>
            </div>
            <Activity className="h-4 w-4 text-ok" />
          </div>

          {onlineUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-slate-50/70 p-6 text-center text-xs text-muted-foreground">
              Nenhum analista ou coordenador detectado online nos últimos 5 minutos.
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {onlineUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-[#f8fbff] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      nomeCompleto={u.nome_completo}
                      usuario={u.usuario}
                      size={36}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-foreground">
                        {u.nome_completo}
                      </div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        @{u.usuario} · {u.role}
                      </div>
                    </div>
                  </div>

                  {u.canal === "mobile" ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-pa/30 bg-pa-soft px-2.5 py-1 text-[11px] font-bold text-pa">
                      <Smartphone className="h-3 w-3" /> APK
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ok/30 bg-ok-soft px-2.5 py-1 text-[11px] font-bold text-ok">
                      <Monitor className="h-3 w-3" /> Web
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-foreground">
                Saúde do Servidor (Vercel & Serviços)
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Monitoramento em tempo real da API e dependências
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={refreshingHealth}
              className="btn-ghost-navy !py-1.5 !px-3 !text-[11px]"
            >
              <RefreshCw
                className={`h-3 w-3 ${refreshingHealth ? "animate-spin" : ""}`}
              />
              <span>Sondar</span>
            </button>
          </div>

          {health ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border/70 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">
                    Hospedagem
                  </div>
                  <div className="mt-0.5 font-semibold text-foreground">
                    {health.hospedado_vercel ? "Vercel Serverless" : "Localhost"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">
                    Ambiente / Região
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold text-foreground">
                    {health.ambiente} ({health.regiao})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">
                    Runtime / Commit
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold text-foreground">
                    Py {health.python_versao}
                    {health.commit_sha ? ` · #${health.commit_sha}` : ""}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {[
                  {
                    label: "Banco de Dados (Supabase PostgREST)",
                    icon: Database,
                    item: health.servicos.banco_dados,
                  },
                  {
                    label: "Provedor de Autenticação (Auth)",
                    icon: ShieldCheck,
                    item: health.servicos.autenticacao,
                  },
                  {
                    label: "Storage Privado (Vistorias)",
                    icon: HardDrive,
                    item: health.servicos.storage,
                  },
                ].map(({ label, icon: SIcon, item }) => (
                  <div
                    key={label}
                    className="flex items-center justify-between rounded-2xl border border-border/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      <SIcon className="h-4 w-4 text-slate-blue" />
                      <span>{label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {item.latencia_ms} ms
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadgeCls(
                          item.status
                        )}`}
                      >
                        {statusLabel(item.status)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              Carregando telemetria do servidor...
            </div>
          )}
        </div>
      </div>

      {/* Segurança, Bloqueios e Últimas Ações */}
      <div className={`rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-foreground">
              Segurança, Contas Bloqueadas & Atividade Recente
            </h4>
            <p className="text-[11px] text-muted-foreground">
              Desbloqueio rápido de contas e últimos eventos registrados
            </p>
          </div>
          <Server className="h-4 w-4 text-navy" />
        </div>

        {bloqueados.length > 0 && (
          <div className="mb-3 space-y-2">
            {bloqueados.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-nc/30 bg-nc-soft px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-nc" />
                  <span>
                    <strong>{u.nome_completo}</strong> (@{u.usuario}) está
                    temporariamente bloqueado por excesso de tentativas.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRequestUnlock(u)}
                  className="btn-tactile-navy !py-1.5 !px-3 !text-[11px]"
                >
                  <Unlock className="h-3 w-3" />
                  <span>Desbloquear</span>
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          {auditLogs.slice(0, 6).map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-slate-50/60 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded-md bg-navy/10 px-2 py-0.5 font-mono text-[10px] font-bold text-navy">
                  {log.acao}
                </span>
                <span className="truncate font-medium text-foreground">
                  {log.alvo ? `@${log.alvo}` : "Sistema"}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
                {log.ip && <span>IP {log.ip}</span>}
                <span>{formatarDataHoraPt(log.criado_em)}</span>
              </div>
            </div>
          ))}
          {auditLogs.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Nenhum evento recente encontrado.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

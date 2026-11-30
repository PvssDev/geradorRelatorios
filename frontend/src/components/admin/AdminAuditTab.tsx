import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AuditLogItem } from "../../types/auth.types";
import { GENERATOR_CARD_CLS, formatarDataHoraPt } from "./adminFormatters";

interface AdminAuditTabProps {
  logs: AuditLogItem[];
}

export const AdminAuditTab: React.FC<AdminAuditTabProps> = ({ logs }) => {
  const [filtro, setFiltro] = useState("");

  const filtrados = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.acao.toLowerCase().includes(q) ||
        (l.alvo || "").toLowerCase().includes(q) ||
        (l.ip || "").toLowerCase().includes(q)
    );
  }, [logs, filtro]);

  return (
    <div className="space-y-3">
      <div className={`relative rounded-3xl p-3.5 ${GENERATOR_CARD_CLS}`}>
        <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder="Filtrar auditoria por ação, usuário ou IP..."
          className="w-full rounded-xl border border-input bg-[#f8fafc] py-2 pl-9 pr-3 text-xs outline-none focus:border-accent focus:bg-white"
        />
      </div>

      <div className="space-y-2">
        {filtrados.map((log) => (
          <div
            key={log.id}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs ${GENERATOR_CARD_CLS}`}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="rounded-lg bg-navy/10 px-2 py-0.5 font-mono text-[10px] font-bold text-navy">
                {log.acao}
              </span>
              <span className="font-semibold text-foreground">
                {log.alvo ? `@${log.alvo}` : "Sistema"}
              </span>
              {typeof log.detalhes?.client_type === "string" && (
                <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-navy">
                  {log.detalhes.client_type === "mobile" ? "APK" : "Web"}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
              {log.ip && <span>{log.ip}</span>}
              <span>{formatarDataHoraPt(log.criado_em)}</span>
            </div>
          </div>
        ))}

        {filtrados.length === 0 && (
          <div className="rounded-3xl border border-dashed border-border bg-white p-8 text-center text-xs text-muted-foreground">
            Nenhum registro de auditoria correspondente.
          </div>
        )}
      </div>
    </div>
  );
};

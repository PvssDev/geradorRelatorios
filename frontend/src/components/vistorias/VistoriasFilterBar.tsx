import React, { useState } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
  User,
} from "lucide-react";
import { UserAvatar } from "../auth/UserAvatar";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import {
  VISTORIA_FILTROS_INICIAIS,
  VistoriaFiltrosState,
} from "./vistoriaTypes";

interface VistoriasFilterBarProps {
  filtros: VistoriaFiltrosState;
  onChange: (next: VistoriaFiltrosState) => void;
  autores: Array<{ usuario: string; nome: string; total: number }>;
  mostrarFiltroUsuario: boolean;
}

export const VistoriasFilterBar: React.FC<VistoriasFilterBarProps> = ({
  filtros,
  onChange,
  autores,
  mostrarFiltroUsuario,
}) => {
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const qtdTiposAtivos =
    (filtros.concessao !== "todas" ? 1 : 0) +
    (filtros.modalidade !== "todas" ? 1 : 0) +
    (filtros.usuario !== "todos" ? 1 : 0);

  const temFiltroAtivo =
    filtros.busca.trim() !== "" ||
    qtdTiposAtivos > 0 ||
    filtros.ordemData !== "desc";

  return (
    <div className={`space-y-3 rounded-3xl p-4 sm:p-5 ${GENERATOR_CARD_CLS}`}>
      {/* Linha principal: Busca + Ordem por Data + Botão Filtros (Tipos) + Limpar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filtros.busca}
            onChange={(e) => onChange({ ...filtros, busca: e.target.value })}
            placeholder="Pesquisar por ID, local, trecho ou usuário..."
            className="w-full rounded-xl border border-input bg-[#f8fafc] py-2.5 pl-10 pr-3 text-xs font-medium outline-none transition focus:border-accent focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Ordem por Data */}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filtros,
                ordemData: filtros.ordemData === "desc" ? "asc" : "desc",
              })
            }
            title="Alternar ordem por data"
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-[#f8fafc] px-3.5 py-2.5 text-xs font-bold text-navy transition hover:border-accent hover:bg-white active:scale-[0.98]"
          >
            <ArrowUpDown className="h-3.5 w-3.5 text-accent" />
            <span>
              {filtros.ordemData === "desc" ? "Mais recentes" : "Mais antigas"}
            </span>
          </button>

          {/* Botão Filtros (Concessão, Modalidade e Usuário) */}
          <button
            type="button"
            onClick={() => setFiltrosAbertos((prev) => !prev)}
            aria-expanded={filtrosAbertos}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition active:scale-[0.98] ${
              filtrosAbertos || qtdTiposAtivos > 0
                ? "border-navy bg-navy text-white shadow-xs"
                : "border-border bg-[#f8fafc] text-navy hover:border-accent hover:bg-white"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filtros</span>
            {qtdTiposAtivos > 0 && (
              <span
                className={`grid h-4 min-w-[16px] place-items-center rounded-full px-1 text-[10px] font-extrabold ${
                  filtrosAbertos || qtdTiposAtivos > 0
                    ? "bg-white/20 text-white"
                    : "bg-navy text-white"
                }`}
              >
                {qtdTiposAtivos}
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                filtrosAbertos ? "rotate-180" : ""
              }`}
            />
          </button>

          {temFiltroAtivo && (
            <button
              type="button"
              onClick={() => onChange(VISTORIA_FILTROS_INICIAIS)}
              title="Limpar filtros"
              aria-label="Limpar filtros"
              className="btn-ghost-navy !py-2.5 !px-3 !text-xs shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Painel expansível de Filtros: Concessão, Modalidade e Usuário */}
      {filtrosAbertos && (
        <div className="space-y-3 border-t border-border/70 pt-3 animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Concessão:
              </span>
              {(["todas", "CRA", "CRC", "SOCICAM"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChange({ ...filtros, concessao: c })}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95 ${
                    filtros.concessao === c
                      ? "bg-navy text-white shadow-xs"
                      : "bg-secondary/60 text-navy hover:bg-secondary"
                  }`}
                >
                  {c === "todas" ? "Todas" : c}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Modalidade:
              </span>
              {(["todas", "Fiscalização", "Monitoramento"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChange({ ...filtros, modalidade: m })}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95 ${
                    filtros.modalidade === m
                      ? "bg-navy text-white shadow-xs"
                      : "bg-secondary/60 text-navy hover:bg-secondary"
                  }`}
                >
                  {m === "todas" ? "Todas" : m}
                </button>
              ))}
            </div>
          </div>

          {mostrarFiltroUsuario && autores.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <User className="h-3 w-3" /> Usuário:
              </span>
              <button
                type="button"
                onClick={() => onChange({ ...filtros, usuario: "todos" })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                  filtros.usuario === "todos"
                    ? "bg-navy text-white"
                    : "border border-border bg-white text-slate-600 hover:border-accent"
                }`}
              >
                Todos
              </button>
              {autores.map((a) => {
                const ativo =
                  filtros.usuario.toLowerCase() === a.usuario.toLowerCase();
                return (
                  <button
                    key={a.usuario}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...filtros,
                        usuario: ativo ? "todos" : a.usuario,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-[11px] font-bold transition-all ${
                      ativo
                        ? "bg-navy text-white shadow-xs"
                        : "border border-border bg-white text-foreground hover:border-accent"
                    }`}
                  >
                    <UserAvatar nomeCompleto={a.nome} usuario={a.usuario} size={20} />
                    <span>{a.nome.split(" ")[0]}</span>
                    <span
                      className={`rounded-full px-1.5 text-[10px] ${
                        ativo ? "bg-white/20 text-white" : "bg-secondary text-navy"
                      }`}
                    >
                      {a.total}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

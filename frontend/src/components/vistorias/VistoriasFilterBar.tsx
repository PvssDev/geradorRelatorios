import React from "react";
import { Calendar, RotateCcw, Search, User } from "lucide-react";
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
  const temFiltroAtivo =
    filtros.busca.trim() !== "" ||
    filtros.concessao !== "todas" ||
    filtros.modalidade !== "todas" ||
    filtros.dataInicio !== "" ||
    filtros.dataFim !== "" ||
    filtros.usuario !== "todos";

  return (
    <div className={`space-y-4 rounded-3xl p-4 sm:p-5 ${GENERATOR_CARD_CLS}`}>
      {/* Linha 1: Busca + Datas + Limpar */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filtros.busca}
            onChange={(e) => onChange({ ...filtros, busca: e.target.value })}
            placeholder="Pesquisar por ID, local, trecho ou usuário..."
            className="w-full rounded-xl border border-input bg-[#f8fafc] py-2.5 pl-10 pr-3 text-xs font-medium outline-none transition focus:border-accent focus:bg-white"
          />
        </div>

        <div className="relative md:col-span-3">
          <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="date"
            aria-label="Data inicial"
            title="Data inicial"
            value={filtros.dataInicio}
            onChange={(e) => onChange({ ...filtros, dataInicio: e.target.value })}
            className="w-full rounded-xl border border-input bg-[#f8fafc] py-2 pl-9 pr-2.5 text-xs outline-none transition focus:border-accent focus:bg-white"
          />
        </div>

        <div className="relative md:col-span-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              aria-label="Data final"
              title="Data final"
              value={filtros.dataFim}
              onChange={(e) => onChange({ ...filtros, dataFim: e.target.value })}
              className="w-full rounded-xl border border-input bg-[#f8fafc] py-2 pl-9 pr-2.5 text-xs outline-none transition focus:border-accent focus:bg-white"
            />
          </div>
          {temFiltroAtivo && (
            <button
              type="button"
              onClick={() => onChange(VISTORIA_FILTROS_INICIAIS)}
              title="Limpar filtros"
              className="btn-ghost-navy !py-2 !px-2.5 !text-xs shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Linha 2: Organização por Temas (Concessão + Modalidade) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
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

      {/* Linha 3: Filtro clicável por Usuário (Coordenador / ADM) */}
      {mostrarFiltroUsuario && autores.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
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
  );
};

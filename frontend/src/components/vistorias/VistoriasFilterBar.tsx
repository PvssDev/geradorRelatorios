import React from "react";
import { motion } from "framer-motion";
import {
  ArrowUpDown,
  Cloud,
  HardDrive,
  Layers,
  List,
  RotateCcw,
  Search,
  User,
} from "lucide-react";
import { UserAvatar } from "../auth/UserAvatar";
import { isPerformanceModeActive } from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { AppTooltip } from "../ui/AppTooltip";
import {
  VISTORIA_FILTROS_INICIAIS,
  VistoriaFiltrosState,
  VistoriaModoVisualizacao,
} from "./vistoriaTypes";

interface VistoriasFilterBarProps {
  filtros: VistoriaFiltrosState;
  onChange: (next: VistoriaFiltrosState) => void;
  modoVisualizacao: VistoriaModoVisualizacao;
  onChangeModoVisualizacao: (modo: VistoriaModoVisualizacao) => void;
  autores: Array<{ usuario: string; nome: string; total: number }>;
  mostrarFiltroUsuario: boolean;
  locaisCount?: number;
  nuvemCount?: number;
}

export const VistoriasFilterBar: React.FC<VistoriasFilterBarProps> = ({
  filtros,
  onChange,
  modoVisualizacao,
  onChangeModoVisualizacao,
  autores,
  mostrarFiltroUsuario,
  locaisCount,
  nuvemCount,
}) => {
  const isPerf = isPerformanceModeActive();
  const modoModalidade = modoVisualizacao === "modalidade";

  const toggleUsuario = (usuario: string) => {
    const lower = usuario.toLowerCase();
    const jaSelecionado = filtros.usuarios.some((u) => u.toLowerCase() === lower);
    const proximos = jaSelecionado
      ? filtros.usuarios.filter((u) => u.toLowerCase() !== lower)
      : [...filtros.usuarios, usuario];
    onChange({ ...filtros, usuarios: proximos });
  };

  return (
    <div className={`space-y-3 rounded-3xl p-4 sm:p-5 ${GENERATOR_CARD_CLS}`}>
      {/* Linha principal: Busca + Modo (Todos / Por Modalidade) + Ordem por Data + Limpar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filtros.busca}
            onChange={(e) => onChange({ ...filtros, busca: e.target.value })}
            placeholder="Pesquisar por ID, local, trecho ou usuário..."
            className="w-full rounded-xl border border-input bg-[#f8fafc] py-2.5 pl-10 pr-3 text-xs font-medium outline-none transition-all duration-200 focus:border-accent focus:bg-white focus:shadow-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Alternância animada entre Todos e Por Modalidade */}
          <AppTooltip
            content="Alternar visualização entre Todos e Por Modalidade"
            speed="normal"
          >
            <motion.button
              type="button"
              whileHover={isPerf ? undefined : { y: -1 }}
              whileTap={isPerf ? undefined : { scale: 0.96 }}
              onClick={() =>
                onChangeModoVisualizacao(modoModalidade ? "todos" : "modalidade")
              }
              aria-pressed={modoModalidade}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-colors duration-200 ${
                modoModalidade
                  ? "border-navy bg-navy text-white shadow-xs"
                  : "border-border bg-[#f8fafc] text-navy hover:border-accent hover:bg-white"
              }`}
            >
            <motion.span
              key={modoVisualizacao}
              initial={isPerf ? false : { rotate: -15, scale: 0.85, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="inline-flex"
            >
              {modoModalidade ? (
                <Layers className="h-3.5 w-3.5" />
              ) : (
                <List className="h-3.5 w-3.5 text-accent" />
              )}
            </motion.span>
            <span>{modoModalidade ? "Por Modalidade" : "Todos"}</span>
          </motion.button>
          </AppTooltip>

          {/* Ordem por Data */}
          <AppTooltip content="Alternar ordem por data" speed="normal">
            <motion.button
              type="button"
              whileHover={isPerf ? undefined : { y: -1 }}
              whileTap={isPerf ? undefined : { scale: 0.96 }}
              onClick={() =>
                onChange({
                  ...filtros,
                  ordemData: filtros.ordemData === "desc" ? "asc" : "desc",
                })
              }
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-[#f8fafc] px-3.5 py-2.5 text-xs font-bold text-navy transition-colors duration-200 hover:border-accent hover:bg-white"
            >
            <motion.span
              animate={
                isPerf ? undefined : { rotate: filtros.ordemData === "asc" ? 180 : 0 }
              }
              transition={{ duration: 0.22 }}
              className="inline-flex"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-accent" />
            </motion.span>
            <span>
              {filtros.ordemData === "desc" ? "Mais recentes" : "Mais antigas"}
            </span>
          </motion.button>
          </AppTooltip>

          <AppTooltip content="Limpar filtros" speed="normal">
            <motion.button
              type="button"
              whileHover={isPerf ? undefined : { rotate: -25, scale: 1.08 }}
              whileTap={isPerf ? undefined : { rotate: -90, scale: 0.92 }}
              transition={{ duration: 0.18 }}
              onClick={() => onChange(VISTORIA_FILTROS_INICIAIS)}
              aria-label="Limpar filtros"
              className="grid h-9 w-9 shrink-0 place-items-center text-[#64748b] transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/30 rounded-lg"
            >
              <RotateCcw className="h-4 w-4" />
            </motion.button>
          </AppTooltip>
        </div>
      </div>

      {/* Filtro de Usuários sempre visível abaixo da barra de pesquisa (multi-seleção ou Todos) */}
      {mostrarFiltroUsuario && autores.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            <User className="h-3 w-3" /> Usuários:
          </span>

          <motion.button
            type="button"
            whileHover={isPerf ? undefined : { y: -1 }}
            whileTap={isPerf ? undefined : { scale: 0.95 }}
            onClick={() => onChange({ ...filtros, usuarios: [] })}
            aria-pressed={filtros.usuarios.length === 0}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors duration-200 ${
              filtros.usuarios.length === 0
                ? "bg-navy text-white shadow-xs"
                : "border border-border bg-white text-slate-600 hover:border-accent"
            }`}
          >
            Todos
          </motion.button>

          {autores.map((a) => {
            const ativo = filtros.usuarios.some(
              (u) => u.toLowerCase() === a.usuario.toLowerCase()
            );
            return (
              <motion.button
                key={a.usuario}
                type="button"
                whileHover={isPerf ? undefined : { y: -1 }}
                whileTap={isPerf ? undefined : { scale: 0.95 }}
                onClick={() => toggleUsuario(a.usuario)}
                aria-pressed={ativo}
                className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-[11px] font-bold transition-colors duration-200 ${
                  ativo
                    ? "bg-navy text-white shadow-xs"
                    : "border border-border bg-white text-foreground hover:border-accent"
                }`}
              >
                <UserAvatar nomeCompleto={a.nome} usuario={a.usuario} size={20} />
                <span>{a.nome.split(" ")[0]}</span>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Cabeçalhos acoplados de Vistorias Locais e Vistorias na Nuvem */}
      {locaisCount !== undefined && nuvemCount !== undefined && (
        <div className="grid grid-cols-1 items-center gap-3 border-t border-border/60 pt-3 sm:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]">
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-amber-200/70 bg-amber-50 text-amber-600">
                <HardDrive className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-navy">Vistorias Locais</h2>
                <p className="text-[11px] text-muted-foreground">
                  Pasta geradorBD no computador
                </p>
              </div>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden h-8 w-px bg-border/60 sm:block"
          />

          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-sky-200/70 bg-sky-50 text-sky-600">
                <Cloud className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-navy">Vistorias na Nuvem</h2>
                <p className="text-[11px] text-muted-foreground">
                  Sincronizadas no servidor ARPE
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

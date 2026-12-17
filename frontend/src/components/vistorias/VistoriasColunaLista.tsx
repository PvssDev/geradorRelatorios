import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, ChevronDown, ClipboardCheck } from "lucide-react";
import { UserRole } from "../../types/auth.types";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { VistoriaCard } from "./VistoriaCard";
import { AppTooltip } from "../ui/AppTooltip";
import {
  VistoriaModoVisualizacao,
  VistoriaUnificadaItem,
  agruparItensDaModalidadeEmGavetas,
  agruparVistoriasPorConcessaoEModalidade,
} from "./vistoriaTypes";

interface VistoriasColunaListaProps {
  itens: VistoriaUnificadaItem[];
  modoVisualizacao: VistoriaModoVisualizacao;
  currentUserId?: string;
  currentUsername?: string;
  currentUserRole?: UserRole;
  busyKey: string | null;
  onGerarRelatorio: (item: VistoriaUnificadaItem) => void;
  onBaixarFotosZip?: (item: VistoriaUnificadaItem) => void;
  onVerDetalhes: (item: VistoriaUnificadaItem) => void;
  onAbrirNoGerador: (item: VistoriaUnificadaItem) => void;
  onEnviarNuvem: (item: VistoriaUnificadaItem) => void;
  onPuxarParaLocal: (item: VistoriaUnificadaItem) => void;
  onCopiarParaLocal: (item: VistoriaUnificadaItem) => void;
  onAlterarAutor: (item: VistoriaUnificadaItem) => void;
  onFecharVistoria?: (item: VistoriaUnificadaItem) => void;
  onRemover: (item: VistoriaUnificadaItem) => void;
  onIniciarEdicaoNome?: (item: VistoriaUnificadaItem) => Promise<void> | void;
  onCancelarEdicaoNome?: (item: VistoriaUnificadaItem) => Promise<void> | void;
  onSalvarNovoNome?: (
    item: VistoriaUnificadaItem,
    novoNome: string
  ) => Promise<void>;
}

export const VistoriasColunaLista: React.FC<VistoriasColunaListaProps> = ({
  itens,
  modoVisualizacao,
  currentUserId,
  currentUsername,
  currentUserRole,
  busyKey,
  onGerarRelatorio,
  onBaixarFotosZip,
  onVerDetalhes,
  onAbrirNoGerador,
  onEnviarNuvem,
  onPuxarParaLocal,
  onCopiarParaLocal,
  onAlterarAutor,
  onFecharVistoria,
  onRemover,
  onIniciarEdicaoNome,
  onCancelarEdicaoNome,
  onSalvarNovoNome,
}) => {
  const isPerf = isPerformanceModeActive();
  const [fechados, setFechados] = useState<Record<string, boolean>>({});

  const grupos = useMemo(
    () =>
      modoVisualizacao === "modalidade"
        ? agruparVistoriasPorConcessaoEModalidade(itens)
        : [],
    [itens, modoVisualizacao]
  );

  const toggleGrupo = (chave: string) => {
    setFechados((prev) => ({ ...prev, [chave]: !prev[chave] }));
  };

  if (modoVisualizacao === "todos") {
    return (
      <>
        {itens.map((item) => (
          <VistoriaCard
            key={item.key}
            item={item}
            currentUserId={currentUserId}
            currentUsername={currentUsername}
            currentUserRole={currentUserRole}
            busyKey={busyKey}
            onGerarRelatorio={onGerarRelatorio}
            onBaixarFotosZip={onBaixarFotosZip}
            onVerDetalhes={onVerDetalhes}
            onAbrirNoGerador={onAbrirNoGerador}
            onEnviarNuvem={onEnviarNuvem}
            onPuxarParaLocal={onPuxarParaLocal}
            onCopiarParaLocal={onCopiarParaLocal}
            onAlterarAutor={onAlterarAutor}
            onFecharVistoria={onFecharVistoria}
            onRemover={onRemover}
            onIniciarEdicaoNome={onIniciarEdicaoNome}
            onCancelarEdicaoNome={onCancelarEdicaoNome}
            onSalvarNovoNome={onSalvarNovoNome}
          />
        ))}
      </>
    );
  }

  if (grupos.length === 0) return null;

  return (
    <div className="rounded-3xl border border-border/80 bg-white p-4 shadow-[0_10px_28px_-10px_rgba(7,29,54,0.12)] divide-y divide-slate-200">
      {grupos.map((grupoConc) => {
        const concTheme = getConcessionTheme(grupoConc.concessao, "Fiscalização", true);

        return (
          <div key={grupoConc.concessao} className="py-2 first:pt-0 last:pb-0 space-y-2">
            {/* Nível 1: Concessão (sempre aberta, centralizada e destacada) */}
            <div className="flex w-full items-center gap-3 px-2 py-1.5 text-center">
              <div className="h-px flex-1 bg-slate-300" />
              <span
                className="text-base sm:text-lg font-extrabold uppercase tracking-wider"
                style={{ color: concTheme.primary }}
              >
                {grupoConc.concessao}
              </span>
              <div className="h-px flex-1 bg-slate-300" />
            </div>

            <div className="space-y-3 pl-2">
              {grupoConc.modalidades.map((grupoMod) => {
                const modKey = `m:${grupoConc.concessao}:${grupoMod.modalidade}`;
                const modAberta = !fechados[modKey];
                const modTheme = getConcessionTheme(
                  grupoConc.concessao,
                  grupoMod.modalidade,
                  true
                );
                const gavetas = agruparItensDaModalidadeEmGavetas(
                  grupoMod.modalidade,
                  grupoMod.itens
                );

                return (
                  <div
                    key={grupoMod.modalidade}
                    className="space-y-2 border-l-2 pl-3.5"
                    style={{ borderLeftColor: `${modTheme.primary}65` }}
                  >
                    {/* Nível 2: Modalidade (gaveta abre/fecha) */}
                    <AppTooltip
                      content={modAberta ? "Clique para fechar" : "Clique para abrir"}
                      speed="normal"
                    >
                      <motion.button
                        type="button"
                        whileTap={isPerf ? undefined : { scale: 0.99 }}
                        onClick={() => toggleGrupo(modKey)}
                        aria-expanded={modAberta}
                        className="group flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-100/70"
                      >
                      {grupoMod.modalidade === "Fiscalização" ? (
                        <ClipboardCheck
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: modTheme.primary }}
                        />
                      ) : (
                        <Activity
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: modTheme.primary }}
                        />
                      )}
                      <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                        {grupoMod.modalidade}
                      </h3>
                      <div className="h-px flex-1 bg-slate-300" />
                      <motion.span
                        animate={{ rotate: modAberta ? 180 : 0 }}
                        transition={isPerf ? { duration: 0 } : { duration: 0.2 }}
                        className="inline-flex shrink-0 text-slate-500 group-hover:text-navy"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </motion.span>
                    </motion.button>
                    </AppTooltip>

                    {/* Nível 3: Gavetas internas (sempre abertas, sem ícone) */}
                    <AnimatePresence initial={false}>
                      {modAberta && (
                        <motion.div
                          initial={isPerf ? false : { height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={isPerf ? undefined : { height: 0, opacity: 0 }}
                          transition={
                            isPerf
                              ? { duration: 0 }
                              : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                          }
                          className="space-y-2.5 overflow-hidden"
                        >
                          {gavetas.map((gaveta) => (
                            <div
                              key={`g:${grupoConc.concessao}:${gaveta.chave}`}
                              className="space-y-1.5"
                            >
                              <div className="flex items-center gap-2 px-1">
                                <span className="truncate text-[11px] font-extrabold uppercase tracking-wider text-navy">
                                  {gaveta.titulo}
                                </span>
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                  {gaveta.itens.length}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-start gap-2 pl-1">
                                {gaveta.itens.map(({ item, labelCompacto }) => (
                                  <VistoriaCard
                                    key={item.key}
                                    item={item}
                                    currentUserId={currentUserId}
                                    currentUsername={currentUsername}
                                    currentUserRole={currentUserRole}
                                    busyKey={busyKey}
                                    softShadow
                                    compactDefault
                                    compactLabel={labelCompacto}
                                    onGerarRelatorio={onGerarRelatorio}
            onBaixarFotosZip={onBaixarFotosZip}
                                    onVerDetalhes={onVerDetalhes}
                                    onAbrirNoGerador={onAbrirNoGerador}
                                    onEnviarNuvem={onEnviarNuvem}
                                    onPuxarParaLocal={onPuxarParaLocal}
                                    onCopiarParaLocal={onCopiarParaLocal}
                                    onAlterarAutor={onAlterarAutor}
                                    onFecharVistoria={onFecharVistoria}
                                    onRemover={onRemover}
                                    onIniciarEdicaoNome={onIniciarEdicaoNome}
                                    onCancelarEdicaoNome={onCancelarEdicaoNome}
                                    onSalvarNovoNome={onSalvarNovoNome}
                                  />
                                ))}
                              </div>
                            </div>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

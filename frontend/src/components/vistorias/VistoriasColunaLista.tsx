import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Calendar, FolderKanban } from "lucide-react";
import { UserRole } from "../../types/auth.types";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { VistoriaCard } from "./VistoriaCard";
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
        const concKey = `c:${grupoConc.concessao}`;
        const concAberto = !fechados[concKey];
        const concTheme = getConcessionTheme(grupoConc.concessao, "Fiscalização", true);

        return (
          <div key={grupoConc.concessao} className="py-2 first:pt-0 last:pb-0 space-y-1">
            {/* Nível 1: Concessão (solto, sem caixa ao redor, estilo sanfona do perfil) */}
            <motion.button
              type="button"
              whileTap={isPerf ? undefined : { scale: 0.99 }}
              onClick={() => toggleGrupo(concKey)}
              aria-expanded={concAberto}
              className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-100/70"
            >
              <span
                className="h-4 w-1 rounded-full shrink-0 transition-transform duration-200 group-hover:scale-y-110"
                style={{ backgroundColor: concTheme.primary }}
              />
              <span className="text-xs font-extrabold uppercase tracking-wider text-navy">
                {grupoConc.concessao}
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{
                  backgroundColor: `${concTheme.primary}15`,
                  color: concTheme.primary,
                }}
              >
                {grupoConc.total}
              </span>
              <div className="h-px flex-1 bg-slate-300" />
              <motion.span
                animate={{ rotate: concAberto ? 180 : 0 }}
                transition={isPerf ? { duration: 0 } : { duration: 0.22 }}
                className="inline-flex shrink-0 text-slate-500 group-hover:text-navy"
              >
                <ChevronDown className="h-4 w-4" />
              </motion.span>
            </motion.button>

            <AnimatePresence initial={false}>
              {concAberto && (
                <motion.div
                  initial={isPerf ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={isPerf ? undefined : { height: 0, opacity: 0 }}
                  transition={
                    isPerf
                      ? { duration: 0 }
                      : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="overflow-hidden"
                >
                  <div className="space-y-4 pt-1.5 pl-3">
                    {grupoConc.modalidades.map((grupoMod) => {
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
                          {/* Nível 2: Modalidade */}
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: modTheme.primary }}
                            />
                            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                              {grupoMod.modalidade}
                            </h3>
                            <span className="text-[10px] font-bold text-slate-400">
                              ({grupoMod.itens.length})
                            </span>
                          </div>

                          {/* Nível 3: Gavetas soltas */}
                          <div className="space-y-1.5">
                            {gavetas.map((gaveta) => {
                              const gavetaKey = `g:${grupoConc.concessao}:${gaveta.chave}`;
                              const gavetaAberta = !fechados[gavetaKey];

                              return (
                                <div key={gavetaKey} className="space-y-1">
                                  <motion.button
                                    type="button"
                                    whileTap={isPerf ? undefined : { scale: 0.99 }}
                                    onClick={() => toggleGrupo(gavetaKey)}
                                    aria-expanded={gavetaAberta}
                                    className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70"
                                  >
                                    {grupoMod.modalidade === "Fiscalização" ? (
                                      <Calendar
                                        className="h-3.5 w-3.5 shrink-0"
                                        style={{ color: modTheme.primary }}
                                      />
                                    ) : (
                                      <FolderKanban
                                        className="h-3.5 w-3.5 shrink-0"
                                        style={{ color: modTheme.primary }}
                                      />
                                    )}
                                    <span className="truncate text-xs font-bold text-navy">
                                      {gaveta.titulo}
                                    </span>
                                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                      {gaveta.itens.length}
                                    </span>
                                    <div className="h-px flex-1 bg-slate-300/90" />
                                    <motion.span
                                      animate={{ rotate: gavetaAberta ? 180 : 0 }}
                                      transition={
                                        isPerf ? { duration: 0 } : { duration: 0.2 }
                                      }
                                      className="inline-flex shrink-0 text-slate-500 group-hover:text-navy"
                                    >
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    </motion.span>
                                  </motion.button>

                                  <AnimatePresence initial={false}>
                                    {gavetaAberta && (
                                      <motion.div
                                        initial={
                                          isPerf ? false : { height: 0, opacity: 0 }
                                        }
                                        animate={{ height: "auto", opacity: 1 }}
                                        exit={
                                          isPerf
                                            ? undefined
                                            : { height: 0, opacity: 0 }
                                        }
                                        transition={
                                          isPerf
                                            ? { duration: 0 }
                                            : {
                                                duration: 0.2,
                                                ease: [0.22, 1, 0.36, 1],
                                              }
                                        }
                                        className="overflow-hidden"
                                      >
                                        <div className="ml-3.5 flex flex-wrap items-start gap-2 border-l border-slate-200/80 pl-3.5 pt-1 pb-2">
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
                                              onVerDetalhes={onVerDetalhes}
                                              onAbrirNoGerador={onAbrirNoGerador}
                                              onEnviarNuvem={onEnviarNuvem}
                                              onPuxarParaLocal={onPuxarParaLocal}
                                              onCopiarParaLocal={onCopiarParaLocal}
                                              onAlterarAutor={onAlterarAutor}
                                              onFecharVistoria={onFecharVistoria}
                                              onRemover={onRemover}
                                              onIniciarEdicaoNome={
                                                onIniciarEdicaoNome
                                              }
                                              onCancelarEdicaoNome={
                                                onCancelarEdicaoNome
                                              }
                                              onSalvarNovoNome={onSalvarNovoNome}
                                            />
                                          ))}
                                        </div>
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
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
};

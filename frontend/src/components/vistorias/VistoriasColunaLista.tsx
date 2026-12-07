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
            onRemover={onRemover}
            onIniciarEdicaoNome={onIniciarEdicaoNome}
            onCancelarEdicaoNome={onCancelarEdicaoNome}
            onSalvarNovoNome={onSalvarNovoNome}
          />
        ))}
      </>
    );
  }

  return (
    <div className="space-y-3">
      {grupos.map((grupoConc) => {
        const concKey = `c:${grupoConc.concessao}`;
        const concAberto = !fechados[concKey];
        const concTheme = getConcessionTheme(grupoConc.concessao, "Fiscalização", true);

        return (
          <div
            key={grupoConc.concessao}
            className="overflow-hidden rounded-2xl border border-border/80 bg-white/95 shadow-[0_10px_28px_-10px_rgba(7,29,54,0.14)]"
          >
            <motion.button
              type="button"
              whileTap={isPerf ? undefined : { scale: 0.99 }}
              onClick={() => toggleGrupo(concKey)}
              aria-expanded={concAberto}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/40"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: concTheme.primary }}
                />
                <span className="text-xs font-extrabold uppercase tracking-wider text-navy">
                  {grupoConc.concessao}
                </span>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-navy">
                  {grupoConc.total}
                </span>
              </div>
              <motion.span
                animate={{ rotate: concAberto ? 180 : 0 }}
                transition={isPerf ? { duration: 0 } : { duration: 0.2 }}
                className="inline-flex text-slate-500"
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
                      : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="overflow-hidden"
                >
                  <div className="space-y-4 border-t border-border/60 bg-slate-50/50 p-3.5">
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
                        <div key={grupoMod.modalidade} className="space-y-2.5">
                          {/* Tópico de Modalidade */}
                          <div className="flex items-center gap-2 px-1">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: modTheme.primary }}
                            />
                            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-navy">
                              {grupoMod.modalidade}
                            </h3>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 border border-border/70">
                              {grupoMod.itens.length}
                            </span>
                            <div className="h-px flex-1 bg-border/60" />
                          </div>

                          <div className="space-y-2">
                            {gavetas.map((gaveta) => {
                              const gavetaKey = `g:${grupoConc.concessao}:${gaveta.chave}`;
                              const gavetaAberta = !fechados[gavetaKey];

                              return (
                                <div
                                  key={gavetaKey}
                                  className="overflow-hidden rounded-xl border border-border/70 bg-white shadow-xs"
                                >
                                  <button
                                    type="button"
                                    onClick={() => toggleGrupo(gavetaKey)}
                                    aria-expanded={gavetaAberta}
                                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-secondary/35"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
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
                                      <span className="truncate text-[11px] font-bold text-navy">
                                        {gaveta.titulo}
                                      </span>
                                      <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-bold text-navy">
                                        {gaveta.itens.length}
                                      </span>
                                    </div>
                                    <ChevronDown
                                      className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200 ${
                                        gavetaAberta ? "rotate-180" : ""
                                      }`}
                                    />
                                  </button>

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
                                                duration: 0.18,
                                                ease: [0.22, 1, 0.36, 1],
                                              }
                                        }
                                        className="overflow-hidden"
                                      >
                                        <div className="flex flex-wrap items-start gap-2 border-t border-border/50 bg-slate-50/40 p-2.5">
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

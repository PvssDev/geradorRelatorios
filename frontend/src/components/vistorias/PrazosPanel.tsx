import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  CalendarClock,
  Check,
  Cloud,
  HardDrive,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { CategoriaRelatorio, TipoRelatorio } from "../../types/report.types";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { ThemedModalShell } from "../modals/ThemedModalShell";
import { VistoriaUnificadaItem } from "./vistoriaTypes";
import {
  PRAZO_SLOTS,
  PrazoItem,
  calcularUrgenciaPrazo,
  carregarPrazosLocal,
  filtrarVistoriasCompativeisParaPrazo,
  formatarDataCurtaBr,
  formatarTituloPrazo,
  salvarPrazosLocal,
} from "./prazoTypes";

interface PrazosPanelProps {
  vistoriasDisponiveis: VistoriaUnificadaItem[];
}

export const PrazosPanel: React.FC<PrazosPanelProps> = ({
  vistoriasDisponiveis,
}) => {
  const isPerf = isPerformanceModeActive();
  const [prazos, setPrazos] = useState<PrazoItem[]>(() => carregarPrazosLocal());

  // Modal de criação de prazo
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [novaData, setNovaData] = useState("");
  const [novaConcessao, setNovaConcessao] = useState<TipoRelatorio>("CRA");
  const [novaModalidade, setNovaModalidade] =
    useState<CategoriaRelatorio>("Fiscalização");

  // Modal de conclusão de prazo
  const [prazoParaConcluir, setPrazoParaConcluir] = useState<PrazoItem | null>(
    null
  );
  const [vistoriaSelecionadaKey, setVistoriaSelecionadaKey] = useState("");

  useEffect(() => {
    salvarPrazosLocal(prazos);
  }, [prazos]);

  const abrirNovoPrazo = (
    concessao: TipoRelatorio = "CRA",
    modalidade: CategoriaRelatorio = "Fiscalização"
  ) => {
    setNovoNome("");
    setNovaData("");
    setNovaConcessao(concessao);
    setNovaModalidade(modalidade);
    setModalNovoAberto(true);
  };

  const handleCriarPrazo = (e: React.FormEvent) => {
    e.preventDefault();
    const nomeTrim = novoNome.trim();
    if (!nomeTrim || !novaData) {
      toast.error("Informe o nome e a data final do prazo.");
      return;
    }

    const novo: PrazoItem = {
      id: `prazo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      nome: nomeTrim,
      dataFinal: novaData,
      concessao: novaConcessao,
      modalidade: novaModalidade,
      criadoEm: new Date().toISOString(),
    };

    setPrazos((prev) => [...prev, novo]);
    setModalNovoAberto(false);
    toast.success(`Prazo "${nomeTrim}" adicionado!`);
  };

  const handleRemoverPrazo = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setPrazos((prev) => prev.filter((p) => p.id !== id));
    toast.info("Prazo removido.");
  };

  const vistoriasCompativeis = useMemo(() => {
    if (!prazoParaConcluir) return [];
    return filtrarVistoriasCompativeisParaPrazo(
      prazoParaConcluir,
      vistoriasDisponiveis
    );
  }, [prazoParaConcluir, vistoriasDisponiveis]);

  const handleConfirmarConclusao = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prazoParaConcluir || !vistoriaSelecionadaKey) return;
    const vistoria = vistoriasCompativeis.find(
      (v) => v.key === vistoriaSelecionadaKey
    );
    setPrazos((prev) => prev.filter((p) => p.id !== prazoParaConcluir.id));
    toast.success(
      `Prazo "${prazoParaConcluir.nome}" concluído com a vistoria ${
        vistoria?.idFiscalizacao || ""
      }!`
    );
    setPrazoParaConcluir(null);
    setVistoriaSelecionadaKey("");
  };

  return (
    <>
      <section
        aria-label="Prazos"
        className={`space-y-4 rounded-3xl p-4 sm:p-5 shadow-[0_10px_28px_-10px_rgba(7,29,54,0.12)] ${GENERATOR_CARD_CLS}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-navy/5 text-navy border border-border/80">
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-navy">Prazos</h2>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-navy">
                  {prazos.length}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Clique em um prazo para concluir vinculando a vistoria correspondente
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            whileHover={isPerf ? undefined : { y: -1 }}
            whileTap={isPerf ? undefined : { scale: 0.96 }}
            onClick={() => abrirNovoPrazo()}
            className="btn-tactile-navy !py-2 !px-3.5 !text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Novo Prazo</span>
          </motion.button>
        </div>

        {/* 6 Colunas enfileiradas lado a lado separadas por linhas */}
        <div className="grid grid-cols-1 divide-y divide-border/70 border-t border-border/60 pt-3 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3 xl:grid-cols-6 xl:divide-x">
          {PRAZO_SLOTS.map((slot) => {
            const slotTheme = getConcessionTheme(
              slot.concessao,
              slot.modalidade,
              true
            );
            const itensSlot = prazos
              .filter(
                (p) =>
                  p.concessao === slot.concessao &&
                  p.modalidade === slot.modalidade
              )
              .sort((a, b) => a.dataFinal.localeCompare(b.dataFinal));

            return (
              <div
                key={`${slot.concessao}_${slot.modalidade}`}
                className="flex flex-col py-2 sm:px-3 first:sm:pl-0 last:sm:pr-0"
              >
                <div className="mb-2.5 flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: slotTheme.primary }}
                    />
                    <span className="truncate text-[11px] font-extrabold uppercase tracking-wide text-navy">
                      {slot.labelCurto}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      abrirNovoPrazo(slot.concessao, slot.modalidade)
                    }
                    title={`Adicionar prazo em ${slot.concessao} ${slot.modalidade}`}
                    aria-label={`Adicionar prazo em ${slot.concessao} ${slot.modalidade}`}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-secondary hover:text-navy"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex-1 space-y-2">
                  {itensSlot.length === 0 ? (
                    <div className="py-3 text-[11px] text-muted-foreground/70">
                      Nenhum prazo
                    </div>
                  ) : (
                    itensSlot.map((prazo) => {
                      const urgencia = calcularUrgenciaPrazo(prazo.dataFinal);
                      return (
                        <motion.div
                          key={prazo.id}
                          role="button"
                          tabIndex={0}
                          whileHover={isPerf ? undefined : { y: -1 }}
                          whileTap={isPerf ? undefined : { scale: 0.98 }}
                          onClick={() => {
                            setPrazoParaConcluir(prazo);
                            setVistoriaSelecionadaKey("");
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setPrazoParaConcluir(prazo);
                              setVistoriaSelecionadaKey("");
                            }
                          }}
                          className={`group relative cursor-pointer rounded-xl border border-l-[3px] px-2.5 py-2 transition-all shadow-2xs ${urgencia.cardCls}`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div
                                className="truncate font-mono text-[11px] font-bold text-navy"
                                title={formatarTituloPrazo(prazo)}
                              >
                                {formatarTituloPrazo(prazo)}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${urgencia.badgeCls}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${urgencia.dotCls}`} />
                                  {urgencia.label}
                                </span>
                                <span className="text-[10px] font-medium text-slate-500">
                                  {formatarDataCurtaBr(prazo.dataFinal)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => handleRemoverPrazo(e, prazo.id)}
                              title="Remover prazo"
                              aria-label={`Remover prazo ${prazo.nome}`}
                              className="opacity-0 group-hover:opacity-100 grid h-5 w-5 shrink-0 place-items-center rounded-md text-slate-400 transition hover:bg-white hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </motion.div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Modal: Novo Prazo */}
      {modalNovoAberto && (
        <ThemedModalShell
          icon={<CalendarClock className="h-4 w-4 text-white" />}
          title="Novo Prazo"
          subtitle="Defina o nome, tipo regulatório e data final"
          maxWidthClass="max-w-md"
          onClose={() => setModalNovoAberto(false)}
        >
          <form onSubmit={handleCriarPrazo} className="space-y-4 p-5">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Nome do Prazo
              </label>
              <input
                type="text"
                required
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Ex.: Vistoria Mensal Trecho Norte"
                className="w-full rounded-xl border border-input bg-[#f8fafc] px-3.5 py-2.5 text-sm outline-none focus:border-accent focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Concessão
                </label>
                <select
                  value={novaConcessao}
                  onChange={(e) =>
                    setNovaConcessao(e.target.value as TipoRelatorio)
                  }
                  className="w-full rounded-xl border border-input bg-[#f8fafc] px-3 py-2.5 text-sm outline-none focus:border-accent focus:bg-white"
                >
                  <option value="CRA">CRA</option>
                  <option value="CRC">CRC</option>
                  <option value="SOCICAM">SOCICAM</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Modalidade
                </label>
                <select
                  value={novaModalidade}
                  onChange={(e) =>
                    setNovaModalidade(e.target.value as CategoriaRelatorio)
                  }
                  className="w-full rounded-xl border border-input bg-[#f8fafc] px-3 py-2.5 text-sm outline-none focus:border-accent focus:bg-white"
                >
                  <option value="Fiscalização">Fiscalização</option>
                  <option value="Monitoramento">Monitoramento</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Data Final
              </label>
              <input
                type="date"
                required
                value={novaData}
                onChange={(e) => setNovaData(e.target.value)}
                className="w-full rounded-xl border border-input bg-[#f8fafc] px-3.5 py-2.5 text-sm outline-none focus:border-accent focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalNovoAberto(false)}
                className="btn-ghost-navy"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-tactile-primary">
                Salvar Prazo
              </button>
            </div>
          </form>
        </ThemedModalShell>
      )}

      {/* Modal: Concluir Prazo selecionando Vistoria correspondente */}
      {prazoParaConcluir && (
        <ThemedModalShell
          icon={<Check className="h-4 w-4 text-white" />}
          title="Concluir Prazo"
          subtitle={`${prazoParaConcluir.nome} · ${prazoParaConcluir.concessao} ${prazoParaConcluir.modalidade}`}
          maxWidthClass="max-w-md"
          onClose={() => setPrazoParaConcluir(null)}
        >
          <form onSubmit={handleConfirmarConclusao} className="space-y-4 p-5">
            <p className="text-xs text-muted-foreground">
              Selecione a vistoria de{" "}
              <strong className="text-navy">
                {prazoParaConcluir.concessao} · {prazoParaConcluir.modalidade}
              </strong>{" "}
              que atende a este prazo:
            </p>

            {vistoriasCompativeis.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-[#f8fafc] p-5 text-center text-xs text-muted-foreground">
                Nenhuma vistoria de{" "}
                <strong>
                  {prazoParaConcluir.concessao} · {prazoParaConcluir.modalidade}
                </strong>{" "}
                encontrada (local ou nuvem).
              </div>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {vistoriasCompativeis.map((v) => {
                  const ativo = vistoriaSelecionadaKey === v.key;
                  return (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => setVistoriaSelecionadaKey(v.key)}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition ${
                        ativo
                          ? "border-navy bg-secondary/70"
                          : "border-border bg-white hover:border-accent"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-navy">
                          {v.origemTipo === "local" ? (
                            <HardDrive className="h-3.5 w-3.5 text-ok shrink-0" />
                          ) : (
                            <Cloud className="h-3.5 w-3.5 text-accent shrink-0" />
                          )}
                          <span className="truncate">{v.idFiscalizacao}</span>
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {v.localOuTrecho || "Sem local informado"} ·{" "}
                          {v.dataVistoria || "Sem data"}
                        </div>
                      </div>
                      {ativo && <Check className="h-4 w-4 shrink-0 text-navy" />}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPrazoParaConcluir(null)}
                className="btn-ghost-navy"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!vistoriaSelecionadaKey}
                className="btn-tactile-primary"
              >
                Concluir Prazo
              </button>
            </div>
          </form>
        </ThemedModalShell>
      )}
    </>
  );
};

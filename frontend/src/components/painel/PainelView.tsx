import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DateRangePicker } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  LayoutDashboard,
  Menu,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useClickOutside } from "../../hooks/useClickOutside";
import {
  VistoriaNuvemItem,
  listarVistoriasFechadasApi,
  listarVistoriasNuvemApi,
} from "../../services/vistoriasCloudApi";
import { useAuthStore } from "../../store/useAuthStore";
import { useReportStore } from "../../store/useReportStore";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { PrazoItem, carregarTodosPrazosLocal } from "../vistorias/prazoTypes";
import {
  AneisResumoCard,
  ConcessoesResumoCard,
  DesempenhoUsuariosCard,
  PrazosDeadlinesCard,
  TimelineAreaCard,
} from "./PainelCharts";
import { PainelComentarios } from "./PainelComentarios";
import {
  PAINEL_FILTROS_INICIAIS,
  PainelConcessaoFiltro,
  PainelFiltrosState,
  PainelModalidadeFiltro,
  PainelPeriodoFiltro,
  computarMetricasPainel,
  formatarLabelPeriodo,
} from "./painelMetrics";

interface PainelViewProps {
  onToggleMobileMenu: () => void;
}

type OpenFilterKey = "concessao" | "modalidade" | "periodo" | null;

const CONCESSOES_FILTRO: readonly PainelConcessaoFiltro[] = [
  "Todas",
  "CRA",
  "CRC",
  "SOCICAM",
];

const MODALIDADES_FILTRO: readonly PainelModalidadeFiltro[] = [
  "Todas",
  "Fiscalização",
  "Monitoramento",
];

const PERIODOS_FILTRO: ReadonlyArray<{
  key: PainelPeriodoFiltro;
  label: string;
}> = [
  { key: "mensal", label: "Mensal" },
  { key: "semestral", label: "Semestral" },
  { key: "anual", label: "Anual" },
  { key: "sem_data", label: "Sem data" },
  { key: "personalizado", label: "Personalizado" },
];

export const PainelView: React.FC<PainelViewProps> = ({
  onToggleMobileMenu,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const podeVerUsuarios =
    perfil?.role === "adm" || perfil?.role === "coordenador";
  const { tipoRelatorio, categoriaRelatorio } = useReportStore();
  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);
  const isPerf = isPerformanceModeActive();

  const [filtros, setFiltros] = useState<PainelFiltrosState>(
    PAINEL_FILTROS_INICIAIS
  );
  const [openFilter, setOpenFilter] = useState<OpenFilterKey>(null);
  const filterGroupRef = useRef<HTMLDivElement>(null);
  useClickOutside(
    filterGroupRef,
    () => setOpenFilter(null),
    openFilter !== null
  );

  const [fechadas, setFechadas] = useState<VistoriaNuvemItem[]>([]);
  const [abertas, setAbertas] = useState<VistoriaNuvemItem[]>([]);
  const [prazos, setPrazos] = useState<PrazoItem[]>(() =>
    carregarTodosPrazosLocal()
  );
  const [loading, setLoading] = useState(true);

  const carregarDados = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    try {
      const [fechadasRes, abertasRes] = await Promise.all([
        listarVistoriasFechadasApi(),
        listarVistoriasNuvemApi(),
      ]);
      setFechadas(fechadasRes);
      setAbertas(abertasRes);
      setPrazos(carregarTodosPrazosLocal());
    } catch (err) {
      if (!silencioso) {
        toast.error(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os dados do painel."
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregarDados();
  }, [carregarDados]);

  const metricas = useMemo(
    () =>
      computarMetricasPainel({
        fechadas,
        abertas,
        prazos,
        filtros,
      }),
    [fechadas, abertas, prazos, filtros]
  );

  type PickerRangeValue = React.ComponentProps<typeof DateRangePicker>["value"];
  const dateRangeValue = useMemo<PickerRangeValue>(() => {
    try {
      if (!filtros.dataInicio || !filtros.dataFim) return null;
      return {
        start: parseDate(filtros.dataInicio),
        end: parseDate(filtros.dataFim),
      } as unknown as PickerRangeValue;
    } catch {
      return null;
    }
  }, [filtros.dataInicio, filtros.dataFim]);

  const handleDateRangeChange = (range: PickerRangeValue) => {
    if (!range?.start || !range?.end) return;
    setFiltros((prev) => ({
      ...prev,
      periodo: "personalizado",
      dataInicio: range.start.toString(),
      dataFim: range.end.toString(),
    }));
  };

  const periodoAtualLabel =
    PERIODOS_FILTRO.find((p) => p.key === filtros.periodo)?.label || "Mensal";

  const kpiCards = [
    {
      key: "fechadas",
      valor: metricas.fechadasCount,
      titulo: "Vistorias Fechadas",
      colorCls: "text-indigo-600",
    },
    {
      key: "nc-novas",
      valor: metricas.achados.ncSurgiram,
      titulo: "NCs Novas",
      colorCls: "text-amber-500",
    },
    {
      key: "nc-sanadas",
      valor: metricas.achados.ncSanadas,
      titulo: "NCs Sanadas",
      colorCls: "text-emerald-600",
    },
    {
      key: "nc-pendentes",
      valor: metricas.achados.ncNaoSanadas,
      titulo: "NCs Pendentes",
      colorCls: "text-rose-500",
    },
  ];

  return (
    <div className="min-h-screen w-full pb-14">
      <header className="sticky top-0 z-20 border-b border-border/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-white text-navy lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-navy text-white shadow-sm">
              <LayoutDashboard className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-navy">
                Painel
              </h1>
              <p className="text-xs text-muted-foreground">
                {formatarLabelPeriodo(filtros)}
              </p>
            </div>
          </div>

          {/* 3 Dropdowns compactos: Concessão, Modalidade e Período */}
          <div
            ref={filterGroupRef}
            className="flex flex-wrap items-center gap-2"
          >
            {/* 1. Concessão */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenFilter((prev) =>
                    prev === "concessao" ? null : "concessao"
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-bold text-navy shadow-2xs transition hover:border-slate-300"
              >
                <span className="text-muted-foreground font-semibold">
                  Concessão:
                </span>
                <span>{filtros.concessao}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    openFilter === "concessao" ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {openFilter === "concessao" && (
                  <motion.div
                    initial={isPerf ? false : { opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={isPerf ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 z-30 mt-1.5 w-44 rounded-2xl border border-border bg-white p-1.5 shadow-lg"
                  >
                    {CONCESSOES_FILTRO.map((c) => {
                      const ativo = filtros.concessao === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setFiltros((prev) => ({ ...prev, concessao: c }));
                            setOpenFilter(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                            ativo
                              ? "bg-navy/5 font-bold text-navy"
                              : "text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <span>{c}</span>
                          {ativo && <Check className="h-3.5 w-3.5 text-navy" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 2. Modalidade */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenFilter((prev) =>
                    prev === "modalidade" ? null : "modalidade"
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-bold text-navy shadow-2xs transition hover:border-slate-300"
              >
                <span className="text-muted-foreground font-semibold">
                  Modalidade:
                </span>
                <span>{filtros.modalidade}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    openFilter === "modalidade" ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {openFilter === "modalidade" && (
                  <motion.div
                    initial={isPerf ? false : { opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={isPerf ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 z-30 mt-1.5 w-48 rounded-2xl border border-border bg-white p-1.5 shadow-lg"
                  >
                    {MODALIDADES_FILTRO.map((m) => {
                      const ativo = filtros.modalidade === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setFiltros((prev) => ({ ...prev, modalidade: m }));
                            setOpenFilter(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                            ativo
                              ? "bg-navy/5 font-bold text-navy"
                              : "text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <span>{m}</span>
                          {ativo && <Check className="h-3.5 w-3.5 text-navy" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 3. Período */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenFilter((prev) => (prev === "periodo" ? null : "periodo"))
                }
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-bold text-navy shadow-2xs transition hover:border-slate-300"
              >
                <span className="text-muted-foreground font-semibold">
                  Período:
                </span>
                <span>{periodoAtualLabel}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    openFilter === "periodo" ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {openFilter === "periodo" && (
                  <motion.div
                    initial={isPerf ? false : { opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={isPerf ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 z-30 mt-1.5 w-48 rounded-2xl border border-border bg-white p-1.5 shadow-lg"
                  >
                    {PERIODOS_FILTRO.map((p) => {
                      const ativo = filtros.periodo === p.key;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => {
                            setFiltros((prev) => ({ ...prev, periodo: p.key }));
                            setOpenFilter(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                            ativo
                              ? "bg-navy/5 font-bold text-navy"
                              : "text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <span>{p.label}</span>
                          {ativo && <Check className="h-3.5 w-3.5 text-navy" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {filtros.periodo === "personalizado" && (
              <div className="w-64">
                <DateRangePicker
                  aria-label="Período Personalizado do Painel"
                  value={dateRangeValue}
                  onChange={handleDateRangeChange}
                  variant="bordered"
                  visibleMonths={1}
                  className="w-full arpe-date-range-picker"
                  popoverProps={{
                    className: "arpe-date-range-popover",
                    style: {
                      ["--concession-primary" as string]: theme.primary,
                      ["--concession-soft" as string]: theme.lightBg,
                      ["--concession-border" as string]: theme.lightBorder,
                      ["--concession-glow" as string]: `${theme.primary}35`,
                    },
                  }}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void carregarDados()}
              disabled={loading}
              title="Atualizar dados"
              aria-label="Atualizar dados"
              className="grid h-9 w-9 place-items-center rounded-xl border border-border bg-white text-navy transition hover:border-slate-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {/* Linha 1: 4 Cards limpos e simétricos */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpiCards.map((card, idx) => (
            <motion.div
              key={card.key}
              initial={isPerf ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={isPerf ? undefined : { y: -2 }}
              transition={
                isPerf
                  ? { duration: 0 }
                  : { duration: 0.24, delay: idx * 0.04 }
              }
              className={`flex flex-col items-center justify-center rounded-3xl px-4 py-6 text-center ${GENERATOR_CARD_CLS}`}
            >
              <span className="text-xs font-semibold text-slate-400">
                {card.titulo}
              </span>
              <span className={`mt-2 text-4xl font-extrabold leading-none ${card.colorCls}`}>
                {card.valor}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Linha 2: Gráfico de Área Suave (esquerda) + Prazos com Data Final (direita) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr] lg:items-stretch">
          <motion.div
            initial={isPerf ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={isPerf ? { duration: 0 } : { duration: 0.28, delay: 0.06 }}
          >
            <TimelineAreaCard timeline={metricas.timeline} />
          </motion.div>

          <motion.div
            initial={isPerf ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={isPerf ? { duration: 0 } : { duration: 0.28, delay: 0.1 }}
          >
            <PrazosDeadlinesCard
              proximosPrazos={metricas.proximosPrazos}
              prazosResumo={metricas.prazos}
            />
          </motion.div>
        </div>

        {/* Linha 3: Anéis + Concessões (+ Desempenho por Usuário apenas para Coordenador/ADM) */}
        <div
          className={`grid grid-cols-1 gap-6 lg:items-stretch ${
            podeVerUsuarios ? "lg:grid-cols-3" : "lg:grid-cols-2"
          }`}
        >
          <motion.div
            initial={isPerf ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={isPerf ? { duration: 0 } : { duration: 0.28, delay: 0.12 }}
          >
            <AneisResumoCard achados={metricas.achados} prazos={metricas.prazos} />
          </motion.div>

          <motion.div
            initial={isPerf ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={isPerf ? { duration: 0 } : { duration: 0.28, delay: 0.16 }}
          >
            <ConcessoesResumoCard porConcessao={metricas.porConcessao} />
          </motion.div>

          {podeVerUsuarios && (
            <motion.div
              initial={isPerf ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={isPerf ? { duration: 0 } : { duration: 0.28, delay: 0.2 }}
            >
              <DesempenhoUsuariosCard porAutor={metricas.porAutor} />
            </motion.div>
          )}
        </div>

        {/* Comentários no Final */}
        <motion.div
          initial={isPerf ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            isPerf
              ? { duration: 0 }
              : { duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }
          }
        >
          <PainelComentarios
            filtrosAtuais={filtros}
            currentUsuario={perfil?.usuario || "usuario"}
            currentNome={perfil?.nome_completo || perfil?.usuario || "Usuário"}
            isAdm={perfil?.role === "adm"}
          />
        </motion.div>
      </div>
    </div>
  );
};

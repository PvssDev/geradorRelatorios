import React, { useEffect, useState, useMemo, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DateRangePicker, type RangeValue } from "@heroui/react";
import { parseDate, type DateValue } from "@internationalized/date";
import {
  Building2,
  Settings,
  UserCheck,
  ChevronDown,
  Users,
} from "lucide-react";
import { Card } from "./Card";
import { useAuthStore } from "../store/useAuthStore";
import { useReportStore } from "../store/useReportStore";
import { obterHandleSalvoIndexedDB } from "../services/localDirectoryStorage";
import { listarVistoriasLocaisUsuario } from "../services/vistoriasLocalStorage";
import { FiscalizacaoItem } from "../types/report.types";
import { getConcessionTheme, isPerformanceModeActive } from "../utils/concessionTheme";
import {
  useAnchoredDropdown,
  AnchoredPortalMenu,
  DropdownOptionItem,
} from "./common/AnchoredDropdown";
import {
  getTodayIso,
  isoToBr,
  brToIso,
  formatarPeriodoVistoria,
  desmembrarPeriodoEmDatas,
} from "../utils/fiscalizacaoDateUtils";

interface FiscalizacaoFormProps {
  onOpenResponsaveisModal: () => void;
  onOpenCoordenadoresModal: () => void;
  onOpenContratosModal: (onSelectContrato?: (c: string) => void) => void;
}

const inputCls =
  "w-full h-[42px] rounded-xl border border-[#d0e1f3] bg-[#f0f6fc] px-3.5 py-2 text-sm text-[#0f172a] font-medium outline-none transition-all duration-200 hover:border-primary/50 hover:bg-[#eaf3fc] hover:shadow-xs focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20";

function Field({
  label,
  rightElement,
  children,
}: {
  label: string;
  rightElement?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-5 items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#1e3a5a] truncate">
          {label}
        </span>
        {rightElement}
      </div>
      {children}
    </div>
  );
}

export const FiscalizacaoForm: React.FC<FiscalizacaoFormProps> = ({
  onOpenResponsaveisModal,
  onOpenCoordenadoresModal,
  onOpenContratosModal,
}) => {
  const {
    tipoRelatorio,
    categoriaRelatorio,
    responsaveis,
    coordenadores,
    contratos,
    contratosPadrao,
    locaisSocicam,
    getActiveWorkspace,
    upsertActiveFiscalizacao,
    pastaLocalConectada,
  } = useReportStore();
  const usuarioAtivo = useAuthStore((s) => s.perfil?.usuario);

  const [localExistingItems, setLocalExistingItems] = useState<
    Array<{ pastaId: string; idFiscalizacao: string }>
  >([]);

  const ws = getActiveWorkspace();
  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);
  const isMonitoring = categoriaRelatorio === "Monitoramento";
  const activeIdx = Math.max(
    0,
    Math.min(ws.activeFiscalizacaoIndex, Math.max(0, ws.fiscalizacoes.length - 1))
  );
  const activeFisc = ws.fiscalizacoes[activeIdx];

  const defaultLocal =
    tipoRelatorio === "CRA"
      ? "Rota do Atlântico"
      : tipoRelatorio === "CRC"
      ? "Sistema Viário do Paiva"
      : locaisSocicam[5] || "TIP Recife";

  const allRespNames = responsaveis.map((r) => r.nome);

  const [idFisc, setIdFisc] = useState(activeFisc?.["ID da Fiscalização"] || "");
  const [dataIso, setDataIso] = useState(
    activeFisc?.Data && !activeFisc.Data.startsWith("=") ? brToIso(activeFisc.Data) : ""
  );
  const [dataFimIso, setDataFimIso] = useState(() => {
    if (!activeFisc?.Data || activeFisc.Data.startsWith("=")) return "";
    return desmembrarPeriodoEmDatas(activeFisc?.Período || "", brToIso(activeFisc.Data)).fimIso;
  });
  const [periodo, setPeriodo] = useState(
    activeFisc?.Período && !activeFisc.Período.startsWith("=") ? activeFisc.Período : ""
  );
  const [hora, setHora] = useState(activeFisc?.Hora || "");
  const [mun, setMun] = useState(activeFisc?.Cidade || "");
  const [local, setLocal] = useState(activeFisc?.Local || defaultLocal);
  const [contrato, setContrato] = useState(
    activeFisc?.Contrato || contratosPadrao[tipoRelatorio] || "CT. nº 043/2011"
  );
  const [equipe, setEquipe] = useState<string[]>(
    activeFisc?.["Pessoal Responsável"]
      ? activeFisc["Pessoal Responsável"].startsWith("=")
        ? []
        : activeFisc["Pessoal Responsável"]
            .split(/[,;]/)
            .map((s) => s.trim())
            .filter(Boolean)
      : []
  );
  const [coord, setCoord] = useState(
    activeFisc?.Coordenador || coordenadores[0]?.nome || ""
  );
  const equipeDropdown = useAnchoredDropdown();
  const coordDropdown = useAnchoredDropdown();
  const contratoDropdown = useAnchoredDropdown();
  const localDropdown = useAnchoredDropdown();

  const activeCoord =
    coordenadores.find((c) => c.nome === coord) ||
    coordenadores[0] ||
    null;

  useEffect(() => {
    let cancelled = false;
    const carregarIdsLocais = async () => {
      if (!usuarioAtivo) {
        if (!cancelled) setLocalExistingItems([]);
        return;
      }
      try {
        const handle = await obterHandleSalvoIndexedDB(usuarioAtivo);
        if (!handle) {
          if (!cancelled) setLocalExistingItems([]);
          return;
        }
        const lista = await listarVistoriasLocaisUsuario(handle, usuarioAtivo);
        if (!cancelled) {
          setLocalExistingItems(
            lista
              .filter(
                (i) =>
                  i.concessao === tipoRelatorio &&
                  i.modalidade === categoriaRelatorio
              )
              .map((i) => ({
                pastaId: i.pastaId,
                idFiscalizacao: i.idFiscalizacao,
              }))
          );
        }
      } catch {
        if (!cancelled) setLocalExistingItems([]);
      }
    };
    void carregarIdsLocais();
    return () => {
      cancelled = true;
    };
  }, [
    usuarioAtivo,
    tipoRelatorio,
    categoriaRelatorio,
    pastaLocalConectada,
    ws.editingLocalPastaId,
  ]);

  const isIdDuplicado = (rawId: string): boolean => {
    const norm = rawId.trim().toLowerCase();
    if (!norm) return false;
    const inLocal = localExistingItems.some(
      (e) =>
        e.idFiscalizacao.trim().toLowerCase() === norm &&
        e.pastaId !== ws.editingLocalPastaId
    );
    const inOtherActive = ws.fiscalizacoes.some(
      (f, i) =>
        i !== activeIdx &&
        (f["ID da Fiscalização"] || "").trim().toLowerCase() === norm
    );
    return inLocal || inOtherActive;
  };

  const idDuplicadoLocal = useMemo(
    () => isIdDuplicado(idFisc),
    [idFisc, localExistingItems, ws.editingLocalPastaId, ws.fiscalizacoes, activeIdx]
  );

  // Sincroniza quando alterna modalidade, índice ativo ou quando "Auto preenchimento" hidrata o workspace
  useEffect(() => {
    const idx = Math.max(
      0,
      Math.min(
        ws.activeFiscalizacaoIndex,
        Math.max(0, ws.fiscalizacoes.length - 1)
      )
    );
    const f = ws.fiscalizacoes[idx];
    if (f) {
      const fDataIso = f.Data && !f.Data.startsWith("=") ? brToIso(f.Data) : "";
      const { inicioIso, fimIso } = fDataIso
        ? desmembrarPeriodoEmDatas(f.Período || "", fDataIso)
        : { inicioIso: "", fimIso: "" };
      setIdFisc(f["ID da Fiscalização"] || "");
      setDataIso(inicioIso);
      setDataFimIso(fimIso);
      setPeriodo(
        f.Período && !f.Período.startsWith("=")
          ? f.Período
          : inicioIso && fimIso
          ? formatarPeriodoVistoria(inicioIso, fimIso)
          : ""
      );
      setHora(f.Hora && !f.Hora.startsWith("=") ? f.Hora : "");
      setMun(f.Cidade && !f.Cidade.startsWith("=") ? f.Cidade : "");
      setLocal(f.Local && !f.Local.startsWith("=") ? f.Local : defaultLocal);
      setContrato(
        f.Contrato || contratosPadrao[tipoRelatorio] || "CT. nº 043/2011"
      );
      setEquipe(
        f["Pessoal Responsável"]
          ? f["Pessoal Responsável"].startsWith("=")
            ? []
            : f["Pessoal Responsável"]
                .split(/[,;]/)
                .map((s) => s.trim())
                .filter(Boolean)
          : []
      );
      setCoord(f.Coordenador || coordenadores[0]?.nome || "");
    } else {
      setIdFisc("");
      setDataIso("");
      setDataFimIso("");
      setPeriodo("");
      setHora("");
      setMun("");
      setLocal(defaultLocal);
      setContrato(contratosPadrao[tipoRelatorio] || "CT. nº 043/2011");
      setEquipe([]);
      setCoord(coordenadores[0]?.nome || "");
    }
  }, [
    tipoRelatorio,
    categoriaRelatorio,
    ws.fiscalizacoes,
    ws.activeFiscalizacaoIndex,
    contratosPadrao,
    defaultLocal,
    coordenadores,
    responsaveis,
  ]);

  const buildItem = (
    overrides: Partial<{
      id: string;
      data: string;
      periodo: string;
      hora: string;
      mun: string;
      local: string;
      contrato: string;
      equipe: string[];
      coord: string;
    }> = {}
  ): FiscalizacaoItem => {
    const nextId = overrides.id !== undefined ? overrides.id : idFisc;
    const nextData = overrides.data !== undefined ? overrides.data : dataIso;
    const dataBr = isoToBr(nextData);
    const nextPeriodo =
      overrides.periodo !== undefined
        ? overrides.periodo
        : periodo.trim() || dataBr;
    const nextHora =
      tipoRelatorio === "CRA"
        ? overrides.hora !== undefined
          ? overrides.hora
          : hora
        : "";
    const nextLocal =
      overrides.local !== undefined
        ? overrides.local
        : tipoRelatorio === "CRA" || tipoRelatorio === "CRC"
        ? defaultLocal
        : local.trim() || defaultLocal;
    const nextMun =
      tipoRelatorio === "SOCICAM"
        ? nextLocal
        : overrides.mun !== undefined
        ? overrides.mun
        : mun;
    const nextContrato =
      overrides.contrato !== undefined ? overrides.contrato : contrato;
    const nextEquipe =
      overrides.equipe !== undefined ? overrides.equipe : equipe;
    const nextCoord = overrides.coord !== undefined ? overrides.coord : coord;

    return {
      "ID da Fiscalização": nextId,
      Data: dataBr,
      Hora: nextHora,
      Cidade: nextMun,
      Local: nextLocal,
      "Pessoal Responsável": nextEquipe.join(", "),
      Coordenador: nextCoord || coordenadores[0]?.nome || "",
      Contrato: nextContrato,
      Período: nextPeriodo,
      "Relatório Gerado": false,
    };
  };

  const syncToStore = (
    overrides: Partial<{
      id: string;
      data: string;
      periodo: string;
      hora: string;
      mun: string;
      local: string;
      contrato: string;
      equipe: string[];
      coord: string;
    }>
  ) => {
    upsertActiveFiscalizacao(buildItem(overrides));
  };

  const dateRangeValue = useMemo(() => {
    if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
    try {
      const start = parseDate(dataIso);
      const end =
        dataFimIso && /^\d{4}-\d{2}-\d{2}$/.test(dataFimIso)
          ? parseDate(dataFimIso)
          : start;
      return { start, end };
    } catch {
      return null;
    }
  }, [dataIso, dataFimIso]);

  const handleDateRangeChange = (range: RangeValue<DateValue> | null) => {
    if (!range || !range.start || !range.end) return;
    const startIso = range.start.toString();
    const endIso = range.end.toString();
    setDataIso(startIso);
    setDataFimIso(endIso);
    const nextPer = formatarPeriodoVistoria(startIso, endIso);
    setPeriodo(nextPer);
    syncToStore({
      data: startIso,
      periodo: nextPer,
    });
  };

  // Garante que o contrato atual apareça no select mesmo que customizado
  const contratosDisponiveis = Array.from(
    new Set([
      ...(contratosPadrao[tipoRelatorio] ? [contratosPadrao[tipoRelatorio]] : []),
      ...contratos,
      ...(contrato ? [contrato] : []),
    ])
  );

  const renderAnimatedSelectField = ({
    labelText,
    dropdown,
    value,
    placeholder,
    options,
    onSelect,
    rightElement,
  }: {
    labelText: string;
    dropdown: ReturnType<typeof useAnchoredDropdown>;
    value: string;
    placeholder: string;
    options: string[];
    onSelect: (val: string) => void;
    rightElement?: ReactNode;
  }) => {
    const isPerf = isPerformanceModeActive();
    const availableOptions = Array.from(
      new Set([...options, ...(value && !options.includes(value) ? [value] : [])])
    );
    return (
      <Field label={labelText} rightElement={rightElement}>
        <div ref={dropdown.cardRef} className="relative">
          <button
            type="button"
            onClick={dropdown.toggle}
            aria-label={labelText}
            aria-expanded={dropdown.open}
            className={`${inputCls} flex items-center justify-between gap-2 text-left cursor-pointer`}
          >
            <div className="min-w-0 flex-1 overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={value || `empty-${labelText}`}
                  initial={isPerf ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={isPerf ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{
                    duration: isPerf ? 0 : 0.16,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="block truncate"
                >
                  {value || placeholder}
                </motion.span>
              </AnimatePresence>
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[#45556c] transition-transform duration-200 ${
                dropdown.open ? "rotate-180" : ""
              }`}
            />
          </button>

          {availableOptions.length > 0 && (
            <AnchoredPortalMenu dropdown={dropdown}>
              {availableOptions.map((opt) => (
                <DropdownOptionItem
                  key={opt}
                  title={opt}
                  selected={value === opt}
                  accentColor={theme.primary}
                  onClick={() => {
                    onSelect(opt);
                    dropdown.setOpen(false);
                  }}
                />
              ))}
            </AnchoredPortalMenu>
          )}
        </div>
      </Field>
    );
  };

  const renderContratoField = (labelText: string) =>
    renderAnimatedSelectField({
      labelText,
      dropdown: contratoDropdown,
      value: contrato,
      placeholder: "Selecione o contrato...",
      options: contratosDisponiveis,
      onSelect: (c) => {
        setContrato(c);
        syncToStore({ contrato: c });
      },
      rightElement: (
        <button
          type="button"
          onClick={() =>
            onOpenContratosModal((c) => {
              setContrato(c);
              syncToStore({ contrato: c });
            })
          }
          className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-accent transition shrink-0"
          title="Gerenciar contratos"
        >
          <Settings className="h-3 w-3" /> Gerenciar
        </button>
      ),
    });

  return (
    <Card
      n={1}
      className="h-full"
      icon={<Building2 className="h-5 w-5" />}
      title={
        isMonitoring
          ? "Informações do Monitoramento"
          : "Informações da Fiscalização"
      }
    >
      <div className="grid gap-8">
        {/* Linha 1: ID + Período da Vistoria (HeroUI DateRangePicker) */}
        <div className="grid gap-6 sm:grid-cols-3">
          <Field
            label={isMonitoring ? "ID do Monitoramento" : "ID da Fiscalização"}
          >
            <input
              className={`${inputCls} ${
                idDuplicadoLocal
                  ? "!border-red-500 !bg-red-50/70 focus:!border-red-600 focus:!ring-red-200"
                  : ""
              }`}
              placeholder={`${
                isMonitoring ? "MON" : "FISC"
              }-${tipoRelatorio}-${new Date().getFullYear()}-001`}
              value={idFisc}
              onChange={(e) => {
                const nextId = e.target.value;
                setIdFisc(nextId);
                if (!isIdDuplicado(nextId)) {
                  syncToStore({ id: nextId });
                }
              }}
            />
            {idDuplicadoLocal && (
              <p className="mt-1 text-[11px] font-semibold text-red-600">
                Já existe uma vistoria local com este ID. Informe outro nome.
              </p>
            )}
          </Field>

          <div
            className="sm:col-span-2"
            style={{
              ["--concession-primary" as string]: theme.primary,
              ["--concession-soft" as string]: theme.lightBg,
              ["--concession-border" as string]: theme.lightBorder,
              ["--concession-glow" as string]: `${theme.primary}25`,
            }}
          >
            <Field
              label="Período da Vistoria (Início e Término)"
              rightElement={
                periodo ? (
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 transition-all shadow-2xs"
                    style={{
                      backgroundColor: theme.lightBg,
                      borderColor: theme.lightBorder,
                      color: theme.primary,
                    }}
                  >
                    Período: {periodo}
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-slate-400 shrink-0">
                    dd/mm/aaaa – dd/mm/aaaa
                  </span>
                )
              }
            >
              <DateRangePicker
                aria-label="Período da Vistoria"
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
            </Field>
          </div>
        </div>

        {/* Linha 2: Campos específicos da Concessão (CRA vs CRC vs SOCICAM) */}
        {tipoRelatorio === "CRA" ? (
          <div className="grid gap-6 sm:grid-cols-3">
            {renderAnimatedSelectField({
              labelText: "Cidade / Local (Município)",
              dropdown: localDropdown,
              value: mun,
              placeholder: "Selecione o município...",
              options: ["Cabo de Santo Agostinho", "Ipojuca"],
              onSelect: (v) => {
                setMun(v);
                syncToStore({ mun: v });
              },
            })}

            <Field label="Hora">
              <input
                type="time"
                className={inputCls}
                value={hora}
                onChange={(e) => {
                  setHora(e.target.value);
                  syncToStore({ hora: e.target.value });
                }}
              />
            </Field>

            {renderContratoField("Contrato")}
          </div>
        ) : tipoRelatorio === "SOCICAM" ? (
          <div className="grid gap-6 sm:grid-cols-2">
            {renderAnimatedSelectField({
              labelText: "Terminal Rodoviário (Local)",
              dropdown: localDropdown,
              value: local,
              placeholder: "Selecione o terminal...",
              options: locaisSocicam,
              onSelect: (v) => {
                setLocal(v);
                setMun(v);
                syncToStore({ local: v, mun: v });
              },
            })}

            {renderContratoField("Contrato de Concessão")}
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            {renderAnimatedSelectField({
              labelText: "Cidade / Local (Município)",
              dropdown: localDropdown,
              value: mun,
              placeholder: "Selecione o município...",
              options: ["Jaboatão dos Guararapes", "Cabo de Santo Agostinho"],
              onSelect: (v) => {
                setMun(v);
                syncToStore({ mun: v });
              },
            })}

            {renderContratoField("Contrato de Concessão")}
          </div>
        )}

        {/* Linha 3: Equipe Técnica + Coordenador (Perfeitamente Alinhados e Simétricos) */}
        <div className="grid gap-6 sm:grid-cols-2">
          {/* Equipe Técnica: Card Executivo com Seletor de Seta Compacto */}
          <div className="space-y-2">
            <div className="flex h-6 items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-blue truncate">
                Equipe Técnica (Pessoal Responsável){" "}
                {equipe.length > 0 && (
                  <span className="font-bold text-sky-600">({equipe.length})</span>
                )}
              </span>
              <div className="flex shrink-0 items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    const next =
                      equipe.length > 0
                        ? []
                        : responsaveis.map((r) => r.nome);
                    setEquipe(next);
                    syncToStore({ equipe: next });
                  }}
                  className="font-medium text-muted-foreground hover:text-accent transition"
                >
                  {equipe.length > 0 ? "Desmarcar todos" : "Selecionar todos"}
                </button>
                <span className="text-border">·</span>
                <button
                  type="button"
                  onClick={onOpenResponsaveisModal}
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-accent transition"
                  title="Gerenciar equipe técnica"
                >
                  <Settings className="h-3 w-3" /> Gerenciar
                </button>
              </div>
            </div>

            {/* Card Executivo de Responsáveis (Simétrico ao Coordenador) */}
            <div ref={equipeDropdown.cardRef} className="relative">
              <button
                type="button"
                onClick={responsaveis.length > 0 ? equipeDropdown.toggle : undefined}
                aria-label="Selecionar responsáveis da equipe"
                aria-expanded={equipeDropdown.open}
                className={`relative flex h-[68px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-2xl border-2 border-border bg-card p-3 text-left shadow-sm transition-all duration-200 focus:outline-none ${
                  responsaveis.length > 0
                    ? "cursor-pointer hover:border-primary/50 hover:shadow-md"
                    : "cursor-default"
                }`}
              >
              <div className="flex flex-1 min-w-0 items-center gap-3 overflow-hidden">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                  style={{ backgroundColor: theme.primary }}
                >
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  {(() => {
                    const isPerf = isPerformanceModeActive();
                    const equipeTitulo =
                      equipe.length === 0
                        ? "Selecione os responsáveis..."
                        : equipe.length === 1
                        ? "1 responsável selecionado"
                        : `${equipe.length} responsáveis selecionados`;
                    const equipeSubtitulo =
                      equipe.length > 0
                        ? equipe.join(", ")
                        : "Nenhum responsável vinculado à equipe";
                    return (
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={equipe.length === 0 ? "empty-equipe" : `equipe-${equipe.length}`}
                          initial={isPerf ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={isPerf ? { opacity: 0 } : { opacity: 0, y: -4 }}
                          transition={{
                            duration: isPerf ? 0 : 0.16,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        >
                          <div className="truncate text-xs font-bold text-foreground">
                            {equipeTitulo}
                          </div>
                          <div
                            className="truncate text-[11px] text-muted-foreground font-medium"
                            title={equipeSubtitulo}
                          >
                            {equipeSubtitulo}
                          </div>
                        </motion.div>
                      </AnimatePresence>
                    );
                  })()}
                </div>
              </div>

              {/* Seta para Baixo sem fundo, borda ou margem */}
              {responsaveis.length > 0 ? (
                <span className="shrink-0 m-0 p-0 text-muted-foreground flex items-center justify-center">
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-200 ${
                      equipeDropdown.open ? "rotate-180" : ""
                    }`}
                  />
                </span>
              ) : (
                <span className="shrink-0 rounded-xl border border-dashed border-border px-2 py-1 text-[10px] font-semibold text-muted-foreground">
                  Sem equipe
                </span>
              )}
              </button>

              {/* Lista suspensa renderizada em Portal (mantém-se aberta com toggle animado) */}
              {responsaveis.length > 0 && (
                <AnchoredPortalMenu dropdown={equipeDropdown}>
                  {responsaveis.map((p) => {
                    const isSelected = equipe.includes(p.nome);
                    return (
                      <DropdownOptionItem
                        key={p.nome}
                        title={p.nome}
                        subtitle={p.funcao}
                        selected={isSelected}
                        accentColor={theme.primary}
                        onClick={() => {
                          const next = isSelected
                            ? equipe.filter((x) => x !== p.nome)
                            : [...equipe, p.nome];
                          setEquipe(next);
                          syncToStore({ equipe: next });
                        }}
                      />
                    );
                  })}
                </AnchoredPortalMenu>
              )}
            </div>
          </div>

          {/* Coordenador(a): Card Executivo com Contenção Rígida de Largura */}
          <div className="space-y-2">
            <div className="flex h-6 items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-blue truncate">
                Coordenador(a) de Transportes e Rodovias
              </span>
              <button
                type="button"
                onClick={onOpenCoordenadoresModal}
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-accent transition"
                title="Gerenciar coordenadores"
              >
                <Settings className="h-3 w-3" /> Gerenciar
              </button>
            </div>

            {/* Card Executivo Perfeitamente Simétrico */}
            <div ref={coordDropdown.cardRef} className="relative">
              <button
                type="button"
                onClick={coordenadores.length > 0 ? coordDropdown.toggle : undefined}
                aria-label="Selecionar coordenador(a)"
                aria-expanded={coordDropdown.open}
                className={`relative flex h-[68px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-2xl border-2 border-border bg-card p-3 text-left shadow-sm transition-all duration-200 focus:outline-none ${
                  coordenadores.length > 0
                    ? "cursor-pointer hover:border-primary/50 hover:shadow-md"
                    : "cursor-default"
                }`}
              >
              <div className="flex flex-1 min-w-0 items-center gap-3 overflow-hidden">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#071d36] text-white shadow-sm">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  {(() => {
                    const isPerf = isPerformanceModeActive();
                    const coordSubtitulo = activeCoord?.funcao
                      ? `${activeCoord.funcao}${
                          activeCoord.matricula
                            ? ` · Matr. ${activeCoord.matricula}`
                            : ""
                        }`
                      : "Coordenadoria de Transportes e Rodovias · ARPE";
                    return (
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={coord || "empty-coord"}
                          initial={isPerf ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={isPerf ? { opacity: 0 } : { opacity: 0, y: -4 }}
                          transition={{
                            duration: isPerf ? 0 : 0.16,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        >
                          <div
                            className="truncate text-xs font-bold text-foreground"
                            title={coord}
                          >
                            {coord || "Selecione o(a) coordenador(a)..."}
                          </div>
                          <div
                            className="truncate text-[11px] text-muted-foreground font-medium"
                            title={coordSubtitulo}
                          >
                            {coordSubtitulo}
                          </div>
                        </motion.div>
                      </AnimatePresence>
                    );
                  })()}
                </div>
              </div>

              {/* Seta para Baixo sem fundo, borda ou margem (seleção única fecha ao clicar) */}
              {coordenadores.length > 0 && (
                <span className="shrink-0 m-0 p-0 text-muted-foreground flex items-center justify-center">
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-200 ${
                      coordDropdown.open ? "rotate-180" : ""
                    }`}
                  />
                </span>
              )}
              </button>

              {/* Lista suspensa via Portal (fecha automaticamente ao selecionar 1 coordenador) */}
              {coordenadores.length > 0 && (
                <AnchoredPortalMenu dropdown={coordDropdown}>
                  {coordenadores.map((c) => (
                    <DropdownOptionItem
                      key={c.nome}
                      title={c.nome}
                      subtitle={
                        c.funcao
                          ? `${c.funcao}${
                              c.matricula ? ` · Matr. ${c.matricula}` : ""
                            }`
                          : undefined
                      }
                      selected={coord === c.nome}
                      accentColor={theme.primary}
                      onClick={() => {
                        setCoord(c.nome);
                        syncToStore({ coord: c.nome });
                        coordDropdown.setOpen(false);
                      }}
                    />
                  ))}
                </AnchoredPortalMenu>
              )}
            </div>
          </div>
        </div>
      </div>

    </Card>
  );
};

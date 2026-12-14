import React, { useState } from "react";
import { motion } from "framer-motion";
import { isPerformanceModeActive } from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { UserAvatar } from "../auth/UserAvatar";
import {
  PrazoItem,
  calcularDiasRestantesPrazo,
  formatarDataCurtaBr,
} from "../vistorias/prazoTypes";
import {
  PainelAchadosResumo,
  PainelAutorResumo,
  PainelConcessaoResumo,
  PainelPrazosResumo,
  PainelTimelinePonto,
} from "./painelMetrics";

export const TimelineAreaCard: React.FC<{
  timeline: PainelTimelinePonto[];
}> = ({ timeline }) => {
  const isPerf = isPerformanceModeActive();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 560;
  const height = 175;
  const padX = 28;
  const padY = 20;
  const maxVal = Math.max(
    1,
    ...timeline.flatMap((p) => [p.fiscalizacao, p.monitoramento])
  );

  const getCoords = (idx: number, val: number) => {
    const step =
      timeline.length > 1 ? (width - padX * 2) / (timeline.length - 1) : 0;
    const x = padX + idx * step;
    const y = height - padY - (val / maxVal) * (height - padY * 2);
    return { x, y };
  };

  const buildSmoothPath = (vals: number[]) => {
    if (vals.length === 0) return "";
    const pts = vals.map((v, i) => getCoords(i, v));
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const buildAreaPath = (vals: number[]) => {
    if (vals.length === 0) return "";
    const line = buildSmoothPath(vals);
    const last = getCoords(vals.length - 1, 0);
    const first = getCoords(0, 0);
    return `${line} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;
  };

  const fiscVals = timeline.map((p) => p.fiscalizacao);
  const monVals = timeline.map((p) => p.monitoramento);
  const activePoint = hoverIdx !== null ? timeline[hoverIdx] : null;
  const fiscColor = isPerf ? "#bf4954" : "#f43f5e";
  const fiscColorEnd = isPerf ? "#d4783b" : "#fb923c";
  const monColor = isPerf ? "#244c80" : "#6366f1";

  return (
    <div className={`flex h-full flex-col justify-between rounded-3xl p-5 sm:p-6 ${GENERATOR_CARD_CLS}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-navy">
          Vistorias no Período
        </h3>

        <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-500">
          {activePoint ? (
            <span className="font-mono font-bold text-navy">
              {activePoint.label} · {activePoint.fiscalizacao} fisc ·{" "}
              {activePoint.monitoramento} mon
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: fiscColor }}
                />
                Fiscalização
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: monColor }}
                />
                Monitoramento
              </span>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 w-full overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height + 24}`} className="h-48 w-full">
          <defs>
            <linearGradient id="painelGradFisc" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={fiscColor} stopOpacity={isPerf ? "0.28" : "0.45"} />
              <stop offset="100%" stopColor={fiscColorEnd} stopOpacity={isPerf ? "0.05" : "0.12"} />
            </linearGradient>
            <linearGradient id="painelGradMon" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={monColor} stopOpacity={isPerf ? "0.22" : "0.28"} />
              <stop offset="100%" stopColor={monColor} stopOpacity="0.03" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((frac) => {
            const y = height - padY - frac * (height - padY * 2);
            return (
              <line
                key={frac}
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#eef2f6"
              />
            );
          })}

          <path d={buildAreaPath(fiscVals)} fill="url(#painelGradFisc)" />
          <path d={buildAreaPath(monVals)} fill="url(#painelGradMon)" />

          <motion.path
            d={buildSmoothPath(fiscVals)}
            fill="none"
            stroke={fiscColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={isPerf ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
          <motion.path
            d={buildSmoothPath(monVals)}
            fill="none"
            stroke={monColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={isPerf ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.6, delay: 0.08, ease: "easeOut" }}
          />

          {timeline.map((p, idx) => {
            const cf = getCoords(idx, p.fiscalizacao);
            const cm = getCoords(idx, p.monitoramento);
            const isHover = hoverIdx === idx;
            return (
              <g
                key={p.label}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={cf.x - 24}
                  y={0}
                  width={48}
                  height={height + 22}
                  fill="transparent"
                />
                {isHover && (
                  <>
                    <circle
                      cx={cf.x}
                      cy={cf.y}
                      r={4.5}
                      fill="#fff"
                      stroke={fiscColor}
                      strokeWidth="2.5"
                    />
                    <circle
                      cx={cm.x}
                      cy={cm.y}
                      r={4.5}
                      fill="#fff"
                      stroke={monColor}
                      strokeWidth="2.5"
                    />
                  </>
                )}
                <text
                  x={cf.x}
                  y={height + 14}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-medium"
                >
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export const PrazosDeadlinesCard: React.FC<{
  proximosPrazos: PrazoItem[];
  prazosResumo: PainelPrazosResumo;
}> = ({ proximosPrazos, prazosResumo }) => {
  const isPerf = isPerformanceModeActive();

  const barColor = (dataFinal: string) => {
    const dias = calcularDiasRestantesPrazo(dataFinal);
    if (isPerf) {
      if (dias < 0 || dias <= 3) return "bg-[#c84b54]";
      if (dias <= 7) return "bg-[#d4783b]";
      if (dias <= 14) return "bg-[#dfb13b]";
      return "bg-[#399672]";
    }
    if (dias < 0 || dias <= 3) return "bg-rose-500";
    if (dias <= 7) return "bg-orange-400";
    if (dias <= 14) return "bg-amber-400";
    return "bg-emerald-500";
  };

  const barPct = (dataFinal: string) => {
    const dias = calcularDiasRestantesPrazo(dataFinal);
    if (dias <= 0) return 95;
    if (dias >= 30) return 22;
    return Math.round(100 - (dias / 30) * 75);
  };

  return (
    <div className={`flex h-full flex-col justify-between rounded-3xl p-5 sm:p-6 ${GENERATOR_CARD_CLS}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-navy">Prazos · Data Final</h3>
        <span className="text-[11px] font-bold text-slate-400">
          {prazosResumo.pendentesNoPrazo} abertos · {prazosResumo.totalAtrasados} atras.
        </span>
      </div>

      {proximosPrazos.length === 0 ? (
        <div className="my-6 rounded-2xl border border-dashed border-border bg-slate-50/70 p-6 text-center text-xs text-muted-foreground">
          Nenhum prazo pendente
        </div>
      ) : (
        <div className="my-4 space-y-3.5">
          {proximosPrazos.map((p) => (
            <div key={p.id} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-bold text-navy" title={p.nome}>
                  {p.nome}
                </span>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-500">
                  {formatarDataCurtaBr(p.dataFinal)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  initial={isPerf ? false : { width: 0 }}
                  animate={{ width: `${barPct(p.dataFinal)}%` }}
                  transition={{ duration: 0.45 }}
                  className={`h-full rounded-full ${barColor(p.dataFinal)}`}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border/60 pt-3 text-[11px] font-semibold text-slate-500">
        <span>Antecipados: <strong className="text-emerald-600">{prazosResumo.concluidosAntecipados}</strong></span>
        <span>No prazo: <strong className="text-navy">{prazosResumo.taxaCumprimentoNoPrazo}%</strong></span>
      </div>
    </div>
  );
};

export const AneisResumoCard: React.FC<{
  achados: PainelAchadosResumo;
  prazos: PainelPrazosResumo;
}> = ({ achados, prazos }) => {
  const isPerf = isPerformanceModeActive();
  const totalPaMon = achados.paSanadas + achados.paNaoSanadas;
  const taxaPa = totalPaMon > 0 ? Math.round((achados.paSanadas / totalPaMon) * 100) : 0;

  const aneis = [
    {
      label: "NCs Sanadas",
      pct: achados.taxaSaneamentoNc,
      color: isPerf ? "#399672" : "#10b981",
      tagCls: isPerf
        ? "bg-[#e2f2eb] text-[#246b50]"
        : "bg-emerald-50 text-emerald-700",
    },
    {
      label: "No Prazo",
      pct: prazos.taxaCumprimentoNoPrazo,
      color: isPerf ? "#244c80" : "#6366f1",
      tagCls: isPerf
        ? "bg-[#e3ebf5] text-[#1d3e69]"
        : "bg-indigo-50 text-indigo-700",
    },
    {
      label: "PAs Sanadas",
      pct: taxaPa,
      color: isPerf ? "#d49a2a" : "#f59e0b",
      tagCls: isPerf
        ? "bg-[#f8f1dc] text-[#8c6914]"
        : "bg-amber-50 text-amber-700",
    },
  ];

  const r = 30;
  const c = 2 * Math.PI * r;

  return (
    <div className={`flex h-full flex-col justify-between rounded-3xl p-5 sm:p-6 ${GENERATOR_CARD_CLS}`}>
      <h3 className="text-sm font-extrabold text-navy">Indicadores</h3>

      <div className="my-4 grid grid-cols-3 gap-3">
        {aneis.map((a) => {
          const offset = c - (a.pct / 100) * c;
          return (
            <div key={a.label} className="flex flex-col items-center gap-2 text-center">
              <div className="relative grid h-20 w-20 place-items-center">
                <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
                  <circle
                    cx="38"
                    cy="38"
                    r={r}
                    fill="transparent"
                    stroke="#eef2f6"
                    strokeWidth="6"
                  />
                  <motion.circle
                    cx="38"
                    cy="38"
                    r={r}
                    fill="transparent"
                    stroke={a.color}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    initial={isPerf ? false : { strokeDashoffset: c }}
                    animate={{ strokeDashoffset: offset }}
                    transition={{ duration: 0.55, ease: "easeOut" }}
                  />
                </svg>
                <span className="absolute text-sm font-extrabold text-navy">
                  {a.pct}%
                </span>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${a.tagCls}`}>
                {a.label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between border-t border-border/60 pt-3 text-[11px] font-semibold text-slate-500">
        <span>PAs novas: <strong className="text-navy">{achados.paSurgiram}</strong></span>
        <span>PAs sem sanar: <strong className="text-rose-600">{achados.paNaoSanadas}</strong></span>
      </div>
    </div>
  );
};

const CONCESSAO_CORES: Record<string, string> = {
  CRA: "#2563eb",
  CRC: "#0d9488",
  SOCICAM: "#7c3aed",
};

const CONCESSAO_CORES_PERF: Record<string, string> = {
  CRA: "#2b5d9e",
  CRC: "#2d8a7e",
  SOCICAM: "#6a4fa3",
};

export const ConcessoesResumoCard: React.FC<{
  porConcessao: PainelConcessaoResumo[];
}> = ({ porConcessao }) => {
  const isPerf = isPerformanceModeActive();
  const maxFechadas = Math.max(1, ...porConcessao.map((c) => c.fechadas));
  const paleta = isPerf ? CONCESSAO_CORES_PERF : CONCESSAO_CORES;

  return (
    <div className={`flex h-full flex-col justify-between rounded-3xl p-5 sm:p-6 ${GENERATOR_CARD_CLS}`}>
      <h3 className="text-sm font-extrabold text-navy">Concessões</h3>

      <div className="my-4 space-y-3.5">
        {porConcessao.map((c) => {
          const cor = paleta[c.concessao] || "#071d36";
          const pct = Math.round((c.fechadas / maxFechadas) * 100);
          return (
            <div key={c.concessao} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-navy">{c.concessao}</span>
                <span className="font-mono text-xs font-extrabold text-navy">
                  {c.fechadas}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  initial={isPerf ? false : { width: 0 }}
                  animate={{ width: `${Math.max(c.fechadas > 0 ? 5 : 0, pct)}%` }}
                  transition={{ duration: 0.45 }}
                  className="h-full rounded-full"
                  style={{ backgroundColor: cor }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border/60 pt-3 text-[11px] font-semibold text-slate-500">
        Vistorias fechadas por contrato
      </div>
    </div>
  );
};

export const DesempenhoUsuariosCard: React.FC<{
  porAutor: PainelAutorResumo[];
}> = ({ porAutor }) => {
  const isPerf = isPerformanceModeActive();
  const maxTotal = Math.max(1, ...porAutor.map((a) => a.fechadas + a.abertas));

  return (
    <div className={`flex h-full flex-col justify-between rounded-3xl p-5 sm:p-6 ${GENERATOR_CARD_CLS}`}>
      <h3 className="text-sm font-extrabold text-navy">Desempenho por Usuário</h3>

      {porAutor.length === 0 ? (
        <div className="my-4 rounded-2xl border border-dashed border-border bg-slate-50/70 p-4 text-center text-xs text-muted-foreground">
          Sem registros
        </div>
      ) : (
        <div className="my-4 space-y-3">
          {porAutor.map((autor) => {
            const total = autor.fechadas + autor.abertas;
            const pct = Math.round((total / maxTotal) * 100);
            return (
              <div key={autor.usuario} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <UserAvatar
                      nomeCompleto={autor.nome}
                      usuario={autor.usuario}
                      size={22}
                    />
                    <span className="truncate font-bold text-navy">
                      {autor.nome}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-extrabold text-navy">
                    {autor.fechadas}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <motion.div
                    initial={isPerf ? false : { width: 0 }}
                    animate={{ width: `${Math.max(total > 0 ? 6 : 0, pct)}%` }}
                    transition={{ duration: 0.4 }}
                    className={`h-full rounded-full ${isPerf ? "bg-[#244c80]" : "bg-indigo-500"}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="border-t border-border/60 pt-3 text-[11px] font-semibold text-slate-500">
        Vistorias fechadas
      </div>
    </div>
  );
};

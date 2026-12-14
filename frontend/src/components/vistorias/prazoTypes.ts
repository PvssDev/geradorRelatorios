import { CategoriaRelatorio, TipoRelatorio } from "../../types/report.types";
import { isPerformanceModeActive } from "../../utils/concessionTheme";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

export interface PrazoItem {
  readonly id: string;
  readonly nome: string;
  readonly dataFinal: string; // YYYY-MM-DD
  readonly concessao: TipoRelatorio;
  readonly modalidade: CategoriaRelatorio;
  readonly criadoEm: string;
  readonly concluidoEm?: string; // ISO timestamp quando concluído
  readonly vistoriaConclusaoId?: string;
  readonly vistoriaConclusaoNome?: string;
  readonly diasAntecedencia?: number; // > 0 antecipado, 0 no dia, < 0 atrasado
}

export interface PrazoSlotConfig {
  readonly concessao: TipoRelatorio;
  readonly modalidade: CategoriaRelatorio;
  readonly labelCurto: string;
}

export const PRAZO_SLOTS: readonly PrazoSlotConfig[] = [
  { concessao: "CRA", modalidade: "Fiscalização", labelCurto: "CRA · Fisc." },
  { concessao: "CRA", modalidade: "Monitoramento", labelCurto: "CRA · Monit." },
  { concessao: "CRC", modalidade: "Fiscalização", labelCurto: "CRC · Fisc." },
  { concessao: "CRC", modalidade: "Monitoramento", labelCurto: "CRC · Monit." },
  { concessao: "SOCICAM", modalidade: "Fiscalização", labelCurto: "SOCICAM · Fisc." },
  { concessao: "SOCICAM", modalidade: "Monitoramento", labelCurto: "SOCICAM · Monit." },
];

export type PrazoUrgenciaNivel = "verde" | "amarelo" | "laranja" | "critico";

export interface PrazoUrgenciaInfo {
  readonly diasRestantes: number;
  readonly nivel: PrazoUrgenciaNivel;
  readonly label: string;
  readonly cardCls: string;
  readonly badgeCls: string;
  readonly dotCls: string;
}

export function calcularDiasRestantesPrazo(
  dataFinalIso: string,
  hoje: Date = new Date()
): number {
  const match = (dataFinalIso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 999;

  const alvo = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  );
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((alvo.getTime() - base.getTime()) / 86_400_000);
}

export function calcularUrgenciaPrazo(
  dataFinalIso: string,
  hoje: Date = new Date()
): PrazoUrgenciaInfo {
  const dias = calcularDiasRestantesPrazo(dataFinalIso, hoje);
  const perf = isPerformanceModeActive();

  if (dias < 0) {
    return {
      diasRestantes: dias,
      nivel: "critico",
      label: `Atrasado ${Math.abs(dias)}d`,
      cardCls: perf
        ? "border-[#b33e47] bg-[#c84b54] text-white hover:bg-[#b33e47]"
        : "border-[#c2414c] bg-[#d64e59] text-white hover:bg-[#c2414c]",
      badgeCls: perf
        ? "bg-[#f8e4e6] text-[#9e333c] border border-[#e3b8bc]"
        : "bg-red-100 text-red-700 border border-red-200",
      dotCls: perf ? "bg-[#c84b54]" : "bg-[#d64e59]",
    };
  }
  if (dias === 0) {
    return {
      diasRestantes: 0,
      nivel: "critico",
      label: "Vence hoje",
      cardCls: perf
        ? "border-[#b33e47] bg-[#c84b54] text-white hover:bg-[#b33e47]"
        : "border-[#c2414c] bg-[#d64e59] text-white hover:bg-[#c2414c]",
      badgeCls: perf
        ? "bg-[#f8e4e6] text-[#9e333c] border border-[#e3b8bc]"
        : "bg-red-100 text-red-700 border border-red-200",
      dotCls: perf ? "bg-[#c84b54]" : "bg-[#d64e59]",
    };
  }
  if (dias <= 3) {
    return {
      diasRestantes: dias,
      nivel: "critico",
      label: dias === 1 ? "Vence amanhã" : `${dias}d restantes`,
      cardCls: perf
        ? "border-[#b33e47] bg-[#c84b54] text-white hover:bg-[#b33e47]"
        : "border-[#c2414c] bg-[#d64e59] text-white hover:bg-[#c2414c]",
      badgeCls: perf
        ? "bg-[#f8e4e6] text-[#9e333c] border border-[#e3b8bc]"
        : "bg-red-100 text-red-700 border border-red-200",
      dotCls: perf ? "bg-[#c84b54]" : "bg-[#d64e59]",
    };
  }
  if (dias <= 7) {
    return {
      diasRestantes: dias,
      nivel: "laranja",
      label: `${dias}d restantes`,
      cardCls: perf
        ? "border-[#bd672f] bg-[#d4783b] text-white hover:bg-[#bd672f]"
        : "border-[#c76a2e] bg-[#de7b3a] text-white hover:bg-[#c76a2e]",
      badgeCls: perf
        ? "bg-[#f8ebe1] text-[#a35622] border border-[#e5c4ab]"
        : "bg-orange-100 text-orange-700 border border-orange-200",
      dotCls: perf ? "bg-[#d4783b]" : "bg-[#de7b3a]",
    };
  }
  if (dias <= 14) {
    return {
      diasRestantes: dias,
      nivel: "amarelo",
      label: `${dias}d restantes`,
      cardCls: perf
        ? "border-[#cba02f] bg-[#dfb13b] text-[#1e293b] hover:bg-[#cba02f]"
        : "border-[#cf9f2e] bg-[#e6b540] text-amber-950 hover:bg-[#d6a533]",
      badgeCls: perf
        ? "bg-[#f8f1dc] text-[#8c6914] border border-[#e4d3a3]"
        : "bg-amber-100 text-amber-800 border border-amber-200",
      dotCls: perf ? "bg-[#cba02f]" : "bg-[#e6b540]",
    };
  }

  return {
    diasRestantes: dias,
    nivel: "verde",
    label: `${dias}d restantes`,
    cardCls: perf
      ? "border-[#2f8060] bg-[#399672] text-white hover:bg-[#2f8060]"
      : "border-[#28855f] bg-[#319c71] text-white hover:bg-[#28855f]",
    badgeCls: perf
      ? "bg-[#e2f2eb] text-[#246b50] border border-[#b6dbc9]"
      : "bg-emerald-100 text-emerald-700 border border-emerald-200",
    dotCls: perf ? "bg-[#399672]" : "bg-[#319c71]",
  };
}

export function formatarTituloPrazo(prazo: PrazoItem): string {
  const mod = prazo.modalidade === "Fiscalização" ? "fisc" : "monit";
  const conc = prazo.concessao.toLowerCase();
  return `${mod}-${conc}-${prazo.nome}`;
}

export function filtrarVistoriasCompativeisParaPrazo(
  prazo: PrazoItem,
  vistorias: VistoriaUnificadaItem[]
): VistoriaUnificadaItem[] {
  return vistorias.filter(
    (v) =>
      v.concessao === prazo.concessao && v.modalidade === prazo.modalidade
  );
}

export function formatarDataCurtaBr(dataIso: string): string {
  const m = (dataIso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dataIso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const STORAGE_KEY = "arpe_vistorias_prazos_v1";

export function carregarTodosPrazosLocal(): PrazoItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrazoItem[]) : [];
  } catch {
    return [];
  }
}

export function carregarPrazosLocal(): PrazoItem[] {
  return carregarTodosPrazosLocal().filter((p) => !p.concluidoEm);
}

export function salvarPrazosLocal(prazos: PrazoItem[]): void {
  try {
    const existentes = carregarTodosPrazosLocal();
    const concluidos = existentes.filter((p) => Boolean(p.concluidoEm));
    const mapa = new Map<string, PrazoItem>();
    for (const c of concluidos) mapa.set(c.id, c);
    for (const p of prazos) mapa.set(p.id, p);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(mapa.values())));
  } catch {
    // ignora erro de quota
  }
}

export function registrarConclusaoPrazoLocal(
  prazo: PrazoItem,
  vistoria?: VistoriaUnificadaItem
): void {
  const todos = carregarTodosPrazosLocal();
  const diasAntecedencia = calcularDiasRestantesPrazo(prazo.dataFinal, new Date());
  const atualizado: PrazoItem = {
    ...prazo,
    concluidoEm: new Date().toISOString(),
    vistoriaConclusaoId: vistoria?.id,
    vistoriaConclusaoNome: vistoria?.idFiscalizacao,
    diasAntecedencia,
  };
  const next = todos.some((p) => p.id === prazo.id)
    ? todos.map((p) => (p.id === prazo.id ? atualizado : p))
    : [...todos, atualizado];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignora erro de quota
  }
}

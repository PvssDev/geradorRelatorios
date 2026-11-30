import { CategoriaRelatorio, TipoRelatorio } from "../../types/report.types";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

export interface PrazoItem {
  readonly id: string;
  readonly nome: string;
  readonly dataFinal: string; // YYYY-MM-DD
  readonly concessao: TipoRelatorio;
  readonly modalidade: CategoriaRelatorio;
  readonly criadoEm: string;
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

  if (dias < 0) {
    return {
      diasRestantes: dias,
      nivel: "critico",
      label: `Atrasado ${Math.abs(dias)}d`,
      cardCls:
        "border-border/80 border-l-red-500 bg-red-50/40 hover:border-red-300 hover:bg-red-50/70",
      badgeCls: "bg-red-100 text-red-700 border border-red-200",
      dotCls: "bg-red-500",
    };
  }
  if (dias === 0) {
    return {
      diasRestantes: 0,
      nivel: "critico",
      label: "Vence hoje",
      cardCls:
        "border-border/80 border-l-red-500 bg-red-50/40 hover:border-red-300 hover:bg-red-50/70",
      badgeCls: "bg-red-100 text-red-700 border border-red-200",
      dotCls: "bg-red-500",
    };
  }
  if (dias <= 3) {
    return {
      diasRestantes: dias,
      nivel: "critico",
      label: dias === 1 ? "Vence amanhã" : `${dias}d restantes`,
      cardCls:
        "border-border/80 border-l-red-500 bg-red-50/30 hover:border-red-300 hover:bg-red-50/60",
      badgeCls: "bg-red-100 text-red-700 border border-red-200",
      dotCls: "bg-red-500",
    };
  }
  if (dias <= 7) {
    return {
      diasRestantes: dias,
      nivel: "laranja",
      label: `${dias}d restantes`,
      cardCls:
        "border-border/80 border-l-orange-500 bg-orange-50/30 hover:border-orange-300 hover:bg-orange-50/60",
      badgeCls: "bg-orange-100 text-orange-700 border border-orange-200",
      dotCls: "bg-orange-500",
    };
  }
  if (dias <= 14) {
    return {
      diasRestantes: dias,
      nivel: "amarelo",
      label: `${dias}d restantes`,
      cardCls:
        "border-border/80 border-l-amber-400 bg-amber-50/30 hover:border-amber-300 hover:bg-amber-50/60",
      badgeCls: "bg-amber-100 text-amber-800 border border-amber-200",
      dotCls: "bg-amber-400",
    };
  }

  return {
    diasRestantes: dias,
    nivel: "verde",
    label: `${dias}d restantes`,
    cardCls:
      "border-border/80 border-l-emerald-500 bg-emerald-50/25 hover:border-emerald-300 hover:bg-emerald-50/55",
    badgeCls: "bg-emerald-100 text-emerald-700 border border-emerald-200",
    dotCls: "bg-emerald-500",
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

export function carregarPrazosLocal(): PrazoItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrazoItem[]) : [];
  } catch {
    return [];
  }
}

export function salvarPrazosLocal(prazos: PrazoItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prazos));
  } catch {
    // ignora erro de quota
  }
}

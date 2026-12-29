import { RegistroNcItem } from "../types/report.types";
import { isPerformanceModeActive } from "./concessionTheme";

const CONECTOR_CONTINUACAO_RE =
  /^(com|sem|para|por|em|no|na|nos|nas|de|do|da|dos|das|e|ou|que|onde|quando|mas|pois)\b/;

/**
 * Conta quantas NCs ou PAs individuais existem em um campo textual.
 * Ex.: "SH04, DR01" -> 2; "Piso quebrado, com risco" -> 1; "" -> 0.
 */
export function contarItensCampoAchado(valor: unknown): number {
  const texto = String(valor ?? "").trim();
  if (!texto) return 0;

  const blocos = texto
    .split(/[;\n]+/)
    .map((b) => b.trim())
    .filter(Boolean);

  let total = 0;
  for (const bloco of blocos) {
    const partes = bloco
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (partes.length <= 1) {
      total += partes.length;
      continue;
    }

    let itensNoBloco = 1;
    for (let i = 1; i < partes.length; i++) {
      if (!CONECTOR_CONTINUACAO_RE.test(partes[i])) {
        itensNoBloco++;
      }
    }
    total += itensNoBloco;
  }
  return total;
}

/**
 * Conta NCs e PAs reais em uma lista de registros, ignorando fotos extras (is_relacionado)
 * e somando múltiplas ocorrências agrupadas em uma mesma foto.
 */
export function contarNcsEPasDeRegistros(
  registros: readonly RegistroNcItem[]
): { ncs: number; pas: number } {
  let ncs = 0;
  let pas = 0;
  for (const r of registros) {
    if (r.is_relacionado) continue;
    const qtdNc = contarItensCampoAchado(r["Não Conformidade"]);
    const qtdPa = contarItensCampoAchado(r["Ponto de Atenção"]);
    ncs += qtdNc;
    pas += qtdPa;
    if (qtdNc === 0 && qtdPa === 0) {
      ncs += 1;
    }
  }
  return { ncs, pas };
}

export type FotoStatusAchado = "NC" | "PA" | "NC/PA";

/**
 * Mapeia cada foto (nome normalizado em minúsculas) para o tipo de ocorrência vinculada:
 * "NC", "PA" ou "NC/PA" (quando possui ambos).
 */
export function mapearStatusFotosAchados(
  registros: readonly RegistroNcItem[]
): Map<string, FotoStatusAchado> {
  const map = new Map<string, { hasNc: boolean; hasPa: boolean }>();
  for (const nc of registros) {
    if (!nc.Foto) continue;
    const key = nc.Foto.trim().toLowerCase();
    const prev = map.get(key) || { hasNc: false, hasPa: false };
    const temNc = contarItensCampoAchado(nc["Não Conformidade"]) > 0;
    const temPa = contarItensCampoAchado(nc["Ponto de Atenção"]) > 0;
    map.set(key, {
      hasNc: prev.hasNc || temNc || (!temNc && !temPa),
      hasPa: prev.hasPa || temPa,
    });
  }
  const result = new Map<string, FotoStatusAchado>();
  map.forEach((v, k) => {
    if (v.hasNc && v.hasPa) result.set(k, "NC/PA");
    else if (v.hasPa) result.set(k, "PA");
    else result.set(k, "NC");
  });
  return result;
}

/**
 * Mapeia cada foto nova (nome normalizado em minúsculas) para sua Situação no Monitoramento
 * ("Saneada", "Parcialmente Saneada" ou "Pendente").
 */
export function mapearSituacaoFotosMonitoramento(
  registros: readonly RegistroNcItem[]
): Map<string, string> {
  const result = new Map<string, string>();
  for (const nc of registros) {
    if (!nc.Foto) continue;
    const key = nc.Foto.trim().toLowerCase();
    result.set(key, (nc.Situação || "Pendente").trim() || "Pendente");
  }
  return result;
}

export interface SituacaoBadgeInfo {
  label: string;
  className: string;
  stripClassName: string;
}

/**
 * Padroniza rótulo e cores suaves das situações no Monitoramento:
 * - No modo desempenho: todas em verde suave único.
 * - Saneada: Verde suave (emerald)
 * - Parcialmente Saneada: Laranja suave (amber)
 * - Pendente: Vermelha suave (rose)
 */
export function getSituacaoBadgeInfo(
  situacao?: string,
  emptyLabel = "Disponível"
): SituacaoBadgeInfo {
  if (!situacao) {
    return {
      label: emptyLabel,
      className: "bg-slate-900/85 text-slate-300 border border-white/15",
      stripClassName: "border border-slate-300 bg-slate-100/95 text-slate-700",
    };
  }
  const greenCls = "border border-emerald-200 bg-emerald-100/95 text-emerald-800";
  if (isPerformanceModeActive()) {
    return {
      label: situacao,
      className: greenCls,
      stripClassName: greenCls,
    };
  }
  const norm = situacao.toLowerCase();
  if (norm.includes("parcial")) {
    const amberCls = "border border-amber-200 bg-amber-100/95 text-amber-800";
    return {
      label: situacao,
      className: amberCls,
      stripClassName: amberCls,
    };
  }
  if (norm.includes("pendente")) {
    const roseCls = "border border-rose-200 bg-rose-100/95 text-rose-800";
    return {
      label: "Pendente",
      className: roseCls,
      stripClassName: roseCls,
    };
  }
  return {
    label: `✓ ${situacao}`,
    className: greenCls,
    stripClassName: greenCls,
  };
}

import { VistoriaNuvemItem } from "../../services/vistoriasCloudApi";
import { contarItensCampoAchado } from "../../utils/ocorrenciaContagem";
import { CategoriaRelatorio, TipoRelatorio } from "../../types/report.types";
import {
  PrazoItem,
  calcularDiasRestantesPrazo,
} from "../vistorias/prazoTypes";

export type PainelConcessaoFiltro = "Todas" | TipoRelatorio;
export type PainelModalidadeFiltro = "Todas" | CategoriaRelatorio;
export type PainelPeriodoFiltro =
  | "mensal"
  | "semestral"
  | "anual"
  | "sem_data"
  | "personalizado";

export interface PainelFiltrosState {
  readonly concessao: PainelConcessaoFiltro;
  readonly modalidade: PainelModalidadeFiltro;
  readonly periodo: PainelPeriodoFiltro;
  readonly dataInicio: string; // YYYY-MM-DD
  readonly dataFim: string; // YYYY-MM-DD
}

export const PAINEL_FILTROS_INICIAIS: PainelFiltrosState = {
  concessao: "Todas",
  modalidade: "Todas",
  periodo: "mensal",
  dataInicio: "",
  dataFim: "",
};

export interface PainelPrazosResumo {
  readonly total: number;
  readonly pendentesNoPrazo: number;
  readonly atrasadosAbertos: number;
  readonly concluidosAntecipados: number;
  readonly concluidosNoDia: number;
  readonly concluidosAtrasados: number;
  readonly totalAtrasados: number;
  readonly taxaCumprimentoNoPrazo: number; // 0..100
}

export interface PainelAchadosResumo {
  readonly ncConstatadas: number;
  readonly paConstatadas: number;
  readonly ncSurgiram: number; // novas em Fiscalização
  readonly paSurgiram: number; // novas em Fiscalização
  readonly ncSanadas: number;
  readonly ncParciais: number;
  readonly ncPendentes: number;
  readonly ncNaoSanadas: number; // pendentes + parciais em Monitoramento (não são novas)
  readonly paSanadas: number;
  readonly paParciais: number;
  readonly paPendentes: number;
  readonly paNaoSanadas: number;
  readonly taxaSaneamentoNc: number; // 0..100
}

export interface PainelConcessaoResumo {
  readonly concessao: TipoRelatorio;
  readonly fechadas: number;
  readonly fiscalizacao: number;
  readonly monitoramento: number;
  readonly abertas: number;
  readonly ncs: number;
  readonly pas: number;
  readonly sanadas: number;
}

export interface PainelAutorResumo {
  readonly usuario: string;
  readonly nome: string;
  readonly fechadas: number;
  readonly abertas: number;
  readonly ncs: number;
}

export interface PainelTimelinePonto {
  readonly label: string;
  readonly fiscalizacao: number;
  readonly monitoramento: number;
}

export interface PainelMetricasComputadas {
  readonly fechadasCount: number;
  readonly abertasCount: number;
  readonly fiscalizacaoFechadas: number;
  readonly monitoramentoFechadas: number;
  readonly prazos: PainelPrazosResumo;
  readonly achados: PainelAchadosResumo;
  readonly porConcessao: PainelConcessaoResumo[];
  readonly porAutor: PainelAutorResumo[];
  readonly timeline: PainelTimelinePonto[];
  readonly proximosPrazos: PrazoItem[];
}

function toIsoDateOnly(raw?: string): string {
  const txt = (raw || "").trim();
  if (!txt) return "";
  const isoMatch = txt.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const brMatch = txt.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  return "";
}

function addDaysIso(base: Date, deltaDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function resolverIntervaloPeriodo(
  filtros: PainelFiltrosState,
  hoje: Date = new Date()
): { inicio: string; fim: string } | null {
  const fimHoje = addDaysIso(hoje, 0);
  switch (filtros.periodo) {
    case "mensal":
      return { inicio: addDaysIso(hoje, -30), fim: fimHoje };
    case "semestral":
      return { inicio: addDaysIso(hoje, -180), fim: fimHoje };
    case "anual":
      return { inicio: addDaysIso(hoje, -365), fim: fimHoje };
    case "personalizado": {
      const ini = toIsoDateOnly(filtros.dataInicio);
      const fim = toIsoDateOnly(filtros.dataFim);
      if (!ini && !fim) return null;
      return { inicio: ini || "0000-01-01", fim: fim || "9999-12-31" };
    }
    case "sem_data":
    default:
      return null;
  }
}

function dataDentroDoIntervalo(
  dataIso: string,
  intervalo: { inicio: string; fim: string } | null
): boolean {
  if (!intervalo) return true;
  if (!dataIso) return false;
  return dataIso >= intervalo.inicio && dataIso <= intervalo.fim;
}

function extrairDataVistoriaIso(v: VistoriaNuvemItem): string {
  const payload = v.payload_json;
  const fisc = payload?.cabecalho || payload?.fiscalizacoes?.[0];
  const dataFisc = toIsoDateOnly(fisc?.Data || fisc?.Período);
  return dataFisc || toIsoDateOnly(v.atualizado_em);
}

function classificarSituacao(raw?: string): "sanada" | "parcial" | "pendente" {
  const txt = (raw || "").trim().toLowerCase();
  if (txt.includes("parcial")) return "parcial";
  if (txt.includes("sanad") || txt.includes("resolvid") || txt.includes("conclu")) {
    return "sanada";
  }
  return "pendente";
}

function extrairAchadosVistoria(v: VistoriaNuvemItem): Array<{
  tipo: "NC" | "PA";
  situacao: "sanada" | "parcial" | "pendente";
}> {
  const payload = v.payload_json;
  if (!payload) return [];
  const saida: Array<{ tipo: "NC" | "PA"; situacao: "sanada" | "parcial" | "pendente" }> = [];

  if (payload.resumo_contagens) {
    const r = payload.resumo_contagens;
    const pushN = (
      qtd: number | undefined,
      tipo: "NC" | "PA",
      situacao: "sanada" | "parcial" | "pendente"
    ) => {
      const total = Math.max(0, Number(qtd || 0));
      for (let i = 0; i < total; i++) saida.push({ tipo, situacao });
    };
    pushN(r.ncs_sanadas, "NC", "sanada");
    pushN(r.ncs_parciais, "NC", "parcial");
    pushN(r.ncs_pendentes, "NC", "pendente");
    pushN(r.pas_sanadas, "PA", "sanada");
    pushN(r.pas_parciais, "PA", "parcial");
    pushN(r.pas_pendentes, "PA", "pendente");
    return saida;
  }

  if (Array.isArray(payload.registros_nc)) {
    for (const r of payload.registros_nc) {
      if (r.is_relacionado) continue;
      const qtdNc = contarItensCampoAchado(r["Não Conformidade"]);
      const qtdPa = contarItensCampoAchado(r["Ponto de Atenção"]);
      const sit = classificarSituacao(r.Situação);
      for (let i = 0; i < qtdNc; i++) saida.push({ tipo: "NC", situacao: sit });
      for (let i = 0; i < qtdPa; i++) saida.push({ tipo: "PA", situacao: sit });
      if (qtdNc === 0 && qtdPa === 0) saida.push({ tipo: "NC", situacao: sit });
    }
    return saida;
  }

  if (Array.isArray(payload.ocorrencias)) {
    for (const oc of payload.ocorrencias) {
      const qtdNc = contarItensCampoAchado(oc.nao_conformidade);
      const qtdPa = contarItensCampoAchado(oc.ponto_atencao);
      const sit = classificarSituacao(String(oc.situacao || ""));
      if (qtdNc === 0 && qtdPa === 0) {
        saida.push({ tipo: oc.tipo_achado === "PA" ? "PA" : "NC", situacao: sit });
      } else {
        for (let i = 0; i < qtdNc; i++) saida.push({ tipo: "NC", situacao: sit });
        for (let i = 0; i < qtdPa; i++) saida.push({ tipo: "PA", situacao: sit });
      }
    }
  }
  return saida;
}

function passaFiltroBase(
  concessao: TipoRelatorio,
  modalidade: CategoriaRelatorio,
  filtros: PainelFiltrosState
): boolean {
  if (filtros.concessao !== "Todas" && concessao !== filtros.concessao) {
    return false;
  }
  if (filtros.modalidade !== "Todas" && modalidade !== filtros.modalidade) {
    return false;
  }
  return true;
}

export function computarMetricasPainel(params: {
  fechadas: VistoriaNuvemItem[];
  abertas: VistoriaNuvemItem[];
  prazos: PrazoItem[];
  filtros: PainelFiltrosState;
  hoje?: Date;
}): PainelMetricasComputadas {
  const hoje = params.hoje ?? new Date();
  const intervalo = resolverIntervaloPeriodo(params.filtros, hoje);

  const fechadasFiltradas = params.fechadas.filter(
    (v) =>
      passaFiltroBase(v.concessao, v.modalidade, params.filtros) &&
      dataDentroDoIntervalo(extrairDataVistoriaIso(v), intervalo)
  );

  const abertasFiltradas = params.abertas.filter(
    (v) =>
      passaFiltroBase(v.concessao, v.modalidade, params.filtros) &&
      dataDentroDoIntervalo(extrairDataVistoriaIso(v), intervalo)
  );

  const prazosFiltrados = params.prazos.filter((p) => {
    if (!passaFiltroBase(p.concessao, p.modalidade, params.filtros)) {
      return false;
    }
    const refData = toIsoDateOnly(p.concluidoEm) || toIsoDateOnly(p.dataFinal);
    return dataDentroDoIntervalo(refData, intervalo);
  });

  // Prazos
  let pendentesNoPrazo = 0;
  let atrasadosAbertos = 0;
  let concluidosAntecipados = 0;
  let concluidosNoDia = 0;
  let concluidosAtrasados = 0;

  for (const p of prazosFiltrados) {
    if (p.concluidoEm) {
      const diff = p.diasAntecedencia ?? 0;
      if (diff > 0) concluidosAntecipados++;
      else if (diff === 0) concluidosNoDia++;
      else concluidosAtrasados++;
    } else {
      const dias = calcularDiasRestantesPrazo(p.dataFinal, hoje);
      if (dias < 0) atrasadosAbertos++;
      else pendentesNoPrazo++;
    }
  }

  const totalAtrasados = atrasadosAbertos + concluidosAtrasados;
  const concluidosTotal =
    concluidosAntecipados + concluidosNoDia + concluidosAtrasados;
  const baseCumprimento = concluidosTotal + atrasadosAbertos;
  const taxaCumprimentoNoPrazo =
    baseCumprimento > 0
      ? Math.round(((concluidosAntecipados + concluidosNoDia) / baseCumprimento) * 100)
      : 0;

  // Achados (NC / PA) e Vistorias
  let ncConstatadas = 0;
  let paConstatadas = 0;
  let ncSurgiram = 0;
  let paSurgiram = 0;
  let ncSanadas = 0;
  let ncParciais = 0;
  let ncPendentes = 0;
  let paSanadas = 0;
  let paParciais = 0;
  let paPendentes = 0;

  const mapaConcessao: Record<TipoRelatorio, PainelConcessaoResumo> = {
    CRA: {
      concessao: "CRA",
      fechadas: 0,
      fiscalizacao: 0,
      monitoramento: 0,
      abertas: 0,
      ncs: 0,
      pas: 0,
      sanadas: 0,
    },
    CRC: {
      concessao: "CRC",
      fechadas: 0,
      fiscalizacao: 0,
      monitoramento: 0,
      abertas: 0,
      ncs: 0,
      pas: 0,
      sanadas: 0,
    },
    SOCICAM: {
      concessao: "SOCICAM",
      fechadas: 0,
      fiscalizacao: 0,
      monitoramento: 0,
      abertas: 0,
      ncs: 0,
      pas: 0,
      sanadas: 0,
    },
  };

  const mapaAutor = new Map<
    string,
    { usuario: string; nome: string; fechadas: number; abertas: number; ncs: number }
  >();

  let fiscalizacaoFechadas = 0;
  let monitoramentoFechadas = 0;

  for (const v of fechadasFiltradas) {
    const isMon = v.modalidade === "Monitoramento";
    if (isMon) monitoramentoFechadas++;
    else fiscalizacaoFechadas++;

    const conc = mapaConcessao[v.concessao];
    const achados = extrairAchadosVistoria(v);

    let ncsV = 0;
    let pasV = 0;
    let sanadasV = 0;

    for (const a of achados) {
      if (a.tipo === "NC") {
        ncConstatadas++;
        ncsV++;
        if (isMon) {
          if (a.situacao === "sanada") {
            ncSanadas++;
            sanadasV++;
          } else if (a.situacao === "parcial") {
            ncParciais++;
          } else {
            ncPendentes++;
          }
        } else {
          ncSurgiram++;
        }
      } else {
        paConstatadas++;
        pasV++;
        if (isMon) {
          if (a.situacao === "sanada") {
            paSanadas++;
            sanadasV++;
          } else if (a.situacao === "parcial") {
            paParciais++;
          } else {
            paPendentes++;
          }
        } else {
          paSurgiram++;
        }
      }
    }

    mapaConcessao[v.concessao] = {
      ...conc,
      fechadas: conc.fechadas + 1,
      fiscalizacao: conc.fiscalizacao + (isMon ? 0 : 1),
      monitoramento: conc.monitoramento + (isMon ? 1 : 0),
      ncs: conc.ncs + ncsV,
      pas: conc.pas + pasV,
      sanadas: conc.sanadas + sanadasV,
    };

    const userKey = (v.autor_usuario || v.autor_id || "sem_autor").toLowerCase();
    const prevA = mapaAutor.get(userKey) ?? {
      usuario: v.autor_usuario || "sistema",
      nome: v.autor_nome || v.autor_usuario || "Usuário",
      fechadas: 0,
      abertas: 0,
      ncs: 0,
    };
    mapaAutor.set(userKey, {
      ...prevA,
      fechadas: prevA.fechadas + 1,
      ncs: prevA.ncs + ncsV,
    });
  }

  for (const v of abertasFiltradas) {
    const conc = mapaConcessao[v.concessao];
    mapaConcessao[v.concessao] = {
      ...conc,
      abertas: conc.abertas + 1,
    };
    const userKey = (v.autor_usuario || v.autor_id || "sem_autor").toLowerCase();
    const prevA = mapaAutor.get(userKey) ?? {
      usuario: v.autor_usuario || "sistema",
      nome: v.autor_nome || v.autor_usuario || "Usuário",
      fechadas: 0,
      abertas: 0,
      ncs: 0,
    };
    mapaAutor.set(userKey, {
      ...prevA,
      abertas: prevA.abertas + 1,
    });
  }

  const totalNcMon = ncSanadas + ncParciais + ncPendentes;
  const taxaSaneamentoNc =
    totalNcMon > 0 ? Math.round((ncSanadas / totalNcMon) * 100) : 0;

  const porAutor = Array.from(mapaAutor.values())
    .sort((a, b) => b.fechadas - a.fechadas || b.abertas - a.abertas)
    .slice(0, 6);

  // Série temporal agrupada por mês/ano (últimos 6 pontos com atividade ou últimos 6 meses)
  const timelineMap = new Map<
    string,
    { label: string; fiscalizacao: number; monitoramento: number }
  >();
  const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
    timelineMap.set(key, { label, fiscalizacao: 0, monitoramento: 0 });
  }
  for (const v of fechadasFiltradas) {
    const iso = extrairDataVistoriaIso(v);
    if (!iso) continue;
    const ym = iso.slice(0, 7);
    const existing = timelineMap.get(ym);
    if (existing) {
      if (v.modalidade === "Monitoramento") existing.monitoramento++;
      else existing.fiscalizacao++;
    } else {
      const mIdx = Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1));
      timelineMap.set(ym, {
        label: `${MESES[mIdx]}/${ym.slice(2, 4)}`,
        fiscalizacao: v.modalidade === "Monitoramento" ? 0 : 1,
        monitoramento: v.modalidade === "Monitoramento" ? 1 : 0,
      });
    }
  }
  const timeline = Array.from(timelineMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([, val]) => val);

  const proximosPrazos = params.prazos
    .filter(
      (p) =>
        !p.concluidoEm &&
        passaFiltroBase(p.concessao, p.modalidade, params.filtros)
    )
    .sort((a, b) => a.dataFinal.localeCompare(b.dataFinal))
    .slice(0, 4);

  return {
    fechadasCount: fechadasFiltradas.length,
    abertasCount: abertasFiltradas.length,
    fiscalizacaoFechadas,
    monitoramentoFechadas,
    prazos: {
      total: prazosFiltrados.length,
      pendentesNoPrazo,
      atrasadosAbertos,
      concluidosAntecipados,
      concluidosNoDia,
      concluidosAtrasados,
      totalAtrasados,
      taxaCumprimentoNoPrazo,
    },
    achados: {
      ncConstatadas,
      paConstatadas,
      ncSurgiram,
      paSurgiram,
      ncSanadas,
      ncParciais,
      ncPendentes,
      ncNaoSanadas: ncPendentes + ncParciais,
      paSanadas,
      paParciais,
      paPendentes,
      paNaoSanadas: paPendentes + paParciais,
      taxaSaneamentoNc,
    },
    porConcessao: [mapaConcessao.CRA, mapaConcessao.CRC, mapaConcessao.SOCICAM],
    porAutor,
    timeline,
    proximosPrazos,
  };
}

export function formatarLabelPeriodo(filtros: PainelFiltrosState): string {
  switch (filtros.periodo) {
    case "mensal":
      return "Mensal (30 dias)";
    case "semestral":
      return "Semestral (6 meses)";
    case "anual":
      return "Anual (12 meses)";
    case "sem_data":
      return "Sem data (Todo período)";
    case "personalizado": {
      const fmt = (iso: string) => {
        const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
      };
      if (filtros.dataInicio && filtros.dataFim) {
        return `${fmt(filtros.dataInicio)} – ${fmt(filtros.dataFim)}`;
      }
      return "Personalizado";
    }
  }
}

import { CategoriaRelatorio, RegistroNcItem, TipoRelatorio } from "../../types/report.types";
import { VistoriaLocalMeta } from "../../services/vistoriasLocalStorage";
import { VistoriaNuvemItem } from "../../services/vistoriasCloudApi";
import {
  contarItensCampoAchado,
  contarNcsEPasDeRegistros,
} from "../../utils/ocorrenciaContagem";

export type VistoriaOrdemData = "desc" | "asc";
export type VistoriaModoVisualizacao = "todos" | "modalidade";

export interface VistoriaGrupoModalidade {
  readonly modalidade: CategoriaRelatorio;
  readonly itens: VistoriaUnificadaItem[];
}

export interface VistoriaGrupoConcessao {
  readonly concessao: TipoRelatorio;
  readonly total: number;
  readonly modalidades: VistoriaGrupoModalidade[];
}

export interface VistoriaUnificadaItem {
  readonly key: string;
  readonly origemTipo: "local" | "nuvem";
  readonly id: string;
  readonly pastaId?: string;
  readonly idFiscalizacao: string;
  readonly concessao: TipoRelatorio;
  readonly modalidade: CategoriaRelatorio;
  readonly autorId?: string;
  readonly autorUsuario: string;
  readonly autorNome: string;
  readonly localOuTrecho: string;
  readonly dataVistoria: string;
  readonly atualizadoEm: string;
  readonly totalFotos: number;
  readonly totalNcs: number;
  readonly totalPas: number;
  readonly statusHandoff?: string;
  readonly rawNuvem?: VistoriaNuvemItem;
  readonly rawLocal?: VistoriaLocalMeta;
}

export interface VistoriaFiltrosState {
  readonly busca: string;
  readonly ordemData: VistoriaOrdemData;
  readonly usuarios: string[];
}

export const VISTORIA_FILTROS_INICIAIS: VistoriaFiltrosState = {
  busca: "",
  ordemData: "desc",
  usuarios: [],
};

export function converterLocalParaItem(meta: VistoriaLocalMeta): VistoriaUnificadaItem {
  return {
    key: `local:${meta.concessao}:${meta.modalidade}:${meta.pastaId}`,
    origemTipo: "local",
    id: meta.id,
    pastaId: meta.pastaId,
    idFiscalizacao: meta.idFiscalizacao,
    concessao: meta.concessao,
    modalidade: meta.modalidade,
    autorUsuario: meta.autorUsuario,
    autorNome: meta.autorNome,
    localOuTrecho: meta.localOuTrecho,
    dataVistoria: meta.dataVistoria,
    atualizadoEm: meta.atualizadoEm,
    totalFotos: meta.totalFotos,
    totalNcs: meta.totalNcs,
    totalPas: meta.totalPas,
    statusHandoff: meta.origem === "nuvem_puxada" ? "puxada_nuvem" : "rascunho_local",
    rawLocal: meta,
  };
}

function contarOcorrenciasNuvem(item: VistoriaNuvemItem): { ncs: number; pas: number } {
  const payload = item.payload_json;
  if (!payload) return { ncs: 0, pas: 0 };

  if (payload.resumo_contagens) {
    return {
      ncs: Number(payload.resumo_contagens.ncs || 0),
      pas: Number(payload.resumo_contagens.pas || 0),
    };
  }

  if (Array.isArray(payload.registros_nc)) {
    return contarNcsEPasDeRegistros(payload.registros_nc as RegistroNcItem[]);
  }

  if (Array.isArray(payload.ocorrencias)) {
    let ncs = 0;
    let pas = 0;
    for (const oc of payload.ocorrencias) {
      const qtdNc = contarItensCampoAchado(oc.nao_conformidade);
      const qtdPa = contarItensCampoAchado(oc.ponto_atencao);
      ncs += qtdNc;
      pas += qtdPa;
      if (qtdNc === 0 && qtdPa === 0) {
        ncs += 1;
      }
    }
    return { ncs, pas };
  }

  return { ncs: 0, pas: 0 };
}

export function converterNuvemParaItem(v: VistoriaNuvemItem): VistoriaUnificadaItem {
  const cab = v.payload_json?.cabecalho || v.payload_json?.fiscalizacoes?.[0];
  const { ncs, pas } = contarOcorrenciasNuvem(v);
  const local = (cab?.Trecho || cab?.Local || cab?.Cidade || "").trim();
  const dataFisc = (cab?.["Data da Fiscalização"] || v.atualizado_em.slice(0, 10)).trim();

  return {
    key: `nuvem:${v.id}`,
    origemTipo: "nuvem",
    id: v.id,
    idFiscalizacao: v.id_fiscalizacao || v.id,
    concessao: v.concessao,
    modalidade: v.modalidade,
    autorId: v.autor_id,
    autorUsuario: v.autor_usuario,
    autorNome: v.autor_nome || v.autor_usuario,
    localOuTrecho: local,
    dataVistoria: dataFisc,
    atualizadoEm: v.atualizado_em,
    totalFotos: v.total_fotos,
    totalNcs: ncs,
    totalPas: pas,
    statusHandoff: v.status_handoff,
    rawNuvem: v,
  };
}

function normalizarDataIsoCurta(raw: string): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const br = val.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return "";
}

function obterTimestampOrdenacao(item: VistoriaUnificadaItem): number {
  const atualizadoMs = Date.parse(item.atualizadoEm || "");
  if (Number.isFinite(atualizadoMs) && atualizadoMs > 0) return atualizadoMs;
  const dataIso = normalizarDataIsoCurta(item.dataVistoria);
  if (dataIso) {
    const dataMs = Date.parse(`${dataIso}T12:00:00Z`);
    if (Number.isFinite(dataMs)) return dataMs;
  }
  return 0;
}

export function filtrarEOrdenarVistorias(
  itens: VistoriaUnificadaItem[],
  filtros: VistoriaFiltrosState
): VistoriaUnificadaItem[] {
  const q = filtros.busca.trim().toLowerCase();

  const filtrados = itens.filter((item) => {
    if (
      filtros.usuarios.length > 0 &&
      !filtros.usuarios.some(
        (u) => u.toLowerCase() === item.autorUsuario.toLowerCase()
      )
    ) {
      return false;
    }

    if (!q) return true;
    return (
      item.idFiscalizacao.toLowerCase().includes(q) ||
      item.localOuTrecho.toLowerCase().includes(q) ||
      item.autorNome.toLowerCase().includes(q) ||
      item.autorUsuario.toLowerCase().includes(q) ||
      item.concessao.toLowerCase().includes(q) ||
      item.modalidade.toLowerCase().includes(q)
    );
  });

  return [...filtrados].sort((a, b) => {
    const diff = obterTimestampOrdenacao(b) - obterTimestampOrdenacao(a);
    if (diff !== 0) {
      return filtros.ordemData === "desc" ? diff : -diff;
    }
    const updDiff =
      (Date.parse(b.atualizadoEm || "") || 0) -
      (Date.parse(a.atualizadoEm || "") || 0);
    return filtros.ordemData === "desc" ? updDiff : -updDiff;
  });
}

export function extrairAutoresDisponiveis(
  itens: VistoriaUnificadaItem[]
): Array<{ usuario: string; nome: string; total: number }> {
  const map = new Map<string, { usuario: string; nome: string; total: number }>();
  for (const item of itens) {
    const key = item.autorUsuario.toLowerCase();
    const cur = map.get(key);
    if (cur) {
      cur.total += 1;
    } else {
      map.set(key, {
        usuario: item.autorUsuario,
        nome: item.autorNome || item.autorUsuario,
        total: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome));
}

const ORDEM_CONCESSOES: readonly TipoRelatorio[] = ["CRA", "CRC", "SOCICAM"];
const ORDEM_MODALIDADES: readonly CategoriaRelatorio[] = [
  "Fiscalização",
  "Monitoramento",
];

export interface VistoriaSubgavetaItem {
  readonly item: VistoriaUnificadaItem;
  readonly labelCompacto: string;
}

export interface VistoriaSubgaveta {
  readonly chave: string;
  readonly titulo: string;
  readonly itens: VistoriaSubgavetaItem[];
}

function extrairAnoParaGavetaFiscalizacao(item: VistoriaUnificadaItem): string {
  const idClean = (item.idFiscalizacao || "").trim();
  const matchIdAno = idClean.match(/^(\d{4})(?:[-_\s]|$)/);
  if (matchIdAno) return matchIdAno[1];

  const dataRaw = (item.dataVistoria || "").trim();
  if (/^\d{4}/.test(dataRaw)) return dataRaw.slice(0, 4);
  const matchBr = dataRaw.match(/^\d{2}\/\d{2}\/(\d{4})/);
  if (matchBr) return matchBr[1];

  const updRaw = (item.atualizadoEm || "").trim();
  if (/^\d{4}/.test(updRaw)) return updRaw.slice(0, 4);

  return "Sem ano";
}

function extrairNumeroFiscalizacao(idFisc: string): string {
  const clean = (idFisc || "").trim();
  const matchDataNum = clean.match(/^\d{4}(?:-\d{2}-\d{2})?[-_](\d+(?:\s*\(\d+\))?)$/);
  if (matchDataNum) return matchDataNum[1];
  const matchSufixoNum = clean.match(/^.+?[-_](\d+(?:\s*\(\d+\))?)$/);
  if (matchSufixoNum) return matchSufixoNum[1];
  return clean || "01";
}

function extrairFiscalizacaoOrigemMonitoramento(item: VistoriaUnificadaItem): string {
  const meta = item.rawNuvem?.payload_json?.documento_anterior_meta as
    | Record<string, unknown>
    | undefined;
  const metaFisc =
    (typeof meta?.id_fiscalizacao === "string" && meta.id_fiscalizacao.trim()) ||
    (typeof meta?.fiscalizacao_origem === "string" && meta.fiscalizacao_origem.trim()) ||
    "";
  if (metaFisc) return metaFisc;

  const idClean = (item.idFiscalizacao || "").trim();
  const matchAnoSeq = idClean.match(/\b(\d{4}-\d{2,3})\b/);
  if (matchAnoSeq) return matchAnoSeq[1];

  const semPrefixoMon = idClean
    .replace(/^\d+\s*[º°]?\s*monitoramento\s*[-–:]?\s*/i, "")
    .replace(/\s*\(\d+\)\s*$/, "")
    .trim();
  return semPrefixoMon || idClean || "Sem referência";
}

function extrairLabelMonitoramento(item: VistoriaUnificadaItem, fallbackIdx: number): string {
  const idClean = (item.idFiscalizacao || "").trim();
  const copiaSuffix = idClean.match(/(\s*\(\d+\))$/)?.[1] || "";

  const meta = item.rawNuvem?.payload_json?.documento_anterior_meta as
    | Record<string, unknown>
    | undefined;
  const nCurrRaw = meta?.N_curr;
  const nCurr =
    typeof nCurrRaw === "number" || (typeof nCurrRaw === "string" && /^\d+$/.test(nCurrRaw.trim()))
      ? Number(nCurrRaw)
      : null;
  if (nCurr && nCurr > 0) {
    return `${nCurr}º Monitoramento${copiaSuffix}`;
  }

  const matchOrdinal = idClean.match(/(\d+)\s*[º°]\s*monitoramento/i);
  if (matchOrdinal) {
    return `${matchOrdinal[1]}º Monitoramento${copiaSuffix}`;
  }

  return `${fallbackIdx + 1}º Monitoramento${copiaSuffix}`;
}

export function agruparItensDaModalidadeEmGavetas(
  modalidade: CategoriaRelatorio,
  itens: VistoriaUnificadaItem[]
): VistoriaSubgaveta[] {
  const mapa = new Map<string, VistoriaUnificadaItem[]>();

  for (const item of itens) {
    const titulo =
      modalidade === "Fiscalização"
        ? extrairAnoParaGavetaFiscalizacao(item)
        : extrairFiscalizacaoOrigemMonitoramento(item);
    const lista = mapa.get(titulo);
    if (lista) {
      lista.push(item);
    } else {
      mapa.set(titulo, [item]);
    }
  }

  const gavetas: VistoriaSubgaveta[] = [];
  for (const [titulo, lista] of mapa.entries()) {
    const ordenados =
      modalidade === "Monitoramento"
        ? [...lista].sort((a, b) => obterTimestampOrdenacao(a) - obterTimestampOrdenacao(b))
        : lista;

    gavetas.push({
      chave: `${modalidade}:${titulo}`,
      titulo,
      itens: ordenados.map((item, idx) => ({
        item,
        labelCompacto:
          modalidade === "Fiscalização"
            ? extrairNumeroFiscalizacao(item.idFiscalizacao)
            : extrairLabelMonitoramento(item, idx),
      })),
    });
  }

  return gavetas;
}

export function agruparVistoriasPorConcessaoEModalidade(
  itens: VistoriaUnificadaItem[]
): VistoriaGrupoConcessao[] {
  const grupos: VistoriaGrupoConcessao[] = [];

  for (const concessao of ORDEM_CONCESSOES) {
    const daConcessao = itens.filter((i) => i.concessao === concessao);
    if (daConcessao.length === 0) continue;

    const modalidades: VistoriaGrupoModalidade[] = [];
    for (const modalidade of ORDEM_MODALIDADES) {
      const daModalidade = daConcessao.filter((i) => i.modalidade === modalidade);
      if (daModalidade.length > 0) {
        modalidades.push({ modalidade, itens: daModalidade });
      }
    }

    if (modalidades.length > 0) {
      grupos.push({
        concessao,
        total: daConcessao.length,
        modalidades,
      });
    }
  }

  return grupos;
}

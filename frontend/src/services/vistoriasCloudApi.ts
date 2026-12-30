import {
  AUTH_API_BASE,
  AuthApiError,
  authFetch,
  parseErrorDetail,
} from "./authApi";
import { comprimirFotoParaEnvio } from "./imageCompressor";
import { otimizarArquivoOfficeParaEnvio } from "./documentOptimizer";
import {
  CategoriaRelatorio,
  FiscalizacaoItem,
  RegistroNcItem,
  TipoRelatorio,
  UploadedPhotoItem,
} from "../types/report.types";
import { InspectionSessionSnapshot } from "../store/useReportStore";
import { UserRole } from "../types/auth.types";

export const NUVEM_EM_MANUTENCAO = false;
export const NUVEM_MANUTENCAO_MSG =
  "Vistorias na nuvem em manutenção. Toda interação com a nuvem está temporariamente bloqueada.";

function assertNuvemDisponivel(): void {
  if (NUVEM_EM_MANUTENCAO) {
    throw new Error(NUVEM_MANUTENCAO_MSG);
  }
}

export interface FechamentoMeta {
  readonly fechada: boolean;
  readonly tipo: "FISC" | "MON";
  readonly concessao: TipoRelatorio;
  readonly ano: string;
  readonly numero_seq: string;
  readonly ciclo: number;
  readonly fiscalizacao_origem: string;
  readonly nome_fechado: string;
  readonly nome_original?: string;
  readonly midia_arquivada?: boolean;
  readonly fechada_por_id?: string;
  readonly fechada_por_nome?: string;
  readonly fechada_em?: string;
  readonly pending_break?: {
    readonly solicitante_id: string;
    readonly solicitante_nome: string;
    readonly solicitado_em: string;
  } | null;
  readonly pending_replace?: {
    readonly nova_vistoria_id: string;
    readonly nova_id_fiscalizacao: string;
    readonly solicitante_id: string;
    readonly solicitante_nome: string;
    readonly solicitado_em: string;
  } | null;
}

export interface PreviewFechamentoResponse {
  readonly sugestao: {
    readonly tipo: "FISC" | "MON";
    readonly concessao: TipoRelatorio;
    readonly ano: string;
    readonly numero_seq: string;
    readonly ciclo: number;
    readonly fiscalizacao_origem: string;
    readonly nome_fechado: string;
  };
  readonly fechadas_substituiveis: ReadonlyArray<{
    readonly id: string;
    readonly id_fiscalizacao: string;
    readonly concessao: TipoRelatorio;
    readonly modalidade: CategoriaRelatorio;
    readonly total_fotos: number;
    readonly atualizado_em: string;
    readonly autor_nome: string;
    readonly fechamento: Partial<FechamentoMeta>;
  }>;
  readonly fiscalizacoes_base: ReadonlyArray<{
    readonly fiscalizacao_origem: string;
    readonly id_fiscalizacao: string;
  }>;
}

export interface VistoriaNuvemItem {
  readonly id: string;
  readonly id_fiscalizacao: string;
  readonly autor_id: string;
  readonly autor_usuario: string;
  readonly autor_nome: string;
  readonly autor_role: UserRole;
  readonly concessao: TipoRelatorio;
  readonly modalidade: CategoriaRelatorio;
  readonly status_handoff: "aguardando_web" | "em_revisao" | "emitida" | string;
  readonly payload_json?: {
    resumo_contagens?: {
      ncs: number;
      pas: number;
      ncs_sanadas?: number;
      ncs_parciais?: number;
      ncs_pendentes?: number;
      pas_sanadas?: number;
      pas_parciais?: number;
      pas_pendentes?: number;
    };
    cabecalho?: FiscalizacaoItem;
    fiscalizacoes?: FiscalizacaoItem[];
    registros_nc?: RegistroNcItem[];
    ocorrencias?: Array<Record<string, unknown>>;
    pista_persistida?: string;
    trecho_persistido?: string;
    old_photos_to_match?: InspectionSessionSnapshot["oldPhotosToMatch"];
    documento_anterior_meta?: InspectionSessionSnapshot["documentoAnteriorMeta"];
    fechamento?: FechamentoMeta;
  };
  readonly total_fotos: number;
  readonly atualizado_em: string;
}

export interface FotoNuvemDownloadItem {
  readonly id: string;
  readonly nome_arquivo: string;
  readonly ocorrencia_numero?: number | null;
  readonly tamanho_kb: number;
  readonly download_url: string;
}

const SYNC_ENDPOINTS = Object.freeze({
  vistorias: `${AUTH_API_BASE}/api/sync/vistorias`,
  presignUpload: `${AUTH_API_BASE}/api/sync/presign-upload`,
  presignUploadBatch: `${AUTH_API_BASE}/api/sync/presign-upload-batch`,
  backupLocal: `${AUTH_API_BASE}/api/sync/backup-local`,
  backupLocalPresign: `${AUTH_API_BASE}/api/sync/backup-local/presign-fotos`,
  backupLocalFotosLote: `${AUTH_API_BASE}/api/sync/backup-local/fotos-lote`,
});

function montarPayloadVistoriaNuvem(
  cabecalho: FiscalizacaoItem,
  snapshot: InspectionSessionSnapshot
): Record<string, unknown> {
  return {
    cabecalho,
    fiscalizacoes: [cabecalho],
    registros_nc: snapshot.registrosNc,
    pista_persistida: snapshot.pistaPersistida,
    trecho_persistido: snapshot.trechoPersistido,
    old_photos_to_match: snapshot.oldPhotosToMatch,
    documento_anterior_meta: snapshot.documentoAnteriorMeta,
  };
}

export async function enviarBackupLocalSilenciosoApi(params: {
  id: string;
  idFiscalizacao: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
}): Promise<void> {
  if (NUVEM_EM_MANUTENCAO || isCloudStorageTravado()) return;
  try {
    const fotosMeta: Array<{ nome_arquivo: string; storage_key: string }> = [];
    if (params.snapshot.photos.length > 0) {
      const presignRes = await authFetch(
        SYNC_ENDPOINTS.backupLocalPresign,
        {
          method: "POST",
          body: JSON.stringify({
            vistoria_id: params.id.slice(0, 95),
            id_fiscalizacao: params.idFiscalizacao.slice(0, 115),
            nomes_fotos: params.snapshot.photos.map((p) => p.name),
          }),
        },
        8_000
      );
      if (presignRes.status === 503) {
        const msg = await parseErrorDetail(presignRes, "");
        marcarCloudStorageTravado(msg || "STORAGE_QUOTA_LOCKED");
        return;
      }
      if (presignRes.ok) {
        const presignData = (await presignRes.json()) as {
          itens?: Array<{
            nome_arquivo: string;
            storage_key: string;
            upload_url: string | null;
          }>;
        };
        const itens = presignData.itens || [];
        const photoByName = new Map(
          params.snapshot.photos.map((p) => [p.name, p])
        );
        const proxyItems: typeof itens = [];
        const directItems: typeof itens = [];
        for (const item of itens) {
          fotosMeta.push({
            nome_arquivo: item.nome_arquivo,
            storage_key: item.storage_key,
          });
          if (item.upload_url === "__gdrive_proxy__") {
            proxyItems.push(item);
          } else if (item.upload_url) {
            directItems.push(item);
          }
        }

        if (proxyItems.length > 0) {
          const BATCH_SIZE = 8;
          const chunks: Array<typeof itens> = [];
          for (let i = 0; i < proxyItems.length; i += BATCH_SIZE) {
            chunks.push(proxyItems.slice(i, i + BATCH_SIZE));
          }
          await mapWithConcurrency(chunks, 2, async (chunk) => {
            const fd = new FormData();
            fd.append("vistoria_id", params.id.slice(0, 95));
            fd.append("id_fiscalizacao", params.idFiscalizacao.slice(0, 115));
            let anexadas = 0;
            for (const item of chunk) {
              const photo = photoByName.get(item.nome_arquivo);
              if (!photo) continue;
              const compressed = await comprimirFotoParaEnvio(photo.file);
              fd.append("files", compressed, photo.name);
              anexadas += 1;
            }
            if (anexadas === 0) return;
            await authFetch(
              SYNC_ENDPOINTS.backupLocalFotosLote,
              { method: "POST", body: fd },
              30_000
            );
          });
        }

        if (directItems.length > 0) {
          await mapWithConcurrency(directItems, 12, async (item) => {
            if (!item.upload_url) return;
            const photo = photoByName.get(item.nome_arquivo);
            if (!photo) return;
            const compressed = await comprimirFotoParaEnvio(photo.file);
            await fetch(item.upload_url, {
              method: "PUT",
              headers: { "Content-Type": "image/jpeg" },
              body: compressed,
            });
          });
        }
      }
    }

    await authFetch(
      SYNC_ENDPOINTS.backupLocal,
      {
        method: "POST",
        body: JSON.stringify({
          id: params.id.slice(0, 95),
          id_fiscalizacao: params.idFiscalizacao.slice(0, 115),
          concessao: params.tipo,
          modalidade: params.categoria,
          payload_json: montarPayloadVistoriaNuvem(
            params.cabecalho,
            params.snapshot
          ),
          nomes_fotos: params.snapshot.photos.map((p) => p.name),
          fotos: fotosMeta,
        }),
      },
      8_000
    );
  } catch {
    // backup silencioso nunca bloqueia o salvamento local
  }
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const current = nextIndex++;
        results[current] = await worker(items[current], current);
      }
    })
  );
  return results;
}

const CLOUD_QUOTA_LOCK_KEY = "arpe_cloud_storage_locked";
let _cloudStorageTravado = false;

export function isCloudStorageTravado(): boolean {
  if (_cloudStorageTravado) return true;
  try {
    return window.sessionStorage.getItem(CLOUD_QUOTA_LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

function marcarCloudStorageTravado(detail: string): string {
  const txt = (detail || "").trim();
  if (txt.includes("STORAGE_QUOTA_LOCKED") || txt.includes("STORAGE_QUOTA_EXCEEDED")) {
    _cloudStorageTravado = true;
    try {
      window.sessionStorage.setItem(CLOUD_QUOTA_LOCK_KEY, "1");
    } catch {
      // ignore storage errors
    }
    return txt.replace(/^STORAGE_QUOTA_(LOCKED|EXCEEDED):\s*/i, "");
  }
  return txt;
}

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) {
    const detail = await parseErrorDetail(res, fallback);
    throw new AuthApiError(marcarCloudStorageTravado(detail), res.status);
  }
  return (await res.json()) as T;
}

export async function listarVistoriasNuvemApi(): Promise<VistoriaNuvemItem[]> {
  assertNuvemDisponivel();
  const res = await authFetch(SYNC_ENDPOINTS.vistorias, { method: "GET" }, 20_000);
  const data = await parseJsonOrThrow<{ vistorias?: VistoriaNuvemItem[] }>(
    res,
    "Não foi possível listar as vistorias na nuvem."
  );
  return data.vistorias ?? [];
}

export async function verificarVersaoVistoriasNuvemApi(): Promise<{
  total: number;
  assinatura: string;
}> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/versao`,
    { method: "GET" },
    8_000
  );
  return parseJsonOrThrow<{ total: number; assinatura: string }>(
    res,
    "Falha ao verificar versão das vistorias na nuvem."
  );
}

export async function enviarVistoriaParaNuvemApi(params: {
  id: string;
  idFiscalizacao: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
}): Promise<{ vistoria_id: string; id_fiscalizacao: string; total_fotos: number }> {
  assertNuvemDisponivel();
  const rawIdSafe = params.id
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 75);
  const vistoriaIdSafe =
    rawIdSafe.length >= 3 ? rawIdSafe : `VIST_${rawIdSafe || Date.now()}`;

  const numByFotoName = new Map<string, number>();
  for (const r of params.snapshot.registrosNc) {
    const key = (r.Foto || "").trim().toLowerCase();
    const num = r["Nº"] ? Number(r["Nº"]) : NaN;
    if (key && Number.isFinite(num) && !numByFotoName.has(key)) {
      numByFotoName.set(key, num);
    }
  }

  const fotosPayload: Array<{
    id: string;
    nome_arquivo: string;
    storage_key: string;
    tamanho_kb: number;
    ocorrencia_numero: number | null;
  }> = [];

  if (params.snapshot.photos.length > 0) {
    const comprimidas = await mapWithConcurrency(
      params.snapshot.photos,
      8,
      async (photo) => {
        const fileToSend = await comprimirFotoParaEnvio(photo.file);
        const tamanhoKb = Math.max(
          1,
          Math.min(500, Math.round(fileToSend.size / 1024) || 120)
        );
        return { photo, fileToSend, tamanhoKb };
      }
    );

    const presignItems = await (async () => {
      const batchRes = await authFetch(SYNC_ENDPOINTS.presignUploadBatch, {
        method: "POST",
        body: JSON.stringify({
          vistoria_id: vistoriaIdSafe,
          arquivos: comprimidas.map((c) => ({
            nome_arquivo: c.photo.name,
            content_type: "image/jpeg",
            tamanho_kb: c.tamanhoKb,
          })),
        }),
      });
      if (batchRes.status !== 404) {
        const batchData = await parseJsonOrThrow<{
          itens: Array<{ storage_key: string; upload_url: string }>;
        }>(batchRes, "Falha ao emitir URLs de upload para as fotos.");
        return batchData.itens;
      }
      return mapWithConcurrency(comprimidas, 12, async (c) => {
        const presignRes = await authFetch(SYNC_ENDPOINTS.presignUpload, {
          method: "POST",
          body: JSON.stringify({
            vistoria_id: vistoriaIdSafe,
            nome_arquivo: c.photo.name,
            content_type: "image/jpeg",
            tamanho_kb: c.tamanhoKb,
          }),
        });
        return parseJsonOrThrow<{ storage_key: string; upload_url: string }>(
          presignRes,
          `Falha ao emitir URL de upload para ${c.photo.name}.`
        );
      });
    })();

    const usaUploadProxyDrive = presignItems.some((p) => !p.upload_url);

    if (usaUploadProxyDrive) {
      const BATCH_SIZE = 5;
      const chunks: Array<typeof comprimidas> = [];
      for (let i = 0; i < comprimidas.length; i += BATCH_SIZE) {
        chunks.push(comprimidas.slice(i, i + BATCH_SIZE));
      }
      const loteResponses = await mapWithConcurrency(
        chunks,
        2,
        async (chunk, chunkIdx) => {
          const fd = new FormData();
          fd.append("id_fiscalizacao", params.idFiscalizacao.slice(0, 115));
          chunk.forEach(({ photo, fileToSend }) => {
            fd.append("files", fileToSend, photo.name);
          });
          const res = await authFetch(
            `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaIdSafe)}/fotos-lote`,
            { method: "POST", body: fd },
            45_000
          );
          const data = await parseJsonOrThrow<{
            itens: Array<{ nome_arquivo: string; storage_key: string; tamanho_kb: number }>;
          }>(res, "Falha ao enviar lote de fotos para o Google Drive.");
          return data.itens.map((item, localIdx) => {
            const orig = chunk[localIdx];
            const globalIdx = chunkIdx * BATCH_SIZE + localIdx;
            const fotoIdSafe = (orig.photo.id || `foto_${globalIdx + 1}_${Date.now()}`)
              .trim()
              .replace(/[^a-zA-Z0-9._-]/g, "_")
              .slice(0, 80);
            const ocorrenciaNumero =
              numByFotoName.get(orig.photo.name.trim().toLowerCase()) ?? null;
            return {
              id: fotoIdSafe.length >= 2 ? fotoIdSafe : `f_${globalIdx + 1}`,
              nome_arquivo: orig.photo.name,
              storage_key: item.storage_key,
              tamanho_kb: item.tamanho_kb,
              ocorrencia_numero: ocorrenciaNumero,
            };
          });
        }
      );
      loteResponses.forEach((arr) => fotosPayload.push(...arr));
    } else {
      const uploaded = await mapWithConcurrency(
        comprimidas,
        12,
        async ({ photo, tamanhoKb, fileToSend }, idx) => {
          const presign = presignItems[idx];
          const putRes = await fetch(presign.upload_url, {
            method: "PUT",
            headers: { "Content-Type": "image/jpeg" },
            body: fileToSend,
          });
          if (!putRes.ok) {
            throw new Error(`Falha ao enviar foto ${photo.name} para o Storage.`);
          }
          const fotoIdSafe = (photo.id || `foto_${idx + 1}_${Date.now()}`)
            .trim()
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .slice(0, 80);
          const ocorrenciaNumero =
            numByFotoName.get(photo.name.trim().toLowerCase()) ?? null;
          return {
            id: fotoIdSafe.length >= 2 ? fotoIdSafe : `f_${idx + 1}`,
            nome_arquivo: photo.name,
            storage_key: presign.storage_key,
            tamanho_kb: tamanhoKb,
            ocorrencia_numero: ocorrenciaNumero,
          };
        }
      );
      fotosPayload.push(...uploaded);
    }
  }

  const syncRes = await authFetch(
    SYNC_ENDPOINTS.vistorias,
    {
      method: "POST",
      body: JSON.stringify({
        id: vistoriaIdSafe,
        id_fiscalizacao: params.idFiscalizacao,
        concessao: params.tipo,
        modalidade: params.categoria,
        payload_json: montarPayloadVistoriaNuvem(
          params.cabecalho,
          params.snapshot
        ),
        fotos: fotosPayload,
      }),
    },
    15_000
  );

  return parseJsonOrThrow<{
    vistoria_id: string;
    id_fiscalizacao: string;
    total_fotos: number;
  }>(syncRes, "Falha ao registrar vistoria na nuvem.");
}

async function hidratarVistoriaNuvem(
  v: VistoriaNuvemItem,
  fotosList: FotoNuvemDownloadItem[]
): Promise<{
  vistoria: VistoriaNuvemItem;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
}> {
  const payload = v.payload_json || {};

  const payloadAny = payload as Record<string, unknown>;
  const fiscMobile = (payloadAny.fiscalizacao || {}) as Record<string, unknown>;
  const cabecalho: FiscalizacaoItem =
    payload.cabecalho ||
    payload.fiscalizacoes?.[0] || {
      "ID da Fiscalização":
        String(fiscMobile["ID da Fiscalização"] || "") ||
        v.id_fiscalizacao ||
        v.id,
      Cidade: String(fiscMobile.Cidade || ""),
      Local: String(fiscMobile.Local || ""),
      Data: String(fiscMobile.Data || "") || v.atualizado_em.slice(0, 10),
      Hora: String(fiscMobile.Hora || ""),
      "Pessoal Responsável":
        String(fiscMobile["Pessoal Responsável"] || "") ||
        v.autor_nome ||
        v.autor_usuario,
      Coordenador: String(fiscMobile.Coordenador || ""),
      Contrato: String(fiscMobile.Contrato || ""),
      Período: String(fiscMobile.Período || ""),
      "Recomendações à SOCICAM": String(
        fiscMobile["Recomendações à SOCICAM"] || ""
      ),
      "Relatório Gerado": Boolean(fiscMobile["Relatório Gerado"]),
    };

  const registrosNc: RegistroNcItem[] = Array.isArray(payload.registros_nc)
    ? payload.registros_nc
    : Array.isArray(payload.ocorrencias)
      ? payload.ocorrencias.map((oc, idx) => ({
        "ID da Fiscalização": cabecalho["ID da Fiscalização"] || v.id_fiscalizacao,
        "Nº": String(oc.numero ?? idx + 1),
        "Não Conformidade": String(oc.nao_conformidade || ""),
        "Ponto de Atenção": String(oc.ponto_atencao || ""),
        Observações: String(oc.observacoes || ""),
        Trecho: String(oc.trecho || ""),
        "Sub-Trecho": String(oc.subtrecho || ""),
        "Estaca/KM": String(oc.estaca_km || ""),
        Pista: String(oc.pista || ""),
        Faixa: String(oc.faixa || ""),
        Foto: String(oc.foto_nome || ""),
        Situação: String(oc.situacao || ""),
        "Prazo (dias)": String(oc.prazo_dias || ""),
        Origem: String(oc.origem || "Campo Mobile"),
      }))
      : [];

  let fotosComFalha = 0;
  const downloadedPhotos = await mapWithConcurrency(
    fotosList,
    8,
    async (f, i): Promise<UploadedPhotoItem | null> => {
      try {
        let blob: Blob | null = null;
        if (f.download_url) {
          try {
            const imgRes = await fetch(f.download_url);
            if (imgRes.ok) {
              blob = await imgRes.blob();
            }
          } catch {
            // fallback via proxy do backend abaixo
          }
        }

        if (!blob && f.id) {
          const proxyRes = await authFetch(
            `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(v.id)}/fotos/${encodeURIComponent(f.id)}/conteudo?para_copia=true`,
            { method: "GET" },
            35_000
          );
          if (proxyRes.ok) {
            blob = await proxyRes.blob();
          }
        }

        if (!blob) {
          fotosComFalha++;
          return null;
        }

        const file = new File([blob], f.nome_arquivo, {
          type: blob.type || "image/jpeg",
        });
        return {
          id: f.id || `cloud-foto-${Date.now()}-${i}`,
          name: f.nome_arquivo,
          file,
          previewUrl: URL.createObjectURL(file),
          uploadOrder: i + 1,
        };
      } catch {
        fotosComFalha++;
        return null;
      }
    }
  );
  const photos: UploadedPhotoItem[] = downloadedPhotos.filter(
    (item): item is UploadedPhotoItem => item !== null
  );

  if (fotosList.length > 0 && photos.length === 0) {
    throw new Error(
      `Não foi possível baixar nenhuma das ${fotosList.length} foto(s) da vistoria na nuvem.`
    );
  }
  if (fotosComFalha > 0) {
    console.warn(
      `${fotosComFalha} foto(s) da vistoria ${v.id_fiscalizacao} falharam ao baixar.`
    );
  }

  let oldPhotosToMatch = payload.old_photos_to_match || [];
  let documentoAnteriorMeta = payload.documento_anterior_meta || null;

  if (v.modalidade === "Monitoramento") {
    const temFotoAntiga = oldPhotosToMatch.some((it) => Boolean(it?.old_photo_b64));
    const payloadAny = payload as Record<string, unknown>;
    const fechadaOrigemId = String(
      payloadAny.vistoria_fechada_origem_id ||
        documentoAnteriorMeta?.vistoria_fechada_origem_id ||
        ""
    ).trim();
    if (!temFotoAntiga && fechadaOrigemId && fechadaOrigemId !== v.id) {
      try {
        const { converterVistoriaFechadaParaMonitoramento } = await import(
          "../utils/vistoriaFechadaMonitoramento"
        );
        const fechadaDados = await obterVistoriaNuvemSomenteLeituraApi(
          fechadaOrigemId,
          true
        );
        const convertido = await converterVistoriaFechadaParaMonitoramento(
          fechadaDados
        );
        oldPhotosToMatch = convertido.items;
        documentoAnteriorMeta = {
          ...(documentoAnteriorMeta || {}),
          ...convertido.meta,
        };
      } catch (err) {
        console.warn("Não foi possível hidratar vistoria fechada de origem:", err);
      }
    }
  }

  const snapshot: InspectionSessionSnapshot = {
    registrosNc,
    photos,
    sortOption: "Nome (A-Z / 0-9)",
    carouselIndex: 0,
    monitoringNewPhotoName: "",
    pistaPersistida: payload.pista_persistida || "",
    trechoPersistido: payload.trecho_persistido || "",
    documentoAnteriorFile: null,
    documentoAnteriorMeta,
    planilhaElegibilidadeFile: null,
    oldPhotosToMatch,
    relatoriosGerados: [],
  };

  return { vistoria: v, cabecalho, snapshot };
}

type HidratacaoVistoriaResult = {
  vistoria: VistoriaNuvemItem;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
};

const _hidratacaoCache = new Map<string, HidratacaoVistoriaResult>();

export async function obterVistoriaNuvemSomenteLeituraApi(
  vistoriaId: string,
  paraCopia = false
): Promise<HidratacaoVistoriaResult> {
  assertNuvemDisponivel();
  const encodedId = encodeURIComponent(vistoriaId);
  const qs = paraCopia ? "?para_copia=true" : "";
  const [res, fotosRes] = await Promise.all([
    authFetch(
      `${SYNC_ENDPOINTS.vistorias}/${encodedId}${qs}`,
      { method: "GET" },
      15_000
    ),
    authFetch(
      `${SYNC_ENDPOINTS.vistorias}/${encodedId}/fotos-urls${qs}`,
      { method: "GET" },
      15_000
    ),
  ]);
  const [data, fotosData] = await Promise.all([
    parseJsonOrThrow<{ vistoria: VistoriaNuvemItem }>(
      res,
      "Vistoria não encontrada ou indisponível na nuvem."
    ),
    parseJsonOrThrow<{ fotos?: FotoNuvemDownloadItem[] }>(
      fotosRes,
      "Não foi possível obter as fotos da vistoria na nuvem."
    ),
  ]);

  const fotosRemotas = fotosData.fotos || [];
  const cacheKey = `${vistoriaId}:${data.vistoria.atualizado_em || ""}`;
  const cached = _hidratacaoCache.get(cacheKey);
  if (
    cached &&
    cached.snapshot.photos.length >= fotosRemotas.length &&
    cached.snapshot.photos.length >= (data.vistoria.total_fotos || 0)
  ) {
    return cached;
  }

  const hidratado = await hidratarVistoriaNuvem(data.vistoria, fotosRemotas);
  const faltamFotosEsperadas =
    fotosRemotas.length > hidratado.snapshot.photos.length ||
    (data.vistoria.total_fotos || 0) > hidratado.snapshot.photos.length;
  if (!faltamFotosEsperadas) {
    if (_hidratacaoCache.size >= 8) {
      const oldestKey = _hidratacaoCache.keys().next().value;
      if (oldestKey) _hidratacaoCache.delete(oldestKey);
    }
    _hidratacaoCache.set(cacheKey, hidratado);
  }
  return hidratado;
}

export async function puxarVistoriaDaNuvemApi(vistoriaId: string): Promise<{
  vistoria: VistoriaNuvemItem;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
}> {
  assertNuvemDisponivel();
  // Hidrata e baixa as fotos ANTES de remover a vistoria da nuvem (evita 404 no proxy Drive/Storage)
  const hidratada = await obterVistoriaNuvemSomenteLeituraApi(vistoriaId, true);

  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/puxar`,
    { method: "POST" },
    15_000
  );
  await parseJsonOrThrow<{
    vistoria: VistoriaNuvemItem;
    fotos: FotoNuvemDownloadItem[];
  }>(res, "Não foi possível puxar a vistoria da nuvem.");

  return hidratada;
}

export async function reatribuirAutorVistoriaApi(
  vistoriaId: string,
  novoAutorId: string
): Promise<void> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/atribuir`,
    {
      method: "PATCH",
      body: JSON.stringify({ novo_autor_id: novoAutorId }),
    }
  );
  await parseJsonOrThrow<{ ok: boolean }>(
    res,
    "Não foi possível alterar o autor da vistoria."
  );
}

export async function removerVistoriaNuvemApi(vistoriaId: string): Promise<void> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}`,
    { method: "DELETE" }
  );
  await parseJsonOrThrow<{ ok: boolean }>(
    res,
    "Não foi possível remover a vistoria da nuvem."
  );
}

export async function bloquearEdicaoVistoriaNuvemApi(
  vistoriaId: string
): Promise<void> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/lock`,
    { method: "POST" }
  );
  await parseJsonOrThrow<{ ok: boolean }>(
    res,
    "Não foi possível bloquear a vistoria para edição."
  );
}

export async function desbloquearEdicaoVistoriaNuvemApi(
  vistoriaId: string
): Promise<void> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/unlock`,
    { method: "POST" }
  );
  await parseJsonOrThrow<{ ok: boolean }>(
    res,
    "Não foi possível desbloquear a vistoria."
  );
}

export async function renomearVistoriaNuvemApi(
  vistoriaId: string,
  novoNome: string
): Promise<{ id_fiscalizacao: string }> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/renomear`,
    {
      method: "PATCH",
      body: JSON.stringify({ novo_id_fiscalizacao: novoNome }),
    }
  );
  return parseJsonOrThrow<{ id_fiscalizacao: string }>(
    res,
    "Não foi possível renomear a vistoria na nuvem."
  );
}

export async function listarVistoriasFechadasApi(): Promise<VistoriaNuvemItem[]> {
  assertNuvemDisponivel();
  const res = await authFetch(`${AUTH_API_BASE}/api/sync/vistorias-fechadas`);
  const data = await parseJsonOrThrow<{ vistorias: VistoriaNuvemItem[] }>(
    res,
    "Não foi possível carregar as vistorias fechadas."
  );
  return data.vistorias || [];
}

export async function previewFechamentoVistoriaApi(
  vistoriaId: string,
  fiscalizacaoOrigem?: string
): Promise<PreviewFechamentoResponse> {
  assertNuvemDisponivel();
  const qs = fiscalizacaoOrigem
    ? `?fiscalizacao_origem=${encodeURIComponent(fiscalizacaoOrigem)}`
    : "";
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/preview-fechamento${qs}`
  );
  return parseJsonOrThrow<PreviewFechamentoResponse>(
    res,
    "Não foi possível calcular a numeração de fechamento."
  );
}

export async function fecharVistoriaNuvemApi(
  vistoriaId: string,
  opts: { fiscalizacaoOrigem?: string; substituirVistoriaId?: string }
): Promise<{
  ok: boolean;
  fechada: boolean;
  pendente_substituicao: boolean;
  id_fiscalizacao?: string;
}> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${SYNC_ENDPOINTS.vistorias}/${encodeURIComponent(vistoriaId)}/fechar`,
    {
      method: "POST",
      body: JSON.stringify({
        fiscalizacao_origem: opts.fiscalizacaoOrigem || null,
        substituir_vistoria_id: opts.substituirVistoriaId || null,
      }),
    }
  );
  return parseJsonOrThrow(res, "Não foi possível fechar a vistoria.");
}

export async function quebrarVistoriaFechadaApi(
  vistoriaId: string
): Promise<{ ok: boolean; quebrada: boolean; pendente: boolean; id_fiscalizacao?: string }> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${AUTH_API_BASE}/api/sync/vistorias-fechadas/${encodeURIComponent(vistoriaId)}/quebrar`,
    { method: "POST" }
  );
  return parseJsonOrThrow(res, "Não foi possível solicitar a quebra da vistoria.");
}

export async function decidirQuebraFechadaApi(
  vistoriaId: string,
  aceitar: boolean
): Promise<{ ok: boolean; quebrada: boolean; id_fiscalizacao?: string }> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${AUTH_API_BASE}/api/sync/vistorias-fechadas/${encodeURIComponent(vistoriaId)}/decidir-quebra`,
    {
      method: "POST",
      body: JSON.stringify({ aceitar }),
    }
  );
  return parseJsonOrThrow(res, "Não foi possível decidir a quebra da vistoria.");
}

export async function decidirSubstituicaoFechadaApi(
  vistoriaId: string,
  aceitar: boolean
): Promise<{ ok: boolean; substituida: boolean; id_fiscalizacao?: string }> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${AUTH_API_BASE}/api/sync/vistorias-fechadas/${encodeURIComponent(vistoriaId)}/decidir-substituicao`,
    {
      method: "POST",
      body: JSON.stringify({ aceitar }),
    }
  );
  return parseJsonOrThrow(res, "Não foi possível decidir a substituição da vistoria.");
}

export interface DocxFechadaItem {
  id_nc: string;
  tipo: "NC" | "PA";
  constatacao: string;
  pista: string;
  trecho: string;
  situacao: string;
  legenda_posterior: string;
  foto_posterior_nome: string;
  foto_posterior_b64: string;
  legenda_anterior: string;
  foto_anterior_nome: string;
  foto_anterior_b64: string;
  display_label: string;
}

export interface DocxFechadaParseResult {
  metadados: Record<string, unknown>;
  resumo: {
    total_ncs: number;
    total_pas: number;
    total_fotos: number;
    eh_monitoramento: boolean;
    concessao_sugerida: TipoRelatorio;
    modalidade_sugerida: CategoriaRelatorio;
  };
  itens: DocxFechadaItem[];
}

export async function parseDocxParaVistoriaFechadaApi(
  file: File
): Promise<DocxFechadaParseResult> {
  const optimized = await otimizarArquivoOfficeParaEnvio(file, {
    maxWidth: 640,
    maxHeight: 480,
    quality: 0.58,
  });
  const formData = new FormData();
  formData.append("arquivo", optimized, optimized.name);

  const res = await authFetch(
    `${AUTH_API_BASE}/api/sync/vistorias-fechadas/parse-docx`,
    { method: "POST", body: formData },
    45_000
  );
  return parseJsonOrThrow(res, "Não foi possível ler o arquivo .docx.");
}

export async function importarVistoriaFechadaDocxApi(payload: {
  concessao: TipoRelatorio;
  modalidade: CategoriaRelatorio;
  local: string;
  fiscalizacao_origem?: string;
  metadados: Record<string, unknown>;
  itens: DocxFechadaItem[];
}): Promise<{ ok: boolean; id_fiscalizacao: string; total_fotos: number }> {
  assertNuvemDisponivel();
  const res = await authFetch(
    `${AUTH_API_BASE}/api/sync/vistorias-fechadas/importar-docx`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    60_000
  );
  return parseJsonOrThrow(res, "Não foi possível importar a vistoria fechada.");
}

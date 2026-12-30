import {
  CategoriaRelatorio,
  FiscalizacaoItem,
  RegistroNcItem,
  TipoRelatorio,
  UploadedPhotoItem,
} from "../types/report.types";
import {
  extractActiveSessionSnapshot,
  InspectionSessionSnapshot,
  ModalityWorkspaceState,
} from "../store/useReportStore";
import { enviarBackupLocalSilenciosoApi } from "./vistoriasCloudApi";
import { contarNcsEPasDeRegistros } from "../utils/ocorrenciaContagem";
import {
  lerMidiasDePasta,
  obterPastaModalidade,
  salvarHandleIndexedDB,
  salvarSessaoEmPasta,
  sanitizarNomePastaId,
} from "./localDirectoryStorage";

export interface VistoriaLocalMeta {
  readonly id: string;
  readonly pastaId: string;
  readonly idFiscalizacao: string;
  readonly concessao: TipoRelatorio;
  readonly modalidade: CategoriaRelatorio;
  readonly autorUsuario: string;
  readonly autorNome: string;
  readonly localOuTrecho: string;
  readonly dataVistoria: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly totalFotos: number;
  readonly totalNcs: number;
  readonly totalPas: number;
  readonly origem: "local" | "nuvem_puxada";
}

export interface VistoriaLocalCompleta {
  readonly meta: VistoriaLocalMeta;
  readonly cabecalho: FiscalizacaoItem;
  readonly snapshot: InspectionSessionSnapshot;
}

const CONCESSOES: readonly TipoRelatorio[] = ["CRA", "CRC", "SOCICAM"];
const MODALIDADES: readonly CategoriaRelatorio[] = ["Fiscalização", "Monitoramento"];

function normalizarNomeModalidadePasta(modalidade: CategoriaRelatorio): string {
  return modalidade === "Fiscalização" ? "Fiscalizacao" : "Monitoramento";
}

function extrairLocalOuTrecho(cabecalho: FiscalizacaoItem | null): string {
  if (!cabecalho) return "";
  return (
    cabecalho.Trecho ||
    cabecalho.Local ||
    cabecalho.Cidade ||
    ""
  ).trim();
}

function extrairDataVistoria(cabecalho: FiscalizacaoItem | null): string {
  if (!cabecalho) return "";
  return (cabecalho["Data da Fiscalização"] || "").trim();
}

async function obterPastaVistoriaUsuario(
  dirHandle: FileSystemDirectoryHandle,
  usuario: string,
  tipo: TipoRelatorio,
  categoria: CategoriaRelatorio,
  pastaId: string,
  create: boolean
): Promise<FileSystemDirectoryHandle> {
  if (!create) {
    try {
      const usuariosDir = await dirHandle.getDirectoryHandle("usuarios", { create: false });
      const userDir = await usuariosDir.getDirectoryHandle(
        sanitizarNomePastaId(usuario.toLowerCase()),
        { create: false }
      );
      const concDir = await userDir.getDirectoryHandle(tipo, { create: false });
      const modDir = await concDir.getDirectoryHandle(
        normalizarNomeModalidadePasta(categoria),
        { create: false }
      );
      return await modDir.getDirectoryHandle(pastaId, { create: false });
    } catch {
      const pastaModNome = obterPastaModalidade(tipo, categoria);
      const modDir = await dirHandle.getDirectoryHandle(pastaModNome, { create: false });
      if (pastaId === pastaModNome) return modDir;
      return await modDir.getDirectoryHandle(pastaId, { create: false });
    }
  }

  const usuariosDir = await dirHandle.getDirectoryHandle("usuarios", { create });
  const userDir = await usuariosDir.getDirectoryHandle(
    sanitizarNomePastaId(usuario.toLowerCase()),
    { create }
  );
  const concDir = await userDir.getDirectoryHandle(tipo, { create });
  const modDir = await concDir.getDirectoryHandle(
    normalizarNomeModalidadePasta(categoria),
    { create }
  );
  return modDir.getDirectoryHandle(pastaId, { create });
}

/**
 * Salva uma vistoria individual dentro de:
 * geradorBD/usuarios/<usuario>/<CRA|CRC|SOCICAM>/<Fiscalizacao|Monitoramento>/<id>/
 */
export async function salvarVistoriaLocalUsuario(params: {
  dirHandle: FileSystemDirectoryHandle;
  usuario: string;
  autorNome: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
  origem?: "local" | "nuvem_puxada";
  vistoriaIdExterno?: string;
}): Promise<VistoriaLocalMeta> {
  const idFisc = (params.cabecalho["ID da Fiscalização"] || "RASCUNHO").trim();
  const pastaId = sanitizarNomePastaId(params.vistoriaIdExterno || idFisc);
  const sessDir = await obterPastaVistoriaUsuario(
    params.dirHandle,
    params.usuario,
    params.tipo,
    params.categoria,
    pastaId,
    true
  );

  await salvarSessaoEmPasta(
    sessDir,
    params.tipo,
    params.categoria,
    obterPastaModalidade(params.tipo, params.categoria),
    {
      id: idFisc,
      pasta: pastaId,
      header: params.cabecalho,
      snapshot: params.snapshot,
    }
  );

  // Preserva criadoEm anterior se já existir meta.json
  let criadoEm = new Date().toISOString();
  try {
    const oldMetaFile = await (
      await sessDir.getFileHandle("meta.json", { create: false })
    ).getFile();
    const oldMeta = JSON.parse(await oldMetaFile.text()) as Partial<VistoriaLocalMeta>;
    if (oldMeta.criadoEm) criadoEm = oldMeta.criadoEm;
  } catch {
    // primeira gravação
  }

  const { ncs, pas } = contarNcsEPasDeRegistros(params.snapshot.registrosNc);
  const meta: VistoriaLocalMeta = {
    id: params.vistoriaIdExterno || idFisc,
    pastaId,
    idFiscalizacao: idFisc,
    concessao: params.tipo,
    modalidade: params.categoria,
    autorUsuario: params.usuario,
    autorNome: params.autorNome || params.usuario,
    localOuTrecho: extrairLocalOuTrecho(params.cabecalho),
    dataVistoria: extrairDataVistoria(params.cabecalho),
    criadoEm,
    atualizadoEm: new Date().toISOString(),
    totalFotos: params.snapshot.photos.length,
    totalNcs: ncs,
    totalPas: pas,
    origem: params.origem || "local",
  };

  const metaHandle = await sessDir.getFileHandle("meta.json", { create: true });
  const wr = await (metaHandle as any).createWritable();
  await wr.write(JSON.stringify(meta, null, 2));
  await wr.close();

  await salvarHandleIndexedDB(params.dirHandle);
  notificarVistoriasLocaisAtualizadas();
  return meta;
}

export const LOCAL_VISTORIAS_UPDATED_EVENT = "arpe:local-vistorias-updated";

export function notificarVistoriasLocaisAtualizadas(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LOCAL_VISTORIAS_UPDATED_EVENT));
  }
}

/**
 * Salva a vistoria ativa atual do Gerador diretamente na pasta do usuário.
 */
export async function salvarWorkspaceAtivoComoVistoriaLocal(params: {
  dirHandle: FileSystemDirectoryHandle;
  usuario: string;
  autorNome: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  workspace: ModalityWorkspaceState;
  vistoriaIdExterno?: string;
}): Promise<VistoriaLocalMeta> {
  const { workspace } = params;
  const idx = Math.max(
    0,
    Math.min(workspace.activeFiscalizacaoIndex, Math.max(0, workspace.fiscalizacoes.length - 1))
  );
  const cabecalho = workspace.fiscalizacoes[idx];
  if (!cabecalho || !(cabecalho["ID da Fiscalização"] || "").trim()) {
    throw new Error("Preencha os Dados Gerais (ID da Fiscalização) antes de salvar a vistoria.");
  }
  const snapshot = extractActiveSessionSnapshot(workspace);
  return salvarVistoriaLocalUsuario({
    dirHandle: params.dirHandle,
    usuario: params.usuario,
    autorNome: params.autorNome,
    tipo: params.tipo,
    categoria: params.categoria,
    cabecalho,
    snapshot,
    origem: "local",
    vistoriaIdExterno: params.vistoriaIdExterno,
  });
}

async function lerMetaDePastaSessao(
  sessDir: FileSystemDirectoryHandle,
  pastaId: string,
  conc: TipoRelatorio,
  mod: CategoriaRelatorio,
  usuario: string
): Promise<VistoriaLocalMeta | null> {
  try {
    const metaFile = await (
      await sessDir.getFileHandle("meta.json", { create: false })
    ).getFile();
    return JSON.parse(await metaFile.text()) as VistoriaLocalMeta;
  } catch {
    try {
      const estadoDir = await sessDir.getDirectoryHandle("estado", { create: false });
      const estadoFile = await (
        await estadoDir.getFileHandle("estado.json", { create: false })
      ).getFile();
      const payload = JSON.parse(await estadoFile.text());
      const cabecalho = (payload.cabecalho || {}) as FiscalizacaoItem;
      const regs = (payload.temp_nc || []) as RegistroNcItem[];
      const { ncs, pas } = contarNcsEPasDeRegistros(regs);
      return {
        id: String(payload.id_sessao || pastaId),
        pastaId,
        idFiscalizacao: String(cabecalho["ID da Fiscalização"] || pastaId),
        concessao: conc,
        modalidade: mod,
        autorUsuario: usuario,
        autorNome: usuario,
        localOuTrecho: extrairLocalOuTrecho(cabecalho),
        dataVistoria: extrairDataVistoria(cabecalho),
        criadoEm: payload.salvo_em || new Date().toISOString(),
        atualizadoEm: payload.salvo_em || new Date().toISOString(),
        totalFotos: Array.isArray(payload.meta_fotos) ? payload.meta_fotos.length : 0,
        totalNcs: ncs,
        totalPas: pas,
        origem: "local",
      };
    } catch {
      return null;
    }
  }
}

function comTimeoutLista<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: number | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer !== undefined) window.clearTimeout(timer);
    }),
    new Promise<T>((resolve) => {
      timer = window.setTimeout(() => resolve(fallback), ms);
    }),
  ]);
}

/**
 * Varre geradorBD/usuarios/<usuario>/<concessao>/<modalidade>/<id>/
 * e também geradorBD/<tipo_modalidade>/<id>/ (salvos pelo Gerador).
 */
export async function listarVistoriasLocaisUsuario(
  dirHandle: FileSystemDirectoryHandle,
  usuario: string
): Promise<VistoriaLocalMeta[]> {
  return comTimeoutLista(
    listarVistoriasLocaisUsuarioInterno(dirHandle, usuario),
    6000,
    []
  );
}

async function listarVistoriasLocaisUsuarioInterno(
  dirHandle: FileSystemDirectoryHandle,
  usuario: string
): Promise<VistoriaLocalMeta[]> {
  const lista: VistoriaLocalMeta[] = [];
  const chavesVistas = new Set<string>();

  const adicionarSeNovo = (meta: VistoriaLocalMeta | null) => {
    if (!meta) return;
    const chave = `${meta.concessao}:${meta.modalidade}:${meta.pastaId}`.toLowerCase();
    if (chavesVistas.has(chave)) return;
    chavesVistas.add(chave);
    lista.push(meta);
  };

  try {
    const usuariosDir = await dirHandle.getDirectoryHandle("usuarios", { create: false });
    const userDir = await usuariosDir.getDirectoryHandle(
      sanitizarNomePastaId(usuario.toLowerCase()),
      { create: false }
    );

    for (const conc of CONCESSOES) {
      let concDir: FileSystemDirectoryHandle;
      try {
        concDir = await userDir.getDirectoryHandle(conc, { create: false });
      } catch {
        continue;
      }

      for (const mod of MODALIDADES) {
        let modDir: FileSystemDirectoryHandle;
        try {
          modDir = await concDir.getDirectoryHandle(normalizarNomeModalidadePasta(mod), {
            create: false,
          });
        } catch {
          continue;
        }

        for await (const [pastaId, entry] of (modDir as any).entries()) {
          if (entry.kind !== "directory") continue;
          const meta = await lerMetaDePastaSessao(
            entry as FileSystemDirectoryHandle,
            pastaId,
            conc,
            mod,
            usuario
          );
          adicionarSeNovo(meta);
        }
      }
    }
  } catch {
    // pasta usuarios/<usuario> ainda não existe
  }

  // Fallback: pastas salvas diretamente pelo Gerador em geradorBD/<tipo_modalidade>/<id>/
  for (const conc of CONCESSOES) {
    for (const mod of MODALIDADES) {
      const pastaModNome = obterPastaModalidade(conc, mod);
      let modDir: FileSystemDirectoryHandle;
      try {
        modDir = await dirHandle.getDirectoryHandle(pastaModNome, { create: false });
      } catch {
        continue;
      }

      for await (const [pastaId, entry] of (modDir as any).entries()) {
        if (entry.kind !== "directory") continue;
        if (pastaId === "estado") {
          const meta = await lerMetaDePastaSessao(modDir, pastaModNome, conc, mod, usuario);
          adicionarSeNovo(meta);
          continue;
        }
        const meta = await lerMetaDePastaSessao(
          entry as FileSystemDirectoryHandle,
          pastaId,
          conc,
          mod,
          usuario
        );
        adicionarSeNovo(meta);
      }
    }
  }

  return lista.sort(
    (a, b) => new Date(b.atualizadoEm).getTime() - new Date(a.atualizadoEm).getTime()
  );
}

/**
 * Carrega uma vistoria local completa (estado + fotos + anexos reais do disco).
 */
export async function carregarVistoriaLocalCompleta(params: {
  dirHandle: FileSystemDirectoryHandle;
  usuario: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  pastaId: string;
}): Promise<VistoriaLocalCompleta> {
  const sessDir = await obterPastaVistoriaUsuario(
    params.dirHandle,
    params.usuario,
    params.tipo,
    params.categoria,
    params.pastaId,
    false
  );

  const estadoDir = await sessDir.getDirectoryHandle("estado", { create: false });
  const estadoFile = await (
    await estadoDir.getFileHandle("estado.json", { create: false })
  ).getFile();
  const payload = JSON.parse(await estadoFile.text());
  const midias = await lerMidiasDePasta(sessDir, payload);

  let meta: VistoriaLocalMeta;
  try {
    const metaFile = await (
      await sessDir.getFileHandle("meta.json", { create: false })
    ).getFile();
    meta = JSON.parse(await metaFile.text()) as VistoriaLocalMeta;
  } catch {
    const cab = (payload.cabecalho || {}) as FiscalizacaoItem;
    const regs = (payload.temp_nc || []) as RegistroNcItem[];
    const { ncs, pas } = contarNcsEPasDeRegistros(regs);
    meta = {
      id: String(payload.id_sessao || params.pastaId),
      pastaId: params.pastaId,
      idFiscalizacao: String(cab["ID da Fiscalização"] || params.pastaId),
      concessao: params.tipo,
      modalidade: params.categoria,
      autorUsuario: params.usuario,
      autorNome: params.usuario,
      localOuTrecho: extrairLocalOuTrecho(cab),
      dataVistoria: extrairDataVistoria(cab),
      criadoEm: payload.salvo_em || new Date().toISOString(),
      atualizadoEm: payload.salvo_em || new Date().toISOString(),
      totalFotos: midias.photos.length,
      totalNcs: ncs,
      totalPas: pas,
      origem: "local",
    };
  }

  const cabecalho: FiscalizacaoItem = payload.cabecalho || {
    "ID da Fiscalização": meta.idFiscalizacao,
    Cidade: "",
    Local: meta.localOuTrecho,
    "Data da Fiscalização": meta.dataVistoria,
    "Hora da Fiscalização": "",
    "Responsável Técnico": "",
    Coordenador: "",
    Contrato: "",
    "Tipo de Fiscalização": params.categoria,
  };

  const snapshot: InspectionSessionSnapshot = {
    registrosNc: payload.temp_nc || [],
    photos: midias.photos,
    sortOption: payload.sort_option || "Nome (A-Z / 0-9)",
    carouselIndex: typeof payload.carousel_index === "number" ? payload.carousel_index : 0,
    monitoringNewPhotoName: payload.monitoring_new_photo_name || "",
    pistaPersistida: payload.pista_persistida || "",
    trechoPersistido: payload.trecho_persistido || "",
    documentoAnteriorFile: midias.documentoAnteriorFile,
    documentoAnteriorMeta: payload.documento_anterior_meta || null,
    planilhaElegibilidadeFile: midias.planilhaElegibilidadeFile,
    oldPhotosToMatch: payload.old_photos_to_match || [],
    relatoriosGerados: [],
  };

  return { meta, cabecalho, snapshot };
}

export async function removerVistoriaLocalUsuario(params: {
  dirHandle: FileSystemDirectoryHandle;
  usuario: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  pastaId: string;
}): Promise<void> {
  try {
    const usuariosDir = await params.dirHandle.getDirectoryHandle("usuarios", { create: false });
    const userDir = await usuariosDir.getDirectoryHandle(
      sanitizarNomePastaId(params.usuario.toLowerCase()),
      { create: false }
    );
    const concDir = await userDir.getDirectoryHandle(params.tipo, { create: false });
    const modDir = await concDir.getDirectoryHandle(
      normalizarNomeModalidadePasta(params.categoria),
      { create: false }
    );
    await (modDir as any).removeEntry(params.pastaId, { recursive: true });
    notificarVistoriasLocaisAtualizadas();
    return;
  } catch {
    const pastaModNome = obterPastaModalidade(params.tipo, params.categoria);
    if (params.pastaId === pastaModNome) {
      await (params.dirHandle as any).removeEntry(pastaModNome, { recursive: true });
      notificarVistoriasLocaisAtualizadas();
      return;
    }
    const modDir = await params.dirHandle.getDirectoryHandle(pastaModNome, { create: false });
    await (modDir as any).removeEntry(params.pastaId, { recursive: true });
    notificarVistoriasLocaisAtualizadas();
  }
}

export function resolverNomeUnicoLocal(
  nomeBase: string,
  nomesExistentes: string[]
): string {
  const base = (nomeBase || "").trim() || "VISTORIA";
  const ocupados = new Set(
    nomesExistentes.map((n) => n.trim().toLowerCase()).filter(Boolean)
  );
  let indice = 1;
  while (true) {
    const candidato = `${base} (${indice})`;
    if (!ocupados.has(candidato.toLowerCase())) return candidato;
    indice++;
  }
}

export async function renomearVistoriaLocalUsuario(params: {
  dirHandle: FileSystemDirectoryHandle;
  usuario: string;
  autorNome: string;
  tipo: TipoRelatorio;
  categoria: CategoriaRelatorio;
  pastaId: string;
  novoNome: string;
}): Promise<VistoriaLocalMeta> {
  const carregada = await carregarVistoriaLocalCompleta({
    dirHandle: params.dirHandle,
    usuario: params.usuario,
    tipo: params.tipo,
    categoria: params.categoria,
    pastaId: params.pastaId,
  });

  const nomeLimpo = params.novoNome.trim() || carregada.meta.idFiscalizacao;
  const novoCabecalho: FiscalizacaoItem = {
    ...carregada.cabecalho,
    "ID da Fiscalização": nomeLimpo,
  };
  const novosRegistros = carregada.snapshot.registrosNc.map((r) => ({
    ...r,
    "ID da Fiscalização": nomeLimpo,
  }));

  return salvarVistoriaLocalUsuario({
    dirHandle: params.dirHandle,
    usuario: params.usuario,
    autorNome: params.autorNome,
    tipo: params.tipo,
    categoria: params.categoria,
    cabecalho: novoCabecalho,
    snapshot: { ...carregada.snapshot, registrosNc: novosRegistros },
    origem: carregada.meta.origem,
    vistoriaIdExterno: params.pastaId,
  });
}

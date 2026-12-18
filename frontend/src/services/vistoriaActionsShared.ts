import JSZip from "jszip";
import { gerarRelatoriosApi } from "./api";
import { solicitarPastaGeradorBD } from "./localDirectoryStorage";
import {
  listarVistoriasLocaisUsuario,
  resolverNomeUnicoLocal,
  salvarVistoriaLocalUsuario,
} from "./vistoriasLocalStorage";
import { obterVistoriaNuvemSomenteLeituraApi } from "./vistoriasCloudApi";
import {
  CategoriaRelatorio,
  FiscalizacaoItem,
  RelatorioGeradoItem,
  TipoRelatorio,
  UploadedPhotoItem,
} from "../types/report.types";
import {
  InspectionSessionSnapshot,
  useReportStore,
} from "../store/useReportStore";

export function downloadBase64Docx(rel: RelatorioGeradoItem): void {
  const byteChars = atob(rel.base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = rel.nome;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function gerarEBaixarRelatorioDeDados(params: {
  concessao: TipoRelatorio;
  modalidade: CategoriaRelatorio;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
}): Promise<number> {
  const { mapSiglas, responsaveis, coordenadores, compressImages } =
    useReportStore.getState();

  if (!params.snapshot.registrosNc.length) {
    throw new Error(
      "Esta vistoria não possui ocorrências registradas para gerar o relatório."
    );
  }

  const res = await gerarRelatoriosApi({
    tipo_relatorio: params.concessao,
    categoria_relatorio: params.modalidade,
    fiscalizacoes: [params.cabecalho],
    registros_nc: params.snapshot.registrosNc,
    photos: params.snapshot.photos,
    oldItems: params.snapshot.oldPhotosToMatch,
    documentoAnteriorFile: params.snapshot.documentoAnteriorFile,
    planilhaElegibilidadeFile: params.snapshot.planilhaElegibilidadeFile,
    customSiglasMap: mapSiglas,
    responsaveis,
    coordenadores,
    compressImages,
  });

  if (!res.relatorios.length) {
    throw new Error("O servidor não retornou nenhum arquivo .docx.");
  }
  for (const rel of res.relatorios) {
    downloadBase64Docx(rel);
  }
  return res.relatorios.length;
}

export async function copiarVistoriaNuvemParaPastaLocal(params: {
  vistoriaId: string;
  idFiscalizacao: string;
  concessao: TipoRelatorio;
  modalidade: CategoriaRelatorio;
  usuario: string;
  autorNome?: string;
}): Promise<{
  novoNome: string;
  nomePasta: string;
  fotosIndisponiveisPorCota?: boolean;
}> {
  const handle = await solicitarPastaGeradorBD(false);
  useReportStore.getState().setPastaLocalStatus(true, handle.name);

  const [locaisExistentes, dados] = await Promise.all([
    listarVistoriasLocaisUsuario(handle, params.usuario),
    obterVistoriaNuvemSomenteLeituraApi(params.vistoriaId, true),
  ]);

  const novoNome = resolverNomeUnicoLocal(
    params.idFiscalizacao,
    locaisExistentes
      .filter(
        (l) =>
          l.concessao === params.concessao &&
          l.modalidade === params.modalidade
      )
      .map((l) => l.idFiscalizacao)
  );

  const novoCabecalho = {
    ...dados.cabecalho,
    "ID da Fiscalização": novoNome,
    "Responsável Técnico": params.autorNome || params.usuario,
  } as FiscalizacaoItem;
  const novosRegistros = dados.snapshot.registrosNc.map((r) => ({
    ...r,
    "ID da Fiscalização": novoNome,
  }));

  await salvarVistoriaLocalUsuario({
    dirHandle: handle,
    usuario: params.usuario,
    autorNome: params.autorNome || params.usuario,
    tipo: params.concessao,
    categoria: params.modalidade,
    cabecalho: novoCabecalho,
    snapshot: { ...dados.snapshot, registrosNc: novosRegistros },
    origem: "local",
  });

  return {
    novoNome,
    nomePasta: handle.name,
    fotosIndisponiveisPorCota: dados.fotosIndisponiveisPorCota,
  };
}

export async function baixarFotosZipDeSnapshot(params: {
  idFiscalizacao: string;
  photos: UploadedPhotoItem[];
}): Promise<number> {
  if (!params.photos.length) {
    throw new Error("Esta vistoria não possui fotos registradas para baixar.");
  }

  const zip = new JSZip();
  const usados = new Set<string>();
  let adicionadas = 0;

  for (let i = 0; i < params.photos.length; i++) {
    const p = params.photos[i];
    let blob: Blob | null = p.file || null;
    if (!blob && p.previewUrl) {
      try {
        const r = await fetch(p.previewUrl);
        if (r.ok) blob = await r.blob();
      } catch {
        // ignora
      }
    }
    if (!blob) continue;

    let nome = (p.name || `foto_${i + 1}.jpg`).replace(/[\\/:*?"<>|]/g, "_");
    if (usados.has(nome.toLowerCase())) {
      const dot = nome.lastIndexOf(".");
      const base = dot > 0 ? nome.slice(0, dot) : nome;
      const ext = dot > 0 ? nome.slice(dot) : ".jpg";
      let k = 2;
      while (usados.has(`${base}_${k}${ext}`.toLowerCase())) k++;
      nome = `${base}_${k}${ext}`;
    }
    usados.add(nome.toLowerCase());
    zip.file(nome, blob);
    adicionadas++;
  }

  if (adicionadas === 0) {
    throw new Error("Não foi possível carregar os arquivos de foto para gerar o .zip.");
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  const nomeZip = `${(params.idFiscalizacao || "vistoria")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")}_fotos.zip`;
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeZip;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return adicionadas;
}

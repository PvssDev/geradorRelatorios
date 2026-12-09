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
}): Promise<{ novoNome: string; nomePasta: string }> {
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

  return { novoNome, nomePasta: handle.name };
}

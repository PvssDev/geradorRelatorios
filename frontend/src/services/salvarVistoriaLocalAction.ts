import { useAuthStore } from "../store/useAuthStore";
import { useReportStore } from "../store/useReportStore";
import { solicitarPastaGeradorBD } from "./localDirectoryStorage";
import {
  listarVistoriasLocaisUsuario,
  salvarWorkspaceAtivoComoVistoriaLocal,
  VistoriaLocalMeta,
} from "./vistoriasLocalStorage";

export async function executarSalvarVistoriaLocalUnificada(): Promise<{
  meta: VistoriaLocalMeta;
  dirName: string;
}> {
  const reportState = useReportStore.getState();
  const perfil = useAuthStore.getState().perfil;
  const {
    tipoRelatorio,
    categoriaRelatorio,
    getActiveWorkspace,
    setPastaLocalStatus,
    setEditingOrigin,
  } = reportState;

  const ws = getActiveWorkspace();
  const activeIdx = Math.max(
    0,
    Math.min(ws.activeFiscalizacaoIndex, Math.max(0, ws.fiscalizacoes.length - 1))
  );
  const activeFisc = ws.fiscalizacoes[activeIdx];
  const activeFiscId = (activeFisc?.["ID da Fiscalização"] || "").trim();

  if (!activeFisc || !activeFiscId) {
    throw new Error(
      "Preencha os Dados Gerais (ID da Fiscalização) antes de salvar."
    );
  }
  if (!perfil?.usuario) {
    throw new Error("Sessão de usuário inválida.");
  }

  const dirHandle = await solicitarPastaGeradorBD(false);
  setPastaLocalStatus(true, dirHandle.name);

  const existentes = await listarVistoriasLocaisUsuario(
    dirHandle,
    perfil.usuario
  );
  const duplicada = existentes.find(
    (e) =>
      e.concessao === tipoRelatorio &&
      e.modalidade === categoriaRelatorio &&
      e.idFiscalizacao.trim().toLowerCase() === activeFiscId.toLowerCase() &&
      e.pastaId !== ws.editingLocalPastaId
  );
  if (duplicada) {
    throw new Error(
      `Já existe outra vistoria local com o ID "${activeFiscId}". Altere o ID antes de salvar.`
    );
  }

  const meta = await salvarWorkspaceAtivoComoVistoriaLocal({
    dirHandle,
    usuario: perfil.usuario,
    autorNome: perfil.nome_completo || perfil.usuario,
    tipo: tipoRelatorio,
    categoria: categoriaRelatorio,
    workspace: ws,
    vistoriaIdExterno: ws.editingLocalPastaId || undefined,
  });

  setEditingOrigin({
    editingLocalPastaId: meta.pastaId,
    editingOrigemTipo: "local",
  });

  return { meta, dirName: dirHandle.name };
}

let _silentSaveQueue: Promise<void> = Promise.resolve();

/**
 * Salva o workspace ativo na pasta local sem exibir toast nem abrir seletor de pasta.
 * Serializa chamadas consecutivas para evitar colisão de escrita no mesmo arquivo.
 */
export function salvarVistoriaLocalSilencioso(): Promise<void> {
  _silentSaveQueue = _silentSaveQueue
    .then(async () => {
      await executarSalvarVistoriaLocalUnificada();
    })
    .catch(() => {
      // salvamento automático silencioso nunca exibe toast ou bloqueia o fluxo
    });
  return _silentSaveQueue;
}

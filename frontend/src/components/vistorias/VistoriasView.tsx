import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ClipboardList,
  FolderCheck,
  FolderOpen,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteModal } from "../Modals";
import { AppTooltip } from "../ui/AppTooltip";
import { SidebarToggleButton } from "../ui/SidebarToggleButton";
import { VistoriaCardSkeleton } from "./VistoriaCardSkeleton";
import { gerarRelatoriosApi } from "../../services/api";
import {
  baixarFotosZipDeSnapshot,
  downloadBase64Docx,
} from "../../services/vistoriaActionsShared";
import {
  solicitarPastaGeradorBD,
  verificarStatusConexaoPasta,
} from "../../services/localDirectoryStorage";
import {
  carregarVistoriaLocalCompleta,
  listarVistoriasLocaisUsuario,
  removerVistoriaLocalUsuario,
  renomearVistoriaLocalUsuario,
  resolverNomeUnicoLocal,
  salvarVistoriaLocalUsuario,
  salvarWorkspaceAtivoComoVistoriaLocal,
  VistoriaLocalCompleta,
} from "../../services/vistoriasLocalStorage";
import { AuthApiError } from "../../services/authApi";
import {
  bloquearEdicaoVistoriaNuvemApi,
  desbloquearEdicaoVistoriaNuvemApi,
  enviarVistoriaParaNuvemApi,
  fecharVistoriaNuvemApi,
  listarVistoriasFechadasApi,
  listarVistoriasNuvemApi,
  obterVistoriaNuvemSomenteLeituraApi,
  puxarVistoriaDaNuvemApi,
  reatribuirAutorVistoriaApi,
  removerVistoriaNuvemApi,
  renomearVistoriaNuvemApi,
} from "../../services/vistoriasCloudApi";
import { useCloudSyncPolling } from "../../hooks/useCloudSyncPolling";
import { useAuthStore } from "../../store/useAuthStore";
import {
  getStateKey,
  ModalityWorkspaceState,
  useReportStore,
} from "../../store/useReportStore";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { RelatorioGeradoItem } from "../../types/report.types";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { ReatribuirAutorModal } from "./ReatribuirAutorModal";
import { FecharVistoriaModal } from "./FecharVistoriaModal";
import { PrazosPanel } from "./PrazosPanel";
import { VistoriasColunaLista } from "./VistoriasColunaLista";
import { VistoriaDetalhesModal } from "./VistoriaDetalhesModal";
import { VistoriasFilterBar } from "./VistoriasFilterBar";
import {
  VISTORIA_FILTROS_INICIAIS,
  VistoriaFiltrosState,
  VistoriaModoVisualizacao,
  VistoriaUnificadaItem,
  converterLocalParaItem,
  converterNuvemParaItem,
  extrairAutoresDisponiveis,
  filtrarEOrdenarVistorias,
} from "./vistoriaTypes";

interface VistoriasViewProps {
  sidebarExpanded?: boolean;
  onToggleDesktopMenu?: () => void;
  onToggleMobileMenu: () => void;
  onOpenInGenerator: () => void;
}

const NUVEM_EM_MANUTENCAO = false;

export const VistoriasView: React.FC<VistoriasViewProps> = ({
  sidebarExpanded = false,
  onToggleDesktopMenu,
  onToggleMobileMenu,
  onOpenInGenerator,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const {
    tipoRelatorio,
    categoriaRelatorio,
    compressImages,
    responsaveis,
    coordenadores,
    mapSiglas,
    pastaLocalConectada,
    nomePastaLocal,
    setPastaLocalStatus,
    setTipoRelatorio,
    setCategoriaRelatorio,
    importarEstadoModalidade,
    workspaces,
  } = useReportStore();

  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);
  const isPerf = isPerformanceModeActive();

  const [filtros, setFiltros] = useState<VistoriaFiltrosState>(
    VISTORIA_FILTROS_INICIAIS
  );
  const [fecharTarget, setFecharTarget] = useState<VistoriaUnificadaItem | null>(
    null
  );
  const [modoVisualizacao, setModoVisualizacao] =
    useState<VistoriaModoVisualizacao>("todos");
  const [locais, setLocais] = useState<VistoriaUnificadaItem[]>([]);
  const [nuvem, setNuvem] = useState<VistoriaUnificadaItem[]>([]);
  const [fechadas, setFechadas] = useState<VistoriaUnificadaItem[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [loadingLocal, setLoadingLocal] = useState(true);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const loading = loadingLocal || loadingCloud;

  const [detalheItem, setDetalheItem] = useState<VistoriaUnificadaItem | null>(null);
  const [detalheLocal, setDetalheLocal] = useState<VistoriaLocalCompleta | null>(null);
  const [reatribuirTarget, setReatribuirTarget] =
    useState<VistoriaUnificadaItem | null>(null);
  const [itemToDelete, setItemToDelete] =
    useState<VistoriaUnificadaItem | null>(null);
  const [pendingOpenItem, setPendingOpenItem] =
    useState<VistoriaUnificadaItem | null>(null);

  const carregarLocais = useCallback(
    async (silencioso = false) => {
      if (!silencioso) setLoadingLocal(true);
      setLocalError(null);
      try {
        const statusPasta = await verificarStatusConexaoPasta();
        setPastaLocalStatus(statusPasta.conectado, statusPasta.nomePasta);

        if (statusPasta.conectado && statusPasta.handle && perfil?.usuario) {
          const metasLocais = await listarVistoriasLocaisUsuario(
            statusPasta.handle,
            perfil.usuario
          );
          setLocais(metasLocais.map(converterLocalParaItem));
        } else {
          setLocais([]);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Não foi possível ler as vistorias locais.";
        setLocalError(msg);
        if (!silencioso) toast.error(msg);
      } finally {
        setLoadingLocal(false);
      }
    },
    [perfil?.usuario, setPastaLocalStatus]
  );

  const ultimaAssinaturaNuvemRef = useCloudSyncPolling(
    () => carregarNuvem(true),
    undefined,
    undefined,
    !NUVEM_EM_MANUTENCAO
  );

  const carregarNuvem = useCallback(async (silencioso = false) => {
    if (NUVEM_EM_MANUTENCAO) {
      setNuvem([]);
      setFechadas([]);
      setCloudError(null);
      setLoadingCloud(false);
      return;
    }
    if (!silencioso) setLoadingCloud(true);
    setCloudError(null);
    try {
      const [cloudList, fechadasList] = await Promise.all([
        listarVistoriasNuvemApi(),
        listarVistoriasFechadasApi().catch(() => []),
      ]);
      setNuvem(cloudList.map(converterNuvemParaItem));
      setFechadas(fechadasList.map(converterNuvemParaItem));
      ultimaAssinaturaNuvemRef.current = cloudList
        .map(
          (r) =>
            `${r.id}:${r.id_fiscalizacao}:${r.status_handoff}:${r.atualizado_em}:${r.autor_id}`
        )
        .join("|");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Não foi possível carregar vistorias da nuvem.";
      setCloudError(msg);
      if (!silencioso) {
        toast.error(msg);
      }
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  const carregarTudo = useCallback(
    async (silencioso = false) => {
      await Promise.allSettled([
        carregarLocais(silencioso),
        carregarNuvem(silencioso),
      ]);
    },
    [carregarLocais, carregarNuvem]
  );

  useEffect(() => {
    void carregarTudo();
  }, [carregarTudo]);

  const handleVincularPasta = async (forcarSeletor = false) => {
    try {
      const handle = await solicitarPastaGeradorBD(
        forcarSeletor,
        perfil?.usuario
      );
      setPastaLocalStatus(true, handle.name);
      toast.success(`Pasta "${handle.name}" conectada e rastreada!`);
      await carregarLocais();
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    }
  };

  const autores = useMemo(
    () => extrairAutoresDisponiveis([...locais, ...nuvem]),
    [locais, nuvem]
  );

  const locaisFiltrados = useMemo(
    () => filtrarEOrdenarVistorias(locais, filtros),
    [locais, filtros]
  );

  const nuvemFiltrados = useMemo(
    () => filtrarEOrdenarVistorias(nuvem, filtros),
    [nuvem, filtros]
  );

  const obterDadosCompletosVistoria = async (item: VistoriaUnificadaItem) => {
    if (item.origemTipo === "local") {
      const handle = await solicitarPastaGeradorBD(false);
      if (!perfil?.usuario || !item.pastaId) {
        throw new Error("Pasta local ou usuário indisponível.");
      }
      return carregarVistoriaLocalCompleta({
        dirHandle: handle,
        usuario: perfil.usuario,
        tipo: item.concessao,
        categoria: item.modalidade,
        pastaId: item.pastaId,
      });
    }

    const nuvemDados = await obterVistoriaNuvemSomenteLeituraApi(item.id, true);
    return {
      cabecalho: nuvemDados.cabecalho,
      snapshot: nuvemDados.snapshot,
    };
  };

  const limparSeRemovidaDaNuvem = (item: VistoriaUnificadaItem, err: unknown) => {
    if (
      item.origemTipo === "nuvem" &&
      err instanceof AuthApiError &&
      err.status === 404
    ) {
      setNuvem((prev) => prev.filter((v) => v.id !== item.id));
    }
  };

  const handleGerarRelatorio = async (item: VistoriaUnificadaItem) => {
    setBusyKey(item.key);
    try {
      const dados = await obterDadosCompletosVistoria(item);
      if (!dados.snapshot.registrosNc.length) {
        toast.error(
          "Esta vistoria não possui ocorrências registradas para gerar o relatório."
        );
        return;
      }

      const esperaFotos =
        item.totalFotos > 0 ||
        dados.snapshot.registrosNc.some((r) => Boolean((r.Foto || "").trim()));
      if (esperaFotos && dados.snapshot.photos.length === 0) {
        toast.error(
          "Nenhuma foto foi carregada para esta vistoria. Verifique se as imagens estão disponíveis no armazenamento antes de gerar o relatório."
        );
        return;
      }

      const res = await gerarRelatoriosApi({
        tipo_relatorio: item.concessao,
        categoria_relatorio: item.modalidade,
        fiscalizacoes: [dados.cabecalho],
        registros_nc: dados.snapshot.registrosNc,
        photos: dados.snapshot.photos,
        oldItems: dados.snapshot.oldPhotosToMatch,
        documentoAnteriorFile: dados.snapshot.documentoAnteriorFile,
        planilhaElegibilidadeFile: dados.snapshot.planilhaElegibilidadeFile,
        customSiglasMap: mapSiglas,
        responsaveis,
        coordenadores,
        compressImages,
      });

      if (!res.relatorios.length) {
        toast.error("O servidor não retornou nenhum arquivo .docx.");
        return;
      }
      for (const rel of res.relatorios) {
        downloadBase64Docx(rel);
      }
      if (res.avisos?.length) {
        toast.warning(res.avisos.join(" | "), { duration: 8000 });
      }
      toast.success(
        `Relatório de ${item.idFiscalizacao} gerado e baixado (${res.relatorios.length} arquivo)!`
      );
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      toast.error(
        err instanceof Error ? err.message : "Falha ao gerar relatório."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleBaixarFotosZip = async (item: VistoriaUnificadaItem) => {
    setBusyKey(item.key);
    try {
      const dados = await obterDadosCompletosVistoria(item);
      const qtd = await baixarFotosZipDeSnapshot({
        idFiscalizacao: item.idFiscalizacao,
        photos: dados.snapshot.photos,
      });
      toast.success(`${qtd} foto(s) de ${item.idFiscalizacao} baixada(s) em .zip!`);
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      toast.error(
        err instanceof Error ? err.message : "Falha ao baixar fotos em .zip."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const workspaceTemEstadoEmAndamento = (
    targetWs?: ModalityWorkspaceState
  ): boolean => {
    if (!targetWs) return false;
    if (
      targetWs.photos.length > 0 ||
      targetWs.registrosNc.length > 0 ||
      targetWs.oldPhotosToMatch.length > 0 ||
      Boolean(targetWs.documentoAnteriorFile)
    ) {
      return true;
    }
    return targetWs.fiscalizacoes.some((f) =>
      Boolean(
        (f["ID da Fiscalização"] || "").trim() ||
        (f.Data || "").trim() ||
        (f.Cidade || "").trim()
      )
    );
  };

  const executarAbrirNoGerador = async (item: VistoriaUnificadaItem) => {
    setBusyKey(item.key);
    try {
      const dados = await obterDadosCompletosVistoria(item);
      setTipoRelatorio(item.concessao);
      setCategoriaRelatorio(item.modalidade);
      importarEstadoModalidade(item.concessao, item.modalidade, {
        fiscalizacoes: [dados.cabecalho],
        activeFiscalizacaoIndex: 0,
        registrosNc: dados.snapshot.registrosNc,
        photos: dados.snapshot.photos,
        pistaPersistida: dados.snapshot.pistaPersistida,
        trechoPersistido: dados.snapshot.trechoPersistido,
        documentoAnteriorFile: dados.snapshot.documentoAnteriorFile,
        documentoAnteriorMeta: dados.snapshot.documentoAnteriorMeta,
        planilhaElegibilidadeFile: dados.snapshot.planilhaElegibilidadeFile,
        oldPhotosToMatch: dados.snapshot.oldPhotosToMatch,
        editingLocalPastaId:
          item.origemTipo === "local" ? item.pastaId || null : null,
        editingCloudId:
          item.origemTipo === "nuvem" ? item.id : item.rawLocal?.id || null,
        editingOrigemTipo: item.origemTipo,
      });
      toast.success(`Vistoria ${item.idFiscalizacao} aberta no Gerador.`);
      onOpenInGenerator();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Falha ao abrir vistoria no Gerador."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleAbrirNoGerador = async (item: VistoriaUnificadaItem) => {
    const latestWorkspaces = useReportStore.getState().workspaces;
    const targetWs = latestWorkspaces[getStateKey(item.concessao, item.modalidade)];
    if (workspaceTemEstadoEmAndamento(targetWs)) {
      setPendingOpenItem(item);
      return;
    }
    await executarAbrirNoGerador(item);
  };

  const handleSalvarExistenteEAbrirNova = async () => {
    if (!pendingOpenItem) return;
    const item = pendingOpenItem;
    const targetWs =
      useReportStore.getState().workspaces[
      getStateKey(item.concessao, item.modalidade)
      ];
    setPendingOpenItem(null);

    if (targetWs && perfil?.usuario) {
      setBusyKey(item.key);
      try {
        const dirHandle = await solicitarPastaGeradorBD(false);
        setPastaLocalStatus(true, dirHandle.name);
        await salvarWorkspaceAtivoComoVistoriaLocal({
          dirHandle,
          usuario: perfil.usuario,
          autorNome: perfil.nome_completo,
          tipo: item.concessao,
          categoria: item.modalidade,
          workspace: targetWs,
          vistoriaIdExterno: targetWs.editingLocalPastaId || undefined,
        });
        toast.success("Estado anterior salvo localmente.");
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          setBusyKey(null);
          return;
        }
        toast.error(
          err instanceof Error
            ? err.message
            : "Não foi possível salvar o estado em andamento."
        );
        setBusyKey(null);
        return;
      }
    }

    await executarAbrirNoGerador(item);
  };

  const handleEnviarParaNuvem = async (item: VistoriaUnificadaItem) => {
    if (NUVEM_EM_MANUTENCAO) {
      toast.info(
        "Vistorias na nuvem em manutenção para troca de banco. Suas vistorias locais permanecem salvas."
      );
      return;
    }
    setBusyKey(item.key);
    try {
      const dados = await obterDadosCompletosVistoria(item);
      await enviarVistoriaParaNuvemApi({
        id: item.id,
        idFiscalizacao: item.idFiscalizacao,
        tipo: item.concessao,
        categoria: item.modalidade,
        cabecalho: dados.cabecalho,
        snapshot: dados.snapshot,
      });
      if (item.origemTipo === "local" && perfil?.usuario && item.pastaId) {
        try {
          const handle = await solicitarPastaGeradorBD(false);
          await removerVistoriaLocalUsuario({
            dirHandle: handle,
            usuario: perfil.usuario,
            tipo: item.concessao,
            categoria: item.modalidade,
            pastaId: item.pastaId,
          });
          setLocais((prev) => prev.filter((l) => l.key !== item.key));
        } catch {
          // remoção local opcional caso o usuário não autorize novamente
        }
      }
      toast.success(
        `Vistoria ${item.idFiscalizacao} enviada para a nuvem e removida do armazenamento local!`
      );
      await carregarTudo(true);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao enviar vistoria para a nuvem."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopiarParaLocal = async (item: VistoriaUnificadaItem) => {
    if (!perfil?.usuario) return;
    setBusyKey(item.key);
    try {
      const handle = await solicitarPastaGeradorBD(false);
      setPastaLocalStatus(true, handle.name);

      const dados =
        item.origemTipo === "nuvem"
          ? await obterVistoriaNuvemSomenteLeituraApi(item.id, true)
          : await obterDadosCompletosVistoria(item);

      const novoNome = resolverNomeUnicoLocal(
        item.idFiscalizacao,
        locais.map((l) => l.idFiscalizacao)
      );
      const novoCabecalho = {
        ...dados.cabecalho,
        "ID da Fiscalização": novoNome,
        "Responsável Técnico": perfil.nome_completo || perfil.usuario,
      };
      const novosRegistros = dados.snapshot.registrosNc.map((r) => ({
        ...r,
        "ID da Fiscalização": novoNome,
      }));

      await salvarVistoriaLocalUsuario({
        dirHandle: handle,
        usuario: perfil.usuario,
        autorNome: perfil.nome_completo,
        tipo: item.concessao,
        categoria: item.modalidade,
        cabecalho: novoCabecalho,
        snapshot: { ...dados.snapshot, registrosNc: novosRegistros },
        origem: "local",
      });
      if ("fotosIndisponiveisPorCota" in dados && dados.fotosIndisponiveisPorCota) {
        toast.warning(
          `Dados da cópia "${novoNome}" salvos no local (${handle.name})! As imagens estão indisponíveis no Cloud Storage — envie as mesmas fotos no Gerador para vinculá-las automaticamente.`
        );
      } else {
        toast.success(
          `Cópia "${novoNome}" salva na sua pasta local (${handle.name})!`
        );
      }
      await carregarLocais(true);
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleIniciarEdicaoNome = async (item: VistoriaUnificadaItem) => {
    if (item.origemTipo !== "nuvem") return;
    try {
      await bloquearEdicaoVistoriaNuvemApi(item.id);
      setNuvem((prev) =>
        prev.map((v) =>
          v.id === item.id ? { ...v, statusHandoff: "em_revisao" } : v
        )
      );
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      toast.error(
        err instanceof Error ? err.message : "Não foi possível entrar em modo edição."
      );
      throw err;
    }
  };

  const handleCancelarEdicaoNome = async (item: VistoriaUnificadaItem) => {
    if (item.origemTipo !== "nuvem") return;
    try {
      await desbloquearEdicaoVistoriaNuvemApi(item.id);
      setNuvem((prev) =>
        prev.map((v) =>
          v.id === item.id ? { ...v, statusHandoff: "aguardando_web" } : v
        )
      );
    } catch {
      // ignora erro ao cancelar
    }
  };

  const handleSalvarNovoNome = async (
    item: VistoriaUnificadaItem,
    novoNome: string
  ) => {
    try {
      if (item.origemTipo === "local") {
        if (!perfil?.usuario || !item.pastaId) return;
        const handle = await solicitarPastaGeradorBD(false);
        const metaAtualizada = await renomearVistoriaLocalUsuario({
          dirHandle: handle,
          usuario: perfil.usuario,
          autorNome: perfil.nome_completo,
          tipo: item.concessao,
          categoria: item.modalidade,
          pastaId: item.pastaId,
          novoNome,
        });
        setLocais((prev) =>
          prev.map((l) =>
            l.key === item.key
              ? { ...l, idFiscalizacao: metaAtualizada.idFiscalizacao }
              : l
          )
        );
        toast.success(`Vistoria renomeada para "${metaAtualizada.idFiscalizacao}".`);
      } else {
        const res = await renomearVistoriaNuvemApi(item.id, novoNome);
        setNuvem((prev) =>
          prev.map((v) =>
            v.id === item.id
              ? {
                ...v,
                idFiscalizacao: res.id_fiscalizacao,
                statusHandoff: "aguardando_web",
              }
              : v
          )
        );
        toast.success(`Vistoria renomeada para "${res.id_fiscalizacao}".`);
      }
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      toast.error(
        err instanceof Error ? err.message : "Falha ao renomear vistoria."
      );
      throw err;
    }
  };

  const handlePuxarParaLocal = async (item: VistoriaUnificadaItem) => {
    if (!perfil?.usuario) return;
    setBusyKey(item.key);
    try {
      const handle = await solicitarPastaGeradorBD(false);
      setPastaLocalStatus(true, handle.name);
      const puxada = await puxarVistoriaDaNuvemApi(item.id);
      await salvarVistoriaLocalUsuario({
        dirHandle: handle,
        usuario: perfil.usuario,
        autorNome: perfil.nome_completo,
        tipo: item.concessao,
        categoria: item.modalidade,
        cabecalho: puxada.cabecalho,
        snapshot: puxada.snapshot,
        origem: "nuvem_puxada",
        vistoriaIdExterno: item.id,
      });
      if (!puxada.mantidaNaNuvem) {
        setNuvem((prev) => prev.filter((v) => v.id !== item.id));
      }
      if (puxada.fotosIndisponiveisPorCota) {
        toast.warning(
          `Dados da vistoria ${item.idFiscalizacao} salvos na pasta local (${handle.name})! As imagens não puderam ser baixadas do Cloud Storage — basta enviar as mesmas fotos no Gerador.`
        );
      } else {
        toast.success(
          `Vistoria ${item.idFiscalizacao} salva na sua pasta local (${handle.name}) e removida da nuvem!`
        );
      }
      await carregarTudo(true);
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemover = async (item: VistoriaUnificadaItem) => {
    setBusyKey(item.key);
    try {
      if (item.origemTipo === "local") {
        if (!perfil?.usuario || !item.pastaId) return;
        const handle = await solicitarPastaGeradorBD(false);
        await removerVistoriaLocalUsuario({
          dirHandle: handle,
          usuario: perfil.usuario,
          tipo: item.concessao,
          categoria: item.modalidade,
          pastaId: item.pastaId,
        });
        toast.success(`Vistoria local ${item.idFiscalizacao} removida.`);
      } else {
        await removerVistoriaNuvemApi(item.id);
        setNuvem((prev) => prev.filter((v) => v.id !== item.id));
        toast.success(`Vistoria ${item.idFiscalizacao} removida da nuvem.`);
      }
      await carregarTudo(true);
    } catch (err) {
      limparSeRemovidaDaNuvem(item, err);
      toast.error(err instanceof Error ? err.message : "Falha ao remover vistoria.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleVerDetalhes = async (item: VistoriaUnificadaItem) => {
    setDetalheItem(item);
    setDetalheLocal(null);
    if (item.origemTipo === "local" && perfil?.usuario && item.pastaId) {
      try {
        const status = await verificarStatusConexaoPasta();
        if (status.conectado && status.handle) {
          const full = await carregarVistoriaLocalCompleta({
            dirHandle: status.handle,
            usuario: perfil.usuario,
            tipo: item.concessao,
            categoria: item.modalidade,
            pastaId: item.pastaId,
          });
          setDetalheLocal(full);
        }
      } catch {
        // usa apenas resumo
      }
    }
  };

  const mostrarFiltroUsuario =
    perfil?.role === "adm" || perfil?.role === "coordenador";

  return (
    <div className="min-h-screen w-full">
      {/* Cabeçalho Sticky da Aba Vistorias */}
      <header className="sticky top-0 z-30 border-b border-[#d8e5f2]/80 bg-white/95 backdrop-blur-md shadow-[0_6px_18px_-6px_rgba(7,29,54,0.10)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 lg:pl-14 xl:px-6 py-4">
          <div className="flex items-center gap-3.5">
            <SidebarToggleButton
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={onToggleDesktopMenu}
              onToggleMobileMenu={onToggleMobileMenu}
            />
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-navy text-white shadow-card">
              <ClipboardList className="h-5 w-5 text-white" />
            </div>
            <div>
              <div
                className="text-[10px] font-bold uppercase tracking-[0.2em]"
                style={{ color: theme.primary }}
              >
                ARPE · Repositório Local & Nuvem
              </div>
              <h1 className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
                Vistorias Abertas
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileHover={isPerf ? undefined : { y: -1 }}
              whileTap={isPerf ? undefined : { scale: 0.96 }}
              onClick={() => void handleVincularPasta(false)}
              title={
                pastaLocalConectada
                  ? `Pasta local conectada (${nomePastaLocal || "ativa"})`
                  : "Clique para sincronizar manualmente sua pasta local"
              }
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all ${pastaLocalConectada
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
                : "border-orange-300 bg-orange-50 text-orange-700 shadow-xs hover:bg-orange-100"
                }`}
            >
              {pastaLocalConectada ? (
                <FolderCheck className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-orange-500" />
                </span>
              )}
              <span>
                {pastaLocalConectada
                  ? `Pasta Conectada (${nomePastaLocal || "Local"})`
                  : nomePastaLocal
                    ? `Sincronizar Pasta (${nomePastaLocal})`
                    : "Sincronizar Pasta Local"}
              </span>
            </motion.button>

            {pastaLocalConectada && (
              <AppTooltip content="Escolher outra pasta no computador" speed="normal">
                <motion.button
                  type="button"
                  whileHover={isPerf ? undefined : { y: -1 }}
                  whileTap={isPerf ? undefined : { scale: 0.96 }}
                  onClick={() => void handleVincularPasta(true)}
                  className="btn-ghost-navy !py-2 !px-3 !text-xs"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Trocar Pasta</span>
                </motion.button>
              </AppTooltip>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <motion.div
          initial={isPerf ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            isPerf
              ? { duration: 0 }
              : { duration: 0.25, ease: [0.22, 1, 0.36, 1] }
          }
        >
          <PrazosPanel vistoriasDisponiveis={fechadas} />
        </motion.div>

        <motion.div
          initial={isPerf ? false : { opacity: 0, y: 12, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            isPerf
              ? { duration: 0 }
              : { duration: 0.28, delay: 0.04, ease: [0.22, 1, 0.36, 1] }
          }
        >
          <VistoriasFilterBar
            filtros={filtros}
            onChange={setFiltros}
            modoVisualizacao={modoVisualizacao}
            onChangeModoVisualizacao={setModoVisualizacao}
            autores={autores}
            mostrarFiltroUsuario={mostrarFiltroUsuario}
            locaisCount={locaisFiltrados.length}
            nuvemCount={nuvemFiltrados.length}
          />
        </motion.div>

        {/* Tela dividida ao meio: Locais (esquerda) | Nuvem (direita) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] lg:items-start">
          {/* Coluna Esquerda: Vistorias Locais */}
          <motion.section
            aria-label="Vistorias Locais"
            initial={isPerf ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              isPerf
                ? { duration: 0 }
                : { duration: 0.32, delay: 0.06, ease: [0.22, 1, 0.36, 1] }
            }
            className="min-w-0 space-y-4"
          >
            <AnimatePresence mode="popLayout">
              <motion.div
                key={`locais-${modoVisualizacao}-${filtros.usuarios.join(",")}-${filtros.ordemData}`}
                initial={isPerf ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={isPerf ? undefined : { opacity: 0, y: -6 }}
                transition={
                  isPerf
                    ? { duration: 0 }
                    : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                }
                className="space-y-4"
              >
                <VistoriasColunaLista
                  itens={locaisFiltrados}
                  modoVisualizacao={modoVisualizacao}
                  currentUserId={perfil?.id}
                  currentUsername={perfil?.usuario}
                  currentUserRole={perfil?.role}
                  busyKey={busyKey}
                  onGerarRelatorio={(v) => void handleGerarRelatorio(v)}
                  onBaixarFotosZip={(v) => void handleBaixarFotosZip(v)}
                  onVerDetalhes={(v) => void handleVerDetalhes(v)}
                  onAbrirNoGerador={(v) => void handleAbrirNoGerador(v)}
                  onEnviarNuvem={(v) => void handleEnviarParaNuvem(v)}
                  onPuxarParaLocal={(v) => void handlePuxarParaLocal(v)}
                  onCopiarParaLocal={(v) => void handleCopiarParaLocal(v)}
                  onAlterarAutor={(v) => setReatribuirTarget(v)}
                  onFecharVistoria={(v) => setFecharTarget(v)}
                  onRemover={(v) => setItemToDelete(v)}
                  onIniciarEdicaoNome={handleIniciarEdicaoNome}
                  onCancelarEdicaoNome={handleCancelarEdicaoNome}
                  onSalvarNovoNome={handleSalvarNovoNome}
                />

                {locaisFiltrados.length === 0 && (
                  loadingLocal ? (
                    <VistoriaCardSkeleton count={3} />
                  ) : (
                    <div
                      className={`rounded-3xl p-8 text-center space-y-3 text-xs text-muted-foreground ${GENERATOR_CARD_CLS}`}
                    >
                      {localError ? (
                      <>
                        <p className="font-semibold text-red-600">{localError}</p>
                        <button
                          type="button"
                          onClick={() => void carregarLocais()}
                          className="btn-ghost-navy !py-2 !px-4 !text-xs mx-auto"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Tentar novamente</span>
                        </button>
                      </>
                    ) : !pastaLocalConectada ? (
                      <>
                        <p className="font-semibold text-orange-700">
                          {nomePastaLocal
                            ? `Pasta "${nomePastaLocal}" aguardando sincronização manual.`
                            : "Nenhuma pasta local sincronizada nesta sessão."}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleVincularPasta(false)}
                          className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-xs font-bold text-orange-700 transition hover:bg-orange-100 mx-auto"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-orange-600" />
                          <span>
                            {nomePastaLocal
                              ? `Sincronizar Pasta (${nomePastaLocal})`
                              : "Selecionar Pasta Local"}
                          </span>
                        </button>
                      </>
                    ) : (
                      <p>Nenhuma vistoria local encontrada com os filtros atuais.</p>
                    )}
                    </div>
                  )
                )}
              </motion.div>
            </AnimatePresence>
          </motion.section>

          {/* Divisor Central */}
          <div
            aria-hidden="true"
            className="hidden lg:block w-px self-stretch bg-gradient-to-b from-transparent via-[#cbd5e1] to-transparent"
          />

          {/* Coluna Direita: Vistorias na Nuvem */}
          <motion.section
            aria-label="Vistorias na Nuvem"
            initial={isPerf ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              isPerf
                ? { duration: 0 }
                : { duration: 0.32, delay: 0.12, ease: [0.22, 1, 0.36, 1] }
            }
            className="min-w-0 space-y-4"
          >
            <AnimatePresence mode="popLayout">
              <motion.div
                key={`nuvem-${modoVisualizacao}-${filtros.usuarios.join(",")}-${filtros.ordemData}`}
                initial={isPerf ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={isPerf ? undefined : { opacity: 0, y: -6 }}
                transition={
                  isPerf
                    ? { duration: 0 }
                    : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                }
                className="space-y-4"
              >
                {NUVEM_EM_MANUTENCAO ? (
                  <div
                    className={`rounded-3xl p-8 text-center space-y-3 text-xs text-muted-foreground ${GENERATOR_CARD_CLS}`}
                  >
                    <div className="mx-auto w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-600">
                      <Wrench className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">
                      Vistorias na nuvem em manutenção
                    </p>
                    <p className="max-w-sm mx-auto leading-relaxed">
                      Estamos realizando a troca do armazenamento de fotos. Novas
                      requisições para a nuvem estão temporariamente pausadas.
                      Suas vistorias locais e a geração de relatórios locais
                      seguem funcionando normalmente.
                    </p>
                  </div>
                ) : (
                  <>
                    <VistoriasColunaLista
                      itens={nuvemFiltrados}
                      modoVisualizacao={modoVisualizacao}
                      currentUserId={perfil?.id}
                      currentUsername={perfil?.usuario}
                      currentUserRole={perfil?.role}
                      busyKey={busyKey}
                      onGerarRelatorio={(v) => void handleGerarRelatorio(v)}
                      onBaixarFotosZip={(v) => void handleBaixarFotosZip(v)}
                      onVerDetalhes={(v) => void handleVerDetalhes(v)}
                      onAbrirNoGerador={(v) => void handleAbrirNoGerador(v)}
                      onEnviarNuvem={(v) => void handleEnviarParaNuvem(v)}
                      onPuxarParaLocal={(v) => void handlePuxarParaLocal(v)}
                      onCopiarParaLocal={(v) => void handleCopiarParaLocal(v)}
                      onAlterarAutor={(v) => setReatribuirTarget(v)}
                      onFecharVistoria={(v) => setFecharTarget(v)}
                      onRemover={(v) => setItemToDelete(v)}
                      onIniciarEdicaoNome={handleIniciarEdicaoNome}
                      onCancelarEdicaoNome={handleCancelarEdicaoNome}
                      onSalvarNovoNome={handleSalvarNovoNome}
                    />

                    {nuvemFiltrados.length === 0 && (
                      loadingCloud ? (
                        <VistoriaCardSkeleton count={3} />
                      ) : (
                        <div
                          className={`rounded-3xl p-8 text-center space-y-3 text-xs text-muted-foreground ${GENERATOR_CARD_CLS}`}
                        >
                          {cloudError ? (
                            <>
                              <p className="font-semibold text-red-600">{cloudError}</p>
                              <button
                                type="button"
                                onClick={() => void carregarNuvem()}
                                className="btn-ghost-navy !py-2 !px-4 !text-xs mx-auto"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>Tentar novamente</span>
                              </button>
                            </>
                          ) : (
                            <p>Nenhuma vistoria na nuvem encontrada com os filtros atuais.</p>
                          )}
                        </div>
                      )
                    )}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.section>
        </div>
      </div>

      {detalheItem && (
        <VistoriaDetalhesModal
          item={detalheItem}
          cabecalhoDetalhe={detalheLocal?.cabecalho}
          registrosDetalhe={detalheLocal?.snapshot.registrosNc}
          onClose={() => {
            setDetalheItem(null);
            setDetalheLocal(null);
          }}
        />
      )}

      {reatribuirTarget && (
        <ReatribuirAutorModal
          item={reatribuirTarget}
          onConfirm={async (novoAutorId, novoAutorNome) => {
            await reatribuirAutorVistoriaApi(reatribuirTarget.id, novoAutorId);
            toast.success(
              `Vistoria ${reatribuirTarget.idFiscalizacao} atribuída a ${novoAutorNome}.`
            );
            await carregarTudo(true);
          }}
          onClose={() => setReatribuirTarget(null)}
        />
      )}

      {fecharTarget && (
        <FecharVistoriaModal
          item={fecharTarget}
          currentUserRole={perfil?.role}
          onConfirmarFechamento={async (opts) => {
            const res = await fecharVistoriaNuvemApi(fecharTarget.id, opts);
            if (res.pendente_substituicao) {
              toast.info(
                "Substituição enviada para aprovação na aba Vistorias Fechadas."
              );
            } else {
              toast.success(
                `Vistoria fechada como ${res.id_fiscalizacao ?? "oficial"}.`
              );
            }
            await carregarTudo(true);
          }}
          onClose={() => setFecharTarget(null)}
        />
      )}

      {itemToDelete && (
        <ConfirmDeleteModal
          title={
            itemToDelete.origemTipo === "nuvem"
              ? "Excluir Vistoria da Nuvem"
              : "Excluir Vistoria Local"
          }
          description={`Tem certeza de que deseja excluir a vistoria "${itemToDelete.idFiscalizacao}"? ${itemToDelete.origemTipo === "nuvem"
            ? "Ela será removida permanentemente da nuvem para todos os usuários."
            : "Os dados e fotos salvos na sua pasta local serão removidos permanentemente."
            }`}
          itemsPreview={[
            `Identificação: ${itemToDelete.idFiscalizacao}`,
            `Concessão / Modalidade: ${itemToDelete.concessao} · ${itemToDelete.modalidade}`,
            `Origem: ${itemToDelete.origemTipo === "nuvem" ? "Nuvem" : "Pasta Local"}`,
            ...(itemToDelete.autorNome ? [`Autor: ${itemToDelete.autorNome}`] : []),
          ]}
          onConfirm={() => {
            const target = itemToDelete;
            setItemToDelete(null);
            void handleRemover(target);
          }}
          onClose={() => setItemToDelete(null)}
        />
      )}

      {pendingOpenItem && (() => {
        const targetWs =
          workspaces[
          getStateKey(pendingOpenItem.concessao, pendingOpenItem.modalidade)
          ];
        const existingIdx = Math.max(
          0,
          Math.min(
            targetWs?.activeFiscalizacaoIndex ?? 0,
            Math.max(0, (targetWs?.fiscalizacoes.length ?? 1) - 1)
          )
        );
        const existingId =
          targetWs?.fiscalizacoes[existingIdx]?.["ID da Fiscalização"]?.trim() ||
          "Sem ID definido";

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-border bg-white p-6 shadow-2xl space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-navy">
                  Vistoria em andamento no Gerador
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Já existe um preenchimento em andamento em{" "}
                  <strong>
                    {pendingOpenItem.concessao} · {pendingOpenItem.modalidade}
                  </strong>{" "}
                  ({existingId} · {targetWs?.photos.length ?? 0} foto(s),{" "}
                  {targetWs?.registrosNc.length ?? 0} ocorrência(s)). Deseja salvar
                  esse estado antes de abrir{" "}
                  <strong>{pendingOpenItem.idFiscalizacao}</strong>?
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void handleSalvarExistenteEAbrirNova()}
                  className="btn-tactile-navy w-full justify-center !py-2.5 !text-xs"
                >
                  Salvar existente localmente e abrir nova
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = pendingOpenItem;
                    setPendingOpenItem(null);
                    void executarAbrirNoGerador(target);
                  }}
                  className="w-full rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100 transition"
                >
                  Descartar existente e abrir nova
                </button>
                <button
                  type="button"
                  onClick={() => setPendingOpenItem(null)}
                  className="btn-ghost-navy w-full justify-center !py-2 !text-xs"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

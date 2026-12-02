import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ClipboardList,
  Cloud,
  FolderCheck,
  FolderOpen,
  HardDrive,
  Menu,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { gerarRelatoriosApi } from "../../services/api";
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
  VistoriaLocalCompleta,
} from "../../services/vistoriasLocalStorage";
import { AuthApiError } from "../../services/authApi";
import {
  bloquearEdicaoVistoriaNuvemApi,
  desbloquearEdicaoVistoriaNuvemApi,
  enviarVistoriaParaNuvemApi,
  listarVistoriasNuvemApi,
  obterVistoriaNuvemSomenteLeituraApi,
  puxarVistoriaDaNuvemApi,
  reatribuirAutorVistoriaApi,
  removerVistoriaNuvemApi,
  renomearVistoriaNuvemApi,
} from "../../services/vistoriasCloudApi";
import { useAuthStore } from "../../store/useAuthStore";
import { useReportStore } from "../../store/useReportStore";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { RelatorioGeradoItem } from "../../types/report.types";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { ReatribuirAutorModal } from "./ReatribuirAutorModal";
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
  onToggleMobileMenu: () => void;
  onOpenInGenerator: () => void;
}

function downloadBase64Docx(rel: RelatorioGeradoItem): void {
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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const VistoriasView: React.FC<VistoriasViewProps> = ({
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
    setPastaLocalStatus,
    setTipoRelatorio,
    setCategoriaRelatorio,
    importarEstadoModalidade,
  } = useReportStore();

  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);
  const isPerf = isPerformanceModeActive();

  const [filtros, setFiltros] = useState<VistoriaFiltrosState>(
    VISTORIA_FILTROS_INICIAIS
  );
  const [modoVisualizacao, setModoVisualizacao] =
    useState<VistoriaModoVisualizacao>("todos");
  const [locais, setLocais] = useState<VistoriaUnificadaItem[]>([]);
  const [nuvem, setNuvem] = useState<VistoriaUnificadaItem[]>([]);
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

  const carregarNuvem = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoadingCloud(true);
    setCloudError(null);
    try {
      const cloudList = await listarVistoriasNuvemApi();
      setNuvem(cloudList.map(converterNuvemParaItem));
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

  const handleVincularPasta = async () => {
    try {
      const handle = await solicitarPastaGeradorBD(true);
      setPastaLocalStatus(true, handle.name);
      toast.success(`Pasta ${handle.name} conectada!`);
      await carregarTudo();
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

    const nuvemDados = await obterVistoriaNuvemSomenteLeituraApi(item.id);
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

  const handleAbrirNoGerador = async (item: VistoriaUnificadaItem) => {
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

  const handleEnviarParaNuvem = async (item: VistoriaUnificadaItem) => {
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
      toast.success(
        `Cópia "${novoNome}" salva na sua pasta local (${handle.name})!`
      );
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
      setNuvem((prev) => prev.filter((v) => v.id !== item.id));
      toast.success(
        `Vistoria ${item.idFiscalizacao} salva na sua pasta local (${handle.name}) e removida da nuvem!`
      );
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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              aria-label="Abrir menu"
              onClick={onToggleMobileMenu}
              className="lg:hidden grid h-10 w-10 place-items-center rounded-xl border border-border bg-secondary text-navy"
            >
              <Menu className="h-5 w-5" />
            </button>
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
                Vistorias
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileHover={isPerf ? undefined : { y: -1 }}
              whileTap={isPerf ? undefined : { scale: 0.96 }}
              onClick={() => void handleVincularPasta()}
              className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
            >
              {pastaLocalConectada ? (
                <FolderCheck className="h-3.5 w-3.5 text-ok" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5 text-pa" />
              )}
              <span>
                {pastaLocalConectada ? "Pasta geradorBD Conectada" : "Conectar Pasta Local"}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={isPerf ? undefined : { y: -1 }}
              whileTap={isPerf ? undefined : { scale: 0.96 }}
              onClick={() => void carregarTudo()}
              disabled={loading}
              style={{ backgroundColor: theme.primary }}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition-all hover:brightness-110"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Atualizar</span>
            </motion.button>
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
          <PrazosPanel vistoriasDisponiveis={[...locais, ...nuvem]} />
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
          />
        </motion.div>

        {/* Tela dividida ao meio: Locais (esquerda) | Nuvem (direita) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1px_1fr] lg:items-start">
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
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-white/90 px-4 py-3 shadow-[0_10px_26px_-10px_rgba(7,29,54,0.14)]">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200/70">
                  <HardDrive className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-navy">Vistorias Locais</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Pasta geradorBD no computador
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-extrabold text-navy">
                {locaisFiltrados.length}
              </span>
            </div>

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
                  onVerDetalhes={(v) => void handleVerDetalhes(v)}
                  onAbrirNoGerador={(v) => void handleAbrirNoGerador(v)}
                  onEnviarNuvem={(v) => void handleEnviarParaNuvem(v)}
                  onPuxarParaLocal={(v) => void handlePuxarParaLocal(v)}
                  onCopiarParaLocal={(v) => void handleCopiarParaLocal(v)}
                  onAlterarAutor={(v) => setReatribuirTarget(v)}
                  onRemover={(v) => void handleRemover(v)}
                  onIniciarEdicaoNome={handleIniciarEdicaoNome}
                  onCancelarEdicaoNome={handleCancelarEdicaoNome}
                  onSalvarNovoNome={handleSalvarNovoNome}
                />

                {locaisFiltrados.length === 0 && (
                  <div
                    className={`rounded-3xl p-8 text-center space-y-3 text-xs text-muted-foreground ${GENERATOR_CARD_CLS}`}
                  >
                    {loadingLocal ? (
                      <p>Carregando vistorias locais...</p>
                    ) : localError ? (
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
                        <p className="font-semibold text-navy">
                          Pasta local geradorBD não conectada nesta sessão.
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleVincularPasta()}
                          className="btn-ghost-navy !py-2 !px-4 !text-xs mx-auto"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-pa" />
                          <span>Conectar Pasta geradorBD</span>
                        </button>
                      </>
                    ) : (
                      <p>Nenhuma vistoria local encontrada com os filtros atuais.</p>
                    )}
                  </div>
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
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-white/90 px-4 py-3 shadow-[0_10px_26px_-10px_rgba(7,29,54,0.14)]">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-600 border border-sky-200/70">
                  <Cloud className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-navy">Vistorias na Nuvem</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Sincronizadas no servidor ARPE
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-extrabold text-navy">
                {nuvemFiltrados.length}
              </span>
            </div>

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
                <VistoriasColunaLista
                  itens={nuvemFiltrados}
                  modoVisualizacao={modoVisualizacao}
                  currentUserId={perfil?.id}
                  currentUsername={perfil?.usuario}
                  currentUserRole={perfil?.role}
                  busyKey={busyKey}
                  onGerarRelatorio={(v) => void handleGerarRelatorio(v)}
                  onVerDetalhes={(v) => void handleVerDetalhes(v)}
                  onAbrirNoGerador={(v) => void handleAbrirNoGerador(v)}
                  onEnviarNuvem={(v) => void handleEnviarParaNuvem(v)}
                  onPuxarParaLocal={(v) => void handlePuxarParaLocal(v)}
                  onCopiarParaLocal={(v) => void handleCopiarParaLocal(v)}
                  onAlterarAutor={(v) => setReatribuirTarget(v)}
                  onRemover={(v) => void handleRemover(v)}
                  onIniciarEdicaoNome={handleIniciarEdicaoNome}
                  onCancelarEdicaoNome={handleCancelarEdicaoNome}
                  onSalvarNovoNome={handleSalvarNovoNome}
                />

                {nuvemFiltrados.length === 0 && (
                  <div
                    className={`rounded-3xl p-8 text-center space-y-3 text-xs text-muted-foreground ${GENERATOR_CARD_CLS}`}
                  >
                    {loadingCloud ? (
                      <p>Carregando vistorias da nuvem...</p>
                    ) : cloudError ? (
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
    </div>
  );
};

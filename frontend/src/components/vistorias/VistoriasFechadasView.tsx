import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardCheck,
  FolderCheck,
  FolderOpen,
  Info,
  Plus,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "../../store/useAuthStore";
import { useReportStore } from "../../store/useReportStore";
import { AppTooltip } from "../ui/AppTooltip";
import { SidebarToggleButton } from "../ui/SidebarToggleButton";
import {
  baixarFotosZipDeSnapshot,
  copiarVistoriaNuvemParaPastaLocal,
  gerarEBaixarRelatorioDeDados,
} from "../../services/vistoriaActionsShared";
import {
  NUVEM_EM_MANUTENCAO,
  VistoriaNuvemItem,
  decidirQuebraFechadaApi,
  decidirSubstituicaoFechadaApi,
  listarVistoriasFechadasApi,
  obterVistoriaNuvemSomenteLeituraApi,
  quebrarVistoriaFechadaApi,
  renomearVistoriaNuvemApi,
} from "../../services/vistoriasCloudApi";
import { useCloudSyncPolling } from "../../hooks/useCloudSyncPolling";
import { TipoRelatorio } from "../../types/report.types";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { VistoriaCard } from "./VistoriaCard";
import { ImportarVistoriaFechadaModal } from "./ImportarVistoriaFechadaModal";
import { converterNuvemParaItem } from "./vistoriaTypes";

interface VistoriasFechadasViewProps {
  sidebarExpanded?: boolean;
  onToggleDesktopMenu?: () => void;
  onToggleMobileMenu: () => void;
}

const CONCESSOES: readonly TipoRelatorio[] = ["CRA", "CRC", "SOCICAM"];

function extrairAnoFisc(v: VistoriaNuvemItem): string {
  return String(v.payload_json?.fechamento?.ano || "2026");
}

function extrairOrigemMon(v: VistoriaNuvemItem): string {
  return String(v.payload_json?.fechamento?.fiscalizacao_origem || "2026-001");
}

function extrairCicloMon(v: VistoriaNuvemItem): number {
  return Number(v.payload_json?.fechamento?.ciclo || 1);
}

function extrairSeqFisc(v: VistoriaNuvemItem): string {
  return String(v.payload_json?.fechamento?.numero_seq || "001");
}

function extrairOrigemCadeia(v: VistoriaNuvemItem): string {
  const fech = v.payload_json?.fechamento;
  if (fech?.fiscalizacao_origem) return String(fech.fiscalizacao_origem);
  if (v.modalidade === "Fiscalização" && fech?.ano && fech?.numero_seq) {
    return `${fech.ano}-${fech.numero_seq}`;
  }
  return "";
}

function ehHistoricoSomenteConsulta(
  v: VistoriaNuvemItem,
  todas: readonly VistoriaNuvemItem[]
): boolean {
  const fech = v.payload_json?.fechamento;
  if (fech?.midia_arquivada) return true;
  const origem = extrairOrigemCadeia(v);
  if (!origem) return false;
  const cicloAtual = v.modalidade === "Fiscalização" ? 0 : extrairCicloMon(v);
  return todas.some((other) => {
    if (other.id === v.id) return false;
    if (other.concessao !== v.concessao || other.modalidade !== "Monitoramento") {
      return false;
    }
    return extrairOrigemCadeia(other) === origem && extrairCicloMon(other) >= cicloAtual + 2;
  });
}

export const VistoriasFechadasView: React.FC<VistoriasFechadasViewProps> = ({
  sidebarExpanded = false,
  onToggleDesktopMenu,
  onToggleMobileMenu,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const setPastaLocalStatus = useReportStore((s) => s.setPastaLocalStatus);
  const pastaLocalConectada = useReportStore((s) => s.pastaLocalConectada);
  const nomePastaLocal = useReportStore((s) => s.nomePastaLocal);
  const isAdm = perfil?.role === "adm";
  const isPerf = isPerformanceModeActive();

  const [itens, setItens] = useState<VistoriaNuvemItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [gruposFechados, setGruposFechados] = useState<Record<string, boolean>>({});
  const [showImportModal, setShowImportModal] = useState(false);
  const [showAcervoInfo, setShowAcervoInfo] = useState(false);
  const ultimaAssinaturaRef = useRef<string | null>(null);

  const carregar = useCallback(async (silencioso = false) => {
    if (NUVEM_EM_MANUTENCAO) {
      setItens([]);
      setErro(null);
      setLoading(false);
      return;
    }
    if (!silencioso) setLoading(true);
    setErro(null);
    try {
      const lista = await listarVistoriasFechadasApi();
      setItens(lista);
    } catch (err) {
      if (!silencioso) {
        setErro(
          err instanceof Error
            ? err.message
            : "Erro ao carregar vistorias fechadas."
        );
      }
    } finally {
      if (!silencioso) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useCloudSyncPolling(() => carregar(true), !NUVEM_EM_MANUTENCAO);

  const porConcessao = useMemo(() => {
    const mapa: Record<
      TipoRelatorio,
      {
        anosFisc: Array<[string, VistoriaNuvemItem[]]>;
        basesMon: Array<[string, VistoriaNuvemItem[]]>;
        total: number;
      }
    > = {
      CRA: { anosFisc: [], basesMon: [], total: 0 },
      CRC: { anosFisc: [], basesMon: [], total: 0 },
      SOCICAM: { anosFisc: [], basesMon: [], total: 0 },
    };

    for (const conc of CONCESSOES) {
      const lista = itens.filter((i) => i.concessao === conc);
      const fiscMap = new Map<string, VistoriaNuvemItem[]>();
      const monMap = new Map<string, VistoriaNuvemItem[]>();

      for (const item of lista) {
        if (item.modalidade === "Fiscalização") {
          const ano = extrairAnoFisc(item);
          const arr = fiscMap.get(ano) ?? [];
          arr.push(item);
          fiscMap.set(ano, arr);
        } else {
          const origem = extrairOrigemMon(item);
          const arr = monMap.get(origem) ?? [];
          arr.push(item);
          monMap.set(origem, arr);
        }
      }

      const anosFisc = Array.from(fiscMap.entries())
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([ano, arr]): [string, VistoriaNuvemItem[]] => [
          ano,
          [...arr].sort((x, y) => extrairSeqFisc(x).localeCompare(extrairSeqFisc(y))),
        ]);

      const basesMon = Array.from(monMap.entries())
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([origem, arr]): [string, VistoriaNuvemItem[]] => [
          origem,
          [...arr].sort((x, y) => extrairCicloMon(x) - extrairCicloMon(y)),
        ]);

      mapa[conc] = { anosFisc, basesMon, total: lista.length };
    }
    return mapa;
  }, [itens]);

  const toggleGrupo = (chave: string) => {
    setGruposFechados((prev) => ({ ...prev, [chave]: !prev[chave] }));
  };

  const handleGerarRelatorio = async (v: VistoriaNuvemItem) => {
    setBusyId(v.id);
    try {
      const dados = await obterVistoriaNuvemSomenteLeituraApi(v.id, true);
      const qtd = await gerarEBaixarRelatorioDeDados({
        concessao: v.concessao,
        modalidade: v.modalidade,
        cabecalho: dados.cabecalho,
        snapshot: dados.snapshot,
      });
      toast.success(
        `Relatório de ${v.id_fiscalizacao} gerado e baixado (${qtd} arquivo)!`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Falha ao gerar relatório."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleBaixarFotosZip = async (v: VistoriaNuvemItem) => {
    setBusyId(v.id);
    try {
      const dados = await obterVistoriaNuvemSomenteLeituraApi(v.id, true);
      const qtd = await baixarFotosZipDeSnapshot({
        idFiscalizacao: v.id_fiscalizacao,
        photos: dados.snapshot.photos,
      });
      toast.success(`${qtd} foto(s) de ${v.id_fiscalizacao} baixada(s) em .zip!`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Falha ao baixar fotos em .zip."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCopiarParaLocal = async (v: VistoriaNuvemItem) => {
    if (!perfil?.usuario) return;
    setBusyId(v.id);
    try {
      const { novoNome, nomePasta } = await copiarVistoriaNuvemParaPastaLocal({
        vistoriaId: v.id,
        idFiscalizacao: v.id_fiscalizacao,
        concessao: v.concessao,
        modalidade: v.modalidade,
        usuario: perfil.usuario,
        autorNome: perfil.nome_completo,
      });
      setPastaLocalStatus(true, nomePasta);
      toast.success(
        `Cópia "${novoNome}" salva na sua pasta local (${nomePasta})!`
      );
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleQuebrar = async (v: VistoriaNuvemItem) => {
    setBusyId(v.id);
    try {
      const res = await quebrarVistoriaFechadaApi(v.id);
      if (res.quebrada) {
        toast.success(
          `Vistoria ${v.id_fiscalizacao} quebrada e devolvida para Vistorias Abertas.`
        );
      } else {
        toast.info(
          "Solicitação de quebra registrada. Outro usuário precisa aceitar em Vistorias Fechadas."
        );
      }
      await carregar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao quebrar vistoria.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDecidirQuebra = async (v: VistoriaNuvemItem, aceitar: boolean) => {
    setBusyId(v.id);
    try {
      await decidirQuebraFechadaApi(v.id, aceitar);
      toast.success(
        aceitar
          ? `Quebra aceita! ${v.id_fiscalizacao} voltou para Vistorias Abertas.`
          : "Solicitação de quebra recusada. O destaque de atenção foi removido."
      );
      await carregar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao decidir quebra.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDecidirSubstituicao = async (
    v: VistoriaNuvemItem,
    aceitar: boolean
  ) => {
    setBusyId(v.id);
    try {
      await decidirSubstituicaoFechadaApi(v.id, aceitar);
      toast.success(
        aceitar
          ? "Substituição aceita! A vistoria antiga foi removida."
          : "Substituição recusada. A vistoria candidata voltou para Vistorias Abertas."
      );
      await carregar();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao decidir substituição."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSalvarNovoNome = async (v: VistoriaNuvemItem, novoNome: string) => {
    setBusyId(v.id);
    try {
      const res = await renomearVistoriaNuvemApi(v.id, novoNome);
      toast.success(`Vistoria renomeada para "${res.id_fiscalizacao}".`);
      await carregar(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao renomear vistoria.");
    } finally {
      setBusyId(null);
    }
  };

  const renderCard = (v: VistoriaNuvemItem) => {
    const fech = v.payload_json?.fechamento;
    const pendBreak = fech?.pending_break;
    const pendReplace = fech?.pending_replace;
    const temAtencao = Boolean(pendBreak || pendReplace);
    const ehHistorico = ehHistoricoSomenteConsulta(v, itens);
    const isBusy = busyId === v.id;
    const podeDecidirBreak =
      Boolean(pendBreak) && (isAdm || pendBreak?.solicitante_id !== perfil?.id);
    const podeDecidirReplace =
      Boolean(pendReplace) && (isAdm || pendReplace?.solicitante_id !== perfil?.id);

    const compactLabelMon =
      v.modalidade === "Monitoramento"
        ? `${extrairCicloMon(v)}° monitoramento`
        : undefined;

    const extraAlertSlot = temAtencao ? (
      <>
        {pendBreak && (
          <div className="mt-3 rounded-xl border border-amber-300 bg-white/90 p-3 space-y-2 text-[11px] text-amber-950">
            <p className="font-bold flex items-center gap-1.5 text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Atenção: Quebra solicitada por {pendBreak.solicitante_nome}
            </p>
            <p className="leading-snug text-amber-900">
              Pessoas que estiverem em campo não poderão utilizar esta vistoria
              para monitorar.
            </p>
            {podeDecidirBreak ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDecidirQuebra(v, true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  Aceitar Quebra
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDecidirQuebra(v, false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1.5 text-[11px] font-bold text-navy hover:bg-secondary disabled:opacity-50"
                >
                  <X className="h-3 w-3" />
                  Recusar
                </button>
              </div>
            ) : (
              <p className="text-[10px] font-semibold text-amber-700">
                Aguardando outro usuário aceitar ou recusar.
              </p>
            )}
          </div>
        )}

        {pendReplace && (
          <div className="mt-3 rounded-xl border border-rose-300 bg-white/90 p-3 space-y-2 text-[11px] text-rose-950">
            <p className="font-bold flex items-center gap-1.5 text-rose-800">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              Substituição solicitada por {pendReplace.solicitante_nome}
            </p>
            <p className="leading-snug text-rose-900">
              Candidata: <strong>{pendReplace.nova_id_fiscalizacao}</strong>.
              Atenção: ao aceitar a substituição, esta vistoria antiga irá sumir
              definitivamente.
            </p>
            {podeDecidirReplace ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDecidirSubstituicao(v, true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  Aceitar Substituição
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDecidirSubstituicao(v, false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1.5 text-[11px] font-bold text-navy hover:bg-secondary disabled:opacity-50"
                >
                  <X className="h-3 w-3" />
                  Recusar
                </button>
              </div>
            ) : (
              <p className="text-[10px] font-semibold text-rose-700">
                Aguardando outro usuário aceitar ou recusar.
              </p>
            )}
          </div>
        )}
      </>
    ) : undefined;

    const extraActionSlot = ehHistorico ? (
      <span
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
        title="Após 2 monitoramentos posteriores, esta vistoria permanece visível apenas para consulta e dashboard, podendo somente ser substituída."
      >
        <Info className="h-3 w-3 shrink-0 text-slate-500" />
        Histórico (somente consulta)
      </span>
    ) : !temAtencao ? (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleQuebrar(v)}
        className="btn-ghost-navy !py-1.5 !px-3 !text-xs"
      >
        <Unlock className="h-3.5 w-3.5 text-amber-600" />
        <span>{isAdm ? "Quebrar" : "Solicitar Quebra"}</span>
      </button>
    ) : undefined;

    return (
      <VistoriaCard
        key={v.id}
        item={converterNuvemParaItem(v)}
        currentUserId={perfil?.id}
        currentUsername={perfil?.usuario}
        currentUserRole={perfil?.role}
        busyKey={busyId ? `nuvem:${busyId}` : null}
        softShadow
        compactDefault
        compactLabel={compactLabelMon}
        fechadaMode
        compactAttention={temAtencao}
        extraAlertSlot={extraAlertSlot}
        extraActionSlot={extraActionSlot}
        onGerarRelatorio={ehHistorico ? undefined : () => void handleGerarRelatorio(v)}
        onBaixarFotosZip={ehHistorico ? undefined : () => void handleBaixarFotosZip(v)}
        onCopiarParaLocal={ehHistorico ? undefined : () => void handleCopiarParaLocal(v)}
        onSalvarNovoNome={
          isAdm ? (_, novoNome) => handleSalvarNovoNome(v, novoNome) : undefined
        }
      />
    );
  };

  return (
    <div className="min-h-screen w-full pb-16">
      <div className="sticky top-0 z-30 border-b border-[#d8e5f2]/80 bg-white/95 px-5 py-4 backdrop-blur-md shadow-[0_6px_18px_-6px_rgba(7,29,54,0.10)] lg:pl-16 lg:pr-8">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SidebarToggleButton
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={onToggleDesktopMenu}
              onToggleMobileMenu={onToggleMobileMenu}
            />
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-blue">
                ACERVO REGULATÓRIO IMUTÁVEL
              </p>
              <div className="relative inline-flex items-start gap-1">
                <h1 className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
                  Vistorias Fechadas
                </h1>
                <AppTooltip
                  content="Cada vistoria permanece liberada para gerar relatórios, baixar fotos, copiar ou quebrar enquanto não houver 2 monitoramentos posteriores vinculados à mesma fiscalização. Após o 2º monitoramento posterior, passa para consulta e histórico, podendo apenas ser substituída."
                  speed="normal"
                >
                  <button
                    type="button"
                    aria-label="Informações sobre o acervo de vistorias fechadas"
                    onClick={() => setShowAcervoInfo((prev) => !prev)}
                    className="-mt-0.5 ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-blue/80 hover:bg-sky-100 hover:text-navy transition-colors"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </AppTooltip>

                {showAcervoInfo && (
                  <div
                    role="dialog"
                    className="absolute left-0 top-full z-50 mt-2 w-80 sm:w-96 rounded-2xl border border-sky-200 bg-white p-3.5 text-xs text-slate-700 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-extrabold text-navy">
                        Como funciona o acervo fechado
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAcervoInfo(false)}
                        aria-label="Fechar informação"
                        className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="leading-relaxed">
                      Cada vistoria permanece liberada para gerar relatórios,
                      baixar fotos, copiar ou quebrar enquanto não houver{" "}
                      <strong>2 monitoramentos posteriores</strong> vinculados à
                      mesma fiscalização. Após a entrada do 2º monitoramento
                      posterior, a vistoria anterior passa a ficar apenas para
                      consulta e indicadores do painel, podendo somente ser
                      substituída.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <AppTooltip
              content={
                pastaLocalConectada
                  ? `Armazenamento local conectado (${nomePastaLocal || "ativo"})`
                  : "Nenhuma pasta local conectada nesta sessão — vincule em Vistorias Abertas para copiar vistorias fechadas"
              }
              speed="normal"
            >
              <span
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                  pastaLocalConectada
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                    : "border-orange-200 bg-orange-50/80 text-orange-700"
                }`}
              >
                {pastaLocalConectada ? (
                  <FolderCheck className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <FolderOpen className="h-3.5 w-3.5 text-orange-600" />
                )}
                <span>
                  {pastaLocalConectada
                    ? `Armazenamento Local (${nomePastaLocal || "Ativo"})`
                    : "Armazenamento Local (Desconectado)"}
                </span>
              </span>
            </AppTooltip>

            <AppTooltip
              content={
                NUVEM_EM_MANUTENCAO
                  ? "Nuvem em manutenção — importação temporariamente bloqueada"
                  : "Importar relatório .docx fechado para o acervo"
              }
              speed="normal"
            >
              <motion.button
                type="button"
                disabled={NUVEM_EM_MANUTENCAO}
                whileHover={isPerf || NUVEM_EM_MANUTENCAO ? undefined : { y: -1 }}
                whileTap={isPerf ? undefined : { scale: 0.96 }}
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white shadow-md transition-all hover:bg-navy-2 hover:shadow-lg disabled:opacity-40 disabled:pointer-events-none"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Adicionar Vistoria</span>
              </motion.button>
            </AppTooltip>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-5 pt-6 lg:px-8">
        {NUVEM_EM_MANUTENCAO ? (
          <div className="rounded-3xl border border-amber-300/80 bg-amber-50/90 p-10 text-center space-y-2 shadow-sm">
            <p className="text-sm font-extrabold text-amber-900">
              Vistorias na nuvem em manutenção
            </p>
            <p className="text-xs text-amber-800 max-w-md mx-auto">
              Toda interação com a nuvem está temporariamente pausada para
              migração de armazenamento.
            </p>
          </div>
        ) : (
          <>
            {erro && (
              <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                {erro}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {CONCESSOES.map((conc) => {
            const dados = porConcessao[conc];
            const themeFisc = getConcessionTheme(conc, "Fiscalização", true);
            const themeMon = getConcessionTheme(conc, "Monitoramento", true);
            const fiscKey = `${conc}:fisc`;
            const monKey = `${conc}:mon`;
            const fiscAberta = !gruposFechados[fiscKey];
            const monAberta = !gruposFechados[monKey];

            return (
              <section
                key={conc}
                className={`rounded-3xl p-5 space-y-5 ${GENERATOR_CARD_CLS}`}
              >
                <div className="flex items-center justify-between border-b border-border/70 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-4 w-1 rounded-full"
                      style={{ backgroundColor: themeFisc.primary }}
                    />
                    <h2 className="text-base font-extrabold text-navy">{conc}</h2>
                  </div>
                </div>

                {/* Subclasse Fiscalização (solta, sem fundo azul) */}
                <div
                  className="space-y-3 border-l-2 pl-3.5"
                  style={{ borderLeftColor: `${themeFisc.primary}65` }}
                >
                  <AppTooltip
                    content={fiscAberta ? "Clique para fechar" : "Clique para abrir"}
                    speed="normal"
                  >
                    <motion.button
                      type="button"
                      whileTap={isPerf ? undefined : { scale: 0.99 }}
                      onClick={() => toggleGrupo(fiscKey)}
                      aria-expanded={fiscAberta}
                      className="group flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-100/70"
                    >
                    <ClipboardCheck
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: themeFisc.primary }}
                    />
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                      Fiscalização
                    </span>
                    <div className="h-px flex-1 bg-slate-300" />
                    <motion.span
                      animate={{ rotate: fiscAberta ? 180 : 0 }}
                      transition={isPerf ? { duration: 0 } : { duration: 0.2 }}
                      className="inline-flex shrink-0 text-slate-500 group-hover:text-navy"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </motion.span>
                  </motion.button>
                  </AppTooltip>

                  <AnimatePresence initial={false}>
                    {fiscAberta && (
                      <motion.div
                        initial={isPerf ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={isPerf ? undefined : { opacity: 0, height: 0 }}
                        transition={
                          isPerf
                            ? { duration: 0 }
                            : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                        }
                        className="space-y-4 overflow-hidden pt-1"
                      >
                        {dados.anosFisc.length === 0 ? (
                          <p className="px-1 text-xs text-muted-foreground">
                            Nenhuma fiscalização fechada.
                          </p>
                        ) : (
                          dados.anosFisc.map(([ano, listaAno]) => (
                            <div key={ano} className="space-y-2.5">
                              <div className="flex items-center gap-2 px-1">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy">
                                  Ano {ano}
                                </span>
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                  {listaAno.length}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-start gap-2.5">
                                {listaAno.map(renderCard)}
                              </div>
                            </div>
                          ))
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Subclasse Monitoramento (solta, sem fundo azul) */}
                <div
                  className="space-y-3 border-l-2 pl-3.5"
                  style={{ borderLeftColor: `${themeMon.primary}65` }}
                >
                  <AppTooltip
                    content={monAberta ? "Clique para fechar" : "Clique para abrir"}
                    speed="normal"
                  >
                    <motion.button
                      type="button"
                      whileTap={isPerf ? undefined : { scale: 0.99 }}
                      onClick={() => toggleGrupo(monKey)}
                      aria-expanded={monAberta}
                      className="group flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-100/70"
                    >
                    <Activity
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: themeMon.primary }}
                    />
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                      Monitoramento
                    </span>
                    <div className="h-px flex-1 bg-slate-300" />
                    <motion.span
                      animate={{ rotate: monAberta ? 180 : 0 }}
                      transition={isPerf ? { duration: 0 } : { duration: 0.2 }}
                      className="inline-flex shrink-0 text-slate-500 group-hover:text-navy"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </motion.span>
                  </motion.button>
                  </AppTooltip>

                  <AnimatePresence initial={false}>
                    {monAberta && (
                      <motion.div
                        initial={isPerf ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={isPerf ? undefined : { opacity: 0, height: 0 }}
                        transition={
                          isPerf
                            ? { duration: 0 }
                            : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                        }
                        className="space-y-4 overflow-hidden pt-1"
                      >
                        {dados.basesMon.length === 0 ? (
                          <p className="px-1 text-xs text-muted-foreground">
                            Nenhum monitoramento fechado.
                          </p>
                        ) : (
                          dados.basesMon.map(([origem, listaMon]) => (
                            <div key={origem} className="space-y-2.5">
                              <div className="flex items-center gap-2 px-1">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy">
                                  Fiscalização {origem}
                                </span>
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                  {listaMon.length}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-start gap-2.5">
                                {listaMon.map(renderCard)}
                              </div>
                            </div>
                          ))
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </section>
            );
          })}
            </div>
          </>
        )}
      </div>

      <ImportarVistoriaFechadaModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={() => carregar()}
      />
    </div>
  );
};

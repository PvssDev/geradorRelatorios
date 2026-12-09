import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  FolderKanban,
  Lock,
  Menu,
  RefreshCw,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import { toast } from "sonner";
import {
  VistoriaNuvemItem,
  decidirQuebraFechadaApi,
  decidirSubstituicaoFechadaApi,
  listarVistoriasFechadasApi,
  quebrarVistoriaFechadaApi,
} from "../../services/vistoriasCloudApi";
import { TipoRelatorio } from "../../types/report.types";
import {
  getConcessionTheme,
  isPerformanceModeActive,
} from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS, formatarDataHoraPt } from "../admin/adminFormatters";
import { UserAvatar } from "../auth/UserAvatar";

interface VistoriasFechadasViewProps {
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

export const VistoriasFechadasView: React.FC<VistoriasFechadasViewProps> = ({
  onToggleMobileMenu,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const isAdm = perfil?.role === "adm";
  const isPerf = isPerformanceModeActive();

  const [itens, setItens] = useState<VistoriaNuvemItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [gruposFechados, setGruposFechados] = useState<Record<string, boolean>>({});

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const lista = await listarVistoriasFechadasApi();
      setItens(lista);
    } catch (err) {
      setErro(
        err instanceof Error ? err.message : "Erro ao carregar vistorias fechadas."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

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
          ? `Substituição aceita! A vistoria antiga foi removida.`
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

  const renderCard = (v: VistoriaNuvemItem) => {
    const fech = v.payload_json?.fechamento;
    const pendBreak = fech?.pending_break;
    const pendReplace = fech?.pending_replace;
    const temAtencao = Boolean(pendBreak || pendReplace);
    const isBusy = busyId === v.id;
    const theme = getConcessionTheme(v.concessao, v.modalidade);
    const localOuTrecho = String(
      v.payload_json?.cabecalho?.Local ||
        v.payload_json?.fiscalizacoes?.[0]?.Local ||
        ""
    );
    const podeDecidirBreak =
      Boolean(pendBreak) &&
      (isAdm || pendBreak?.solicitante_id !== perfil?.id);
    const podeDecidirReplace =
      Boolean(pendReplace) &&
      (isAdm || pendReplace?.solicitante_id !== perfil?.id);

    const subLabelMon =
      v.modalidade === "Monitoramento"
        ? `"${extrairOrigemMon(v)}" - ${extrairCicloMon(v)}° monitoramento`
        : null;

    return (
      <motion.article
        key={v.id}
        layout
        initial={isPerf ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-2xl border p-3.5 space-y-2.5 transition-all ${
          temAtencao
            ? "border-amber-400 bg-amber-50/90 shadow-md ring-1 ring-amber-300"
            : "border-border/80 bg-white shadow-xs"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
                style={{ backgroundColor: theme.primary }}
              >
                <Lock className="h-2.5 w-2.5" />
                Fechada
              </span>
              {subLabelMon && (
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-navy">
                  {subLabelMon}
                </span>
              )}
            </div>
            <h4 className="mt-1 truncate font-mono text-sm font-extrabold text-navy">
              {v.id_fiscalizacao}
            </h4>
            {localOuTrecho && (
              <p className="truncate text-[11px] text-muted-foreground">
                {localOuTrecho}
              </p>
            )}
          </div>

          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-navy shrink-0">
            <Camera className="h-3 w-3 text-accent" />
            {v.total_fotos ?? 0}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1.5 min-w-0">
            <UserAvatar
              nomeCompleto={v.autor_nome}
              usuario={v.autor_usuario}
              size={22}
            />
            <span className="truncate font-semibold text-foreground">
              {v.autor_nome || v.autor_usuario}
            </span>
          </div>
          <span className="font-mono text-[10px] shrink-0">
            {formatarDataHoraPt(v.atualizado_em)}
          </span>
        </div>

        {pendBreak && (
          <div className="rounded-xl border border-amber-300 bg-white/90 p-2.5 space-y-2 text-[11px] text-amber-950">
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
          <div className="rounded-xl border border-rose-300 bg-white/90 p-2.5 space-y-2 text-[11px] text-rose-950">
            <p className="font-bold flex items-center gap-1.5 text-rose-800">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              Substituição solicitada por {pendReplace.solicitante_nome}
            </p>
            <p className="leading-snug text-rose-900">
              Candidata: <strong>{pendReplace.nova_id_fiscalizacao}</strong>.
              Atenção: ao aceitar a substituição, esta vistoria antiga irá
              sumir definitivamente.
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

        {!pendBreak && !pendReplace && (
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleQuebrar(v)}
              className="btn-ghost-navy !py-1.5 !px-3 !text-[11px]"
            >
              <Unlock className="h-3 w-3 text-amber-600" />
              <span>{isAdm ? "Quebrar" : "Solicitar Quebra"}</span>
            </button>
          </div>
        )}
      </motion.article>
    );
  };

  return (
    <div className="min-h-screen w-full bg-[radial-gradient(circle_at_top_right,#f8fbff,#eef4fb_55%,#e8eff8)] pb-16">
      <div className="sticky top-0 z-30 border-b border-border/70 bg-white/85 px-5 py-4 backdrop-blur-md lg:px-8">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-white text-navy shadow-xs lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-blue">
                ACERVO REGULATÓRIO IMUTÁVEL
              </p>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
                  Vistorias Fechadas
                </h1>
                <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-extrabold text-white">
                  {itens.length}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void carregar()}
            className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-5 pt-6 lg:px-8">
        {erro && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            {erro}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {CONCESSOES.map((conc) => {
            const dados = porConcessao[conc];
            const theme = getConcessionTheme(conc, "Fiscalização");
            const fiscKey = `${conc}:fisc`;
            const monKey = `${conc}:mon`;
            const fiscAberta = !gruposFechados[fiscKey];
            const monAberta = !gruposFechados[monKey];

            return (
              <section
                key={conc}
                className={`rounded-3xl p-4 space-y-4 ${GENERATOR_CARD_CLS}`}
              >
                <div className="flex items-center justify-between border-b border-border/70 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: theme.primary }}
                    />
                    <h2 className="text-base font-extrabold text-navy">{conc}</h2>
                  </div>
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-extrabold text-navy">
                    {dados.total}
                  </span>
                </div>

                {/* Subclasse Fiscalização (por anos) */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => toggleGrupo(fiscKey)}
                    className="flex w-full items-center justify-between rounded-xl bg-secondary/60 px-3 py-2 text-xs font-extrabold text-navy"
                  >
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-accent" />
                      Fiscalização
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        fiscAberta ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {fiscAberta && (
                      <motion.div
                        initial={isPerf ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={isPerf ? undefined : { opacity: 0, height: 0 }}
                        className="space-y-3 overflow-hidden"
                      >
                        {dados.anosFisc.length === 0 ? (
                          <p className="px-2 text-xs text-muted-foreground">
                            Nenhuma fiscalização fechada.
                          </p>
                        ) : (
                          dados.anosFisc.map(([ano, listaAno]) => (
                            <div key={ano} className="space-y-2">
                              <p className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-blue">
                                Ano {ano}
                              </p>
                              <div className="space-y-2">
                                {listaAno.map(renderCard)}
                              </div>
                            </div>
                          ))
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Subclasse Monitoramento (por fiscalização base) */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => toggleGrupo(monKey)}
                    className="flex w-full items-center justify-between rounded-xl bg-secondary/60 px-3 py-2 text-xs font-extrabold text-navy"
                  >
                    <span className="flex items-center gap-1.5">
                      <FolderKanban className="h-3.5 w-3.5 text-accent" />
                      Monitoramento
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        monAberta ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {monAberta && (
                      <motion.div
                        initial={isPerf ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={isPerf ? undefined : { opacity: 0, height: 0 }}
                        className="space-y-3 overflow-hidden"
                      >
                        {dados.basesMon.length === 0 ? (
                          <p className="px-2 text-xs text-muted-foreground">
                            Nenhum monitoramento fechado.
                          </p>
                        ) : (
                          dados.basesMon.map(([origem, listaMon]) => (
                            <div key={origem} className="space-y-2">
                              <p className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-blue">
                                Fiscalização {origem}
                              </p>
                              <div className="space-y-2">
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
      </div>
    </div>
  );
};

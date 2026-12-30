import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Archive,
  ChevronDown,
  ClipboardCheck,
  Loader2,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  listarVistoriasFechadasApi,
  obterVistoriaNuvemSomenteLeituraApi,
  VistoriaNuvemItem,
} from "../../services/vistoriasCloudApi";
import {
  MonitoramentoAnteriorItem,
  MonitoramentoAnteriorMeta,
  TipoRelatorio,
} from "../../types/report.types";
import { getConcessionTheme } from "../../utils/concessionTheme";
import { converterVistoriaFechadaParaMonitoramento } from "../../utils/vistoriaFechadaMonitoramento";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { ThemedModalShell } from "./ThemedModalShell";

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

interface SelecionarVistoriaFechadaModalProps {
  tipoRelatorio: TipoRelatorio;
  onSelect: (
    items: MonitoramentoAnteriorItem[],
    meta: MonitoramentoAnteriorMeta,
    nomeExibicao: string
  ) => void;
  onClose: () => void;
}

export const SelecionarVistoriaFechadaModal: React.FC<
  SelecionarVistoriaFechadaModalProps
> = ({ tipoRelatorio, onSelect, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [itens, setItens] = useState<VistoriaNuvemItem[]>([]);
  const [busca, setBusca] = useState("");
  const [gruposFechados, setGruposFechados] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      setLoading(true);
      setErro(null);
      try {
        const lista = await listarVistoriasFechadasApi();
        if (ativo) {
          setItens(lista.filter((v) => v.concessao === tipoRelatorio));
        }
      } catch (err) {
        if (ativo) {
          setErro(
            err instanceof Error
              ? err.message
              : "Não foi possível carregar as vistorias fechadas."
          );
        }
      } finally {
        if (ativo) setLoading(false);
      }
    };
    void carregar();
    return () => {
      ativo = false;
    };
  }, [tipoRelatorio]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return itens;
    return itens.filter((v) =>
      `${v.id_fiscalizacao} ${v.modalidade} ${v.autor_nome || v.autor_usuario || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [itens, busca]);

  const dados = useMemo(() => {
    const fiscMap = new Map<string, VistoriaNuvemItem[]>();
    const monMap = new Map<string, VistoriaNuvemItem[]>();

    for (const item of filtrados) {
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

    return { anosFisc, basesMon, total: filtrados.length };
  }, [filtrados]);

  const toggleGrupo = (chave: string) => {
    setGruposFechados((prev) => ({ ...prev, [chave]: !prev[chave] }));
  };

  const handleEscolher = async (v: VistoriaNuvemItem) => {
    if (v.payload_json?.fechamento?.midia_arquivada) {
      toast.warning(
        "Esta vistoria está em modo histórico (somente consulta) e não possui mais fotos para comparação."
      );
      return;
    }
    setLoadingId(v.id);
    try {
      const dadosCarregados = await obterVistoriaNuvemSomenteLeituraApi(v.id, true);
      const { items, meta } =
        await converterVistoriaFechadaParaMonitoramento(dadosCarregados);
      onSelect(items, meta, v.id_fiscalizacao);
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Falha ao carregar os dados da vistoria fechada."
      );
    } finally {
      setLoadingId(null);
    }
  };

  const renderPill = (v: VistoriaNuvemItem) => {
    const theme = getConcessionTheme(v.concessao, v.modalidade, true);
    const ehHistorico = Boolean(v.payload_json?.fechamento?.midia_arquivada);
    const carregandoEsta = loadingId === v.id;
    const label =
      v.modalidade === "Monitoramento"
        ? `${extrairCicloMon(v)}° monitoramento`
        : v.id_fiscalizacao;

    return (
      <button
        key={v.id}
        type="button"
        disabled={Boolean(loadingId) || ehHistorico}
        onClick={() => void handleEscolher(v)}
        style={{ backgroundColor: ehHistorico ? undefined : theme.primary }}
        title={
          ehHistorico
            ? "Histórico (somente consulta)"
            : `${v.id_fiscalizacao} · ${v.total_fotos} foto(s) · Clique para selecionar`
        }
        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-sm transition-all ${
          ehHistorico
            ? "cursor-not-allowed border border-slate-200 bg-slate-200 text-slate-500"
            : "text-white hover:brightness-110 active:scale-95 disabled:opacity-60"
        }`}
      >
        {carregandoEsta && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        <span>{label}</span>
        {!ehHistorico && (
          <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-[10px] font-bold">
            {v.total_fotos}
          </span>
        )}
      </button>
    );
  };

  const themeFisc = getConcessionTheme(tipoRelatorio, "Fiscalização", true);
  const themeMon = getConcessionTheme(tipoRelatorio, "Monitoramento", true);
  const fiscKey = `${tipoRelatorio}:fisc`;
  const monKey = `${tipoRelatorio}:mon`;
  const fiscAberta = !gruposFechados[fiscKey];
  const monAberta = !gruposFechados[monKey];

  return (
    <ThemedModalShell
      icon={<Archive className="h-5 w-5" />}
      title={`Vistorias Fechadas · ${tipoRelatorio}`}
      subtitle="Selecione uma vistoria fechada para usar como base de comparação no Monitoramento"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <div className="flex-1 min-h-0 overflow-y-auto bg-[#f6f9fc] p-6 sm:p-8 space-y-6">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Filtrar por código da vistoria, modalidade ou autor..."
            className="w-full rounded-2xl border border-border bg-white py-2.5 pl-10 pr-4 text-xs text-foreground shadow-xs outline-none focus:border-primary"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2.5 py-16 text-xs font-semibold text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando vistorias fechadas de {tipoRelatorio}...
          </div>
        ) : erro ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-xs font-semibold text-red-700">
            {erro}
          </div>
        ) : (
          <section className={`rounded-3xl p-6 space-y-5 ${GENERATOR_CARD_CLS}`}>
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-4 w-1 rounded-full"
                  style={{ backgroundColor: themeFisc.primary }}
                />
                <h2 className="text-base font-extrabold text-navy">
                  {tipoRelatorio}
                </h2>
              </div>
            </div>

            {/* Fiscalização */}
            <div
              className="space-y-3 border-l-2 pl-4"
              style={{ borderLeftColor: `${themeFisc.primary}65` }}
            >
              <button
                type="button"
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
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200 ${
                    fiscAberta ? "rotate-180" : ""
                  }`}
                />
              </button>

              {fiscAberta && (
                <div className="space-y-4 pt-1">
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
                          {listaAno.map(renderPill)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Monitoramento */}
            <div
              className="space-y-3 border-l-2 pl-4"
              style={{ borderLeftColor: `${themeMon.primary}65` }}
            >
              <button
                type="button"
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
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200 ${
                    monAberta ? "rotate-180" : ""
                  }`}
                />
              </button>

              {monAberta && (
                <div className="space-y-4 pt-1">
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
                          {listaMon.map(renderPill)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </ThemedModalShell>
  );
};

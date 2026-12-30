import React, { useEffect, useMemo, useState } from "react";
import { Archive, CheckCircle2, Loader2, Search } from "lucide-react";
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
import { converterVistoriaFechadaParaMonitoramento } from "../../utils/vistoriaFechadaMonitoramento";
import { ThemedModalShell } from "./ThemedModalShell";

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

  const handleEscolher = async (v: VistoriaNuvemItem) => {
    if (v.payload_json?.fechamento?.midia_arquivada) {
      toast.warning(
        "Esta vistoria está em modo histórico (somente consulta) e não possui mais fotos para comparação."
      );
      return;
    }
    setLoadingId(v.id);
    try {
      const dados = await obterVistoriaNuvemSomenteLeituraApi(v.id, true);
      const { items, meta } = await converterVistoriaFechadaParaMonitoramento(dados);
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

  return (
    <ThemedModalShell
      icon={<Archive className="h-5 w-5" />}
      title={`Vistorias Fechadas · ${tipoRelatorio}`}
      subtitle="Selecione uma vistoria fechada para usar como base de comparação no Monitoramento"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por código, modalidade ou autor..."
            className="w-full rounded-xl border border-input bg-secondary/50 py-2 pl-9 pr-3 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando vistorias fechadas de {tipoRelatorio}...
          </div>
        ) : erro ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
            {erro}
          </div>
        ) : filtrados.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
            Nenhuma vistoria fechada encontrada para {tipoRelatorio}.
          </div>
        ) : (
          <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
            {filtrados.map((v) => {
              const ehHistorico = Boolean(v.payload_json?.fechamento?.midia_arquivada);
              const carregandoEsta = loadingId === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={Boolean(loadingId) || ehHistorico}
                  onClick={() => void handleEscolher(v)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                    ehHistorico
                      ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60"
                      : "border-border bg-card hover:border-primary hover:bg-secondary/40"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-navy">
                        {v.id_fiscalizacao}
                      </span>
                      <span className="rounded-md bg-secondary px-2 py-0.5 text-[10px] font-bold text-foreground">
                        {v.modalidade}
                      </span>
                      {ehHistorico && (
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          Histórico (somente consulta)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {v.total_fotos} foto(s) · Autor:{" "}
                      {v.autor_nome || v.autor_usuario || "—"}
                    </p>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground">
                    {carregandoEsta ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Carregando...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Selecionar
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </ThemedModalShell>
  );
};

import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Lock, RefreshCw, X } from "lucide-react";
import {
  PreviewFechamentoResponse,
  previewFechamentoVistoriaApi,
} from "../../services/vistoriasCloudApi";
import { UserRole } from "../../types/auth.types";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

interface FecharVistoriaModalProps {
  item: VistoriaUnificadaItem;
  currentUserRole?: UserRole;
  onConfirmarFechamento: (opts: {
    fiscalizacaoOrigem?: string;
    substituirVistoriaId?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export const FecharVistoriaModal: React.FC<FecharVistoriaModalProps> = ({
  item,
  currentUserRole,
  onConfirmarFechamento,
  onClose,
}) => {
  const isAdm = currentUserRole === "adm";
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewFechamentoResponse | null>(null);
  const [fiscOrigem, setFiscOrigem] = useState<string>("");
  const [modoSubstituir, setModoSubstituir] = useState(false);
  const [alvoSubstituirId, setAlvoSubstituirId] = useState<string>("");

  const carregarPreview = async (origem?: string) => {
    setLoading(true);
    setErro(null);
    try {
      const res = await previewFechamentoVistoriaApi(item.id, origem);
      setPreview(res);
      if (!origem && res.sugestao.fiscalizacao_origem) {
        setFiscOrigem(res.sugestao.fiscalizacao_origem);
      }
      if (res.fechadas_substituiveis.length > 0 && !alvoSubstituirId) {
        setAlvoSubstituirId(res.fechadas_substituiveis[0].id);
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao carregar previsão.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const origemMeta = String(
      item.rawNuvem?.payload_json?.documento_anterior_meta?.fiscalizacao_origem || ""
    ).trim();
    if (item.modalidade === "Monitoramento" && origemMeta) {
      setFiscOrigem(origemMeta);
      void carregarPreview(origemMeta);
    } else {
      void carregarPreview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  const confirmar = async (substituir: boolean) => {
    if (substituir && !alvoSubstituirId) {
      setErro("Selecione qual vistoria fechada deseja substituir.");
      return;
    }
    setSubmitting(true);
    setErro(null);
    try {
      await onConfirmarFechamento({
        fiscalizacaoOrigem:
          item.modalidade === "Monitoramento" ? fiscOrigem || undefined : undefined,
        substituirVistoriaId: substituir ? alvoSubstituirId : undefined,
      });
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao fechar vistoria.");
    } finally {
      setSubmitting(false);
    }
  };

  const fotosReferenciadas = new Set<string>();
  const pj = item.rawNuvem?.payload_json;
  for (const reg of pj?.registros_nc || []) {
    const f1 = String(reg.Foto || "").trim().toLowerCase();
    const f2 = String(reg["Foto Anterior"] || "").trim().toLowerCase();
    if (f1) fotosReferenciadas.add(f1);
    if (f2) fotosReferenciadas.add(f2);
  }
  for (const oc of pj?.ocorrencias || []) {
    const fn = String(oc.foto_nome || "").trim().toLowerCase();
    if (fn) fotosReferenciadas.add(fn);
  }
  const fotosSobrando = Math.max(0, item.totalFotos - fotosReferenciadas.size);

  const basesUnicas = Array.from(
    new Map(
      (preview?.fiscalizacoes_base || [])
        .filter((b) => b.fiscalizacao_origem)
        .map((b) => [b.fiscalizacao_origem, b])
    ).values()
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-navy/10 text-navy">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-navy">
                Fechar Vistoria
              </h3>
              <p className="text-[11px] text-muted-foreground">
                {item.idFiscalizacao} · {item.concessao} · {item.modalidade}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-secondary hover:text-navy"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            Reformulação de nome e bloqueio de edição
          </p>
          <p className="leading-relaxed">
            Ao fechar esta vistoria, ela não poderá ser aberta diretamente e o
            nome será reformulado para seguir a ordem oficial das vistorias
            fechadas.
          </p>
          {preview && !modoSubstituir && (
            <p className="font-mono font-extrabold text-navy pt-1">
              Novo nome: {preview.sugestao.nome_fechado}
            </p>
          )}
        </div>

        {fotosSobrando > 0 && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-1">
            <p className="font-bold flex items-center gap-1.5 text-rose-800">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              Fotos excedentes serão excluídas
            </p>
            <p className="leading-relaxed text-rose-900">
              Esta vistoria possui <strong>{fotosSobrando}</strong> foto(s) que não está(ão) vinculada(s) a nenhuma NC/PA. Ao fechar, essas fotos sobrando serão excluídas permanentemente da nuvem.
            </p>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Calculando numeração oficial...</span>
          </div>
        ) : (
          <>
            {item.modalidade === "Monitoramento" && basesUnicas.length > 0 && !modoSubstituir && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Fiscalização base vinculada
                </label>
                <select
                  value={fiscOrigem}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFiscOrigem(next);
                    void carregarPreview(next);
                  }}
                  className="w-full rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs font-semibold text-navy"
                >
                  {basesUnicas.map((b) => (
                    <option key={b.fiscalizacao_origem} value={b.fiscalizacao_origem}>
                      {b.fiscalizacao_origem} ({b.id_fiscalizacao})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {modoSubstituir && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-navy">
                  Escolha a vistoria fechada que será substituída:
                </p>
                {preview && preview.fechadas_substituiveis.length > 0 ? (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {preview.fechadas_substituiveis.map((f) => {
                      const selected = alvoSubstituirId === f.id;
                      const temPend = Boolean(
                        f.fechamento?.pending_break || f.fechamento?.pending_replace
                      );
                      return (
                        <button
                          key={f.id}
                          type="button"
                          disabled={temPend}
                          onClick={() => setAlvoSubstituirId(f.id)}
                          className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                            selected
                              ? "border-navy bg-navy/5 ring-1 ring-navy"
                              : "border-border bg-white hover:bg-secondary/50"
                          } ${temPend ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-extrabold text-navy">
                              {f.id_fiscalizacao}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {f.total_fotos} foto(s)
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {f.autor_nome || "Equipe ARPE"}
                            {temPend ? " · Já possui pendência" : ""}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    Nenhuma vistoria fechada de {item.concessao} · {item.modalidade} disponível para substituir.
                  </p>
                )}

                <p className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-900">
                  {isAdm
                    ? "Como ADM, a substituição será aplicada imediatamente e a vistoria antiga irá sumir."
                    : "A substituição ficará pendente em Vistorias Fechadas até outro usuário aceitar (ao aceitar, a vistoria antiga irá sumir)."}
                </p>
              </div>
            )}

            {erro && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {erro}
              </p>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/70">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
          >
            Cancelar
          </button>

          {!modoSubstituir ? (
            <>
              <button
                type="button"
                disabled={loading || submitting}
                onClick={() => setModoSubstituir(true)}
                className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Substituir</span>
              </button>

              <button
                type="button"
                disabled={loading || submitting}
                onClick={() => void confirmar(false)}
                className="btn-tactile-navy !py-2 !px-4 !text-xs"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>OK, Fechar</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModoSubstituir(false)}
                className="btn-ghost-navy !py-2 !px-3.5 !text-xs"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={
                  loading ||
                  submitting ||
                  !preview?.fechadas_substituiveis.length
                }
                onClick={() => void confirmar(true)}
                className="btn-tactile-navy !py-2 !px-4 !text-xs"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>{isAdm ? "Substituir Agora" : "Solicitar Substituição"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

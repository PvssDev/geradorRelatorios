import React, { useState } from "react";
import {
  AlertTriangle,
  Camera,
  FileText,
  Loader2,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  DocxFechadaParseResult,
  importarVistoriaFechadaDocxApi,
  parseDocxParaVistoriaFechadaApi,
} from "../../services/vistoriasCloudApi";
import { CategoriaRelatorio, TipoRelatorio } from "../../types/report.types";

interface ImportarVistoriaFechadaModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void> | void;
}

const CONCESSOES: readonly TipoRelatorio[] = ["CRA", "CRC", "SOCICAM"];
const MODALIDADES: readonly CategoriaRelatorio[] = [
  "Fiscalização",
  "Monitoramento",
];

export const ImportarVistoriaFechadaModal: React.FC<
  ImportarVistoriaFechadaModalProps
> = ({ open, onClose, onImported }) => {
  const [concessao, setConcessao] = useState<TipoRelatorio>("CRA");
  const [modalidade, setModalidade] =
    useState<CategoriaRelatorio>("Fiscalização");
  const [local, setLocal] = useState("");
  const [fiscalizacaoOrigem, setFiscalizacaoOrigem] = useState("2026-001");
  const [arquivoNome, setArquivoNome] = useState("");
  const [parsed, setParsed] = useState<DocxFechadaParseResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const resetar = () => {
    setArquivoNome("");
    setParsed(null);
    setLocal("");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArquivoNome(file.name);
    setParsing(true);
    setParsed(null);
    try {
      const res = await parseDocxParaVistoriaFechadaApi(file);
      setParsed(res);
      setConcessao(res.resumo.concessao_sugerida);
      setModalidade(res.resumo.modalidade_sugerida);
      if (res.itens[0]?.trecho && !local) {
        setLocal(res.itens[0].trecho);
      }
      toast.success("Documento lido com sucesso!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Falha ao processar o .docx."
      );
      setArquivoNome("");
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmar = async () => {
    if (!parsed) return;
    setSaving(true);
    try {
      const res = await importarVistoriaFechadaDocxApi({
        concessao,
        modalidade,
        local: local.trim(),
        fiscalizacao_origem:
          modalidade === "Monitoramento"
            ? fiscalizacaoOrigem.trim() || "2026-001"
            : undefined,
        metadados: parsed.metadados,
        itens: parsed.itens,
      });
      toast.success(
        `Vistoria ${res.id_fiscalizacao} importada (${res.total_fotos} foto(s))!`
      );
      resetar();
      await onImported();
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao importar vistoria."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-3xl border border-border bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-border/70 pb-3">
          <div>
            <h2 className="text-base font-extrabold text-navy">
              Adicionar Vistoria Fechada (.docx)
            </h2>
            <p className="text-xs text-muted-foreground">
              Extrai NCs, PAs e fotos (anterior e posterior em monitoramentos).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={parsing || saving}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-secondary hover:text-navy"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-5 text-center transition hover:border-navy/50 hover:bg-slate-100/70">
          {parsing ? (
            <Loader2 className="h-6 w-6 animate-spin text-navy" />
          ) : (
            <Upload className="h-6 w-6 text-navy" />
          )}
          <span className="text-xs font-bold text-navy">
            {parsing
              ? "Lendo e extraindo ocorrências e fotos do .docx..."
              : arquivoNome || "Clique para selecionar o arquivo .docx"}
          </span>
          <input
            type="file"
            accept=".docx"
            disabled={parsing || saving}
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </label>

        {parsed && (
          <div className="space-y-3 rounded-2xl border border-border bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-navy">
                <FileText className="h-3.5 w-3.5 text-accent" />
                Resumo Extraído ({parsed.resumo.modalidade_sugerida})
              </span>
              <div className="flex items-center gap-3 text-xs font-extrabold">
                <span className="inline-flex items-center gap-1 text-navy">
                  <Camera className="h-3.5 w-3.5 text-accent" />
                  {parsed.resumo.total_fotos}
                </span>
                <span className="inline-flex items-center gap-1 text-nc">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {parsed.resumo.total_ncs} NCs
                </span>
                <span className="inline-flex items-center gap-1 text-pa">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {parsed.resumo.total_pas} PAs
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Concessão
                </label>
                <select
                  value={concessao}
                  onChange={(e) => setConcessao(e.target.value as TipoRelatorio)}
                  className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-navy"
                >
                  {CONCESSOES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Modalidade
                </label>
                <select
                  value={modalidade}
                  onChange={(e) =>
                    setModalidade(e.target.value as CategoriaRelatorio)
                  }
                  className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-navy"
                >
                  {MODALIDADES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {modalidade === "Monitoramento" && (
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Fiscalização de Origem (ex: 2026-001)
                </label>
                <input
                  type="text"
                  value={fiscalizacaoOrigem}
                  onChange={(e) => setFiscalizacaoOrigem(e.target.value)}
                  className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-navy"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Local / Trecho
              </label>
              <input
                type="text"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                placeholder="Ex: Rodovia PE-009 / TIP Recife"
                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-navy"
              />
            </div>

            {parsed.itens.some((i) => i.foto_anterior_b64 || i.foto_posterior_b64) && (
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                {parsed.itens.slice(0, 6).map((it, idx) => (
                  <div
                    key={`${it.id_nc}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate font-bold text-navy">
                      {it.tipo} · {it.id_nc || `#${idx + 1}`}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {it.foto_anterior_b64 && (
                        <img
                          src={it.foto_anterior_b64}
                          alt="Anterior"
                          title="Foto Anterior"
                          className="h-7 w-7 rounded object-cover ring-1 ring-slate-200"
                        />
                      )}
                      {it.foto_posterior_b64 && (
                        <img
                          src={it.foto_posterior_b64}
                          alt="Posterior"
                          title="Foto Posterior"
                          className="h-7 w-7 rounded object-cover ring-1 ring-accent/40"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={parsing || saving}
            className="btn-ghost-navy !py-2 !px-4 !text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!parsed || parsing || saving}
            onClick={() => void handleConfirmar()}
            className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white shadow-md transition hover:bg-navy-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Salvar em Vistorias Fechadas</span>
          </button>
        </div>
      </div>
    </div>
  );
};

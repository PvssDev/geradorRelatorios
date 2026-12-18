import React, { useMemo, useRef, useState } from "react";
import {
  CloudUpload,
  Trash2,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  Images,
  CheckCircle2,
  X,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "./Card";
import { ConfirmDeleteModal } from "./Modals";
import { useReportStore } from "../store/useReportStore";
import { SortOption } from "../types/report.types";
import { parseMonitoramentoAnteriorApi } from "../services/api";
import { mapearStatusFotosAchados } from "../utils/ocorrenciaContagem";

const SORT_OPTIONS: SortOption[] = [
  "Nome (A-Z / 0-9)",
  "Nome (Z-A / 9-0)",
  "Ordem de Upload",
];

interface UploadPanelProps {
  onOpenGalleryModal: () => void;
}

export const UploadPanel: React.FC<UploadPanelProps> = ({
  onOpenGalleryModal,
}) => {
  const {
    categoriaRelatorio,
    compressImages,
    setCompressImages,
    getActiveWorkspace,
    addUploadedPhotos,
    removePhoto,
    clearPhotos,
    setSortOption,
    setCarouselIndex,
    tipoRelatorio,
    setMonitoramentoAnteriorData,
    setPlanilhaElegibilidadeFile,
  } = useReportStore();

  const ws = getActiveWorkspace();
  const isMonitoring = categoriaRelatorio === "Monitoramento";

  const [parsingDoc, setParsingDoc] = useState(false);
  const [confirmReplaceDocOpen, setConfirmReplaceDocOpen] = useState(false);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const elegInputRef = useRef<HTMLInputElement | null>(null);

  const fotosStatusMap = useMemo(
    () => mapearStatusFotosAchados(ws.registrosNc),
    [ws.registrosNc]
  );

  const vinculadasCount = useMemo(() => {
    return ws.photos.filter((f) => fotosStatusMap.has(f.name.trim().toLowerCase()))
      .length;
  }, [ws.photos, fotosStatusMap]);

  const abrirArquivoLocal = (file: File) => {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    addUploadedPhotos(files);
    toast.success(`${files.length} foto(s) adicionada(s)!`);
  };

  const handleDocAnteriorChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsingDoc(true);
    try {
      const res = await parseMonitoramentoAnteriorApi(file);
      if (ws.registrosNc.length > 0) {
        useReportStore.getState().deleteRegistrosNcBulk(
          ws.registrosNc.map((r) => ({
            idFiscalizacao: String(r["ID da Fiscalização"] || ""),
            numero: Number(r["Nº"] || 0),
          }))
        );
      }
      setMonitoramentoAnteriorData(file, res.itens_pendentes || [], res.metadados || null);
      toast.success(
        `Relatório anterior processado: ${res.itens_pendentes.length} pendência(s) extraída(s)!`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro ao ler o arquivo de monitoramento anterior.";
      toast.error(msg);
    } finally {
      setParsingDoc(false);
      e.target.value = "";
    }
  };

  return (
    <Card
      n={2}
      className="h-full"
      icon={<CloudUpload className="h-5 w-5" />}
      title="Fotos da Vistoria em Campo"
    >
      {tipoRelatorio === "CRA" && !isMonitoring && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-secondary/60 p-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-blue">
              Planilha de Demonstrativo de Elegibilidade (Quadro 1) (.xlsx)
            </div>
            <div className="text-xs text-muted-foreground">
              {ws.planilhaElegibilidadeFile ? (
                <button
                  type="button"
                  onClick={() => abrirArquivoLocal(ws.planilhaElegibilidadeFile!)}
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline cursor-pointer"
                  title="Clique para abrir/baixar a planilha anexada"
                >
                  <span>{ws.planilhaElegibilidadeFile.name}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </button>
              ) : (
                "Envie a planilha .xlsx de demonstrativo para compor o Quadro 1 dinâmico de elegibilidade"
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={elegInputRef}
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setPlanilhaElegibilidadeFile(f);
                if (f) toast.success(`Planilha "${f.name}" anexada com sucesso!`);
              }}
            />
            <button
              type="button"
              onClick={() => elegInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-navy-2 transition"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {ws.planilhaElegibilidadeFile ? "Substituir .xlsx" : "Enviar Planilha de Elegibilidade"}
            </button>
            {ws.planilhaElegibilidadeFile && (
              <button
                type="button"
                onClick={() => {
                  setPlanilhaElegibilidadeFile(null);
                  toast.info("Planilha de elegibilidade removida.");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-nc/30 bg-nc-soft px-3 py-2 text-xs font-semibold text-nc hover:bg-nc hover:text-destructive-foreground transition"
                title="Remover planilha"
              >
                <X className="h-3.5 w-3.5" />
                Remover
              </button>
            )}
          </div>
        </div>
      )}

      {isMonitoring && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-secondary/60 p-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-blue">
              Relatório Anterior de Monitoramento (.docx)
            </div>
            <div className="text-xs text-muted-foreground">
              {ws.documentoAnteriorFile ||
                ws.oldPhotosToMatch.length > 0 ||
                ws.documentoAnteriorMeta ? (
                <div className="space-y-1.5">
                  {ws.documentoAnteriorFile ? (
                    <button
                      type="button"
                      onClick={() => abrirArquivoLocal(ws.documentoAnteriorFile!)}
                      className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline cursor-pointer"
                      title="Clique para abrir/baixar o documento anexado"
                    >
                      <span>{ws.documentoAnteriorFile.name}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                      Extração anterior salva (fotos e pendências prontas para comparação)
                    </span>
                  )}

                  {/* Telemetria em letras pequenas e coloridas do documento anterior */}
                  {(() => {
                    const meta = ws.documentoAnteriorMeta;
                    const tipoDoc =
                      meta?.tipo_documento ||
                      (meta?.is_fiscalizacao
                        ? "Fiscalização"
                        : typeof meta?.N_prev === "number"
                          ? "Monitoramento"
                          : "Não identificado");
                    const cicloLabel =
                      tipoDoc === "Monitoramento" && typeof meta?.N_prev === "number"
                        ? ` (${meta.N_prev}º → ${meta.N_curr ?? meta.N_prev + 1}º)`
                        : tipoDoc === "Fiscalização"
                          ? " (→ 1º Mon.)"
                          : "";
                    const totalReg =
                      meta?.total_registros_encontrados ?? 0;
                    const totalPend =
                      meta?.total_pendencias_extraidas ?? ws.oldPhotosToMatch.length;
                    const totalFotosAnt =
                      meta?.total_fotos_extraidas ??
                      ws.oldPhotosToMatch.filter((it) => Boolean(it.old_photo_b64)).length;

                    const tipoCls =
                      tipoDoc === "Fiscalização"
                        ? "border-sky-200 bg-sky-100/90 text-sky-800"
                        : tipoDoc === "Monitoramento"
                          ? "border-indigo-200 bg-indigo-100/90 text-indigo-800"
                          : "border-amber-200 bg-amber-100/90 text-amber-800";

                    const regCls =
                      totalReg > 0
                        ? "border-teal-200 bg-teal-100/90 text-teal-800"
                        : "border-amber-200 bg-amber-100/90 text-amber-800";

                    const pendCls =
                      totalPend > 0
                        ? "border-emerald-200 bg-emerald-100/90 text-emerald-800"
                        : "border-rose-200 bg-rose-100/90 text-rose-800";

                    return (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                        <span className={`rounded-md border px-1.5 py-0.5 ${tipoCls}`}>
                          Tipo: {tipoDoc}{cicloLabel}
                        </span>
                        <span className={`rounded-md border px-1.5 py-0.5 ${regCls}`}>
                          {totalReg} registro(s) no quadro
                        </span>
                        <span className={`rounded-md border px-1.5 py-0.5 ${pendCls}`}>
                          {totalPend} pendência(s) · {totalFotosAnt} foto(s) extraída(s)
                        </span>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                "Envie o documento .docx anterior para auditar as NCs pendentes (obrigatório para CRC Monitoramento)"
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={docInputRef}
              accept=".docx"
              className="hidden"
              onChange={handleDocAnteriorChange}
            />
            <button
              type="button"
              disabled={parsingDoc}
              onClick={() => {
                if (
                  ws.oldPhotosToMatch.length > 0 ||
                  ws.registrosNc.length > 0 ||
                  Boolean(ws.documentoAnteriorFile) ||
                  Boolean(ws.documentoAnteriorMeta)
                ) {
                  setConfirmReplaceDocOpen(true);
                } else {
                  docInputRef.current?.click();
                }
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-navy-2 transition disabled:opacity-40"
            >
              {parsingDoc ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck2 className="h-4 w-4" />
              )}
              {ws.documentoAnteriorFile || ws.oldPhotosToMatch.length > 0
                ? "Substituir .docx"
                : "Enviar Relatório Anterior"}
            </button>
            {(ws.documentoAnteriorFile || ws.oldPhotosToMatch.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setMonitoramentoAnteriorData(null, []);
                  toast.info("Relatório anterior removido.");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-nc/30 bg-nc-soft px-3 py-2 text-xs font-semibold text-nc hover:bg-nc hover:text-destructive-foreground transition"
                title="Remover relatório anterior"
              >
                <X className="h-3.5 w-3.5" />
                Remover
              </button>
            )}
          </div>
        </div>
      )}

      <label
        className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[#c5daf0] bg-[#f0f6fc]/70 p-8 text-center hover:border-primary hover:shadow-md hover:bg-white transition-all duration-300"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFiles(e.dataTransfer.files);
        }}
      >
        <CloudUpload className="h-8 w-8 text-slate-blue" />
        <span className="text-sm font-medium">
          Arraste as fotos ou clique para selecionar
        </span>
        <span className="text-xs text-muted-foreground">
          JPG, JPEG, PNG · múltiplos arquivos
        </span>
        <input
          type="file"
          multiple
          accept=".jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </label>

      <label className="mt-4 flex items-center gap-3 text-sm cursor-pointer">
        <button
          type="button"
          role="switch"
          aria-checked={compressImages}
          onClick={() => setCompressImages(!compressImages)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${compressImages ? "bg-accent" : "bg-border"
            }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-card shadow transition-all ${compressImages ? "left-5" : "left-0.5"
              }`}
          />
        </button>
        Otimizar e comprimir imagens automaticamente para o Word (limite de 500 KB)
      </label>

      {ws.photos.length === 0 && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-3.5 text-xs text-foreground font-medium">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <span>Envie as fotos desta vistoria acima para liberar o registro de ocorrências.</span>
        </div>
      )}

      {ws.photos.length > 0 && (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-muted-foreground">
              {ws.photos.length}{" "}
              {ws.photos.length === 1 ? "foto carregada" : "fotos carregadas"}
              {vinculadasCount > 0 && (
                <span className="ml-2 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok">
                  {vinculadasCount} em NC/PA
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenGalleryModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground hover:border-accent hover:text-accent transition"
              >
                <Images className="h-3.5 w-3.5" />
                Ver Galeria
              </button>

              <select
                aria-label="Ordenação das fotos"
                value={ws.sortOption}
                onChange={(e) => setSortOption(e.target.value as SortOption)}
                className="rounded-lg border border-input bg-secondary/60 px-2.5 py-1 text-xs font-medium text-foreground outline-none focus:border-ring"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    Ordem: {opt}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  clearPhotos();
                  toast.info("Fotos removidas deste workspace.");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-nc/30 bg-nc-soft px-2.5 py-1 text-xs font-medium text-nc hover:bg-nc hover:text-destructive-foreground transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpar Fotos
              </button>
            </div>
          </div>

          <div className="mt-2 flex gap-3 overflow-x-auto pb-2">
            {ws.photos.map((f, i) => {
              const isSelected = i === ws.carouselIndex;
              const statusFoto = fotosStatusMap.get(f.name.trim().toLowerCase());
              return (
                <div
                  key={f.id}
                  onClick={() => setCarouselIndex(i)}
                  className={`group relative w-36 shrink-0 cursor-pointer overflow-hidden rounded-xl border bg-card transition ${isSelected
                    ? "border-accent ring-2 ring-accent/25"
                    : "border-border hover:border-accent/50"
                    }`}
                >
                  <img
                    src={f.previewUrl}
                    alt={f.name}
                    className="h-24 w-full object-cover"
                  />
                  {statusFoto && (
                    <span
                      className={`absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white shadow ${
                        statusFoto === "PA" ? "bg-amber-600" : "bg-ok"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" /> {statusFoto}
                    </span>
                  )}
                  <div className="p-2 text-[11px]">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Foto {String(i + 1).padStart(2, "0")}</span>
                    </div>
                    <div
                      className="truncate text-muted-foreground"
                      title={f.name}
                    >
                      {f.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Excluir foto"
                    onClick={(e) => {
                      e.stopPropagation();
                      removePhoto(f.id);
                    }}
                    className="absolute right-1.5 top-1.5 rounded-md bg-card/90 p-1 text-nc opacity-0 group-hover:opacity-100 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {confirmReplaceDocOpen && (
        <ConfirmDeleteModal
          title="Substituir documento de comparação?"
          description="As fotos extraídas da última vez já estão salvas. Enviar um novo documento .docx irá apagar toda a comparação feita anteriormente e substituir pelas fotos do novo arquivo."
          itemsPreview={[
            `${ws.oldPhotosToMatch.length} pendência(s) extraída(s) anteriormente`,
            `${ws.registrosNc.length} comparação(ões) registrada(s)`,
          ]}
          onClose={() => setConfirmReplaceDocOpen(false)}
          onConfirm={() => {
            setConfirmReplaceDocOpen(false);
            docInputRef.current?.click();
          }}
        />
      )}
    </Card>
  );
};

import React, { useMemo, useRef, useState } from "react";
import {
  Archive,
  CloudUpload,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  Pencil,
  X,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "./Card";
import { ConfirmDeleteModal } from "./Modals";
import { PhotoGalleryModal } from "./modals/PhotoGalleryModal";
import { SelecionarVistoriaFechadaModal } from "./modals/SelecionarVistoriaFechadaModal";
import { PhotoStripSection, PhotoStripItem } from "./upload/PhotoStripSection";
import { useReportStore } from "../store/useReportStore";
import { parseMonitoramentoAnteriorApi } from "../services/api";
import { NUVEM_EM_MANUTENCAO } from "../services/vistoriasCloudApi";
import {
  getSituacaoBadgeInfo,
  mapearSituacaoFotosMonitoramento,
  mapearStatusFotosAchados,
} from "../utils/ocorrenciaContagem";

interface UploadPanelProps {
  onOpenGalleryModal?: () => void;
}

export const UploadPanel: React.FC<UploadPanelProps> = () => {
  const {
    categoriaRelatorio,
    compressImages,
    setCompressImages,
    getActiveWorkspace,
    addUploadedPhotos,
    clearPhotos,
    setSortOption,
    reorderPhotos,
    addUploadedOldPhotos,
    clearOldPhotos,
    setOldSortOption,
    reorderOldPhotos,
    setCarouselIndex,
    monitoringNewPhotoName,
    setMonitoringNewPhotoName,
    tipoRelatorio,
    setMonitoramentoAnteriorData,
    setPlanilhaElegibilidadeFile,
  } = useReportStore();

  const ws = getActiveWorkspace();
  const isMonitoring = categoriaRelatorio === "Monitoramento";

  const [parsingDoc, setParsingDoc] = useState(false);
  const [confirmReplaceAction, setConfirmReplaceAction] = useState<"docx" | "fechada" | null>(null);
  const [showFechadasModal, setShowFechadasModal] = useState(false);
  const [editOldMediaMode, setEditOldMediaMode] = useState(false);
  const [localGalleryMode, setLocalGalleryMode] = useState<"old" | "new" | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const elegInputRef = useRef<HTMLInputElement | null>(null);

  const fotosStatusMap = useMemo(
    () => mapearStatusFotosAchados(ws.registrosNc),
    [ws.registrosNc]
  );

  const fotosSituacaoMap = useMemo(
    () => mapearSituacaoFotosMonitoramento(ws.registrosNc),
    [ws.registrosNc]
  );

  const auditedOldIds = useMemo(() => {
    const map = new Map<string, string>();
    ws.registrosNc.forEach((nc) => {
      if (!nc.is_relacionado && nc.Identificação) {
        map.set(nc.Identificação.trim(), nc.Situação || "Pendente");
      }
    });
    return map;
  }, [ws.registrosNc]);

  const vinculadasCount = useMemo(() => {
    return ws.photos.filter((f) => fotosStatusMap.has(f.name.trim().toLowerCase()))
      .length;
  }, [ws.photos, fotosStatusMap]);

  const auditadasAntigasCount = useMemo(() => {
    return ws.oldPhotosToMatch.filter((it) => auditedOldIds.has(it.id_nc)).length;
  }, [ws.oldPhotosToMatch, auditedOldIds]);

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
    toast.success(`${files.length} foto(s) nova(s) adicionada(s)!`);
  };

  const onOldFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await addUploadedOldPhotos(files);
    toast.success(`${files.length} foto(s) antiga(s) adicionada(s)!`);
  };

  const oldStripItems: PhotoStripItem[] = useMemo(
    () =>
      ws.oldPhotosToMatch.map((it, i) => {
        const src = it.old_photo_b64
          ? it.old_photo_b64.startsWith("data:")
            ? it.old_photo_b64
            : `data:image/jpeg;base64,${it.old_photo_b64}`
          : null;
        const status = auditedOldIds.get(it.id_nc);
        const badgeInfo = status ? getSituacaoBadgeInfo(status) : null;
        return {
          key: `${it.id_nc}_${i}`,
          src,
          name: it.display_label || it.id_nc || it.old_photo_path || `Foto ${i + 1}`,
          badge: badgeInfo
            ? { label: status!, className: badgeInfo.stripClassName }
            : undefined,
          isSelected: i === ws.carouselIndex,
          onSelect: () => setCarouselIndex(i),
        };
      }),
    [ws.oldPhotosToMatch, ws.carouselIndex, auditedOldIds, setCarouselIndex]
  );

  const newStripItems: PhotoStripItem[] = useMemo(
    () =>
      ws.photos.map((f, i) => {
        const key = f.name.trim().toLowerCase();
        const situacaoFoto = isMonitoring ? fotosSituacaoMap.get(key) : undefined;
        const statusFoto = !isMonitoring ? fotosStatusMap.get(key) : undefined;
        const isSelected = isMonitoring
          ? f.name === (monitoringNewPhotoName || ws.photos[0]?.name)
          : i === ws.carouselIndex;

        let badge: PhotoStripItem["badge"];
        if (isMonitoring && situacaoFoto) {
          const badgeInfo = getSituacaoBadgeInfo(situacaoFoto);
          badge = {
            label: situacaoFoto,
            className: badgeInfo.stripClassName,
          };
        } else if (statusFoto) {
          badge = {
            label: statusFoto,
            className: statusFoto === "PA" ? "bg-amber-600 text-white" : "bg-ok text-white",
          };
        }

        return {
          key: f.id,
          src: f.previewUrl,
          name: f.name,
          badge,
          isSelected,
          onSelect: () => {
            if (isMonitoring) {
              setMonitoringNewPhotoName(f.name);
            } else {
              setCarouselIndex(i);
            }
          },
        };
      }),
    [
      ws.photos,
      ws.carouselIndex,
      isMonitoring,
      monitoringNewPhotoName,
      fotosStatusMap,
      fotosSituacaoMap,
      setMonitoringNewPhotoName,
      setCarouselIndex,
    ]
  );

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
              Selecionar Relatório Anterior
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
                      {ws.documentoAnteriorMeta?.vistoria_fechada_nome
                        ? `Vistoria Fechada: ${ws.documentoAnteriorMeta.vistoria_fechada_nome}`
                        : "Extração anterior salva (fotos e pendências prontas para comparação)"}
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
                    const totalFotosAnt = ws.oldPhotosToMatch.filter((it) =>
                      Boolean(it.old_photo_b64)
                    ).length;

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
              disabled={parsingDoc || NUVEM_EM_MANUTENCAO}
              onClick={() => {
                if (
                  ws.oldPhotosToMatch.length > 0 ||
                  ws.registrosNc.length > 0 ||
                  Boolean(ws.documentoAnteriorFile) ||
                  Boolean(ws.documentoAnteriorMeta)
                ) {
                  setConfirmReplaceAction("fechada");
                } else {
                  setShowFechadasModal(true);
                }
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-card px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary/5 transition disabled:opacity-40"
              title={
                NUVEM_EM_MANUTENCAO
                  ? "Nuvem em manutenção"
                  : "Usar uma vistoria fechada da nuvem como relatório anterior"
              }
            >
              <Archive className="h-4 w-4" />
              Vistorias Fechadas
            </button>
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
                  setConfirmReplaceAction("docx");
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
                : "Documento .docx"}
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

      {isMonitoring && editOldMediaMode ? (
        <div
          key="monitoring-edit-media"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 animate-in fade-in slide-in-from-top-2 duration-200"
        >
          <label
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#c5daf0] bg-[#f0f6fc]/70 p-6 text-center hover:border-primary hover:shadow-md hover:bg-white transition-all duration-300"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void onOldFiles(e.dataTransfer.files);
            }}
          >
            <CloudUpload className="h-7 w-7 text-slate-blue" />
            <span className="text-sm font-semibold text-foreground">
              Fotos Antigas (caso necessário)
            </span>
            <span className="text-xs text-muted-foreground">
              Arraste ou clique · JPG, JPEG, PNG
            </span>
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => {
                void onOldFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          <label
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#c5daf0] bg-[#f0f6fc]/70 p-6 text-center hover:border-primary hover:shadow-md hover:bg-white transition-all duration-300"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFiles(e.dataTransfer.files);
            }}
          >
            <CloudUpload className="h-7 w-7 text-slate-blue" />
            <span className="text-sm font-semibold text-foreground">
              Fotos Novas (Vistoria em Campo)
            </span>
            <span className="text-xs text-muted-foreground">
              Arraste ou clique · JPG, JPEG, PNG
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
        </div>
      ) : (
        <label
          key="standard-upload-dropzone"
          className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[#c5daf0] bg-[#f0f6fc]/70 p-8 text-center hover:border-primary hover:shadow-md hover:bg-white transition-all duration-300 animate-in fade-in duration-200"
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
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-3 text-sm cursor-pointer">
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
          Otimizar e comprimir imagens automaticamente
        </label>

        {isMonitoring && (
          <button
            type="button"
            onClick={() => setEditOldMediaMode((prev) => !prev)}
            aria-pressed={editOldMediaMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
              editOldMediaMode
                ? "border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                : "border-border bg-card text-foreground hover:border-primary hover:text-primary"
            }`}
            title="Alternar entre Fotos Recentes e Antigas e Recentes"
          >
            <Pencil className="h-3.5 w-3.5" />
            {editOldMediaMode ? "Antigas e Recentes" : "Fotos Recentes"}
          </button>
        )}
      </div>

      {ws.photos.length === 0 && (!isMonitoring || ws.oldPhotosToMatch.length === 0) && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-3.5 text-xs text-foreground font-medium">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <span>Envie as fotos desta vistoria acima para liberar o registro de ocorrências.</span>
        </div>
      )}

      {isMonitoring && editOldMediaMode ? (
        <div
          key="monitoring-strips-edit"
          className="animate-in fade-in slide-in-from-top-2 duration-200"
        >
          <PhotoStripSection
            label="Antigas"
            countText={`${ws.oldPhotosToMatch.length} ${ws.oldPhotosToMatch.length === 1 ? "foto carregada" : "fotos carregadas"
              }`}
            extraBadgeText={
              auditadasAntigasCount > 0 ? `${auditadasAntigasCount} auditada(s)` : undefined
            }
            sortOption={ws.oldSortOption || "Ordem de Upload"}
            onSortChange={setOldSortOption}
            onOpenGallery={() => setLocalGalleryMode("old")}
            onClear={() => {
              clearOldPhotos();
              toast.info("Fotos antigas removidas deste workspace.");
            }}
            onReorder={reorderOldPhotos}
            items={oldStripItems}
          />

          <PhotoStripSection
            label="Novas"
            countText={`${ws.photos.length} ${ws.photos.length === 1 ? "foto carregada" : "fotos carregadas"
              }`}
            extraBadgeText={vinculadasCount > 0 ? `${vinculadasCount} auditada(s)` : undefined}
            sortOption={ws.sortOption}
            onSortChange={setSortOption}
            onOpenGallery={() => setLocalGalleryMode("new")}
            onClear={() => {
              clearPhotos();
              toast.info("Fotos novas removidas deste workspace.");
            }}
            onReorder={reorderPhotos}
            items={newStripItems}
          />
        </div>
      ) : (
        <div key="standard-strip" className="animate-in fade-in duration-200">
          <PhotoStripSection
            label={isMonitoring ? "Novas" : undefined}
            countText={`${ws.photos.length} ${ws.photos.length === 1 ? "foto carregada" : "fotos carregadas"
              }`}
            extraBadgeText={
              vinculadasCount > 0
                ? isMonitoring
                  ? `${vinculadasCount} auditada(s)`
                  : `${vinculadasCount} em NC/PA`
                : undefined
            }
            sortOption={ws.sortOption}
            onSortChange={setSortOption}
            onOpenGallery={() => setLocalGalleryMode("new")}
            onClear={() => {
              clearPhotos();
              toast.info("Fotos removidas deste workspace.");
            }}
            onReorder={reorderPhotos}
            items={newStripItems}
          />
        </div>
      )}

      {localGalleryMode && (
        <PhotoGalleryModal
          mode={localGalleryMode}
          allowDelete={true}
          onClose={() => setLocalGalleryMode(null)}
        />
      )}

      {showFechadasModal && (
        <SelecionarVistoriaFechadaModal
          tipoRelatorio={tipoRelatorio}
          onSelect={(items, meta, nomeExibicao) => {
            if (ws.registrosNc.length > 0) {
              useReportStore.getState().deleteRegistrosNcBulk(
                ws.registrosNc.map((r) => ({
                  idFiscalizacao: String(r["ID da Fiscalização"] || ""),
                  numero: Number(r["Nº"] || 0),
                }))
              );
            }
            setMonitoramentoAnteriorData(null, items, meta);
            toast.success(
              `Vistoria fechada "${nomeExibicao}" carregada: ${items.length} item(ns) pronto(s) para comparação!`
            );
          }}
          onClose={() => setShowFechadasModal(false)}
        />
      )}

      {confirmReplaceAction && (
        <ConfirmDeleteModal
          title="Substituir documento de comparação?"
          description="As fotos extraídas da última vez já estão salvas. Carregar outra referência irá apagar toda a comparação feita anteriormente e substituir pelas fotos do novo arquivo."
          itemsPreview={[
            `${ws.oldPhotosToMatch.length} pendência(s) extraída(s) anteriormente`,
            `${ws.registrosNc.length} comparação(ões) registrada(s)`,
          ]}
          onClose={() => setConfirmReplaceAction(null)}
          onConfirm={() => {
            const action = confirmReplaceAction;
            setConfirmReplaceAction(null);
            if (action === "fechada") {
              setShowFechadasModal(true);
            } else {
              docInputRef.current?.click();
            }
          }}
        />
      )}
    </Card>
  );
};

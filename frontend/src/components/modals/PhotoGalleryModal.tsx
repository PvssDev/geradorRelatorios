import React, { useMemo } from "react";
import { useReportStore } from "../../store/useReportStore";
import { MonitoramentoAnteriorItem, UploadedPhotoItem } from "../../types/report.types";
import { DarkGalleryModal, DarkGalleryItem } from "./DarkGalleryModal";
import {
  getSituacaoBadgeInfo,
  mapearSituacaoFotosMonitoramento,
  mapearStatusFotosAchados,
} from "../../utils/ocorrenciaContagem";

interface PhotoGalleryModalProps {
  mode?: "new" | "old";
  allowDelete?: boolean;
  onClose: () => void;
}

const getOldPhotoSrc = (item: MonitoramentoAnteriorItem): string | null => {
  if (!item.old_photo_b64) return null;
  return item.old_photo_b64.startsWith("data:")
    ? item.old_photo_b64
    : `data:image/jpeg;base64,${item.old_photo_b64}`;
};

export const PhotoGalleryModal: React.FC<PhotoGalleryModalProps> = ({
  mode = "new",
  allowDelete = false,
  onClose,
}) => {
  const {
    categoriaRelatorio,
    getActiveWorkspace,
    setCarouselIndex,
    removePhoto,
    removeOldPhoto,
    reorderPhotos,
    reorderOldPhotos,
    monitoringNewPhotoName,
    setMonitoringNewPhotoName,
  } = useReportStore();
  const ws = getActiveWorkspace();
  const isMonitoring = categoriaRelatorio === "Monitoramento";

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

  const items: DarkGalleryItem[] = useMemo(() => {
    if (mode === "old") {
      return ws.oldPhotosToMatch.map((item: MonitoramentoAnteriorItem, index: number) => {
        const numLabel = `#${String(index + 1).padStart(2, "0")}`;
        const label = item.display_label || item.id_nc || item.old_photo_path || `Foto ${index + 1}`;
        const isCurrent = index === ws.carouselIndex;
        const status = auditedOldIds.get(item.id_nc);

        return {
          key: `${item.id_nc}_${index}`,
          imageUrl: getOldPhotoSrc(item),
          imageAlt: label,
          title: label,
          subtitle: isCurrent ? "Selecionada no carrossel" : "Clique para selecionar",
          searchText: `${numLabel} ${label} ${item.old_photo_path || ""} ${status || "Pendente"}`,
          topLeftBadge: { label: numLabel },
          topRightBadge: getSituacaoBadgeInfo(status),
          isSelected: isCurrent,
          onSelect: () => {
            setCarouselIndex(index);
            onClose();
          },
          onDelete: allowDelete ? () => removeOldPhoto(item.id_nc) : undefined,
        };
      });
    }

    return ws.photos.map((photo: UploadedPhotoItem, index: number) => {
      const numLabel = `#${String(index + 1).padStart(2, "0")}`;
      const isCurrent = isMonitoring
        ? photo.name === (monitoringNewPhotoName || ws.photos[0]?.name)
        : index === ws.carouselIndex;
      const situacaoFoto = isMonitoring
        ? fotosSituacaoMap.get(photo.name.trim().toLowerCase())
        : undefined;
      const statusFoto = !isMonitoring
        ? fotosStatusMap.get(photo.name.trim().toLowerCase())
        : undefined;
      const statusLabel = isMonitoring
        ? situacaoFoto || "Disponível"
        : statusFoto === "PA"
        ? "Vinculada PA"
        : statusFoto === "NC/PA"
        ? "Vinculada NC PA"
        : statusFoto === "NC"
        ? "Vinculada NC"
        : "Disponível";

      const topRightBadge = isMonitoring
        ? getSituacaoBadgeInfo(situacaoFoto)
        : statusFoto
        ? {
            label: `✓ ${statusFoto}`,
            className:
              statusFoto === "PA" ? "bg-amber-600 text-white" : "bg-ok text-white",
          }
        : {
            label: "Disponível",
            className: "bg-slate-900/85 text-slate-300 border border-white/15",
          };

      return {
        key: photo.id,
        imageUrl: photo.previewUrl,
        imageAlt: photo.name,
        title: photo.name,
        subtitle: isCurrent ? "Selecionada no carrossel" : "Clique para selecionar",
        searchText: `${numLabel} ${photo.name} ${statusLabel}`,
        topLeftBadge: {
          label: numLabel,
        },
        topRightBadge,
        isSelected: isCurrent,
        onSelect: () => {
          if (isMonitoring) {
            setMonitoringNewPhotoName(photo.name);
          } else {
            setCarouselIndex(index);
          }
          onClose();
        },
        onDelete: allowDelete ? () => removePhoto(photo.id) : undefined,
      };
    });
  }, [
    mode,
    allowDelete,
    ws.oldPhotosToMatch,
    ws.photos,
    ws.carouselIndex,
    isMonitoring,
    monitoringNewPhotoName,
    fotosStatusMap,
    fotosSituacaoMap,
    auditedOldIds,
    setMonitoringNewPhotoName,
    setCarouselIndex,
    removePhoto,
    removeOldPhoto,
    onClose,
  ]);

  return (
    <DarkGalleryModal
      title={mode === "old" ? "Galeria de Fotos Antigas" : "Galeria de Fotos do Levantamento"}
      totalCount={mode === "old" ? ws.oldPhotosToMatch.length : ws.photos.length}
      items={items}
      onReorder={allowDelete ? (mode === "old" ? reorderOldPhotos : reorderPhotos) : undefined}
      searchPlaceholder={
        mode === "old"
          ? "Pesquisar foto antiga por nome, número (#01) ou situação..."
          : isMonitoring
          ? "Pesquisar por nome da foto, número (#01) ou situação (Saneada, Pendente, Parcialmente Saneada)..."
          : "Pesquisar por nome da foto, número (#01) ou status (NC, PA, Disponível)..."
      }
      infoBanner={
        mode === "old" ? (
          <>
            <strong>Fotos Antigas:</strong> clique em qualquer foto para
            selecioná-la no carrossel de comparação
            {allowDelete ? " ou clique no X para excluí-la." : "."}
          </>
        ) : isMonitoring ? (
          <>
            <strong>Como usar a galeria:</strong> clique em qualquer foto para
            defini-la como ativa no carrossel. Fotos auditadas exibem a situação
            (<strong className="text-emerald-300">Saneada</strong>,{" "}
            <strong className="text-sky-300">Parcialmente Saneada</strong> ou{" "}
            <strong className="text-amber-300">Pendente</strong>); fotos sem
            registro exibem <strong className="text-slate-200">Disponível</strong>.
          </>
        ) : (
          <>
            <strong>Como usar a galeria:</strong> clique em qualquer foto para
            defini-la como a foto ativa do carrossel. Fotos com selo{" "}
            <strong className="text-emerald-300">✓ NC</strong> ou{" "}
            <strong className="text-amber-300">✓ PA</strong> já foram
            adicionadas ao relatório; fotos marcadas como{" "}
            <strong className="text-slate-200">Disponível</strong> ainda não
            possuem vínculo.
          </>
        )
      }
      onClose={onClose}
    />
  );
};

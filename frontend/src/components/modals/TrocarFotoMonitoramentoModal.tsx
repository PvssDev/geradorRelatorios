import React, { useMemo } from "react";
import { useReportStore } from "../../store/useReportStore";
import { salvarVistoriaLocalSilencioso } from "../../services/salvarVistoriaLocalAction";
import type { RegistroNcItem } from "../../types/report.types";
import {
  chaveItemAnterior,
  encontrarItemAnterior,
  fotosAntigasEmUso,
  fotosNovasEmUso,
  obterSrcFotoAnterior,
} from "../../utils/monitoramentoFotos";
import { DarkGalleryItem, DarkGalleryModal } from "./DarkGalleryModal";

interface TrocarFotoMonitoramentoModalProps {
  registro: RegistroNcItem;
  lado: "nova" | "anterior";
  onClose: () => void;
}

/**
 * Galeria de seleção para trocar a foto NOVA (por outra ainda não usada) ou a foto
 * ANTERIOR (por outra do relatório anterior ainda não usada) de uma ocorrência de monitoramento.
 */
export const TrocarFotoMonitoramentoModal: React.FC<
  TrocarFotoMonitoramentoModalProps
> = ({ registro, lado, onClose }) => {
  const { tipoRelatorio, getActiveWorkspace, updateRegistroNcAt } =
    useReportStore();
  const ws = getActiveWorkspace();

  const items: DarkGalleryItem[] = useMemo(() => {
    if (lado === "nova") {
      const emUso = fotosNovasEmUso(ws.registrosNc, registro);
      const atual = (registro.Foto || "").trim().toLowerCase();
      return ws.photos
        .filter((p) => {
          const n = p.name.trim().toLowerCase();
          return n === atual || !emUso.has(n);
        })
        .map((photo, idx) => {
          const isCurrent = photo.name.trim().toLowerCase() === atual;
          const num = `#${String(idx + 1).padStart(2, "0")}`;
          return {
            key: photo.id,
            imageUrl: photo.previewUrl,
            imageAlt: photo.name,
            title: photo.name,
            subtitle: isCurrent ? "Foto atual" : "Clique para selecionar",
            searchText: `${num} ${photo.name}`,
            topLeftBadge: { label: num },
            topRightBadge: isCurrent
              ? { label: "Atual", className: "bg-ok text-white" }
              : {
                  label: "Disponível",
                  className:
                    "bg-slate-900/85 text-slate-300 border border-white/15",
                },
            isSelected: isCurrent,
            onSelect: () => {
              if (!isCurrent) {
                updateRegistroNcAt(
                  registro["ID da Fiscalização"],
                  registro["Nº"],
                  { Foto: photo.name }
                );
                void salvarVistoriaLocalSilencioso();
              }
              onClose();
            },
          };
        });
    }

    const atualItem = encontrarItemAnterior(registro, ws.oldPhotosToMatch);
    const atualKey = atualItem ? chaveItemAnterior(atualItem) : "";
    const emUso = fotosAntigasEmUso(ws.registrosNc, ws.oldPhotosToMatch, registro);
    return ws.oldPhotosToMatch
      .filter((o) => {
        const k = chaveItemAnterior(o);
        return k === atualKey || !emUso.has(k);
      })
      .map((old, idx) => {
        const key = chaveItemAnterior(old);
        const isCurrent = key === atualKey;
        const label = old.display_label || old.id_nc;
        return {
          key: `${key}_${idx}`,
          imageUrl: obterSrcFotoAnterior(old),
          imageAlt: label,
          title: label,
          subtitle: isCurrent ? "Foto atual" : old.constatacao || "Clique para selecionar",
          searchText: `${label} ${old.id_nc} ${old.constatacao}`,
          topRightBadge: isCurrent
            ? { label: "Atual", className: "bg-ok text-white" }
            : {
                label: "Disponível",
                className:
                  "bg-slate-900/85 text-slate-300 border border-white/15",
              },
          isSelected: isCurrent,
          onSelect: () => {
            if (!isCurrent) {
              const semVia = tipoRelatorio === "SOCICAM";
              updateRegistroNcAt(
                registro["ID da Fiscalização"],
                registro["Nº"],
                {
                  "Foto Anterior": old.old_photo_path || "",
                  "Legenda Anterior": old.old_legend || "",
                  Identificação: old.id_nc,
                  "Não Conformidade": old.constatacao || old.id_nc,
                  Pista: semVia ? "" : old.pista || registro.Pista,
                  Trecho: semVia ? "" : old.trecho || registro.Trecho,
                }
              );
              void salvarVistoriaLocalSilencioso();
            }
            onClose();
          },
        };
      });
  }, [lado, ws.photos, ws.oldPhotosToMatch, ws.registrosNc, registro, tipoRelatorio, updateRegistroNcAt, onClose]);

  const total = lado === "nova" ? ws.photos.length : ws.oldPhotosToMatch.length;

  return (
    <DarkGalleryModal
      title={lado === "nova" ? "Trocar foto nova" : "Trocar foto anterior"}
      totalCount={total}
      items={items}
      searchPlaceholder={
        lado === "nova"
          ? "Pesquisar por nome ou número da foto..."
          : "Pesquisar por código ou constatação..."
      }
      emptyLabel="Nenhuma foto disponível"
      infoBanner={
        lado === "nova" ? (
          <>
            Somente fotos novas <strong>ainda não usadas</strong> em outras
            ocorrências aparecem aqui. Clique para substituir a foto atual.
          </>
        ) : (
          <>
            Somente fotos do relatório anterior <strong>ainda não usadas</strong>{" "}
            aparecem aqui. Ao trocar, o código e os dados de origem da NC
            também são atualizados.
          </>
        )
      }
      onClose={onClose}
    />
  );
};

import React, { useRef, useState } from "react";
import { CheckCircle2, Images, Trash2 } from "lucide-react";
import { SortOption } from "../../types/report.types";

const SORT_OPTIONS: SortOption[] = [
  "Nome (A-Z / 0-9)",
  "Nome (Z-A / 9-0)",
  "Ordem de Upload",
  "Personalizada",
];

export interface PhotoStripItem {
  key: string;
  src: string | null;
  name: string;
  badge?: {
    label: string;
    className: string;
  };
  isSelected: boolean;
  onSelect: () => void;
}

interface PhotoStripSectionProps {
  label?: string;
  countText: string;
  extraBadgeText?: string;
  sortOption: SortOption;
  onSortChange: (option: SortOption) => void;
  onOpenGallery: () => void;
  onClear: () => void;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  items: PhotoStripItem[];
}

export const PhotoStripSection: React.FC<PhotoStripSectionProps> = ({
  label,
  countText,
  extraBadgeText,
  sortOption,
  onSortChange,
  onOpenGallery,
  onClear,
  onReorder,
  items,
}) => {
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const draggedIdxRef = useRef<number | null>(null);
  const lastSwapTsRef = useRef<number>(0);

  if (items.length === 0) return null;

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
          {label && (
            <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground">
              {label}
            </span>
          )}
          <span>{countText}</span>
          {extraBadgeText && (
            <span className="rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok">
              {extraBadgeText}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground hover:border-accent hover:text-accent transition"
          >
            <Images className="h-3.5 w-3.5" />
            Ver Galeria
          </button>

          <select
            aria-label={label ? `Ordenação das fotos ${label}` : "Ordenação das fotos"}
            value={sortOption}
            onChange={(e) => onSortChange(e.target.value as SortOption)}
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
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-lg border border-nc/30 bg-nc-soft px-2.5 py-1 text-xs font-medium text-nc hover:bg-nc hover:text-destructive-foreground transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpar Fotos
          </button>
        </div>
      </div>

      <div
        className="mt-2 flex gap-3 overflow-x-auto pb-2 pt-1"
        onDragOver={(e) => {
          if (onReorder && draggedIdxRef.current !== null) {
            e.preventDefault();
          }
        }}
      >
        {items.map((item, i) => {
          const isDragging = draggedKey === item.key;
          return (
            <div
              key={item.key}
              draggable={Boolean(onReorder)}
              onDragStart={(e) => {
                if (!onReorder) return;
                draggedIdxRef.current = i;
                setDraggedKey(item.key);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", item.key);
              }}
              onDragOver={(e) => {
                if (!onReorder || draggedIdxRef.current === null) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const from = draggedIdxRef.current;
                if (from !== i) {
                  const now = performance.now();
                  if (now - lastSwapTsRef.current > 110) {
                    lastSwapTsRef.current = now;
                    onReorder(from, i);
                    draggedIdxRef.current = i;
                  }
                }
              }}
              onDrop={(e) => {
                if (!onReorder) return;
                e.preventDefault();
                draggedIdxRef.current = null;
                setDraggedKey(null);
              }}
              onDragEnd={() => {
                draggedIdxRef.current = null;
                setDraggedKey(null);
              }}
              onClick={item.onSelect}
              title={onReorder ? "Clique para selecionar ou arraste para reordenar" : item.name}
              className={`group relative w-36 shrink-0 select-none overflow-hidden rounded-xl border bg-card transition-all duration-200 ease-out ${
                onReorder ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
              } ${
                isDragging
                  ? "scale-95 opacity-45 border-primary ring-2 ring-primary/50"
                  : item.isSelected
                  ? "border-accent ring-2 ring-accent/25"
                  : "border-border hover:border-accent/50"
              }`}
            >
              {item.src ? (
                <img
                  src={item.src}
                  alt={item.name}
                  draggable={false}
                  className="h-24 w-full object-cover pointer-events-none"
                />
              ) : (
                <div className="flex h-24 w-full items-center justify-center bg-secondary text-xs text-muted-foreground">
                  Sem imagem
                </div>
              )}
              {item.badge && (
                <span
                  className={`absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold shadow-sm ${item.badge.className}`}
                >
                  <CheckCircle2 className="h-3 w-3 shrink-0" /> {item.badge.label}
                </span>
              )}
              <div className="p-2 text-[11px]">
                <div className="flex items-center justify-between font-semibold">
                  <span>Foto {String(i + 1).padStart(2, "0")}</span>
                </div>
                <div className="truncate text-muted-foreground" title={item.name}>
                  {item.name}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

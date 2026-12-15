import React from "react";
import { ArrowLeftRight, ImageOff, ZoomIn } from "lucide-react";

interface PhotoThumbProps {
  src: string | null;
  alt: string;
  tag: string;
  onZoom: (url: string) => void;
  onSwap: () => void;
  swapTitle: string;
}

const PhotoThumb: React.FC<PhotoThumbProps> = ({
  src,
  alt,
  tag,
  onZoom,
  onSwap,
  swapTitle,
}) => (
  <div className="group/img relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shadow-xs">
    {src ? (
      <button
        type="button"
        className="block h-full w-full cursor-zoom-in"
        onClick={() => onZoom(src)}
        title={`Ampliar ${alt}`}
      >
        <img src={src} alt={alt} className="h-full w-full object-cover" />
        <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover/img:opacity-100">
          <ZoomIn className="h-3.5 w-3.5 text-white" />
        </span>
      </button>
    ) : (
      <div className="flex h-full w-full items-center justify-center text-slate-400">
        <ImageOff className="h-4 w-4" />
      </div>
    )}
    <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-slate-900/75 px-1 text-[8px] font-bold uppercase leading-3 text-white">
      {tag}
    </span>
    <button
      type="button"
      onClick={onSwap}
      title={swapTitle}
      aria-label={swapTitle}
      className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow transition hover:bg-white hover:text-slate-900"
    >
      <ArrowLeftRight className="h-2.5 w-2.5" />
    </button>
  </div>
);

interface MonitoringPhotoPairProps {
  oldSrc: string | null;
  oldAlt: string;
  newSrc: string | null;
  newAlt: string;
  onZoom: (url: string) => void;
  onSwapOld: () => void;
  onSwapNew: () => void;
}

/** Par de fotos (anterior à esquerda, atual à direita) com ação de troca por galeria. */
export const MonitoringPhotoPair: React.FC<MonitoringPhotoPairProps> = ({
  oldSrc,
  oldAlt,
  newSrc,
  newAlt,
  onZoom,
  onSwapOld,
  onSwapNew,
}) => (
  <div className="flex items-center gap-1.5">
    <PhotoThumb
      src={oldSrc}
      alt={oldAlt}
      tag="Ant."
      onZoom={onZoom}
      onSwap={onSwapOld}
      swapTitle="Trocar foto anterior"
    />
    <PhotoThumb
      src={newSrc}
      alt={newAlt}
      tag="Nova"
      onZoom={onZoom}
      onSwap={onSwapNew}
      swapTitle="Trocar foto nova"
    />
  </div>
);

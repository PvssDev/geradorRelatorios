import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";

/**
 * Gerencia abertura, fechamento (Escape) e coordenadas fixas para menus suspensos
 * ancorados abaixo de cards com overflow-hidden via React Portal.
 */
export function useAnchoredDropdown() {
  const cardRef = useRef<HTMLDivElement>(null);
  const anchorElRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const updatePos = () => {
    const container = cardRef.current;
    const anchor =
      anchorElRef.current &&
      typeof anchorElRef.current.getBoundingClientRect === "function"
        ? anchorElRef.current
        : container;
    if (anchor) {
      const ar = anchor.getBoundingClientRect();
      const cr = container ? container.getBoundingClientRect() : ar;
      const viewportMargin = 12;
      const preferredMaxHeight = 256;
      const spaceBelow = window.innerHeight - ar.bottom - viewportMargin;
      const spaceAbove = ar.top - viewportMargin;
      const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;

      const width = Math.min(cr.width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(cr.left, window.innerWidth - width - 8));

      if (openUpward) {
        setRect({
          bottom: window.innerHeight - ar.top + 6,
          left,
          width,
          maxHeight: Math.min(preferredMaxHeight, Math.max(120, spaceAbove - 6)),
        });
      } else {
        setRect({
          top: ar.bottom + 6,
          left,
          width,
          maxHeight: Math.min(preferredMaxHeight, Math.max(120, spaceBelow - 6)),
        });
      }
    }
  };

  const openFor = (anchorEl?: HTMLElement | React.SyntheticEvent | null) => {
    anchorElRef.current =
      anchorEl &&
      typeof (anchorEl as HTMLElement).getBoundingClientRect === "function"
        ? (anchorEl as HTMLElement)
        : null;
    updatePos();
    setOpen(true);
  };

  const toggle = (anchorEl?: HTMLElement | React.SyntheticEvent | null) => {
    if (open) {
      setOpen(false);
      return;
    }
    openFor(anchorEl);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return { cardRef, open, setOpen, toggle, openFor, rect };
}

/**
 * Renderiza o container flutuante do dropdown via React Portal, alinhado abaixo do card pai.
 */
export function AnchoredPortalMenu({
  dropdown,
  children,
}: {
  dropdown: ReturnType<typeof useAnchoredDropdown>;
  children: ReactNode;
}) {
  if (!dropdown.open || !dropdown.rect) return null;
  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[9998]"
        onClick={() => dropdown.setOpen(false)}
      />
      <div
        style={{
          position: "fixed",
          ...(dropdown.rect.bottom !== undefined
            ? { bottom: dropdown.rect.bottom }
            : { top: dropdown.rect.top }),
          left: dropdown.rect.left,
          width: dropdown.rect.width,
          maxHeight: dropdown.rect.maxHeight,
          zIndex: 9999,
        }}
        className="overflow-y-auto rounded-2xl border border-border bg-white p-1.5 shadow-2xl"
      >
        <div className="flex flex-col gap-0.5">{children}</div>
      </div>
    </>,
    document.body
  );
}

/**
 * Item padronizado de opção com título, subtítulo opcional e checkmark animado na cor do tema.
 */
export function DropdownOptionItem({
  title,
  subtitle,
  selected,
  accentColor,
  wrapTitle = false,
  onClick,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  accentColor: string;
  wrapTitle?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={selected ? { backgroundColor: `${accentColor}12` } : undefined}
      className={`group w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs transition cursor-pointer ${
        selected ? "hover:brightness-95" : "hover:bg-secondary/80"
      }`}
    >
      <div className="flex flex-col min-w-0">
        <span
          className={`font-semibold transition-colors ${
            wrapTitle ? "whitespace-normal leading-snug" : "truncate"
          }`}
          style={selected ? { color: accentColor } : undefined}
        >
          {title}
        </span>
        {subtitle && (
          <span className="text-[11px] text-muted-foreground truncate">
            {subtitle}
          </span>
        )}
      </div>

      {selected && (
        <span
          className="shrink-0 flex items-center justify-center animate-check-pop"
          style={{ color: accentColor }}
          aria-hidden="true"
        >
          <Check className="h-4 w-4 stroke-[2.75] animate-check-draw" />
        </span>
      )}
    </button>
  );
}


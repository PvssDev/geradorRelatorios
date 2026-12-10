import React from "react";
import { X } from "lucide-react";

interface SelectedSiglasChipsProps {
  siglas: string[];
  mapSiglas: Record<string, string>;
  themePrimary: string;
  onRemove: (sigla: string) => void;
  label?: string;
}

/**
 * Lista limpa e interativa das siglas/irregularidades selecionadas,
 * com botão X para remoção direta.
 */
export const SelectedSiglasChips: React.FC<SelectedSiglasChipsProps> = ({
  siglas,
  mapSiglas,
  themePrimary,
  onRemove,
  label = "Selecionada(s):",
}) => {
  if (siglas.length === 0) return null;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
      {label && (
        <span className="mr-0.5 font-medium text-muted-foreground">{label}</span>
      )}
      {siglas.map((s) => {
        const desc = mapSiglas[s];
        const hasDesc = Boolean(desc && desc !== s);
        return (
          <span
            key={s}
            title={desc || s}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs text-white shadow-xs transition"
            style={{
              borderColor: themePrimary,
              backgroundColor: themePrimary,
            }}
          >
            <span className="font-semibold text-white">{s}</span>
            {hasDesc && (
              <span className="font-normal text-white/90">· {desc}</span>
            )}
            <button
              type="button"
              onClick={() => onRemove(s)}
              title={`Remover ${s}`}
              aria-label={`Remover ${s}`}
              className="ml-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white transition hover:bg-white/20"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
};

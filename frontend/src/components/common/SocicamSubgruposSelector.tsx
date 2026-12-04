import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { SOCICAM_SUBGRUPOS_NCS } from "../../data/socicamNcsPadrao";
import {
  AnchoredPortalMenu,
  DropdownOptionItem,
  useAnchoredDropdown,
} from "./AnchoredDropdown";

interface SocicamSubgruposSelectorProps {
  siglas: string[];
  themePrimary: string;
  onToggleSigla: (sigla: string) => void;
}

/**
 * Seletor padronizado de subgrupos e irregularidades da SOCICAM com menu ancorado em Portal.
 */
export const SocicamSubgruposSelector: React.FC<SocicamSubgruposSelectorProps> = ({
  siglas,
  themePrimary,
  onToggleSigla,
}) => {
  const [subgrupoAberto, setSubgrupoAberto] = useState<string | null>(null);
  const [mostrarTodosSubgrupos, setMostrarTodosSubgrupos] = useState(false);
  const [temMaisSubgrupos, setTemMaisSubgrupos] = useState(false);
  const subgruposWrapRef = useRef<HTMLDivElement>(null);
  const ncDropdown = useAnchoredDropdown();

  const grupoSelecionado = subgrupoAberto
    ? SOCICAM_SUBGRUPOS_NCS.find((g) => g.subgrupo === subgrupoAberto) || null
    : null;

  useEffect(() => {
    if (mostrarTodosSubgrupos) {
      setTemMaisSubgrupos(false);
      return;
    }
    const el = subgruposWrapRef.current;
    if (!el) return;
    const checarOverflow = () => {
      setTemMaisSubgrupos(el.scrollHeight > el.clientHeight + 4);
    };
    checarOverflow();
    const ro = new ResizeObserver(checarOverflow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mostrarTodosSubgrupos]);

  const handleClickSubgrupo = (
    nomeSubgrupo: string,
    buttonEl: HTMLButtonElement
  ) => {
    if (ncDropdown.open && subgrupoAberto === nomeSubgrupo) {
      ncDropdown.setOpen(false);
      return;
    }
    setSubgrupoAberto(nomeSubgrupo);
    ncDropdown.openFor(buttonEl);
  };

  return (
    <div className="space-y-2">
      <div ref={ncDropdown.cardRef} className="space-y-2">
        <div
          ref={subgruposWrapRef}
          className={`flex flex-wrap gap-1.5 transition-all duration-200 ${
            mostrarTodosSubgrupos ? "" : "max-h-[76px] overflow-hidden"
          }`}
        >
          {SOCICAM_SUBGRUPOS_NCS.map((grupo) => {
            const aberto = ncDropdown.open && subgrupoAberto === grupo.subgrupo;
            const qtdSelecionadas = grupo.ncs.filter((nc) =>
              siglas.includes(nc.texto)
            ).length;

            return (
              <button
                type="button"
                key={grupo.subgrupo}
                aria-expanded={aberto}
                onClick={(e) =>
                  handleClickSubgrupo(grupo.subgrupo, e.currentTarget)
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-150 ${
                  aberto
                    ? "text-white shadow-sm"
                    : qtdSelecionadas > 0
                    ? "border-navy/40 bg-secondary text-navy"
                    : "border-border bg-white text-foreground hover:border-accent"
                }`}
                style={
                  aberto
                    ? {
                        backgroundColor: themePrimary,
                        borderColor: themePrimary,
                      }
                    : undefined
                }
              >
                <span>{grupo.subgrupo}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    aberto
                      ? "bg-white/20 text-white"
                      : qtdSelecionadas > 0
                      ? "bg-navy text-white"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {qtdSelecionadas > 0
                    ? `${qtdSelecionadas}/${grupo.ncs.length}`
                    : grupo.ncs.length}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    aberto ? "rotate-180" : ""
                  }`}
                />
              </button>
            );
          })}
        </div>

        {(temMaisSubgrupos || mostrarTodosSubgrupos) && (
          <button
            type="button"
            onClick={() => setMostrarTodosSubgrupos((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-accent hover:underline"
          >
            <span>
              {mostrarTodosSubgrupos
                ? "Ver menos subgrupos"
                : "Mais subgrupos..."}
            </span>
            <ChevronDown
              className={`h-3 w-3 transition-transform duration-200 ${
                mostrarTodosSubgrupos ? "rotate-180" : ""
              }`}
            />
          </button>
        )}
      </div>

      <AnchoredPortalMenu dropdown={ncDropdown}>
        {grupoSelecionado && (
          <>
            <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60 mb-1">
              {grupoSelecionado.subgrupo} · Não Conformidades Padrão
            </div>
            {grupoSelecionado.ncs.map((nc) => (
              <DropdownOptionItem
                key={`${nc.subgrupoOriginal}_${nc.texto}`}
                title={nc.texto}
                subtitle={[
                  nc.criticidade,
                  nc.referencia ? `Ref. ${nc.referencia}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                selected={siglas.includes(nc.texto)}
                accentColor={themePrimary}
                wrapTitle
                onClick={() => onToggleSigla(nc.texto)}
              />
            ))}
          </>
        )}
      </AnchoredPortalMenu>
    </div>
  );
};

import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import {
  SOCICAM_GRUPOS_PAIS,
  limparPrefixoNumericoSubgrupo,
} from "../../data/socicamNcsPadrao";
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
 * Seletor hierárquico de 6 grupos pais e subgrupos da SOCICAM com menu ancorado em Portal.
 */
export const SocicamSubgruposSelector: React.FC<SocicamSubgruposSelectorProps> = ({
  siglas,
  themePrimary,
  onToggleSigla,
}) => {
  const [grupoPaiAberto, setGrupoPaiAberto] = useState<string | null>(null);
  const [subgrupoAberto, setSubgrupoAberto] = useState<string | null>(null);
  const ncDropdown = useAnchoredDropdown();

  const grupoPaiSelecionado = grupoPaiAberto
    ? SOCICAM_GRUPOS_PAIS.find((g) => g.nome === grupoPaiAberto) || null
    : null;

  const subgrupoSelecionado =
    grupoPaiSelecionado && grupoPaiSelecionado.semSubgrupos
      ? grupoPaiSelecionado.subgrupos[0] || null
      : grupoPaiSelecionado && subgrupoAberto
        ? grupoPaiSelecionado.subgrupos.find(
          (s) => s.subgrupo === subgrupoAberto
        ) || null
        : null;

  const handleClickGrupoPai = (
    nomeGrupoPai: string,
    buttonEl: HTMLButtonElement
  ) => {
    if (ncDropdown.open && grupoPaiAberto === nomeGrupoPai) {
      ncDropdown.setOpen(false);
      return;
    }
    setGrupoPaiAberto(nomeGrupoPai);
    setSubgrupoAberto(null);
    ncDropdown.openFor(buttonEl);
  };

  return (
    <div className="space-y-2">
      <div ref={ncDropdown.cardRef} className="flex flex-wrap gap-1.5">
        {SOCICAM_GRUPOS_PAIS.map((grupoPai) => {
          const aberto = ncDropdown.open && grupoPaiAberto === grupoPai.nome;
          const temSelecionadas = grupoPai.subgrupos.some((sub) =>
            sub.ncs.some((nc) => siglas.includes(nc.texto))
          );

          return (
            <button
              type="button"
              key={grupoPai.nome}
              aria-expanded={aberto}
              onClick={(e) =>
                handleClickGrupoPai(grupoPai.nome, e.currentTarget)
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-150 ${aberto
                ? "text-white shadow-sm"
                : temSelecionadas
                  ? "bg-white"
                  : "border-border bg-white text-foreground hover:border-accent"
                }`}
              style={
                aberto
                  ? {
                    backgroundColor: themePrimary,
                    borderColor: themePrimary,
                  }
                  : temSelecionadas
                  ? {
                      borderColor: `${themePrimary}66`,
                      color: themePrimary,
                    }
                  : undefined
              }
            >
              <span>{grupoPai.nome}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${aberto ? "rotate-180" : ""
                  }`}
              />
            </button>
          );
        })}
      </div>

      <AnchoredPortalMenu dropdown={ncDropdown}>
        {grupoPaiSelecionado && (
          <>
            <div className="mb-1 flex flex-wrap items-center gap-1 border-b border-border/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {subgrupoSelecionado && !grupoPaiSelecionado.semSubgrupos ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSubgrupoAberto(null)}
                    className="text-navy hover:underline"
                  >
                    {grupoPaiSelecionado.nome}
                  </button>
                  <ChevronRight className="h-3 w-3 shrink-0" />
                  <span className="text-foreground">
                    {limparPrefixoNumericoSubgrupo(subgrupoSelecionado.subgrupo)}
                  </span>
                </>
              ) : (
                <span>{grupoPaiSelecionado.nome}</span>
              )}
            </div>

            {subgrupoSelecionado ? (
              subgrupoSelecionado.ncs.map((nc) => (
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
              ))
            ) : (
              <div className="space-y-0.5 py-0.5">
                {grupoPaiSelecionado.subgrupos.map((sub) => {
                  const temSelecionadasSub = sub.ncs.some((nc) =>
                    siglas.includes(nc.texto)
                  );
                  return (
                    <button
                      key={sub.subgrupo}
                      type="button"
                      onClick={() => setSubgrupoAberto(sub.subgrupo)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-secondary/50"
                    >
                      <span
                        style={
                          temSelecionadasSub ? { color: themePrimary } : undefined
                        }
                      >
                        {limparPrefixoNumericoSubgrupo(sub.subgrupo)}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        {temSelecionadasSub && (
                          <Check
                            className="h-3.5 w-3.5"
                            style={{ color: themePrimary }}
                          />
                        )}
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </AnchoredPortalMenu>
    </div>
  );
};

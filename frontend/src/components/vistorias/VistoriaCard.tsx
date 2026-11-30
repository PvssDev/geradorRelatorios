import React from "react";
import {
  AlertTriangle,
  Camera,
  Cloud,
  CloudDownload,
  CloudUpload,
  Eye,
  FileDown,
  FolderOpen,
  HardDrive,
  Loader2,
  MapPin,
  ShieldAlert,
  Trash2,
  UserCog,
} from "lucide-react";
import { UserAvatar } from "../auth/UserAvatar";
import { GENERATOR_CARD_CLS, formatarDataHoraPt } from "../admin/adminFormatters";
import { getConcessionTheme } from "../../utils/concessionTheme";
import { UserRole } from "../../types/auth.types";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

interface VistoriaCardProps {
  item: VistoriaUnificadaItem;
  currentUserId?: string;
  currentUserRole?: UserRole;
  busyKey: string | null;
  softShadow?: boolean;
  onGerarRelatorio: (item: VistoriaUnificadaItem) => void;
  onVerDetalhes: (item: VistoriaUnificadaItem) => void;
  onAbrirNoGerador: (item: VistoriaUnificadaItem) => void;
  onEnviarNuvem: (item: VistoriaUnificadaItem) => void;
  onPuxarParaLocal: (item: VistoriaUnificadaItem) => void;
  onAlterarAutor: (item: VistoriaUnificadaItem) => void;
  onRemover: (item: VistoriaUnificadaItem) => void;
}

export const VistoriaCard: React.FC<VistoriaCardProps> = ({
  item,
  currentUserId,
  currentUserRole,
  busyKey,
  softShadow = false,
  onGerarRelatorio,
  onVerDetalhes,
  onAbrirNoGerador,
  onEnviarNuvem,
  onPuxarParaLocal,
  onAlterarAutor,
  onRemover,
}) => {
  const theme = getConcessionTheme(item.concessao, item.modalidade);
  const isBusy = busyKey === item.key;
  const isOwner = Boolean(currentUserId && item.autorId === currentUserId);
  const isAdm = currentUserRole === "adm";
  const isCoord = currentUserRole === "coordenador";
  const podePuxarNuvem = item.origemTipo === "nuvem" && (isOwner || isAdm || isCoord);
  const podeRemoverNuvem = item.origemTipo === "nuvem" && (isOwner || isAdm);

  return (
    <article
      className={`group relative overflow-hidden rounded-3xl ${GENERATOR_CARD_CLS} ${
        softShadow
          ? "!shadow-[0_2px_8px_-3px_rgba(7,29,54,0.06)]"
          : "shadow-[0_10px_28px_-10px_rgba(7,29,54,0.14)]"
      }`}
    >
      {/* Barra lateral temática da concessão/modalidade */}
      <div
        className="border-l-4 p-5"
        style={{ borderLeftColor: theme.primary }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Esquerda: Identidade e Metadados */}
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white"
                style={{ backgroundColor: theme.primary }}
              >
                {item.concessao} · {item.modalidade}
              </span>

              {item.origemTipo === "local" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-ok-soft px-2.5 py-0.5 text-[10px] font-bold text-ok">
                  <HardDrive className="h-3 w-3" /> Local (geradorBD)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-secondary px-2.5 py-0.5 text-[10px] font-bold text-navy">
                  <Cloud className="h-3 w-3" /> Nuvem
                  {item.statusHandoff === "em_revisao"
                    ? " · Em Revisão"
                    : item.statusHandoff === "emitida"
                      ? " · Emitida"
                      : ""}
                </span>
              )}
            </div>

            <div>
              <h3 className="truncate text-base font-extrabold text-foreground">
                {item.idFiscalizacao}
              </h3>
              {item.localOuTrecho && (
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-blue" />
                  <span className="truncate">{item.localOuTrecho}</span>
                </p>
              )}
            </div>

            {/* Autor + Data + Contadores */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
              <div className="flex items-center gap-2">
                <UserAvatar
                  nomeCompleto={item.autorNome}
                  usuario={item.autorUsuario}
                  size={26}
                />
                <span className="font-semibold text-foreground">
                  {item.autorNome}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  @{item.autorUsuario}
                </span>
              </div>

              <span className="font-mono text-[11px] text-muted-foreground">
                {item.dataVistoria ? `${item.dataVistoria} · ` : ""}
                Atualizada {formatarDataHoraPt(item.atualizadoEm)}
              </span>
            </div>
          </div>

          {/* Direita: Contadores rápidos (Fotos, NCs, PAs) */}
          <div className="flex items-center gap-2">
            <div className="rounded-2xl border border-border bg-[#f8fbff] px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-navy">
                <Camera className="h-3.5 w-3.5 text-accent" />
                <span>{item.totalFotos}</span>
              </div>
              <div className="text-[10px] font-semibold text-muted-foreground">
                Fotos
              </div>
            </div>

            <div className="rounded-2xl border border-nc/25 bg-nc-soft px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-nc">
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{item.totalNcs}</span>
              </div>
              <div className="text-[10px] font-semibold text-nc/80">NCs</div>
            </div>

            <div className="rounded-2xl border border-pa/25 bg-pa-soft px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-pa">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{item.totalPas}</span>
              </div>
              <div className="text-[10px] font-semibold text-pa/80">PAs</div>
            </div>
          </div>
        </div>

        {/* Barra de Ações */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onGerarRelatorio(item)}
              style={{ backgroundColor: theme.primary }}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition-all duration-200 hover:brightness-110 active:translate-y-[1px] disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              <span>Gerar Relatório (.docx)</span>
            </button>

            {item.origemTipo === "local" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAbrirNoGerador(item)}
                className="btn-tactile-navy !py-2 !px-3.5 !text-xs"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>Editar no Gerador</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onVerDetalhes(item)}
              className="btn-ghost-navy !py-2 !px-3 !text-xs"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Detalhes</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {item.origemTipo === "local" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onEnviarNuvem(item)}
                className="btn-ghost-navy !py-2 !px-3 !text-xs"
              >
                <CloudUpload className="h-3.5 w-3.5 text-accent" />
                <span>Enviar p/ Nuvem</span>
              </button>
            )}

            {podePuxarNuvem && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onPuxarParaLocal(item)}
                className="btn-ghost-navy !py-2 !px-3 !text-xs"
              >
                <CloudDownload className="h-3.5 w-3.5 text-ok" />
                <span>Puxar p/ Pasta Local</span>
              </button>
            )}

            {item.origemTipo === "nuvem" && isAdm && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAlterarAutor(item)}
                className="btn-ghost-navy !py-2 !px-3 !text-xs"
              >
                <UserCog className="h-3.5 w-3.5" />
                <span>Alterar Autor</span>
              </button>
            )}

            {(item.origemTipo === "local" || podeRemoverNuvem) && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onRemover(item)}
                className="btn-danger-tactile !py-2 !px-3 !text-xs"
                title={
                  item.origemTipo === "local"
                    ? "Apagar vistoria da pasta local"
                    : "Remover vistoria da nuvem"
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};

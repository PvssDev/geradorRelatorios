import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronUp,
  CloudDownload,
  CloudUpload,
  Copy,
  Eye,
  FileDown,
  FolderOpen,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  ShieldAlert,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import { UserAvatar } from "../auth/UserAvatar";
import { GENERATOR_CARD_CLS, formatarDataHoraPt } from "../admin/adminFormatters";
import { getConcessionTheme, isPerformanceModeActive } from "../../utils/concessionTheme";
import { UserRole } from "../../types/auth.types";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

interface VistoriaCardProps {
  item: VistoriaUnificadaItem;
  currentUserId?: string;
  currentUsername?: string;
  currentUserRole?: UserRole;
  busyKey: string | null;
  softShadow?: boolean;
  compactDefault?: boolean;
  compactLabel?: string;
  onGerarRelatorio: (item: VistoriaUnificadaItem) => void;
  onVerDetalhes: (item: VistoriaUnificadaItem) => void;
  onAbrirNoGerador: (item: VistoriaUnificadaItem) => void;
  onEnviarNuvem: (item: VistoriaUnificadaItem) => void;
  onPuxarParaLocal: (item: VistoriaUnificadaItem) => void;
  onCopiarParaLocal: (item: VistoriaUnificadaItem) => void;
  onAlterarAutor: (item: VistoriaUnificadaItem) => void;
  onFecharVistoria?: (item: VistoriaUnificadaItem) => void;
  onRemover: (item: VistoriaUnificadaItem) => void;
  onIniciarEdicaoNome?: (item: VistoriaUnificadaItem) => Promise<void> | void;
  onCancelarEdicaoNome?: (item: VistoriaUnificadaItem) => Promise<void> | void;
  onSalvarNovoNome?: (
    item: VistoriaUnificadaItem,
    novoNome: string
  ) => Promise<void>;
}

export const VistoriaCard: React.FC<VistoriaCardProps> = ({
  item,
  currentUserId,
  currentUsername,
  currentUserRole,
  busyKey,
  softShadow = false,
  compactDefault = false,
  compactLabel,
  onGerarRelatorio,
  onVerDetalhes,
  onAbrirNoGerador,
  onEnviarNuvem,
  onPuxarParaLocal,
  onCopiarParaLocal,
  onAlterarAutor,
  onFecharVistoria,
  onRemover,
  onIniciarEdicaoNome,
  onCancelarEdicaoNome,
  onSalvarNovoNome,
}) => {
  const theme = getConcessionTheme(item.concessao, item.modalidade);
  const isBusy = busyKey === item.key;
  const isOwner =
    item.origemTipo === "local"
      ? !currentUsername ||
      item.autorUsuario.toLowerCase() === currentUsername.toLowerCase()
      : Boolean(currentUserId && item.autorId === currentUserId);
  const isAdm = currentUserRole === "adm";
  const emEdicaoPorOutro =
    item.origemTipo === "nuvem" &&
    item.statusHandoff === "em_revisao" &&
    !isOwner;
  const podePuxarNuvem = item.origemTipo === "nuvem" && (isOwner || isAdm);
  const podeRemoverNuvem = item.origemTipo === "nuvem" && (isOwner || isAdm);

  const [editandoNome, setEditandoNome] = useState(false);
  const [rascunhoNome, setRascunhoNome] = useState(item.idFiscalizacao);
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [expanded, setExpanded] = useState(!compactDefault);

  const iniciarRenomeio = async () => {
    if (!isOwner || isBusy || editandoNome) return;
    setRascunhoNome(item.idFiscalizacao);
    setEditandoNome(true);
    try {
      await onIniciarEdicaoNome?.(item);
    } catch {
      setEditandoNome(false);
    }
  };

  const cancelarRenomeio = async () => {
    setEditandoNome(false);
    setRascunhoNome(item.idFiscalizacao);
    await onCancelarEdicaoNome?.(item);
  };

  const confirmarRenomeio = async () => {
    const limpo = rascunhoNome.trim();
    if (!limpo || limpo === item.idFiscalizacao) {
      await cancelarRenomeio();
      return;
    }
    setSalvandoNome(true);
    try {
      await onSalvarNovoNome?.(item, limpo);
      setEditandoNome(false);
    } finally {
      setSalvandoNome(false);
    }
  };

  const isPerf = isPerformanceModeActive();

  if (compactDefault && !expanded) {
    return (
      <motion.button
        type="button"
        layout="position"
        initial={isPerf ? false : { opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        whileHover={isPerf ? undefined : { y: -1, scale: 1.03 }}
        whileTap={isPerf ? undefined : { scale: 0.96 }}
        transition={isPerf ? { duration: 0 } : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        onClick={() => setExpanded(true)}
        style={{ backgroundColor: theme.primary }}
        title={`${item.idFiscalizacao} · Clique para expandir`}
        className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:brightness-110"
      >
        <span>{compactLabel || item.idFiscalizacao}</span>
        {emEdicaoPorOutro && <Lock className="h-3 w-3 opacity-90" />}
      </motion.button>
    );
  }

  return (
    <motion.article
      layout={compactDefault ? "position" : undefined}
      initial={
        compactDefault && !isPerf ? { opacity: 0, scale: 0.97, y: 4 } : false
      }
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={
        isPerf ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
      }
      className={`group relative w-full overflow-hidden rounded-3xl ${GENERATOR_CARD_CLS} ${softShadow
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

              {item.origemTipo === "nuvem" && item.statusHandoff === "em_revisao" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
                  <Lock className="h-3 w-3" /> Em edição
                </span>
              )}
              {item.origemTipo === "nuvem" && item.statusHandoff === "emitida" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-ok-soft px-2.5 py-0.5 text-[10px] font-bold text-ok">
                  Emitida
                </span>
              )}

              {compactDefault && (
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  title="Recolher cartão"
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-secondary hover:text-navy transition"
                >
                  <ChevronUp className="h-3 w-3" />
                  <span>Recolher</span>
                </button>
              )}
            </div>

            <div>
              {editandoNome ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    disabled={salvandoNome}
                    value={rascunhoNome}
                    onChange={(e) => setRascunhoNome(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void confirmarRenomeio();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        void cancelarRenomeio();
                      }
                    }}
                    className="w-full max-w-xs rounded-lg border border-navy bg-white px-2.5 py-1 text-sm font-extrabold text-foreground outline-none"
                  />
                  <button
                    type="button"
                    disabled={salvandoNome}
                    onClick={() => void confirmarRenomeio()}
                    title="Salvar nome"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-navy text-white hover:bg-navy-2 disabled:opacity-50"
                  >
                    {salvandoNome ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={salvandoNome}
                    onClick={() => void cancelarRenomeio()}
                    title="Cancelar"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-secondary hover:text-navy"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : isOwner && onSalvarNovoNome ? (
                <button
                  type="button"
                  onClick={() => void iniciarRenomeio()}
                  title="Clique para renomear a vistoria"
                  className="group/title inline-flex max-w-full items-center gap-1.5 text-left"
                >
                  <h3 className="truncate text-base font-extrabold text-foreground group-hover/title:text-accent transition-colors">
                    {item.idFiscalizacao}
                  </h3>
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-0 group-hover/title:opacity-100 transition-opacity" />
                </button>
              ) : (
                <h3 className="truncate text-base font-extrabold text-foreground">
                  {item.idFiscalizacao}
                </h3>
              )}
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

          {/* Direita: Contadores limpos (Fotos, NCs, PAs) + ícones de ação abaixo */}
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-3 text-xs font-extrabold">
              <span
                className="inline-flex items-center gap-1 text-navy"
                title={`${item.totalFotos} foto(s)`}
              >
                <Camera className="h-3.5 w-3.5 text-accent" />
                <span>{item.totalFotos}</span>
              </span>

              <span
                className="inline-flex items-center gap-1 text-nc"
                title={`${item.totalNcs} Não Conformidade(s)`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{item.totalNcs}</span>
              </span>

              <span
                className="inline-flex items-center gap-1 text-pa"
                title={`${item.totalPas} Ponto(s) de Atenção`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{item.totalPas}</span>
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onVerDetalhes(item)}
                className="p-1.5 text-[#071d36] transition-colors hover:text-accent"
                title="Ver detalhes"
                aria-label="Ver detalhes"
              >
                <Eye className="h-4 w-4" />
              </button>

              {item.origemTipo === "nuvem" && onFecharVistoria && (
                <button
                  type="button"
                  disabled={isBusy || emEdicaoPorOutro}
                  onClick={() => onFecharVistoria(item)}
                  title={
                    emEdicaoPorOutro
                      ? "Em edição pelo proprietário"
                      : "Fechar vistoria"
                  }
                  aria-label="Fechar vistoria"
                  className="p-1.5 text-[#071d36] transition-colors hover:text-amber-600 disabled:opacity-40"
                >
                  <Lock className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                disabled={isBusy || emEdicaoPorOutro}
                onClick={() => onCopiarParaLocal(item)}
                title={
                  emEdicaoPorOutro
                    ? "Em edição pelo proprietário"
                    : "Copiar para sua pasta local como cópia editável"
                }
                aria-label="Copiar para pasta local"
                className="p-1.5 text-[#071d36] transition-colors hover:text-accent disabled:opacity-40"
              >
                <Copy className="h-4 w-4" />
              </button>

              {(item.origemTipo === "local" || podeRemoverNuvem) && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRemover(item)}
                  className="p-1.5 text-[#071d36] transition-colors hover:text-red-600 disabled:opacity-40"
                  title={
                    item.origemTipo === "local"
                      ? "Apagar vistoria da pasta local"
                      : "Remover vistoria da nuvem"
                  }
                  aria-label="Apagar vistoria"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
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
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {podePuxarNuvem && (
              <button
                type="button"
                disabled={isBusy || emEdicaoPorOutro}
                onClick={() => onPuxarParaLocal(item)}
                title={
                  emEdicaoPorOutro
                    ? "Em edição pelo proprietário"
                    : "Puxar para sua pasta local (remove da nuvem)"
                }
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
          </div>
        </div>
      </div>
    </motion.article>
  );
};

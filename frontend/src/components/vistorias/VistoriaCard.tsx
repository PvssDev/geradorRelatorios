import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Eye,
  FileDown,
  FolderOpen,
  ImageDown,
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
import { AppTooltip } from "../ui/AppTooltip";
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
  fechadaMode?: boolean;
  subLabel?: string | null;
  compactAttention?: boolean;
  extraAlertSlot?: React.ReactNode;
  extraActionSlot?: React.ReactNode;
  onGerarRelatorio: (item: VistoriaUnificadaItem) => void;
  onBaixarFotosZip?: (item: VistoriaUnificadaItem) => void;
  onVerDetalhes?: (item: VistoriaUnificadaItem) => void;
  onAbrirNoGerador?: (item: VistoriaUnificadaItem) => void;
  onEnviarNuvem?: (item: VistoriaUnificadaItem) => void;
  onPuxarParaLocal?: (item: VistoriaUnificadaItem) => void;
  onCopiarParaLocal: (item: VistoriaUnificadaItem) => void;
  onAlterarAutor?: (item: VistoriaUnificadaItem) => void;
  onFecharVistoria?: (item: VistoriaUnificadaItem) => void;
  onRemover?: (item: VistoriaUnificadaItem) => void;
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
  fechadaMode = false,
  subLabel,
  compactAttention = false,
  extraAlertSlot,
  extraActionSlot,
  onGerarRelatorio,
  onBaixarFotosZip,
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
  const podeFecharNuvem = item.origemTipo === "nuvem" && (isOwner || isAdm);

  const [editandoNome, setEditandoNome] = useState(false);
  const [rascunhoNome, setRascunhoNome] = useState(item.idFiscalizacao);
  const [busyAction, setBusyAction] = useState<
    "report" | "zip" | "copy" | "open" | "upload" | "pull" | null
  >(null);

  useEffect(() => {
    if (!isBusy) setBusyAction(null);
  }, [isBusy]);

  const isGeneratingReport = isBusy && busyAction === "report";
  const isDownloadingZip = isBusy && busyAction === "zip";
  const isCopying = isBusy && busyAction === "copy";
  const isOpening = isBusy && busyAction === "open";
  const isUploading = isBusy && busyAction === "upload";
  const isPulling = isBusy && busyAction === "pull";
  const isDeleting = isBusy && busyAction === null;
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [expanded, setExpanded] = useState(!compactDefault);
  const [isHovered, setIsHovered] = useState(false);
  const abertoHover = fechadaMode || isHovered || isBusy || editandoNome;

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
      <AppTooltip
        content={`${item.idFiscalizacao} · Clique para abrir`}
        speed="fast"
      >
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
          className="relative inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:brightness-110"
        >
          <span>{compactLabel || item.idFiscalizacao}</span>
          {emEdicaoPorOutro && <Lock className="h-3 w-3 opacity-90" />}
          {compactAttention && (
            <span
              className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-white shadow-sm ring-2 ring-white"
              title="Atenção: solicitação pendente"
            >
              <AlertTriangle className="h-3 w-3" />
            </span>
          )}
        </motion.button>
      </AppTooltip>
    );
  }

  return (
    <AppTooltip
      content={compactDefault ? "Clique no cartão para fechar" : undefined}
      speed="normal"
    >
      <motion.article
        layout={compactDefault ? "position" : undefined}
        initial={
          compactDefault && !isPerf ? { opacity: 0, scale: 0.97, y: 4 } : false
        }
        animate={{ opacity: 1, scale: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{
          duration: isPerf ? 0.12 : 0.18,
          ease: [0.22, 1, 0.36, 1],
        }}
        onMouseEnter={() => {
          if (!fechadaMode) setIsHovered(true);
        }}
        onMouseLeave={() => {
          if (!fechadaMode) setIsHovered(false);
        }}
        onClick={
          compactDefault
            ? (e) => {
              if (
                (e.target as HTMLElement).closest(
                  "button, a, input, select, textarea"
                )
              ) {
                return;
              }
              setExpanded(false);
            }
            : undefined
        }
        className={`group relative w-full overflow-hidden rounded-3xl ${compactDefault ? "cursor-pointer " : ""
          }${GENERATOR_CARD_CLS} ${softShadow
            ? "!shadow-[0_2px_8px_-3px_rgba(7,29,54,0.06)]"
            : ""
          }`}
      >
        {/* Barra lateral temática da concessão/modalidade */}
        <div
          className={fechadaMode ? "border-l-4 p-3.5" : "border-l-4 p-4 sm:p-5"}
          style={{ borderLeftColor: theme.primary }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* Esquerda: Identidade e Metadados */}
            <div className={`min-w-0 flex-1 ${fechadaMode ? "space-y-1.5" : "space-y-2"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <AnimatePresence initial={false}>
                  {!fechadaMode && !abertoHover && (
                    <motion.div
                      key="compact-avatar"
                      initial={{ opacity: 0, scale: 0.85, width: 0, marginRight: -8 }}
                      animate={{ opacity: 1, scale: 1, width: 22, marginRight: 0 }}
                      exit={{
                        opacity: 0,
                        scale: 0.85,
                        width: 0,
                        marginRight: -8,
                        transition: {
                          opacity: { duration: 0.1 },
                          scale: { duration: 0.1 },
                          width: { duration: 0.16, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
                          marginRight: { duration: 0.16, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
                        },
                      }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-flex shrink-0 items-center"
                      title={`${item.autorNome} (@${item.autorUsuario})`}
                    >
                      <UserAvatar
                        nomeCompleto={item.autorNome}
                        usuario={item.autorUsuario}
                        size={20}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
                {fechadaMode && editandoNome ? (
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
                      className="w-48 rounded-lg border border-navy bg-white px-2 py-0.5 text-xs font-extrabold text-foreground outline-none"
                    />
                    <button
                      type="button"
                      disabled={salvandoNome}
                      onClick={() => void confirmarRenomeio()}
                      title="Salvar nome"
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-navy text-white hover:bg-navy-2 disabled:opacity-50"
                    >
                      {salvandoNome ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={salvandoNome}
                      onClick={() => void cancelarRenomeio()}
                      title="Cancelar"
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-secondary hover:text-navy"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : fechadaMode && item.modalidade === "Monitoramento" && compactLabel ? (
                  isAdm && onSalvarNovoNome ? (
                    <button
                      type="button"
                      onClick={() => void iniciarRenomeio()}
                      title={`Renomear (${item.idFiscalizacao})`}
                      className="group/title inline-flex items-center gap-1 text-left"
                    >
                      <span className="text-sm font-extrabold text-navy group-hover/title:text-accent transition-colors">
                        {compactLabel}
                      </span>
                      <Pencil className="h-3 w-3 text-slate-400 opacity-0 group-hover/title:opacity-100 transition-opacity" />
                    </button>
                  ) : (
                    <span className="text-sm font-extrabold text-navy">
                      {compactLabel}
                    </span>
                  )
                ) : fechadaMode && isAdm && onSalvarNovoNome ? (
                  <button
                    type="button"
                    onClick={() => void iniciarRenomeio()}
                    title="Clique para renomear a vistoria fechada"
                    className="group/title inline-flex items-center gap-1 text-left"
                  >
                    <span
                      className="rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white transition group-hover/title:brightness-110"
                      style={{ backgroundColor: theme.primary }}
                    >
                      {item.idFiscalizacao}
                    </span>
                    <Pencil className="h-3 w-3 text-slate-400 opacity-0 group-hover/title:opacity-100 transition-opacity" />
                  </button>
                ) : (
                  <span
                    className="rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white"
                    style={{ backgroundColor: theme.primary }}
                  >
                    {fechadaMode
                      ? item.idFiscalizacao
                      : `${item.concessao} · ${item.modalidade}`}
                  </span>
                )}

                {!fechadaMode && podeFecharNuvem && onFecharVistoria && (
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
                    className="p-1 text-[#071d36] transition-colors hover:text-amber-600 disabled:opacity-40"
                  >
                    <Lock className="h-3.5 w-3.5" />
                  </button>
                )}

                {fechadaMode && (
                  <div
                    className="inline-flex items-center"
                    title={`${item.autorNome} (@${item.autorUsuario})`}
                  >
                    <UserAvatar
                      nomeCompleto={item.autorNome}
                      usuario={item.autorUsuario}
                      size={18}
                    />
                  </div>
                )}

                {subLabel && (
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[10px] font-bold text-navy">
                    {subLabel}
                  </span>
                )}
                {!fechadaMode && item.origemTipo === "nuvem" && item.statusHandoff === "em_revisao" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
                    <Lock className="h-3 w-3" /> Em edição
                  </span>
                )}
                {!fechadaMode && item.origemTipo === "nuvem" && item.statusHandoff === "emitida" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-ok-soft px-2.5 py-0.5 text-[10px] font-bold text-ok">
                    Emitida
                  </span>
                )}
              </div>

              {fechadaMode ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-tight text-muted-foreground">
                  {item.localOuTrecho && (
                    <span className="inline-flex min-w-0 items-center gap-1 font-medium text-foreground/85">
                      <MapPin className="h-3 w-3 shrink-0 text-slate-blue" />
                      <span className="truncate">{item.localOuTrecho}</span>
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {item.localOuTrecho ? "· " : ""}
                    {formatarDataHoraPt(item.atualizadoEm)}
                  </span>
                </div>
              ) : (
                <>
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
                    <p className="mt-0.5 flex min-h-[18px] items-center gap-1.5 text-xs text-muted-foreground">
                      {item.localOuTrecho && (
                        <>
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-blue" />
                          <span className="truncate">{item.localOuTrecho}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <AnimatePresence initial={false}>
                    {abertoHover && (
                      <motion.div
                        key="author-date-expand"
                        initial={{ opacity: 0, y: -4, height: 0 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          height: "auto",
                          transition: {
                            height: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                            opacity: { duration: 0.18, delay: 0.03 },
                            y: { duration: 0.18 },
                          },
                        }}
                        exit={{
                          opacity: 0,
                          y: -4,
                          height: 0,
                          transition: {
                            opacity: { duration: 0.1 },
                            y: { duration: 0.1 },
                            height: { duration: 0.16, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
                          },
                        }}
                        className="overflow-hidden"
                      >
                        <div className="flex flex-col items-start gap-1.5 pt-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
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
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              )}
            </div>

            {/* Direita: Contadores limpos (Fotos, NCs, PAs) + ícones de ação abaixo */}
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-3 text-xs font-extrabold">
                <AppTooltip content={`${item.totalFotos} foto(s)`} speed="normal">
                  <span className="inline-flex items-center gap-1 text-navy">
                    <Camera className="h-3.5 w-3.5 text-accent" />
                    <span>{item.totalFotos}</span>
                  </span>
                </AppTooltip>

                <AppTooltip content={`${item.totalNcs} Não Conformidade(s)`} speed="fast">
                  <span className="inline-flex items-center gap-1 text-nc">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>{item.totalNcs}</span>
                  </span>
                </AppTooltip>

                <AppTooltip content={`${item.totalPas} Ponto(s) de Atenção`} speed="fast">
                  <span className="inline-flex items-center gap-1 text-pa">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>{item.totalPas}</span>
                  </span>
                </AppTooltip>
              </div>

              {!fechadaMode && (
                <div className="flex items-center gap-1">
                  {onVerDetalhes && (
                    <AppTooltip content="Ver detalhes" speed="normal">
                      <button
                        type="button"
                        onClick={() => onVerDetalhes(item)}
                        className="p-1.5 text-[#071d36] transition-colors hover:text-accent"
                        aria-label="Ver detalhes"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </AppTooltip>
                  )}

                  <AppTooltip
                    content={
                      emEdicaoPorOutro
                        ? "Em edição pelo proprietário"
                        : isCopying
                        ? "Copiando para pasta local..."
                        : "Copiar para sua pasta local como cópia editável"
                    }
                    speed="normal"
                  >
                    <button
                      type="button"
                      disabled={isBusy || emEdicaoPorOutro}
                      onClick={() => {
                        setBusyAction("copy");
                        onCopiarParaLocal(item);
                      }}
                      aria-label="Copiar para pasta local"
                      className="p-1.5 text-[#071d36] transition-colors hover:text-accent disabled:opacity-60"
                    >
                      {isCopying ? (
                        <Loader2 className="h-4 w-4 animate-spin text-accent" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </AppTooltip>

                  {onBaixarFotosZip && (
                    <AppTooltip
                      content={isDownloadingZip ? "Gerando .zip das fotos..." : "Baixar fotos em .zip"}
                      speed="normal"
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setBusyAction("zip");
                          onBaixarFotosZip(item);
                        }}
                        aria-label="Baixar fotos em .zip"
                        className="p-1.5 text-[#071d36] transition-colors hover:text-accent disabled:opacity-60"
                      >
                        {isDownloadingZip ? (
                          <Loader2 className="h-4 w-4 animate-spin text-accent" />
                        ) : (
                          <ImageDown className="h-4 w-4" />
                        )}
                      </button>
                    </AppTooltip>
                  )}

                  {onRemover && (item.origemTipo === "local" || podeRemoverNuvem) && (
                    <AppTooltip
                      content={
                        item.origemTipo === "local"
                          ? "Apagar vistoria da pasta local"
                          : "Remover vistoria da nuvem"
                      }
                      speed="normal"
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRemover(item)}
                        className="p-1.5 text-[#071d36] transition-colors hover:text-red-600 disabled:opacity-60"
                        aria-label="Apagar vistoria"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-4 w-4 animate-spin text-red-600" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </AppTooltip>
                  )}
                </div>
              )}
            </div>
          </div>

          {extraAlertSlot}

          {/* Barra de Ações (no modo aberto, expande suavemente ao passar o mouse) */}
          <AnimatePresence initial={false}>
            {abertoHover && (
              <motion.div
                key="actions-expand"
                initial={{ opacity: 0, y: -4, height: 0 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  height: "auto",
                  transition: {
                    height: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                    opacity: { duration: 0.18, delay: 0.03 },
                    y: { duration: 0.18 },
                  },
                }}
                exit={{
                  opacity: 0,
                  y: -4,
                  height: 0,
                  transition: {
                    opacity: { duration: 0.1 },
                    y: { duration: 0.1 },
                    height: { duration: 0.16, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
                  },
                }}
                className="overflow-hidden"
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 border-t border-border/70 ${fechadaMode ? "mt-2.5 pt-2" : "mt-3 pt-2.5"
                    }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setBusyAction("report");
                        onGerarRelatorio(item);
                      }}
                      style={{ backgroundColor: theme.primary }}
                      className={`inline-flex items-center gap-1.5 rounded-xl font-bold text-white shadow-sm transition-all duration-200 hover:brightness-110 active:translate-y-[1px] disabled:opacity-70 ${fechadaMode ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-xs shadow-md"
                        }`}
                    >
                      {isGeneratingReport ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileDown className="h-3.5 w-3.5" />
                      )}
                      <span>{isGeneratingReport ? "Gerando..." : "Gerar Relatório"}</span>
                    </button>

                    {extraActionSlot}

                    {fechadaMode && (
                      <>
                        <AppTooltip
                          content={
                            isCopying
                              ? "Copiando para pasta local..."
                              : "Duplicar para sua pasta local como cópia editável"
                          }
                          speed="normal"
                        >
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBusyAction("copy");
                              onCopiarParaLocal(item);
                            }}
                            aria-label="Duplicar para pasta local"
                            className="p-1.5 text-[#071d36] transition-colors hover:text-accent disabled:opacity-60"
                          >
                            {isCopying ? (
                              <Loader2 className="h-4 w-4 animate-spin text-accent" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                        </AppTooltip>
                        {onBaixarFotosZip && (
                          <AppTooltip
                            content={isDownloadingZip ? "Gerando .zip das fotos..." : "Baixar fotos em .zip"}
                            speed="normal"
                          >
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setBusyAction("zip");
                                onBaixarFotosZip(item);
                              }}
                              aria-label="Baixar fotos em .zip"
                              className="p-1.5 text-[#071d36] transition-colors hover:text-accent disabled:opacity-60"
                            >
                              {isDownloadingZip ? (
                                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                              ) : (
                                <ImageDown className="h-4 w-4" />
                              )}
                            </button>
                          </AppTooltip>
                        )}
                      </>
                    )}

                    {!fechadaMode && item.origemTipo === "local" && onAbrirNoGerador && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setBusyAction("open");
                          onAbrirNoGerador(item);
                        }}
                        className="btn-tactile-navy !py-2 !px-3.5 !text-xs"
                      >
                        {isOpening ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FolderOpen className="h-3.5 w-3.5" />
                        )}
                        <span>{isOpening ? "Abrindo..." : "Editar no Gerador"}</span>
                      </button>
                    )}

                    {!fechadaMode && item.origemTipo === "local" && onEnviarNuvem && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setBusyAction("upload");
                          onEnviarNuvem(item);
                        }}
                        className="btn-ghost-navy !py-2 !px-3 !text-xs"
                      >
                        {isUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                        ) : (
                          <CloudUpload className="h-3.5 w-3.5 text-accent" />
                        )}
                        <span>{isUploading ? "Enviando..." : "Enviar p/ Nuvem"}</span>
                      </button>
                    )}
                  </div>

                  {!fechadaMode && (
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      {podePuxarNuvem && onPuxarParaLocal && (
                        <AppTooltip
                          content={
                            emEdicaoPorOutro
                              ? "Em edição pelo proprietário"
                              : "Puxar para sua pasta local (remove da nuvem)"
                          }
                          speed="normal"
                        >
                          <button
                            type="button"
                            disabled={isBusy || emEdicaoPorOutro}
                            onClick={() => {
                              setBusyAction("pull");
                              onPuxarParaLocal(item);
                            }}
                            className="btn-ghost-navy !py-2 !px-3 !text-xs"
                          >
                            {isPulling ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-ok" />
                            ) : (
                              <CloudDownload className="h-3.5 w-3.5 text-ok" />
                            )}
                            <span>{isPulling ? "Puxando..." : "Puxar p/ Pasta Local"}</span>
                          </button>
                        </AppTooltip>
                      )}

                      {item.origemTipo === "nuvem" && isAdm && onAlterarAutor && (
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
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.article>
    </AppTooltip>
  );
};

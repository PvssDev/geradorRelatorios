import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquarePlus, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { isPerformanceModeActive } from "../../utils/concessionTheme";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";
import { UserAvatar } from "../auth/UserAvatar";
import {
  PainelFiltrosState,
  formatarLabelPeriodo,
} from "./painelMetrics";

export interface PainelComentarioItem {
  readonly id: string;
  readonly autorUsuario: string;
  readonly autorNome: string;
  readonly texto: string;
  readonly criadoEm: string;
  readonly filtrosSnapshot: PainelFiltrosState;
}

const COMMENTS_STORAGE_KEY = "arpe_painel_comentarios_v1";

function carregarComentarios(): PainelComentarioItem[] {
  try {
    const raw = localStorage.getItem(COMMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PainelComentarioItem[]) : [];
  } catch {
    return [];
  }
}

function salvarComentarios(itens: PainelComentarioItem[]): void {
  try {
    localStorage.setItem(COMMENTS_STORAGE_KEY, JSON.stringify(itens));
  } catch {
    // ignora erro de quota
  }
}

function formatarDataHora(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

interface PainelComentariosProps {
  filtrosAtuais: PainelFiltrosState;
  currentUsuario: string;
  currentNome: string;
  isAdm: boolean;
}

export const PainelComentarios: React.FC<PainelComentariosProps> = ({
  filtrosAtuais,
  currentUsuario,
  currentNome,
  isAdm,
}) => {
  const isPerf = isPerformanceModeActive();
  const [comentarios, setComentarios] = useState<PainelComentarioItem[]>(() =>
    carregarComentarios()
  );
  const [compondo, setCompondo] = useState(false);
  const [texto, setTexto] = useState("");

  useEffect(() => {
    salvarComentarios(comentarios);
  }, [comentarios]);

  const handleAdicionar = (e: React.FormEvent) => {
    e.preventDefault();
    const limpo = texto.trim();
    if (!limpo) {
      toast.error("Escreva um comentário antes de enviar.");
      return;
    }

    const novo: PainelComentarioItem = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      autorUsuario: currentUsuario,
      autorNome: currentNome || currentUsuario,
      texto: limpo,
      criadoEm: new Date().toISOString(),
      filtrosSnapshot: { ...filtrosAtuais },
    };

    setComentarios((prev) => [novo, ...prev]);
    setTexto("");
    setCompondo(false);
    toast.success("Comentário adicionado!");
  };

  const handleRemover = (id: string) => {
    setComentarios((prev) => prev.filter((c) => c.id !== id));
    toast.info("Comentário removido.");
  };

  return (
    <section
      aria-label="Comentários do Painel"
      className={`space-y-4 rounded-3xl p-5 ${GENERATOR_CARD_CLS}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-border/80 bg-navy/5 text-navy">
            <MessageSquarePlus className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-extrabold text-navy">Comentários</h3>
        </div>

        <motion.button
          type="button"
          whileHover={isPerf ? undefined : { y: -1 }}
          whileTap={isPerf ? undefined : { scale: 0.97 }}
          onClick={() => setCompondo((prev) => !prev)}
          className={
            compondo
              ? "btn-ghost-navy !py-2 !px-3.5 !text-xs"
              : "btn-tactile-navy !py-2 !px-3.5 !text-xs"
          }
        >
          {compondo ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{compondo ? "Cancelar" : "Adicionar comentário"}</span>
        </motion.button>
      </div>

      <AnimatePresence initial={false}>
        {compondo && (
          <motion.form
            initial={isPerf ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={isPerf ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleAdicionar}
            className="space-y-2.5 rounded-2xl border border-border/80 bg-[#f8fafc] p-3.5"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <textarea
                rows={2}
                autoFocus
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Escreva seu comentário..."
                className="flex-1 resize-none rounded-xl border border-input bg-white px-3.5 py-2.5 text-xs font-medium outline-none transition focus:border-accent"
              />
              <button
                type="submit"
                className="btn-tactile-navy self-end sm:self-stretch !px-4"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Enviar</span>
              </button>
            </div>

            {/* Filtros aplicados exibidos apenas abaixo do comentário sendo criado */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>Filtros vinculados:</span>
              <span className="rounded-full border border-border bg-white px-2.5 py-0.5 font-semibold text-navy">
                {filtrosAtuais.concessao}
              </span>
              <span className="rounded-full border border-border bg-white px-2.5 py-0.5 font-semibold text-navy">
                {filtrosAtuais.modalidade}
              </span>
              <span className="rounded-full border border-border bg-white px-2.5 py-0.5 font-semibold text-slate-600">
                {formatarLabelPeriodo(filtrosAtuais)}
              </span>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {comentarios.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-slate-50/70 p-5 text-center text-xs text-muted-foreground">
          Nenhum comentário registrado.
        </div>
      ) : (
        <div className="space-y-2.5">
          {comentarios.map((c) => {
            const podeRemover =
              isAdm ||
              c.autorUsuario.toLowerCase() === currentUsuario.toLowerCase();
            return (
              <div
                key={c.id}
                className="space-y-2 rounded-2xl border border-border/80 bg-[#f8fafc]/70 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserAvatar
                      nomeCompleto={c.autorNome}
                      usuario={c.autorUsuario}
                      size={24}
                    />
                    <span className="text-xs font-bold text-navy">
                      {c.autorNome}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      @{c.autorUsuario} · {formatarDataHora(c.criadoEm)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-border/80 bg-white px-2 py-0.5 text-[10px] font-bold text-navy">
                      {c.filtrosSnapshot.concessao}
                    </span>
                    <span className="rounded-full border border-border/80 bg-white px-2 py-0.5 text-[10px] font-bold text-navy">
                      {c.filtrosSnapshot.modalidade}
                    </span>
                    <span className="rounded-full border border-border/80 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {formatarLabelPeriodo(c.filtrosSnapshot)}
                    </span>

                    {podeRemover && (
                      <button
                        type="button"
                        onClick={() => handleRemover(c.id)}
                        title="Remover comentário"
                        aria-label="Remover comentário"
                        className="ml-1 grid h-6 w-6 place-items-center rounded-lg text-slate-400 transition hover:bg-white hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                  {c.texto}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

import React, { useEffect, useState } from "react";
import { Check, Loader2, UserCog } from "lucide-react";
import { ThemedModalShell } from "../modals/ThemedModalShell";
import { UserAvatar } from "../auth/UserAvatar";
import { listarUsuariosAdmApi } from "../../services/adminApi";
import { UsuarioGerenciavel } from "../../types/auth.types";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

interface ReatribuirAutorModalProps {
  item: VistoriaUnificadaItem;
  onConfirm: (novoAutorId: string, novoAutorNome: string) => Promise<void>;
  onClose: () => void;
}

export const ReatribuirAutorModal: React.FC<ReatribuirAutorModalProps> = ({
  item,
  onConfirm,
  onClose,
}) => {
  const [usuarios, setUsuarios] = useState<UsuarioGerenciavel[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(item.autorId || "");
  const [submitting, setSubmitting] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    listarUsuariosAdmApi()
      .then((lista) => setUsuarios(lista.filter((u) => u.ativo)))
      .catch((err) =>
        setErro(err instanceof Error ? err.message : "Erro ao carregar usuários.")
      )
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || submitting) return;
    setSubmitting(true);
    setErro(null);
    try {
      const alvo = usuarios.find((u) => u.id === selectedId);
      await onConfirm(selectedId, alvo?.nome_completo || "usuário selecionado");
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao alterar autor.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ThemedModalShell
      icon={<UserCog className="h-4 w-4 text-white" />}
      title="Alterar Responsável na Nuvem"
      subtitle={`Vistoria ${item.idFiscalizacao} · Atual: @${item.autorUsuario}`}
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <p className="text-xs text-muted-foreground">
          Selecione o analista ou coordenador que passará a ser o titular desta vistoria na nuvem:
        </p>

        {loading ? (
          <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando usuários...
          </div>
        ) : (
          <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
            {usuarios.map((u) => {
              const ativo = selectedId === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelectedId(u.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition ${
                    ativo
                      ? "border-navy bg-secondary/70"
                      : "border-border bg-white hover:border-accent"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      nomeCompleto={u.nome_completo}
                      usuario={u.usuario}
                      size={34}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-foreground">
                        {u.nome_completo}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        @{u.usuario} · {u.role}
                      </div>
                    </div>
                  </div>
                  {ativo && <Check className="h-4 w-4 shrink-0 text-navy" />}
                </button>
              );
            })}
          </div>
        )}

        {erro && (
          <div className="rounded-xl border border-nc/30 bg-nc-soft px-3 py-2 text-xs font-medium text-nc">
            {erro}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-ghost-navy"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!selectedId || submitting}
            className="btn-tactile-primary"
          >
            {submitting ? "Salvando..." : "Confirmar Alteração"}
          </button>
        </div>
      </form>
    </ThemedModalShell>
  );
};

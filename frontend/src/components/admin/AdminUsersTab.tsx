import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Monitor,
  Pencil,
  Search,
  Smartphone,
  Trash2,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "../auth/UserAvatar";
import {
  atualizarUsuarioAdmApi,
  criarUsuarioAdmApi,
  deletarUsuarioAdmApi,
  resetarSenhaAdmApi,
} from "../../services/adminApi";
import { RequestableRole, UsuarioGerenciavel } from "../../types/auth.types";
import {
  GENERATOR_CARD_CLS,
  PendingAdminAction,
  formatarDataHoraPt,
  validarSenhaLocal,
} from "./adminFormatters";

type UserFilter = "todos" | "online" | "bloqueados" | "inativos";

interface AdminUsersTabProps {
  usuarios: UsuarioGerenciavel[];
  formOpen: boolean;
  editingUser: UsuarioGerenciavel | null;
  onCloseForm: () => void;
  onOpenEdit: (u: UsuarioGerenciavel) => void;
  onRequestConfirm: (action: PendingAdminAction) => void;
  onRequestUnlock: (u: UsuarioGerenciavel) => void;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  usuarios,
  formOpen,
  editingUser,
  onCloseForm,
  onOpenEdit,
  onRequestConfirm,
  onRequestUnlock,
}) => {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<UserFilter>("todos");

  const [formNome, setFormNome] = useState("");
  const [formUsuario, setFormUsuario] = useState("");
  const [formRole, setFormRole] = useState<RequestableRole>("analista");
  const [formAtivo, setFormAtivo] = useState(true);
  const [formSenha, setFormSenha] = useState("");
  const [formErro, setFormErro] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<UsuarioGerenciavel | null>(null);
  const [resetNovaSenha, setResetNovaSenha] = useState("");
  const [resetErro, setResetErro] = useState<string | null>(null);

  React.useEffect(() => {
    if (!formOpen) return;
    setFormErro(null);
    if (editingUser) {
      setFormNome(editingUser.nome_completo);
      setFormUsuario(editingUser.usuario);
      setFormRole(editingUser.role);
      setFormAtivo(editingUser.ativo);
      setFormSenha("");
    } else {
      setFormNome("");
      setFormUsuario("");
      setFormRole("analista");
      setFormAtivo(true);
      setFormSenha("");
    }
  }, [formOpen, editingUser]);

  const counts = useMemo(
    () => ({
      online: usuarios.filter((u) => u.online).length,
      bloqueados: usuarios.filter((u) => u.bloqueado).length,
      inativos: usuarios.filter((u) => !u.ativo).length,
    }),
    [usuarios]
  );

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return usuarios.filter((u) => {
      if (filtro === "online" && !u.online) return false;
      if (filtro === "bloqueados" && !u.bloqueado) return false;
      if (filtro === "inativos" && u.ativo) return false;
      if (!q) return true;
      return (
        u.nome_completo.toLowerCase().includes(q) ||
        u.usuario.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [usuarios, busca, filtro]);

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormErro(null);
    const nomeLimpo = formNome.trim();
    if (nomeLimpo.length < 3) {
      setFormErro("Informe o nome completo (mínimo 3 caracteres).");
      return;
    }

    if (!editingUser) {
      const userLimpo = formUsuario.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(userLimpo)) {
        setFormErro("Usuário deve ter 3 a 32 caracteres (a-z, 0-9, . _ -).");
        return;
      }
      const errSenha = validarSenhaLocal(formSenha);
      if (errSenha) {
        setFormErro(errSenha);
        return;
      }
      onRequestConfirm({
        title: "Autorizar Criação de Usuário",
        description: `Criar a conta "${nomeLimpo}" (@${userLimpo}) com perfil ${formRole.toUpperCase()}.`,
        confirmLabel: "Criar Usuário",
        execute: async (senhaAdm) => {
          await criarUsuarioAdmApi({
            nome_completo: nomeLimpo,
            usuario: userLimpo,
            role: formRole,
            senha: formSenha,
            senha_confirmacao: senhaAdm,
          });
          toast.success(`Usuário @${userLimpo} criado com sucesso.`);
          onCloseForm();
        },
      });
      return;
    }

    if (formSenha.trim()) {
      const errSenha = validarSenhaLocal(formSenha);
      if (errSenha) {
        setFormErro(errSenha);
        return;
      }
    }

    const alvo = editingUser;
    onRequestConfirm({
      title: "Autorizar Alteração de Usuário",
      description: `Salvar alterações em "${nomeLimpo}" (@${alvo.usuario}) — Perfil: ${formRole.toUpperCase()}, Status: ${formAtivo ? "Ativo" : "Inativo"}${formSenha.trim() ? ", com redefinição de senha" : ""}.`,
      confirmLabel: "Salvar Alterações",
      execute: async (senhaAdm) => {
        await atualizarUsuarioAdmApi(alvo.id, {
          nome_completo: nomeLimpo,
          role: formRole,
          ativo: formAtivo,
          ...(formSenha.trim() ? { nova_senha: formSenha } : {}),
          senha_confirmacao: senhaAdm,
        });
        toast.success(`Usuário @${alvo.usuario} atualizado.`);
        onCloseForm();
      },
    });
  };

  const handleSubmitResetSenha = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    const err = validarSenhaLocal(resetNovaSenha);
    if (err) {
      setResetErro(err);
      return;
    }
    const target = resetTarget;
    const nova = resetNovaSenha;
    onRequestConfirm({
      title: "Autorizar Nova Senha",
      description: `Definir uma nova senha para "${target.nome_completo}" (@${target.usuario}).`,
      confirmLabel: "Aplicar Nova Senha",
      execute: async (senhaAdm) => {
        await resetarSenhaAdmApi(target.id, nova, senhaAdm);
        toast.success(`Nova senha aplicada para @${target.usuario}.`);
        setResetTarget(null);
        setResetNovaSenha("");
      },
    });
  };

  const handleDelete = (u: UsuarioGerenciavel) => {
    onRequestConfirm({
      title: "Excluir Usuário Permanentemente",
      description: `Remover "${u.nome_completo}" (@${u.usuario}) do provedor de autenticação e do sistema.`,
      confirmLabel: "Excluir Usuário",
      danger: true,
      execute: async (senhaAdm) => {
        await deletarUsuarioAdmApi(u.id, senhaAdm);
        toast.success(`Usuário @${u.usuario} excluído.`);
      },
    });
  };

  return (
    <div className="space-y-4">
      {formOpen && (
        <form
          onSubmit={handleSubmitForm}
          className={`space-y-4 rounded-3xl p-5 animate-in fade-in ${GENERATOR_CARD_CLS}`}
        >
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h4 className="text-sm font-bold text-foreground">
                {editingUser
                  ? `Editar Usuário: ${editingUser.nome_completo}`
                  : "Cadastrar Novo Usuário"}
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Ao salvar, será solicitada a senha do seu usuário ADM para autorização.
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseForm}
              className="btn-ghost-navy !py-1.5 !px-3 !text-xs"
            >
              Fechar
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Nome Completo
              </label>
              <input
                type="text"
                value={formNome}
                onChange={(e) => setFormNome(e.target.value)}
                required
                minLength={3}
                placeholder="Ex.: Maria Clara Silva"
                className="w-full rounded-xl border border-input bg-white px-3.5 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Usuário de Acesso (Login)
              </label>
              <input
                type="text"
                value={formUsuario}
                onChange={(e) => setFormUsuario(e.target.value)}
                disabled={Boolean(editingUser)}
                required
                placeholder="ex.: maria.silva"
                className="w-full rounded-xl border border-input bg-white px-3.5 py-2 font-mono text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Perfil / Cargo
              </label>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as RequestableRole)}
                className="w-full rounded-xl border border-input bg-white px-3.5 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
              >
                <option value="analista">Analista</option>
                <option value="coordenador">Coordenador</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                {editingUser
                  ? "Nova Senha (opcional)"
                  : "Senha Inicial (mín. 10 caracteres)"}
              </label>
              <input
                type="password"
                value={formSenha}
                onChange={(e) => setFormSenha(e.target.value)}
                required={!editingUser}
                placeholder={
                  editingUser
                    ? "Deixe em branco para manter a atual"
                    : "Maiúscula, minúscula e número"
                }
                className="w-full rounded-xl border border-input bg-white px-3.5 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          {editingUser && (
            <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                checked={formAtivo}
                onChange={(e) => setFormAtivo(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-navy"
              />
              <span>Conta ativa (usuário pode acessar o sistema)</span>
            </label>
          )}

          {formErro && (
            <div className="rounded-xl border border-nc/30 bg-nc-soft px-3.5 py-2 text-xs font-medium text-nc">
              {formErro}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onCloseForm} className="btn-ghost-navy">
              Cancelar
            </button>
            <button type="submit" className="btn-tactile-primary">
              <CheckCircle2 className="h-4 w-4" />
              <span>{editingUser ? "Salvar Alterações" : "Criar Usuário"}</span>
            </button>
          </div>
        </form>
      )}

      {resetTarget && (
        <form
          onSubmit={handleSubmitResetSenha}
          className="space-y-3 rounded-3xl border border-navy/25 bg-white p-4 shadow-card animate-in fade-in"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-foreground">
              Definir nova senha para{" "}
              <span className="text-accent">@{resetTarget.usuario}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetTarget(null);
                setResetNovaSenha("");
                setResetErro(null);
              }}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Cancelar
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              value={resetNovaSenha}
              onChange={(e) => setResetNovaSenha(e.target.value)}
              required
              placeholder="Nova senha (mín. 10 chars, Aa1)"
              className="min-w-[220px] flex-1 rounded-xl border border-input bg-white px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <button type="submit" className="btn-tactile-navy !py-2">
              <KeyRound className="h-4 w-4" />
              <span>Aplicar Nova Senha</span>
            </button>
          </div>
          {resetErro && <div className="text-xs font-medium text-nc">{resetErro}</div>}
        </form>
      )}

      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-3xl p-3.5 ${GENERATOR_CARD_CLS}`}>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, @usuario ou cargo..."
            className="w-full rounded-xl border border-input bg-[#f8fafc] py-2 pl-9 pr-3 text-xs outline-none focus:border-accent focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "todos", label: "Todos" },
              { id: "online", label: `Online (${counts.online})` },
              { id: "bloqueados", label: `Bloqueados (${counts.bloqueados})` },
              { id: "inativos", label: `Inativos (${counts.inativos})` },
            ] as const
          ).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setFiltro(id)}
              className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                filtro === id
                  ? "bg-navy text-white"
                  : "bg-secondary/60 text-navy hover:bg-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {filtrados.map((u) => (
          <div
            key={u.id}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-3xl p-4 animate-in fade-in ${GENERATOR_CARD_CLS}`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative">
                <UserAvatar
                  nomeCompleto={u.nome_completo}
                  usuario={u.usuario}
                  size={42}
                />
                <span
                  title={u.online ? "Online agora" : "Offline"}
                  className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${
                    u.online ? "bg-ok" : "bg-slate-300"
                  }`}
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold text-foreground">
                    {u.nome_completo}
                  </span>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase text-navy">
                    {u.role}
                  </span>
                  {!u.ativo && (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                      Inativo
                    </span>
                  )}
                  {u.bloqueado && (
                    <span className="rounded-full bg-nc-soft px-2 py-0.5 text-[10px] font-bold uppercase text-nc">
                      Bloqueado
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="font-mono">@{u.usuario}</span>
                  <span>·</span>
                  {u.online ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-ok">
                      {u.canal === "mobile" ? (
                        <Smartphone className="h-3 w-3" />
                      ) : (
                        <Monitor className="h-3 w-3" />
                      )}
                      Online via {u.canal === "mobile" ? "APK" : "Web"}
                    </span>
                  ) : (
                    <span>
                      Offline
                      {u.ultimo_visto_em
                        ? ` · Último acesso: ${formatarDataHoraPt(u.ultimo_visto_em)}`
                        : ""}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {u.bloqueado && (
                <button
                  type="button"
                  onClick={() => onRequestUnlock(u)}
                  className="btn-tactile-navy !py-1.5 !px-3 !text-xs"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Desbloquear</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setResetTarget(u);
                  setResetNovaSenha("");
                  setResetErro(null);
                }}
                className="btn-ghost-navy !py-1.5 !px-3 !text-xs"
                title="Definir nova senha"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Nova Senha</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenEdit(u)}
                className="btn-tactile-navy !py-1.5 !px-3 !text-xs"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(u)}
                className="btn-danger-tactile !py-1.5 !px-3 !text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Apagar</span>
              </button>
            </div>
          </div>
        ))}

        {filtrados.length === 0 && (
          <div className="rounded-3xl border border-dashed border-border bg-white p-8 text-center text-xs text-muted-foreground">
            Nenhum usuário encontrado com os filtros atuais.
          </div>
        )}
      </div>
    </div>
  );
};

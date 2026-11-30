import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  CloudUpload,
  HardDrive,
  Loader2,
  Rocket,
  RotateCcw,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "./Card";
import { ConfirmDeleteModal } from "./Modals";
import { PastaNaoEncontradaError, solicitarPastaGeradorBD } from "../services/localDirectoryStorage";
import { salvarWorkspaceAtivoComoVistoriaLocal } from "../services/vistoriasLocalStorage";
import { enviarVistoriaParaNuvemApi } from "../services/vistoriasCloudApi";
import { useAuthStore } from "../store/useAuthStore";
import { extractActiveSessionSnapshot, useReportStore } from "../store/useReportStore";
import { getConcessionTheme } from "../utils/concessionTheme";

interface SummaryAndActionsPanelProps {
  onOpenEditModal?: (tab?: "fisc" | "nc") => void;
  onOpenVistoriasTab?: () => void;
  stepNumber?: number;
}

export const SummaryAndActionsPanel: React.FC<SummaryAndActionsPanelProps> = ({
  onOpenVistoriasTab,
  stepNumber = 4,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const {
    tipoRelatorio,
    categoriaRelatorio,
    getActiveWorkspace,
    executarAutoPreenchimento,
    reiniciarModalidadeAtual,
    setPastaLocalStatus,
  } = useReportStore();

  const ws = getActiveWorkspace();
  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);

  const activeFiscIdx = Math.max(
    0,
    Math.min(ws.activeFiscalizacaoIndex, Math.max(0, ws.fiscalizacoes.length - 1))
  );
  const activeFisc = ws.fiscalizacoes[activeFiscIdx];
  const activeFiscId = (activeFisc?.["ID da Fiscalização"] || "").trim();

  const activeRegs = useMemo(() => {
    if (!activeFiscId) return [];
    return ws.registrosNc.filter(
      (r) => (r["ID da Fiscalização"] || "").trim() === activeFiscId
    );
  }, [ws.registrosNc, activeFiscId]);

  const [confirmReset, setConfirmReset] = useState(false);
  const [savingLocal, setSavingLocal] = useState(false);
  const [sendingCloud, setSendingCloud] = useState(false);

  const handleSalvarVistoriaLocal = async () => {
    if (!activeFisc || !activeFiscId) {
      toast.error("Preencha os Dados Gerais (ID da Fiscalização) antes de salvar.");
      return;
    }
    if (!perfil?.usuario) {
      toast.error("Sessão de usuário inválida.");
      return;
    }

    setSavingLocal(true);
    try {
      const dirHandle = await solicitarPastaGeradorBD(false);
      setPastaLocalStatus(true, dirHandle.name);
      const meta = await salvarWorkspaceAtivoComoVistoriaLocal({
        dirHandle,
        usuario: perfil.usuario,
        autorNome: perfil.nome_completo,
        tipo: tipoRelatorio,
        categoria: categoriaRelatorio,
        workspace: ws,
      });
      toast.success(
        `Vistoria "${meta.idFiscalizacao}" salva localmente (${meta.totalFotos} foto(s), ${meta.totalNcs} NC(s), ${meta.totalPas} PA(s)). Gere o relatório na aba Vistorias!`
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof PastaNaoEncontradaError) {
        setPastaLocalStatus(false);
        toast.error(err.message);
        return;
      }
      toast.error(
        err instanceof Error ? err.message : "Erro ao salvar vistoria localmente."
      );
    } finally {
      setSavingLocal(false);
    }
  };

  const handleEnviarParaNuvem = async () => {
    if (!activeFisc || !activeFiscId) {
      toast.error("Preencha os Dados Gerais (ID da Fiscalização) antes de enviar.");
      return;
    }
    setSendingCloud(true);
    try {
      const snapshot = extractActiveSessionSnapshot(ws);
      const res = await enviarVistoriaParaNuvemApi({
        id: activeFiscId,
        idFiscalizacao: activeFiscId,
        tipo: tipoRelatorio,
        categoria: categoriaRelatorio,
        cabecalho: activeFisc,
        snapshot,
      });
      toast.success(
        `Vistoria "${res.id_fiscalizacao}" enviada para a nuvem (${res.total_fotos} foto(s))!`
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao enviar vistoria para a nuvem."
      );
    } finally {
      setSendingCloud(false);
    }
  };

  return (
    <>
      <Card
        n={stepNumber}
        icon={<Rocket className="h-5 w-5" />}
        title="Salvar & Enviar Vistoria"
      >
        <p className="text-sm text-muted-foreground">
          O Gerador cria e organiza a vistoria de{" "}
          <strong>{categoriaRelatorio.toLowerCase()}</strong> ({tipoRelatorio}). Salve
          na sua pasta local (<span className="font-mono">geradorBD</span>) ou envie
          para a nuvem — a emissão e o download do relatório{" "}
          <span className="font-mono">.docx</span> ficam disponíveis na aba{" "}
          <strong>Vistorias</strong>.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!activeFiscId || savingLocal || sendingCloud}
            onClick={() => void handleSalvarVistoriaLocal()}
            style={{ backgroundColor: theme.primary }}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-md transition-all duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none"
          >
            {savingLocal ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <HardDrive className="h-4 w-4" />
            )}
            <span>
              {savingLocal
                ? "Salvando Local..."
                : `Salvar Vistoria Local (${activeFiscId || "1"})`}
            </span>
          </button>

          <button
            type="button"
            disabled={!activeFiscId || savingLocal || sendingCloud}
            onClick={() => void handleEnviarParaNuvem()}
            className="btn-tactile-navy"
          >
            {sendingCloud ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            <span>{sendingCloud ? "Enviando..." : "Enviar para Nuvem"}</span>
          </button>

          {onOpenVistoriasTab && (
            <button
              type="button"
              onClick={onOpenVistoriasTab}
              className="btn-ghost-navy"
            >
              <span>Abrir Aba Vistorias</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              executarAutoPreenchimento();
              toast.success("Auto preenchimento aplicado ao workspace atual!");
            }}
            className="btn-ghost-navy"
          >
            <Wand2 className="h-4 w-4" /> Auto Preenchimento
          </button>

          <button
            type="button"
            disabled={
              !ws.fiscalizacoes.length &&
              !ws.registrosNc.length &&
              !ws.photos.length
            }
            onClick={() => setConfirmReset(true)}
            className="btn-danger-tactile"
          >
            <RotateCcw className="h-4 w-4" /> Reiniciar Vistoria
          </button>
        </div>

        {!activeRegs.length && (
          <p className="mt-2.5 text-xs text-muted-foreground">
            Dica: você já pode salvar como rascunho a qualquer momento; para gerar o{" "}
            <span className="font-mono">.docx</span> na aba <strong>Vistorias</strong>,
            cadastre ao menos uma ocorrência no bloco anterior.
          </p>
        )}
      </Card>

      {confirmReset && (() => {
        const totalRelatorios = ws.fiscalizacoes.length;
        const activeId =
          ws.fiscalizacoes[ws.activeFiscalizacaoIndex]?.["ID da Fiscalização"]?.trim() || "";
        const inactiveSessions = Object.entries(ws.sessionsById || {}).filter(
          ([id]) => id !== activeId
        );
        const totalRegistros =
          ws.registrosNc.length +
          inactiveSessions.reduce((acc, [, s]) => acc + (s?.registrosNc?.length || 0), 0);
        const totalFotos =
          ws.photos.length +
          inactiveSessions.reduce((acc, [, s]) => acc + (s?.photos?.length || 0), 0);

        return (
          <ConfirmDeleteModal
            title={`Reiniciar Vistoria (${tipoRelatorio} · ${categoriaRelatorio})`}
            description={`Atenção: Esta ação reiniciará o workspace atual (${tipoRelatorio} · ${categoriaRelatorio}) na tela do Gerador.`}
            itemsPreview={[
              `Modalidade: ${tipoRelatorio} · ${categoriaRelatorio}`,
              `Cabeçalhos ativos: ${totalRelatorios}`,
              `Ocorrências: ${totalRegistros} registro(s)`,
              `Fotos: ${totalFotos} foto(s)`,
            ]}
            onConfirm={() => {
              reiniciarModalidadeAtual();
              setConfirmReset(false);
              toast.success(
                `Workspace de ${tipoRelatorio} · ${categoriaRelatorio} foi reiniciado.`
              );
            }}
            onClose={() => setConfirmReset(false)}
          />
        );
      })()}
    </>
  );
};

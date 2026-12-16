import { useEffect } from "react";
import { verificarStatusConexaoPasta } from "../services/localDirectoryStorage";
import { enviarBackupLocalSilenciosoApi } from "../services/vistoriasCloudApi";
import {
  carregarVistoriaLocalCompleta,
  listarVistoriasLocaisUsuario,
} from "../services/vistoriasLocalStorage";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 30_000;

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignora quota/storage indisponível
  }
}

/**
 * Executa backup silencioso incremental das vistorias abertas locais a cada 2 horas.
 * - Compara assinatura (atualizadoEm, fotos, NCs, PAs) por vistoria em localStorage.
 * - Envia apenas as vistorias que sofreram alteração desde o último backup.
 * - Fotos já existentes no Backblaze B2 são ignoradas pelo backend (0 upload duplicado).
 */
export function useAutoBackupScheduler(usuario?: string | null): void {
  useEffect(() => {
    const user = (usuario || "").trim().toLowerCase();
    if (!user) return;

    let ativo = true;
    let executando = false;

    const lastRunKey = `arpe_backup_abertas_ts_v1:${user}`;
    const sigsKey = `arpe_backup_abertas_sigs_v1:${user}`;

    const executarSeNecessario = async () => {
      if (!ativo || executando || document.visibilityState !== "visible") return;
      const agora = Date.now();
      const ultimoRun = readJsonStorage<number>(lastRunKey, 0);
      if (agora - ultimoRun < TWO_HOURS_MS) return;

      executando = true;
      try {
        const statusPasta = await verificarStatusConexaoPasta();
        if (!ativo || !statusPasta.conectado || !statusPasta.handle) {
          writeJsonStorage(lastRunKey, Date.now());
          return;
        }

        const metas = await listarVistoriasLocaisUsuario(statusPasta.handle, user);
        const sigsAnteriores = readJsonStorage<Record<string, string>>(sigsKey, {});
        const novasSigs: Record<string, string> = {};

        for (const meta of metas) {
          if (!ativo) break;
          const sig = `${meta.atualizadoEm}|${meta.totalFotos}|${meta.totalNcs}|${meta.totalPas}`;
          const itemKey = `${meta.concessao}:${meta.modalidade}:${meta.pastaId}`;
          novasSigs[itemKey] = sig;

          if (sigsAnteriores[itemKey] === sig) {
            continue;
          }

          try {
            const completa = await carregarVistoriaLocalCompleta({
              dirHandle: statusPasta.handle,
              usuario: user,
              tipo: meta.concessao,
              categoria: meta.modalidade,
              pastaId: meta.pastaId,
            });
            await enviarBackupLocalSilenciosoApi({
              id: meta.pastaId,
              idFiscalizacao: meta.idFiscalizacao,
              tipo: meta.concessao,
              categoria: meta.modalidade,
              cabecalho: completa.cabecalho,
              snapshot: completa.snapshot,
            });
          } catch {
            // falha pontual em 1 vistoria mantém assinatura antiga para tentar no próximo ciclo
            if (sigsAnteriores[itemKey]) {
              novasSigs[itemKey] = sigsAnteriores[itemKey];
            } else {
              delete novasSigs[itemKey];
            }
          }
        }

        writeJsonStorage(sigsKey, novasSigs);
        writeJsonStorage(lastRunKey, Date.now());
      } catch {
        // backup silencioso nunca interrompe o usuário
      } finally {
        executando = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void executarSeNecessario();
    }, INITIAL_DELAY_MS);

    const intervalId = window.setInterval(() => {
      void executarSeNecessario();
    }, TWO_HOURS_MS);

    return () => {
      ativo = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [usuario]);
}

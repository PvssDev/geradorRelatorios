import { useEffect, useRef } from "react";
import { verificarVersaoVistoriasNuvemApi } from "../services/vistoriasCloudApi";

const DEFAULT_POLL_INTERVAL_MS = 30_000;

/**
 * Hook compartilhado para polling leve de versão na nuvem.
 * - Verifica apenas /vistorias/versao a cada 30s (em vez de 6s).
 * - Ignora ticks quando a aba está oculta (visibilityState !== "visible").
 * - Dispara recarga completa somente quando a assinatura muda.
 */
export function useCloudSyncPolling(
  onMudancaDetectada: () => Promise<void>,
  assinaturaInicial?: string | null,
  intervalMs: number = DEFAULT_POLL_INTERVAL_MS,
  enabled: boolean = true
) {
  const ultimaAssinaturaRef = useRef<string | null>(assinaturaInicial ?? null);
  const callbackRef = useRef(onMudancaDetectada);
  callbackRef.current = onMudancaDetectada;

  useEffect(() => {
    if (assinaturaInicial !== undefined) {
      ultimaAssinaturaRef.current = assinaturaInicial;
    }
  }, [assinaturaInicial]);

  useEffect(() => {
    if (!enabled) return;
    let ativo = true;

    const checarMudancas = async () => {
      if (!ativo || document.visibilityState !== "visible") return;
      try {
        const versao = await verificarVersaoVistoriasNuvemApi();
        if (!ativo) return;
        if (
          ultimaAssinaturaRef.current !== null &&
          versao.assinatura !== ultimaAssinaturaRef.current
        ) {
          ultimaAssinaturaRef.current = versao.assinatura;
          await callbackRef.current();
        } else if (ultimaAssinaturaRef.current === null) {
          ultimaAssinaturaRef.current = versao.assinatura;
        }
      } catch {
        // ignora falha transitória de rede no polling silencioso
      }
    };

    const intervalId = window.setInterval(() => {
      void checarMudancas();
    }, intervalMs);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checarMudancas();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      ativo = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [intervalMs]);

  return ultimaAssinaturaRef;
}

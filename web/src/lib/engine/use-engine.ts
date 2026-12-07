import { useCallback, useEffect, useRef, useState } from "react";
import { EngineWorker } from "@/lib/engine/engine";

let shared: EngineWorker | null = null;
let sharedRefs = 0;

export interface EngineState {
  ready: boolean;
  loading: boolean;
  failed: boolean;
}

function getShared(): EngineWorker {
  if (!shared) shared = new EngineWorker(1, 16);
  return shared;
}

/**
 * Accès partagé au moteur WASM (1 worker dédié).
 * Le worker est créé à la première demande (lazy) et fermé quand plus personne ne l'utilise.
 * `retry()` relance une initialisation propre (nouveau worker, nouveaux fichiers)
 * sans recharger la page, utile après un échec de chargement.
 */
export function useEngine(): {
  engine: EngineWorker | null;
  state: EngineState;
  error: Error | null;
  retry: () => void;
} {
  const [state, setState] = useState<EngineState>({
    ready: false,
    loading: true,
    failed: false,
  });
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const engineRef = useRef<EngineWorker | null>(null);

  useEffect(() => {
    if (sharedRefs === 0) shared = null;
    let cancelled = false;
    const engine = getShared();
    engineRef.current = engine;
    sharedRefs += 1;
    engine.ready
      .then(() => {
        if (!cancelled) setState({ ready: true, loading: false, failed: false });
      })
      .catch((err) => {
        if (!cancelled) {
          setState({ ready: false, loading: false, failed: true });
          setError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      cancelled = true;
      sharedRefs -= 1;
      engineRef.current = null;
      if (sharedRefs <= 0 && shared) {
        void shared.dispose();
        shared = null;
      }
    };
  }, [attempt]);

  const getEngine = useCallback((): EngineWorker | null => engineRef.current, []);

  const retry = useCallback(() => {
    setError(null);
    setState({ ready: false, loading: true, failed: false });
    setAttempt((a) => a + 1);
  }, []);

  return { engine: getEngine(), state, error, retry };
}

/** Lance un calcul bestmove ponctuel (retourne la PV à la profondeur max atteinte). */
export function useAnalyse() {
  const { engine, state, error, retry } = useEngine();
  return {
    engine,
    state,
    error,
    retry,
    analyse: useCallback(
      async (fen: string, opts: { movetime?: number; depth?: number } = { movetime: 700 }) => {
        if (!engine) return null;
        return engine.quickEval(fen, opts);
      },
      [engine],
    ),
    check: useCallback(
      async (fen: string, uciMove: string) => {
        if (!engine) return null;
        return engine.checkSolution(fen, uciMove);
      },
      [engine],
    ),
  };
}

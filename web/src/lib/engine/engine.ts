export interface EngineInfo {
  depth: number;
  seldepth?: number;
  multiPv: number;
  scoreCp: number | null;
  scoreMate: number | null;
  pv: string[];
  nodes?: number;
  nps?: number;
}

export interface BestMoveResult {
  best: string | null;
  ponder?: string;
}

export interface GoOptions {
  depth?: number;
  movetime?: number;
  nodes?: number;
  searchMoves?: string[];
}

const INFO_RE =
  /^info\s+.*\bdepth\s+(\d+)(?:\s+seldepth\s+(\d+))?(?:\s+multipv\s+(\d+))?.*?\bscore\s+(cp\s+(-?\d+)|mate\s+(-?\d+))(?:\s+.*?\bnodes\s+(\d+))?(?:\s+.*?\bnps\s+(\d+))?(?:\s+.*?\bpv\s+(.+))?$/;

export function parseInfo(line: string): EngineInfo | null {
  const m = line.match(INFO_RE);
  if (!m) return null;
  return {
    depth: Number(m[1]),
    seldepth: m[2] ? Number(m[2]) : undefined,
    multiPv: m[3] ? Number(m[3]) : 1,
    scoreCp: m[5] ? Number(m[5]) : null,
    scoreMate: m[6] ? Number(m[6]) : null,
    pv: m[9] ? m[9].trim().split(/\s+/) : [],
    nodes: m[7] ? Number(m[7]) : undefined,
    nps: m[8] ? Number(m[8]) : undefined,
  };
}

export function parseBestMove(line: string): BestMoveResult | null {
  if (!line.startsWith("bestmove")) return null;
  const p = line.split(/\s+/);
  const best = p[1] === "(none)" ? null : p[1];
  const ponderIdx = p.indexOf("ponder");
  return { best, ponder: ponderIdx >= 0 ? p[ponderIdx + 1] : undefined };
}

/** Score unifié en centipawns (mate converti en large/valeur bornée), perspective du trait. */
export function uciScore(info: EngineInfo): number | null {
  if (info.scoreMate !== null) {
    return info.scoreMate > 0 ? 100000 - info.scoreMate : -100000 - info.scoreMate;
  }
  return info.scoreCp;
}

/** Camp au trait d'une FEN. */
export function stmOf(fen: string): "w" | "b" {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

/** Convertit un score "perspective du trait" en perspective Blancs. */
export function toWhite(cp: number | null, stm: "w" | "b"): number | null {
  if (cp === null) return null;
  return stm === "w" ? cp : -cp;
}

/** Score "perspective du trait" -> perspective du joueur `side`. */
export function toSide(cp: number | null, stm: "w" | "b", side: "w" | "b"): number | null {
  return toWhite(cp, stm) === null ? null : (side === "w" ? toWhite(cp, stm) : -(toWhite(cp, stm) as number));
}

// Deux entrées worker, essayées dans l'ordre :
//  1. `worker.js`, un wrapper qui force l'instanciation du wasm en ArrayBuffer
//     (immunise contre un Content-Type perdu par un cache/CDN/proxy, car le
//     chemin worker de Stockfish n'a aucun repli si `instantiateStreaming`
//     échoue : il lève une erreur opaque et le moteur ne démarre jamais) ;
//  2. `stockfish.js` en direct (voie historique, si le wrapper est absent).
// `?v=` buste le cache navigateur/HTTP d'une ancienne version, le hash fournit
// le chemin explicite du wasm.
const ENGINE_VERSION = "18.1";
const ENGINE_WORKER_URLS = (): string[] => {
  if (typeof location === "undefined") return [];
  const origin = location.origin;
  const wasm = `${origin}/engine/stockfish.wasm`;
  return [
    `${origin}/engine/worker.js?v=${ENGINE_VERSION}#${wasm}`,
    `${origin}/engine/stockfish.js?v=${ENGINE_VERSION}#${wasm}`,
  ];
};

// Stockfish 18 utilise WebAssembly SIMD. Sur un navigateur/WebView sans SIMD,
// la compilation échoue et le worker renvoie une erreur opaque : on détecte le
// cas en amont pour afficher un message actionnable.
// Module minimal `(func (result v128) (v128.const i32x4 0 0 0 0))`.
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 22, 1, 20, 0, 253, 12, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 11,
]);

function wasmSimdSupported(): boolean {
  try {
    return typeof WebAssembly === "object" && WebAssembly.validate(SIMD_PROBE);
  } catch {
    return false;
  }
}

interface Job {
  fen: string;
  moves: string[];
  go: GoOptions;
  multiPv: number;
  onInfo?: (infos: EngineInfo[], pv: string[]) => void;
  resolve: (r: { best: string | null; ponder?: string; infos: EngineInfo[] }) => void;
  reject: (e: Error) => void;
  infos: EngineInfo[];
}

const SEARCH_TIMEOUT_MS = 45_000;
const BOOT_TIMEOUT_MS = 60_000;

export class EngineWorker {
  private worker: Worker | null = null;
  private readyPromise: Promise<void>;
  private active: Job | null = null;
  private queue: Job[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private bootMultiPv: number;

  constructor(multiPv = 1, hashMb = 16) {
    this.bootMultiPv = multiPv;
    this.readyPromise = this.boot(hashMb);
  }

  private async boot(hashMb: number): Promise<void> {
    if (!wasmSimdSupported()) {
      throw new Error(
        "Ce navigateur ne supporte pas WebAssembly SIMD, requis par le moteur. Mets à jour Chrome et Android System WebView, puis réessaie.",
      );
    }
    const urls = ENGINE_WORKER_URLS();
    if (urls.length === 0) throw new Error("Contexte navigateur indisponible pour charger le moteur.");
    const errors: string[] = [];
    for (const url of urls) {
      try {
        await this.bootOne(url, hashMb);
        return;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
        try {
          this.worker?.terminate();
        } catch {
          /* noop */
        }
        this.worker = null;
      }
    }
    throw new Error(errors.join(" · "));
  }

  private bootOne(url: string, hashMb: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const worker = new Worker(url);
      this.worker = worker;
      let settled = false;
      const cleanup = () => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        clearTimeout(timer);
      };
      const settle = (fn: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn();
      };
      const onMessage = (e: MessageEvent) => {
        const data = e.data;
        if (typeof data !== "string") return;
        if (data.startsWith("uciok")) {
          worker.addEventListener("message", this.onMessage);
          worker.postMessage(`setoption name MultiPV value ${this.bootMultiPv}`);
          worker.postMessage(`setoption name Hash value ${hashMb}`);
          settle(resolve);
        }
      };
      const onError = (e: ErrorEvent) => {
        const detail = e.message || "erreur inconnue";
        const where = e.filename ? ` (${e.filename}:${e.lineno})` : "";
        settle(() => reject(new Error(`Le moteur WASM n'a pas pu être chargé (worker: ${detail}${where})`)));
      };
      const timer = setTimeout(
        () => settle(() => reject(new Error("Délai d'initialisation du moteur dépassé"))),
        BOOT_TIMEOUT_MS,
      );
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      worker.postMessage("uci");
    });
  }

  get ready(): Promise<void> {
    return this.readyPromise;
  }

  private onMessage = (e: MessageEvent) => {
    const data = e.data;
    if (typeof data !== "string") return;
    const line = data.trim();
    const job = this.active;
    if (!job) return;
    const info = parseInfo(line);
    if (info) {
      if (info.pv.length) this.feedInfo(job, info);
      return;
    }
    const best = parseBestMove(line);
    if (best) this.finish(job, best);
  };

  private feedInfo(job: Job, info: EngineInfo): void {
    const idx = job.infos.findIndex((i) => i.multiPv === info.multiPv);
    if (idx >= 0) job.infos[idx] = info;
    else job.infos.push(info);
    job.onInfo?.(job.infos.slice().sort((a, b) => a.multiPv - b.multiPv), info.pv);
  }

  private finish(job: Job, best: BestMoveResult): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.active = null;
    job.resolve({
      best: best.best,
      ponder: best.ponder,
      infos: job.infos.slice().sort((a, b) => a.multiPv - b.multiPv),
    });
    this.pump();
  }

  /** Exécute les jobs un par un : `position` puis `go` sont atomiques. */
  private pump(): void {
    const worker = this.worker;
    if (!worker || this.active || this.queue.length === 0) return;
    const job = this.queue.shift() as Job;
    this.active = job;
    worker.postMessage(`setoption name MultiPV value ${job.multiPv}`);
    const pos = job.moves.length
      ? `position fen ${job.fen} moves ${job.moves.join(" ")}`
      : `position fen ${job.fen}`;
    worker.postMessage(pos);
    this.timer = setTimeout(() => {
      if (this.active !== job) return;
      this.worker?.postMessage("stop");
      this.active = null;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      job.reject(new Error("search timeout"));
      this.pump();
    }, SEARCH_TIMEOUT_MS);
    const parts = [
      "go",
      job.go.searchMoves?.length ? `searchmoves ${job.go.searchMoves.join(" ")}` : null,
      job.go.depth ? `depth ${job.go.depth}` : null,
      job.go.movetime ? `movetime ${job.go.movetime}` : null,
      job.go.nodes ? `nodes ${job.go.nodes}` : null,
    ].filter(Boolean);
    worker.postMessage(parts.join(" "));
  }

  /** Lance une recherche UCI, sérialisée avec les autres. */
  private run(
    fen: string,
    go: GoOptions,
    multiPv: number,
    onInfo?: (infos: EngineInfo[], pv: string[]) => void,
    moves: string[] = [],
  ): Promise<{ best: string | null; ponder?: string; infos: EngineInfo[] }> {
    return new Promise((resolve, reject) => {
      this.queue.push({ fen, moves, go, multiPv, onInfo, resolve, reject, infos: [] });
      if (this.readyPromise) {
        this.readyPromise.then(() => this.pump()).catch(() => {});
      } else {
        this.pump();
      }
    });
  }

  /** Recherche rapide bornée : cp renvoyé en perspective du trait (raw UCI). */
  async quickEval(
    fen: string,
    opts: GoOptions = { movetime: 350 },
  ): Promise<{ cp: number | null; mate: number | null; pv: string[]; best: string | null } | null> {
    try {
      const r = await this.run(fen, opts, 1);
      const info = r.infos[r.infos.length - 1];
      if (!info) return { cp: null, mate: null, pv: [], best: r.best };
      return { cp: uciScore(info), mate: info.scoreMate, pv: info.pv, best: r.best };
    } catch {
      return null;
    }
  }

  /** Évaluation + mate brut + bestmove pour une position (analyse import). */
  async evalFen(
    fen: string,
    opts: GoOptions = { movetime: 400, depth: 12 },
  ): Promise<{ cp: number; mate: number | null; best: string | null; pv: string[] } | null> {
    try {
      const r = await this.run(fen, opts, 1);
      const l = r.infos[r.infos.length - 1];
      return { cp: l ? (uciScore(l) ?? 0) : 0, mate: l?.scoreMate ?? null, best: r.best, pv: l?.pv ?? [] };
    } catch {
      return null;
    }
  }

  /** Meilleurs `multipv` coups de la position (une seule recherche, perspective du trait). */
  async analyseMultiPv(
    fen: string,
    opts: GoOptions = { depth: 12, movetime: 600 },
    multipv = 5,
  ): Promise<{ best: string | null; lines: EngineInfo[] } | null> {
    try {
      const r = await this.run(fen, opts, Math.max(1, multipv));
      return { best: r.best, lines: r.infos.filter((i) => i.pv.length > 0) };
    } catch {
      return null;
    }
  }

  /** Vérifie que `uciMove` est le meilleur coup à fen donnée. */
  async checkSolution(
    fen: string,
    uciMove: string,
    opts: GoOptions = { movetime: 700, depth: 16 },
  ): Promise<{ isBest: boolean; best: string | null }> {
    try {
      const r = await this.run(fen, opts, 1);
      return { isBest: r.best === uciMove, best: r.best };
    } catch {
      return { isBest: false, best: null };
    }
  }

  stop(): void {
    this.worker?.postMessage("stop");
  }

  cancelAll(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.worker?.postMessage("stop");
    if (this.active) {
      this.active.reject(new Error("aborted"));
      this.active = null;
    }
    for (const q of this.queue) q.reject(new Error("aborted"));
    this.queue = [];
  }

  async dispose(): Promise<void> {
    this.cancelAll();
    const worker = this.worker;
    if (!worker) return;
    this.worker = null;
    try {
      worker.postMessage("quit");
    } catch {
      /* noop */
    }
    setTimeout(() => {
      try {
        worker.terminate();
      } catch {
        /* noop */
      }
    }, 50);
  }
}

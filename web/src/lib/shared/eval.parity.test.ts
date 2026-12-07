import { describe, expect, it } from "vitest";
import vectors from "./eval-vectors.json";
import { accuracy, acplFromLosses, classify, winProb } from "./eval";

type EvalPoint = { cp: number | null; mate: number | null };

const point = (raw: { cp: number | null; mate: number | null }): EvalPoint => ({
  cp: raw.cp,
  mate: raw.mate,
});

describe("parité du modèle d'évaluation avec le backend", () => {
  it("winProb reproduit les vecteurs partagés", () => {
    for (const c of vectors.win_prob) {
      const got = Math.round(winProb(point(c.eval), c.stm, c.side) * 1e6) / 1e6;
      expect(got, JSON.stringify(c)).toBeCloseTo(c.expected, 6);
    }
  });

  it("classify reproduit les seuils partagés", () => {
    for (const c of vectors.classify) {
      const got = classify(
        point(c.before),
        point(c.after),
        c.side,
        c.wp_before,
        c.wp_after,
      );
      expect(got.classification, JSON.stringify(c)).toBe(
        c.expected.classification,
      );
      expect(got.loss).toBeCloseTo(c.expected.loss, 6);
    }
  });

  it("accuracy et acplFromLosses reproduisent les vecteurs", () => {
    for (const c of vectors.accuracy) {
      expect(accuracy(c.scores)).toBe(c.expected);
    }
    for (const c of vectors.acpl) {
      expect(acplFromLosses(c.losses)).toBe(c.expected);
    }
  });
});

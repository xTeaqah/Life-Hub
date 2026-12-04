import type { Weights } from "./types";

/** Long-run guesses in real terms (after inflation). They are assumptions, not forecasts. */
export const ASSUMPTIONS = {
  equity: { mean: 0.045, vol: 0.16 },
  bonds: { mean: 0.01, vol: 0.06 },
  cash: { mean: 0.0, vol: 0.01 },
  corrEquityBonds: 0.2,
  corrBondsCash: 0.1,
};

export interface PortfolioStats {
  mean: number;
  vol: number;
}

/** Shares, bonds and cash weights as fractions that sum to 1. */
export function normalizeWeights(weights: Weights): { equity: number; bonds: number; cash: number } {
  const equity = weights.equity + weights.other;
  const total = equity + weights.bonds + weights.cash;
  if (total <= 0) return { equity: 0, bonds: 0, cash: 1 };
  return { equity: equity / total, bonds: weights.bonds / total, cash: weights.cash / total };
}

export function portfolioStats(weights: { equity: number; bonds: number; cash: number }): PortfolioStats {
  const { equity: e, bonds: b, cash: c } = weights;
  const a = ASSUMPTIONS;
  const mean = e * a.equity.mean + b * a.bonds.mean + c * a.cash.mean;
  const variance =
    (e * a.equity.vol) ** 2 +
    (b * a.bonds.vol) ** 2 +
    (c * a.cash.vol) ** 2 +
    2 * e * b * a.equity.vol * a.bonds.vol * a.corrEquityBonds +
    2 * b * c * a.bonds.vol * a.cash.vol * a.corrBondsCash;
  return { mean, vol: Math.sqrt(Math.max(0, variance)) };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

export interface SimulationInput {
  startValue: number;
  monthlyContribution: number;
  years: number;
  weights: { equity: number; bonds: number; cash: number };
  runs?: number;
  seed?: number;
  target?: number;
}

export interface SimulationResult {
  years: number[];
  p10: number[];
  p25: number[];
  p50: number[];
  p75: number[];
  p90: number[];
  contributed: number[];
  /** Share of runs that ended at or above the target, 0 to 1. */
  chanceOfTarget: number | null;
  stats: PortfolioStats;
}

/** Many random futures for the same plan: the spread shows how uncertain investing really is. */
export function simulate(input: SimulationInput): SimulationResult {
  const { startValue, monthlyContribution, years, weights } = input;
  const runs = input.runs ?? 1500;
  const stats = portfolioStats(weights);
  const random = mulberry32(input.seed ?? 20260101);

  const sigma = Math.sqrt(Math.log(1 + stats.vol ** 2 / (1 + stats.mean) ** 2));
  const mu = Math.log(1 + stats.mean) - sigma ** 2 / 2;
  const yearly = monthlyContribution * 12;

  const values = new Array<number>(runs).fill(startValue);
  const result: SimulationResult = {
    years: [0],
    p10: [startValue],
    p25: [startValue],
    p50: [startValue],
    p75: [startValue],
    p90: [startValue],
    contributed: [startValue],
    chanceOfTarget: null,
    stats,
  };

  for (let year = 1; year <= years; year += 1) {
    for (let run = 0; run < runs; run += 1) {
      const growth = Math.exp(mu + sigma * normal(random)) - 1;
      values[run] = values[run] * (1 + growth) + yearly * (1 + growth / 2);
    }
    const sorted = [...values].sort((a, b) => a - b);
    result.years.push(year);
    result.p10.push(percentile(sorted, 0.1));
    result.p25.push(percentile(sorted, 0.25));
    result.p50.push(percentile(sorted, 0.5));
    result.p75.push(percentile(sorted, 0.75));
    result.p90.push(percentile(sorted, 0.9));
    result.contributed.push(startValue + yearly * year);
  }

  if (input.target !== undefined && input.target > 0) {
    result.chanceOfTarget = values.filter((value) => value >= (input.target ?? 0)).length / runs;
  }
  return result;
}

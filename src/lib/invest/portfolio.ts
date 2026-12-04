import type { Holding, PricedHolding, Quote, Target, Weights } from "./types";

export function quoteKey(symbol: string, exchange: string): string {
  return `${symbol.trim().toUpperCase()}|${exchange.trim().toUpperCase()}`;
}

export function priceHoldings(holdings: Holding[], quotes: Quote[]): PricedHolding[] {
  const byKey = new Map(quotes.map((quote) => [quoteKey(quote.symbol, quote.exchange), quote]));

  const priced = holdings.map((holding): PricedHolding => {
    const quote = holding.symbol ? byKey.get(quoteKey(holding.symbol, holding.exchange)) : undefined;
    const price = quote?.price ?? holding.manualPrice ?? holding.avgCost;
    const priceSource = quote ? "live" : holding.manualPrice !== null ? "manual" : "cost";
    const value = holding.units * price;
    const cost = holding.units * holding.avgCost;
    return {
      ...holding,
      price,
      priceSource,
      changePercent: quote?.changePercent ?? null,
      value,
      cost,
      gain: value - cost,
      gainPercent: cost > 0 ? ((value - cost) / cost) * 100 : null,
      weight: 0,
    };
  });

  const total = priced.reduce((sum, holding) => sum + holding.value, 0);
  return priced.map((holding) => ({ ...holding, weight: total > 0 ? (holding.value / total) * 100 : 0 }));
}

export interface PortfolioSummary {
  value: number;
  cost: number;
  gain: number;
  gainPercent: number | null;
}

export function summarize(priced: PricedHolding[]): PortfolioSummary {
  const value = priced.reduce((sum, holding) => sum + holding.value, 0);
  const cost = priced.reduce((sum, holding) => sum + holding.cost, 0);
  return { value, cost, gain: value - cost, gainPercent: cost > 0 ? ((value - cost) / cost) * 100 : null };
}

export interface Slice {
  key: string;
  value: number;
  weight: number;
}

export function allocationBy(priced: PricedHolding[], keyOf: (holding: PricedHolding) => string): Slice[] {
  const total = priced.reduce((sum, holding) => sum + holding.value, 0);
  const totals = new Map<string, number>();
  for (const holding of priced) {
    const key = keyOf(holding);
    totals.set(key, (totals.get(key) ?? 0) + holding.value);
  }
  return [...totals.entries()]
    .map(([key, value]) => ({ key, value, weight: total > 0 ? (value / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
}

/** Percent of the portfolio in each class. Property and anything else are grouped as "other". */
export function classWeights(priced: PricedHolding[]): Weights {
  const weights: Weights = { equity: 0, bonds: 0, cash: 0, other: 0 };
  for (const holding of priced) {
    const bucket = holding.assetClass === "property" ? "other" : holding.assetClass;
    weights[bucket] += holding.weight;
  }
  return weights;
}

/** Percentage points above (+) or below (-) the target. */
export function driftFrom(weights: Weights, target: Target): Target & { other: number; max: number } {
  const equity = weights.equity - target.equity;
  const bonds = weights.bonds - target.bonds;
  const cash = weights.cash - target.cash;
  return { equity, bonds, cash, other: weights.other, max: Math.max(Math.abs(equity), Math.abs(bonds), Math.abs(cash)) };
}

export interface RebalancePlan {
  equity: number;
  bonds: number;
  cash: number;
  afterDriftMax: number;
  fixesDrift: boolean;
}

const pennies = (value: number) => Math.round(value * 100) / 100;

/**
 * Splits a new contribution so the portfolio moves back toward the target without selling anything.
 * Anything not classed as shares, bonds or cash counts as shares for this.
 */
export function rebalanceWithContribution(
  priced: PricedHolding[],
  target: Target,
  contribution: number,
): RebalancePlan {
  const weights = classWeights(priced);
  const total = priced.reduce((sum, holding) => sum + holding.value, 0);
  const current = {
    equity: ((weights.equity + weights.other) / 100) * total,
    bonds: (weights.bonds / 100) * total,
    cash: (weights.cash / 100) * total,
  };
  const newTotal = total + contribution;
  const classes = ["equity", "bonds", "cash"] as const;

  const need = Object.fromEntries(
    classes.map((c) => [c, Math.max(0, (newTotal * target[c]) / 100 - current[c])]),
  ) as Record<(typeof classes)[number], number>;
  const sumNeed = classes.reduce((sum, c) => sum + need[c], 0);

  const give = { equity: 0, bonds: 0, cash: 0 };
  if (contribution > 0) {
    for (const c of classes) {
      if (sumNeed === 0) give[c] = (contribution * target[c]) / 100;
      else if (sumNeed <= contribution) give[c] = need[c] + ((contribution - sumNeed) * target[c]) / 100;
      else give[c] = (need[c] * contribution) / sumNeed;
    }
  }

  const after = Object.fromEntries(
    classes.map((c) => [c, newTotal > 0 ? ((current[c] + give[c]) / newTotal) * 100 : 0]),
  ) as Record<(typeof classes)[number], number>;
  const afterDriftMax = Math.max(...classes.map((c) => Math.abs(after[c] - target[c])));

  return {
    equity: pennies(give.equity),
    bonds: pennies(give.bonds),
    cash: pennies(give.cash),
    afterDriftMax,
    fixesDrift: afterDriftMax < 5,
  };
}

export interface Warning {
  level: "info" | "warn" | "high";
  title: string;
  detail: string;
}

export function concentrationWarnings(priced: PricedHolding[]): Warning[] {
  const warnings: Warning[] = [];
  if (priced.length === 0) return warnings;

  for (const holding of priced) {
    if (holding.kind === "stock") {
      if (holding.weight > 20) {
        warnings.push({
          level: "high",
          title: `${holding.name} is ${Math.round(holding.weight)}% of your portfolio`,
          detail: "A single company can fall by half or more. Most people keep any one share under 5 to 10%.",
        });
      } else if (holding.weight > 10) {
        warnings.push({
          level: "warn",
          title: `${holding.name} is ${Math.round(holding.weight)}% of your portfolio`,
          detail: "That is a big bet on one company. Consider letting a broad fund take the lead instead.",
        });
      }
    }
  }

  const stocksShare = priced.filter((h) => h.kind === "stock").reduce((sum, h) => sum + h.weight, 0);
  if (stocksShare > 30) {
    warnings.push({
      level: "warn",
      title: `${Math.round(stocksShare)}% is in individual shares`,
      detail: "Individual shares are far riskier than a spread fund. A common rule is to keep them to a small slice for fun.",
    });
  }

  const byRegion = new Map<string, number>();
  for (const h of priced) {
    if (h.region === "global" || h.region === "none") continue;
    byRegion.set(h.region, (byRegion.get(h.region) ?? 0) + h.weight);
  }
  const regions = [...byRegion.entries()]
    .map(([key, weight]) => ({ key, weight }))
    .sort((a, b) => b.weight - a.weight);
  const top = regions[0];
  if (top && top.weight > 60) {
    warnings.push({
      level: "warn",
      title: `Over ${Math.round(top.weight)}% depends on one region (${top.key.toUpperCase()})`,
      detail: "If that one market has a lost decade, most of your money goes with it. A global fund spreads this risk.",
    });
  }

  const biggest = [...priced].sort((a, b) => b.weight - a.weight)[0];
  if (priced.length === 1 && biggest.kind === "stock") {
    warnings.push({
      level: "high",
      title: "Everything is in one company",
      detail: "Spread across a global fund before adding more to this.",
    });
  }

  const order = { high: 0, warn: 1, info: 2 } as const;
  return warnings.sort((a, b) => order[a.level] - order[b.level]);
}

import type {
  ForexPair,
  ForexPosition,
  ForexQuote,
  ForexSide,
  ForexStrategy,
} from "./types";

const toCents = (value: number) => Math.round(value * 100);

/** Unrealized / realized P&L for a notional GBP stake at entry vs mark. */
export function positionPnl(
  side: ForexSide,
  notional: number,
  entryPrice: number,
  markPrice: number,
): number {
  if (entryPrice <= 0 || markPrice <= 0 || notional <= 0) return 0;
  const move = (markPrice - entryPrice) / entryPrice;
  const signed = side === "long" ? move : -move;
  return toCents(notional * signed) / 100;
}

export function markPosition(
  position: Omit<ForexPosition, "markPrice" | "unrealizedPnl"> &
    Partial<Pick<ForexPosition, "markPrice" | "unrealizedPnl">>,
  quote: ForexQuote | undefined,
): ForexPosition {
  if (position.status !== "open" || !quote) {
    return { ...position, markPrice: position.closePrice, unrealizedPnl: position.realizedPnl };
  }
  const unrealizedPnl = positionPnl(position.side, position.notional, position.entryPrice, quote.price);
  return { ...position, markPrice: quote.price, unrealizedPnl };
}

export interface Signal {
  pair: ForexPair;
  side: ForexSide;
  reason: string;
  stopPct: number;
  takePct: number;
}

/** Map strategy + quote move into an optional trade signal. */
export function signalForQuote(strategy: ForexStrategy, quote: ForexQuote): Signal | null {
  const change = quote.changePercent;
  if (change === null || !Number.isFinite(change)) return null;
  const abs = Math.abs(change);

  if (strategy === "momentum") {
    if (abs < 0.12) return null;
    return {
      pair: quote.pair,
      side: change > 0 ? "long" : "short",
      reason: `Momentum ${change > 0 ? "bid" : "offer"} after ${change.toFixed(2)}% move`,
      stopPct: 0.35,
      takePct: 0.55,
    };
  }

  if (strategy === "mean_reversion") {
    if (abs < 0.18) return null;
    return {
      pair: quote.pair,
      side: change > 0 ? "short" : "long",
      reason: `Mean-reversion fade after ${change.toFixed(2)}% spike`,
      stopPct: 0.4,
      takePct: 0.45,
    };
  }

  // balanced
  if (abs < 0.15) return null;
  if (abs >= 0.35) {
    return {
      pair: quote.pair,
      side: change > 0 ? "short" : "long",
      reason: `Balanced fade on ${change.toFixed(2)}% stretch`,
      stopPct: 0.3,
      takePct: 0.4,
    };
  }
  return {
    pair: quote.pair,
    side: change > 0 ? "long" : "short",
    reason: `Balanced follow-through on ${change.toFixed(2)}%`,
    stopPct: 0.3,
    takePct: 0.5,
  };
}

export function stopTakePrices(
  side: ForexSide,
  entry: number,
  stopPct: number,
  takePct: number,
): { stopLoss: number; takeProfit: number } {
  const stopMove = entry * (stopPct / 100);
  const takeMove = entry * (takePct / 100);
  if (side === "long") {
    return { stopLoss: entry - stopMove, takeProfit: entry + takeMove };
  }
  return { stopLoss: entry + stopMove, takeProfit: entry - takeMove };
}

export function shouldCloseAtMark(
  side: ForexSide,
  mark: number,
  stopLoss: number | null,
  takeProfit: number | null,
): "stop" | "take" | null {
  if (side === "long") {
    if (stopLoss !== null && mark <= stopLoss) return "stop";
    if (takeProfit !== null && mark >= takeProfit) return "take";
    return null;
  }
  if (stopLoss !== null && mark >= stopLoss) return "stop";
  if (takeProfit !== null && mark <= takeProfit) return "take";
  return null;
}

/** Rank all current signals (including pairs already open) by |change|. */
export function listSignals(
  strategy: ForexStrategy,
  quotes: ForexQuote[],
): { quote: ForexQuote; signal: Signal }[] {
  return [...quotes]
    .map((quote) => ({ quote, signal: signalForQuote(strategy, quote) }))
    .filter((row): row is { quote: ForexQuote; signal: Signal } => row.signal !== null)
    .sort(
      (a, b) => Math.abs(b.quote.changePercent ?? 0) - Math.abs(a.quote.changePercent ?? 0),
    );
}

/** Pick signals for pairs we are not already in, strongest |change| first. */
export function pickSignals(
  strategy: ForexStrategy,
  quotes: ForexQuote[],
  openPairs: Set<string>,
  slots: number,
): Signal[] {
  if (slots <= 0) return [];
  return listSignals(strategy, quotes)
    .filter((row) => !openPairs.has(row.signal.pair))
    .slice(0, slots)
    .map((row) => row.signal);
}

export function sizeNotional(equity: number, riskPercent: number, openCount: number): number {
  if (equity <= 0) return 0;
  const dampen = Math.max(0.4, 1 - openCount * 0.12);
  return toCents(equity * (riskPercent / 100) * dampen) / 100;
}

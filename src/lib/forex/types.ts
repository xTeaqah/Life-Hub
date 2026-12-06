export const FOREX_PAIRS = [
  "EUR/USD",
  "GBP/USD",
  "USD/JPY",
  "EUR/GBP",
  "AUD/USD",
  "USD/CHF",
] as const;

export type ForexPair = (typeof FOREX_PAIRS)[number];

export const FOREX_STRATEGIES = [
  {
    id: "momentum",
    label: "Momentum",
    blurb: "Buys strength and shorts weakness when a pair is already moving hard.",
  },
  {
    id: "mean_reversion",
    label: "Mean reversion",
    blurb: "Fades sharp spikes, looking for a snap-back toward the recent range.",
  },
  {
    id: "balanced",
    label: "Balanced",
    blurb: "Mixes both ideas with tighter size — the default paper bot.",
  },
] as const;

export type ForexStrategy = (typeof FOREX_STRATEGIES)[number]["id"];
export type ForexSide = "long" | "short";

export interface ForexQuote {
  pair: ForexPair;
  price: number;
  changePercent: number | null;
  source: string;
  fetchedAt: string;
}

export interface ForexPosition {
  id: string;
  pair: ForexPair;
  side: ForexSide;
  notional: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  openedAt: string;
  status: "open" | "closed";
  closePrice: number | null;
  closedAt: string | null;
  realizedPnl: number | null;
  closeReason: string;
  markPrice: number | null;
  unrealizedPnl: number | null;
}

export interface ForexTrade {
  id: string;
  positionId: string | null;
  pair: string;
  side: ForexSide;
  action: "open" | "close" | "fund" | "withdraw";
  price: number | null;
  notional: number;
  pnl: number | null;
  reason: string;
  createdAt: string;
}

export interface ForexBotSettings {
  enabled: boolean;
  strategy: ForexStrategy;
  riskPercent: number;
  maxPositions: number;
  lastTickAt: string | null;
}

export interface ForexAccount {
  cash: number;
  equity: number;
  openPnl: number;
  totalFunded: number;
  totalWithdrawn: number;
  realizedPnl: number;
}

export interface ForexEquityPoint {
  at: string;
  equity: number;
  cash: number;
  openPnl: number;
}

export interface ForexTickResult {
  closed: number;
  opened: number;
  skipped: string | null;
}

/** Strategy suggestion the user can take manually (paper desk). */
export interface ForexAdvice {
  pair: ForexPair;
  side: ForexSide;
  reason: string;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  suggestedNotional: number;
  changePercent: number | null;
  alreadyOpen: boolean;
  canAfford: boolean;
}

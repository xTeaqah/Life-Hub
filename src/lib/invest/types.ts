export const ACCOUNTS = ["isa", "lisa", "sipp", "gia"] as const;
export type AccountType = (typeof ACCOUNTS)[number];

export const ACCOUNT_LABEL: Record<AccountType, string> = {
  isa: "Stocks & Shares ISA",
  lisa: "Lifetime ISA",
  sipp: "Pension (SIPP)",
  gia: "General account",
};

export const ASSET_CLASSES = ["equity", "bonds", "cash", "property", "other"] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  equity: "Shares",
  bonds: "Bonds",
  cash: "Cash",
  property: "Property",
  other: "Other",
};

export const REGIONS = ["global", "uk", "us", "europe", "asia", "emerging", "none"] as const;
export type Region = (typeof REGIONS)[number];

export const REGION_LABEL: Record<Region, string> = {
  global: "Global",
  uk: "UK",
  us: "US",
  europe: "Europe",
  asia: "Asia-Pacific",
  emerging: "Emerging markets",
  none: "Not applicable",
};

export type HoldingKind = "fund" | "stock";

export interface Holding {
  id: string;
  name: string;
  symbol: string;
  exchange: string;
  kind: HoldingKind;
  assetClass: AssetClass;
  region: Region;
  account: AccountType;
  units: number;
  /** Average price paid per unit, in pounds. */
  avgCost: number;
  /** Price you typed in, in pounds, used when there is no live price. */
  manualPrice: number | null;
}

export interface Quote {
  symbol: string;
  exchange: string;
  /** Price per unit in pounds. */
  price: number;
  changePercent: number | null;
  fetchedAt: string;
}

export type PriceSource = "live" | "manual" | "cost";

export interface PricedHolding extends Holding {
  price: number;
  priceSource: PriceSource;
  changePercent: number | null;
  value: number;
  cost: number;
  gain: number;
  gainPercent: number | null;
  weight: number;
}

export interface Weights {
  equity: number;
  bonds: number;
  cash: number;
  other: number;
}

export interface Target {
  equity: number;
  bonds: number;
  cash: number;
}

export type RiskDrop = "sell_all" | "sell_some" | "hold" | "buy_more";

export interface RiskAnswers {
  horizonYears: number;
  drop: RiskDrop;
  experience: "none" | "some" | "lots";
  income: "unstable" | "stable";
}

export type RiskProfileName = "cautious" | "balanced" | "growth";

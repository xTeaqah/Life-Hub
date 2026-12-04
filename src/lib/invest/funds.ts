import type { AssetClass, Region, Target } from "./types";

export interface FundIdea {
  id: string;
  name: string;
  /** Ticker on the London Stock Exchange, empty for funds that are not traded like shares. */
  symbol: string;
  exchange: string;
  kind: "fund";
  assetClass: AssetClass;
  region: Region;
  /** Ongoing charge as a fraction a year. Approximate: always check the provider's factsheet. */
  fee: number;
  /** Share of the fund that is in shares, for multi-asset funds. */
  equityShare?: number;
  note: string;
}

export const FUND_IDEAS: FundIdea[] = [
  {
    id: "global-all-cap",
    name: "Vanguard FTSE Global All Cap Index Fund",
    symbol: "",
    exchange: "",
    kind: "fund",
    assetClass: "equity",
    region: "global",
    fee: 0.0023,
    note: "Thousands of companies across the world in one fund.",
  },
  {
    id: "vwrl",
    name: "Vanguard FTSE All-World UCITS ETF",
    symbol: "VWRL",
    exchange: "LSE",
    kind: "fund",
    assetClass: "equity",
    region: "global",
    fee: 0.0022,
    note: "Large and mid-size companies worldwide, traded like a share.",
  },
  {
    id: "swda",
    name: "iShares Core MSCI World UCITS ETF",
    symbol: "SWDA",
    exchange: "LSE",
    kind: "fund",
    assetClass: "equity",
    region: "global",
    fee: 0.002,
    note: "Developed-market companies worldwide, no emerging markets.",
  },
  {
    id: "vusa",
    name: "Vanguard S&P 500 UCITS ETF",
    symbol: "VUSA",
    exchange: "LSE",
    kind: "fund",
    assetClass: "equity",
    region: "us",
    fee: 0.0007,
    note: "The 500 biggest US companies. Very cheap, but all in one country.",
  },
  {
    id: "vuke",
    name: "Vanguard FTSE 100 UCITS ETF",
    symbol: "VUKE",
    exchange: "LSE",
    kind: "fund",
    assetClass: "equity",
    region: "uk",
    fee: 0.0009,
    note: "The UK's 100 biggest companies. A small slice of the world.",
  },
  {
    id: "eimi",
    name: "iShares Core MSCI EM IMI UCITS ETF",
    symbol: "EIMI",
    exchange: "LSE",
    kind: "fund",
    assetClass: "equity",
    region: "emerging",
    fee: 0.0018,
    note: "Emerging markets such as China, India and Brazil. Higher risk.",
  },
  {
    id: "iglt",
    name: "iShares Core UK Gilts UCITS ETF",
    symbol: "IGLT",
    exchange: "LSE",
    kind: "fund",
    assetClass: "bonds",
    region: "uk",
    fee: 0.0007,
    note: "UK government bonds. Steadier than shares, but not risk-free.",
  },
  {
    id: "agbp",
    name: "iShares Core Global Aggregate Bond UCITS ETF (GBP hedged)",
    symbol: "AGBP",
    exchange: "LSE",
    kind: "fund",
    assetClass: "bonds",
    region: "global",
    fee: 0.001,
    note: "Government and company bonds worldwide, currency risk removed.",
  },
  ...[20, 40, 60, 80, 100].map(
    (equityShare): FundIdea => ({
      id: `lifestrategy-${equityShare}`,
      name: `Vanguard LifeStrategy ${equityShare}% Equity Fund`,
      symbol: "",
      exchange: "",
      kind: "fund",
      assetClass: "other",
      region: "global",
      fee: 0.0022,
      equityShare,
      note: `One fund holding about ${equityShare}% shares and ${100 - equityShare}% bonds, rebalanced for you.`,
    }),
  ),
  {
    id: "cash",
    name: "Easy-access savings or a money market fund",
    symbol: "",
    exchange: "",
    kind: "fund",
    assetClass: "cash",
    region: "none",
    fee: 0,
    note: "For money you may need soon. Compare rates before you pick.",
  },
];

export function fundById(id: string): FundIdea | undefined {
  return FUND_IDEAS.find((fund) => fund.id === id);
}

export interface ModelLine {
  fund: FundIdea;
  weight: number;
  reason: string;
}

export interface ModelPortfolio {
  lines: ModelLine[];
  blendedFee: number;
  singleFund: FundIdea | null;
}

/** A simple, cheap, broadly spread portfolio that matches the target split. */
export function modelPortfolio(target: Target): ModelPortfolio {
  const lines: ModelLine[] = [];
  const add = (id: string, weight: number, reason: string) => {
    const fund = fundById(id);
    if (fund && weight > 0) lines.push({ fund, weight, reason });
  };

  add("global-all-cap", target.equity, "Own the whole world in one cheap fund instead of picking winners.");
  add("agbp", Math.round(target.bonds / 2), "Global bonds soften the falls in shares.");
  add("iglt", target.bonds - Math.round(target.bonds / 2), "UK gilts match the pound you will spend in.");
  add("cash", target.cash, "Kept safe and instantly available.");

  const blendedFee = lines.reduce((sum, line) => sum + (line.fund.fee * line.weight) / 100, 0);
  const lifeStrategy = FUND_IDEAS.filter((fund) => fund.equityShare !== undefined).sort(
    (a, b) =>
      Math.abs((a.equityShare ?? 0) - target.equity) - Math.abs((b.equityShare ?? 0) - target.equity),
  )[0];

  return { lines, blendedFee, singleFund: target.cash > 10 ? null : (lifeStrategy ?? null) };
}

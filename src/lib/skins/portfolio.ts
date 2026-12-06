import { classifySkin } from "./classify";
import type {
  PricedSkin,
  SkinAnalytics,
  SkinHolding,
  SkinQuote,
  SkinSlice,
  SkinStressRow,
  SkinSummary,
  SkinWarning,
} from "./types";

const toCents = (value: number) => Math.round(value * 100);

/** Steam Market seller fee: 5% Steam + 10% game ≈ 15%. */
export const STEAM_MARKET_FEE = 0.15;

export function steamNetProceeds(value: number): number {
  return toCents(value * (1 - STEAM_MARKET_FEE)) / 100;
}

export function priceSkins(holdings: SkinHolding[], quotes: SkinQuote[]): PricedSkin[] {
  const byName = new Map(quotes.map((quote) => [quote.marketHashName, quote]));
  const priced = holdings.map((holding) => {
    const quote = byName.get(holding.marketHashName);
    const live = quote?.lowestPrice ?? quote?.medianPrice ?? null;
    let price = holding.avgCost;
    let priceSource: PricedSkin["priceSource"] = "cost";
    if (live !== null && live > 0) {
      price = live;
      priceSource = "live";
    } else if (holding.manualPrice !== null && holding.manualPrice > 0) {
      price = holding.manualPrice;
      priceSource = "manual";
    }
    const value = (toCents(price) * holding.quantity) / 100;
    const cost = (toCents(holding.avgCost) * holding.quantity) / 100;
    const gain = value - cost;
    const classified = classifySkin(holding.marketHashName);
    return {
      ...holding,
      ...classified,
      price,
      priceSource,
      value,
      cost,
      gain,
      gainPercent: cost > 0 ? (gain / cost) * 100 : null,
      weight: 0,
      volume: quote?.volume ?? null,
      medianPrice: quote?.medianPrice ?? null,
    };
  });

  const total = priced.reduce((sum, skin) => sum + toCents(skin.value), 0);
  return priced.map((skin) => ({
    ...skin,
    weight: total > 0 ? (toCents(skin.value) / total) * 100 : 0,
  }));
}

export function summarizeSkins(priced: PricedSkin[]): SkinSummary {
  const value = priced.reduce((sum, skin) => sum + toCents(skin.value), 0) / 100;
  const cost = priced.reduce((sum, skin) => sum + toCents(skin.cost), 0) / 100;
  const gain = value - cost;
  const steamNet = steamNetProceeds(value);
  return {
    value,
    cost,
    gain,
    gainPercent: cost > 0 ? (gain / cost) * 100 : null,
    items: priced.length,
    quantity: priced.reduce((sum, skin) => sum + skin.quantity, 0),
    steamNet,
    steamFee: toCents(value - steamNet) / 100,
    livePriced: priced.filter((skin) => skin.priceSource === "live").length,
    missingCost: priced.filter((skin) => skin.avgCost <= 0).length,
    untradableValue:
      priced.filter((skin) => !skin.tradable).reduce((sum, skin) => sum + toCents(skin.value), 0) /
      100,
  };
}

export function topHoldings(priced: PricedSkin[], limit = 5): PricedSkin[] {
  return [...priced].sort((a, b) => b.value - a.value).slice(0, limit);
}

export function allocationBy(
  priced: PricedSkin[],
  keyOf: (skin: PricedSkin) => string,
): SkinSlice[] {
  const total = priced.reduce((sum, skin) => sum + toCents(skin.value), 0) / 100;
  const totals = new Map<string, { value: number; items: number }>();
  for (const skin of priced) {
    const key = keyOf(skin) || "Other";
    const current = totals.get(key) ?? { value: 0, items: 0 };
    current.value += skin.value;
    current.items += 1;
    totals.set(key, current);
  }
  return [...totals.entries()]
    .map(([key, row]) => ({
      key,
      value: toCents(row.value) / 100,
      weight: total > 0 ? (row.value / total) * 100 : 0,
      items: row.items,
    }))
    .sort((a, b) => b.value - a.value);
}

export function concentrationWarnings(priced: PricedSkin[]): SkinWarning[] {
  const warnings: SkinWarning[] = [];
  if (priced.length === 0) return warnings;

  const summary = summarizeSkins(priced);
  const top = topHoldings(priced, 1)[0];
  if (top && top.weight >= 40) {
    warnings.push({
      level: "high",
      title: `${top.name} is ${Math.round(top.weight)}% of your skins`,
      detail: "One skin dominates the inventory. A single price swing could move your whole total.",
    });
  } else if (top && top.weight >= 25) {
    warnings.push({
      level: "warn",
      title: `${top.name} is ${Math.round(top.weight)}% of your skins`,
      detail: "That’s a big single-item bet. Worth knowing if you’re okay with that concentration.",
    });
  }

  const top3 = topHoldings(priced, 3);
  const top3Weight = top3.reduce((sum, skin) => sum + skin.weight, 0);
  if (priced.length >= 4 && top3Weight >= 75) {
    warnings.push({
      level: "warn",
      title: `Your top 3 skins are ${Math.round(top3Weight)}% of value`,
      detail: "Most of the inventory value sits in a few names — diversification is thin.",
    });
  }

  const knives = allocationBy(priced, (skin) => skin.category).find((slice) => slice.key === "Knives");
  if (knives && knives.weight >= 60) {
    warnings.push({
      level: "info",
      title: `Knives are ${Math.round(knives.weight)}% of value`,
      detail: "Knife prices can move hard and sell slower than rifle skins on busy weeks.",
    });
  }

  if (summary.missingCost > 0) {
    warnings.push({
      level: "info",
      title: `${summary.missingCost} skin${summary.missingCost === 1 ? "" : "s"} still at £0 cost`,
      detail: "Synced items start with no purchase price. Edit what you paid so gain/loss is meaningful.",
    });
  }

  const thin = priced.filter((skin) => skin.volume !== null && skin.volume < 10 && skin.value >= 20);
  if (thin.length > 0) {
    warnings.push({
      level: "info",
      title: `${thin.length} higher-value skin${thin.length === 1 ? "" : "s"} look thinly traded`,
      detail: "Steam volume under 10 recently — listed prices can be stale or hard to fill quickly.",
    });
  }

  if (summary.untradableValue > 0) {
    warnings.push({
      level: "warn",
      title: `${formatLoose(summary.untradableValue)} sits in untradable items`,
      detail: "Those skins can’t move on the market until the trade hold lifts.",
    });
  }

  return warnings;
}

function formatLoose(value: number): string {
  return `£${value.toFixed(value >= 100 ? 0 : 2)}`;
}

export function rankedMovers(priced: PricedSkin[], direction: "up" | "down", limit = 3): PricedSkin[] {
  const withCost = priced.filter((skin) => skin.avgCost > 0 && skin.gainPercent !== null);
  const sorted = [...withCost].sort((a, b) =>
    direction === "up" ? (b.gainPercent ?? 0) - (a.gainPercent ?? 0) : (a.gainPercent ?? 0) - (b.gainPercent ?? 0),
  );
  return sorted
    .filter((skin) => (direction === "up" ? (skin.gainPercent ?? 0) > 0 : (skin.gainPercent ?? 0) < 0))
    .slice(0, limit);
}

export function stressScenarios(priced: PricedSkin[]): SkinStressRow[] {
  const summary = summarizeSkins(priced);
  return [15, 30, 50].map((dropPercent) => {
    const value = toCents(summary.value * (1 - dropPercent / 100)) / 100;
    const steamNet = steamNetProceeds(value);
    return {
      label: `−${dropPercent}% market`,
      dropPercent,
      value,
      steamNet,
      vsCost: value - summary.cost,
    };
  });
}

export function buildSkinAnalytics(priced: PricedSkin[]): SkinAnalytics {
  const top3 = topHoldings(priced, 3);
  return {
    byCategory: allocationBy(priced, (skin) => skin.category),
    byExterior: allocationBy(priced, (skin) => skin.exterior || "No wear"),
    byWeapon: allocationBy(priced, (skin) => skin.weapon).slice(0, 8),
    warnings: concentrationWarnings(priced),
    winners: rankedMovers(priced, "up"),
    losers: rankedMovers(priced, "down"),
    stress: stressScenarios(priced),
    concentration: top3.reduce((sum, skin) => sum + skin.weight, 0),
  };
}

import type { PricedSkin, SkinHolding, SkinQuote, SkinSummary } from "./types";

const toCents = (value: number) => Math.round(value * 100);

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
    return {
      ...holding,
      price,
      priceSource,
      value,
      cost,
      gain,
      gainPercent: cost > 0 ? (gain / cost) * 100 : null,
      weight: 0,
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
  return {
    value,
    cost,
    gain,
    gainPercent: cost > 0 ? (gain / cost) * 100 : null,
    items: priced.length,
    quantity: priced.reduce((sum, skin) => sum + skin.quantity, 0),
  };
}

export function topHoldings(priced: PricedSkin[], limit = 5): PricedSkin[] {
  return [...priced].sort((a, b) => b.value - a.value).slice(0, limit);
}

import { FOREX_PAIRS, type ForexPair, type ForexQuote } from "./types";

export function quotesEnabled(): boolean {
  return Boolean(process.env.TWELVE_DATA_API_KEY?.trim());
}

type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Deterministic demo quotes so the paper bot works without an API key. */
export function demoQuote(pair: ForexPair, previous?: ForexQuote | null): ForexQuote {
  const bases: Record<ForexPair, number> = {
    "EUR/USD": 1.085,
    "GBP/USD": 1.27,
    "USD/JPY": 149.5,
    "EUR/GBP": 0.855,
    "AUD/USD": 0.66,
    "USD/CHF": 0.88,
  };
  const seed = [...pair].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const minute = Math.floor(Date.now() / 60_000);
  const wave = Math.sin((minute + seed) / 7) * 0.0018 + Math.cos((minute + seed) / 13) * 0.0009;
  const prev = previous?.price ?? bases[pair];
  const price = Math.max(0.0001, prev * (1 + wave * 0.15) * (1 + ((minute + seed) % 5) * 0.00005 - 0.0001));
  const changePercent = previous ? ((price - previous.price) / previous.price) * 100 : wave * 100;
  return {
    pair,
    price: Number(price.toFixed(pair.includes("JPY") ? 3 : 5)),
    changePercent: Number(changePercent.toFixed(3)),
    source: "demo",
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchForexQuote(
  pair: ForexPair,
  fetcher: Fetcher = (url) => fetch(url, { cache: "no-store" }),
): Promise<ForexQuote | null> {
  const key = process.env.TWELVE_DATA_API_KEY?.trim();
  if (!key) return null;
  const params = new URLSearchParams({ symbol: pair, apikey: key });
  try {
    const response = await fetcher(`https://api.twelvedata.com/quote?${params.toString()}`);
    if (!response.ok) return null;
    const data = (await response.json()) as Record<string, unknown>;
    if (data.status === "error") return null;
    const price = numberOrNull(data.close ?? data.price);
    if (price === null || price <= 0) return null;
    return {
      pair,
      price,
      changePercent: numberOrNull(data.percent_change),
      source: "twelve",
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function fetchAllForexQuotes(
  previous: ForexQuote[] = [],
  fetcher: Fetcher = (url) => fetch(url, { cache: "no-store" }),
): Promise<ForexQuote[]> {
  const prevByPair = new Map(previous.map((quote) => [quote.pair, quote]));
  const out: ForexQuote[] = [];
  for (const pair of FOREX_PAIRS) {
    const live = quotesEnabled() ? await fetchForexQuote(pair, fetcher) : null;
    out.push(live ?? demoQuote(pair, prevByPair.get(pair) ?? null));
  }
  return out;
}

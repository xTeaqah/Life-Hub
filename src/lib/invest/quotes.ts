export function quotesEnabled(): boolean {
  return Boolean(process.env.TWELVE_DATA_API_KEY?.trim());
}

const BASE_URL = "https://api.twelvedata.com";

export type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export interface RawQuote {
  /** Price in the quote's own currency, in the unit the provider reported. */
  price: number;
  currency: string;
  changePercent: number | null;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseQuote(json: unknown): RawQuote | null {
  if (!json || typeof json !== "object") return null;
  const data = json as Record<string, unknown>;
  if (data.status === "error" || data.code !== undefined) return null;
  const price = numberOrNull(data.close ?? data.price);
  if (price === null || price <= 0) return null;
  return {
    price,
    currency: typeof data.currency === "string" ? data.currency : "",
    changePercent: numberOrNull(data.percent_change),
  };
}

/** Pence and other currencies become pounds. `poundsPer` converts from one pound's worth, e.g. 1.27 dollars. */
export function toPounds(quote: RawQuote, rates: Record<string, number>): number | null {
  const currency = quote.currency;
  if (currency === "GBp" || currency === "GBX") return quote.price / 100;
  if (currency === "GBP" || currency === "") return quote.price;
  const rate = rates[currency.toUpperCase()];
  return rate && rate > 0 ? quote.price / rate : null;
}

export async function fetchRawQuote(
  symbol: string,
  exchange: string,
  fetcher: Fetcher = (url) => fetch(url, { cache: "no-store" }),
): Promise<RawQuote | null> {
  const key = process.env.TWELVE_DATA_API_KEY?.trim();
  if (!key) return null;
  const params = new URLSearchParams({ symbol, apikey: key });
  if (exchange) params.set("exchange", exchange);
  try {
    const response = await fetcher(`${BASE_URL}/quote?${params.toString()}`);
    if (!response.ok) return null;
    return parseQuote(await response.json());
  } catch {
    return null;
  }
}

/** How many of one pound a foreign currency buys, e.g. 1.27 for USD. */
export async function fetchRate(
  currency: string,
  fetcher: Fetcher = (url) => fetch(url, { cache: "no-store" }),
): Promise<number | null> {
  const key = process.env.TWELVE_DATA_API_KEY?.trim();
  if (!key) return null;
  const params = new URLSearchParams({ symbol: `GBP/${currency.toUpperCase()}`, apikey: key });
  try {
    const response = await fetcher(`${BASE_URL}/price?${params.toString()}`);
    if (!response.ok) return null;
    const data = (await response.json()) as Record<string, unknown>;
    const rate = numberOrNull(data.price);
    return rate && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

import type { CurrencyCode } from "../types";

const STEAM_CURRENCY: Record<CurrencyCode, number> = { GBP: 2, USD: 1, EUR: 3 };
const STEAM_COUNTRY: Record<CurrencyCode, string> = { GBP: "GB", USD: "US", EUR: "DE" };

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface SteamPrice {
  lowestPrice: number | null;
  medianPrice: number | null;
  volume: number | null;
}

/** Parse Steam's localised price strings like "£21.33", "$11.43", "11,43€". */
export function parseSteamMoney(value: string | undefined | null): number | null {
  if (!value) return null;
  const cleaned = value
    .replace(/\s/g, "")
    .replace(/[^\d.,-]/g, "")
    .replace(/,(?=\d{3}(?:\.|$))/g, "");
  // European "11,43" → 11.43; keep "1,234.56" style when a dot is present.
  const normalised =
    cleaned.includes(",") && !cleaned.includes(".")
      ? cleaned.replace(",", ".")
      : cleaned.replace(/,/g, "");
  const amount = Number(normalised);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : null;
}

export function parseSteamVolume(value: string | undefined | null): number | null {
  if (!value) return null;
  const amount = Number(value.replace(/,/g, ""));
  return Number.isFinite(amount) ? Math.round(amount) : null;
}

export function parsePriceOverview(json: unknown): SteamPrice | null {
  if (!json || typeof json !== "object") return null;
  const data = json as Record<string, unknown>;
  if (data.success !== true) return null;
  return {
    lowestPrice: parseSteamMoney(typeof data.lowest_price === "string" ? data.lowest_price : null),
    medianPrice: parseSteamMoney(typeof data.median_price === "string" ? data.median_price : null),
    volume: parseSteamVolume(typeof data.volume === "string" ? data.volume : null),
  };
}

export async function fetchSteamPrice(
  marketHashName: string,
  currency: CurrencyCode,
  fetcher: Fetcher = (url, init) => fetch(url, init),
): Promise<SteamPrice | null> {
  const params = new URLSearchParams({
    appid: "730",
    currency: String(STEAM_CURRENCY[currency] ?? 2),
    country: STEAM_COUNTRY[currency] ?? "GB",
    market_hash_name: marketHashName,
  });
  try {
    const response = await fetcher(`https://steamcommunity.com/market/priceoverview/?${params}`, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "User-Agent": "LifeHub/1.0 (personal portfolio tracker)",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    return parsePriceOverview(await response.json());
  } catch {
    return null;
  }
}

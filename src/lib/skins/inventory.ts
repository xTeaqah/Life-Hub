export interface InventoryItem {
  assetId: string;
  classid: string;
  instanceid: string;
  marketHashName: string;
  name: string;
  exterior: string;
  iconUrl: string;
  tradable: boolean;
  marketable: boolean;
  quantity: number;
}

export type InventoryFetcher = (url: string, init?: RequestInit) => Promise<Response>;

const STEAM_ID_RE = /^7656119\d{10}$/;
/** SteamID64 = accountId (partner) + this constant. */
const STEAM_ACCOUNT_OFFSET = BigInt("76561197960265728");

export function isSteamId64(value: string): boolean {
  return STEAM_ID_RE.test(value.trim());
}

/** Convert a trade-URL partner / account id into SteamID64. */
export function steamIdFromPartner(partner: string | number): string | null {
  const accountId = typeof partner === "number" ? partner : Number(String(partner).trim());
  if (!Number.isInteger(accountId) || accountId <= 0) return null;
  return String(BigInt(accountId) + STEAM_ACCOUNT_OFFSET);
}

/** Pull the partner id out of a Steam trade URL or query string. */
export function partnerFromTradeUrl(input: string): string | null {
  const trimmed = input.trim();
  try {
    const url = new URL(trimmed.includes("://") ? trimmed : `https://steamcommunity.com/?${trimmed.replace(/^\?/, "")}`);
    const partner = url.searchParams.get("partner");
    if (partner && /^\d+$/.test(partner)) return partner;
  } catch {
    // fall through to a looser match
  }
  const match = trimmed.match(/[?&]partner=(\d+)/i);
  return match?.[1] ?? null;
}

/** Accept SteamID64, profile link, or trade URL and return SteamID64 when possible. */
export function extractSteamId(input: string): string | null {
  const trimmed = input.trim();
  if (isSteamId64(trimmed)) return trimmed;
  const fromProfiles = trimmed.match(/steamcommunity\.com\/profiles\/(7656119\d{10})/i);
  if (fromProfiles?.[1]) return fromProfiles[1];
  const partner = partnerFromTradeUrl(trimmed);
  if (partner) return steamIdFromPartner(partner);
  const bare = trimmed.match(/(7656119\d{10})/);
  return bare?.[1] ?? null;
}

export function exteriorFromHashName(marketHashName: string): string {
  const match = marketHashName.match(/\((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/);
  return match?.[1] ?? "";
}

interface SteamDescription {
  classid?: string;
  instanceid?: string;
  market_hash_name?: string;
  name?: string;
  market_name?: string;
  icon_url?: string;
  tradable?: number;
  marketable?: number;
}

interface SteamAsset {
  assetid?: string;
  classid?: string;
  instanceid?: string;
  amount?: string;
}

export function parseInventory(json: unknown): InventoryItem[] {
  if (!json || typeof json !== "object") return [];
  const data = json as {
    success?: number | boolean;
    total_inventory_count?: number;
    assets?: SteamAsset[];
    descriptions?: SteamDescription[];
  };
  if (data.success === false || data.success === 0) return [];
  const descriptions = new Map<string, SteamDescription>();
  for (const desc of data.descriptions ?? []) {
    descriptions.set(`${desc.classid}_${desc.instanceid ?? "0"}`, desc);
  }

  const items: InventoryItem[] = [];
  for (const asset of data.assets ?? []) {
    if (!asset.assetid || !asset.classid) continue;
    const desc = descriptions.get(`${asset.classid}_${asset.instanceid ?? "0"}`);
    const marketHashName = desc?.market_hash_name?.trim();
    if (!marketHashName) continue;
    if (!(desc?.marketable || desc?.tradable)) continue;
    items.push({
      assetId: asset.assetid,
      classid: asset.classid,
      instanceid: asset.instanceid ?? "0",
      marketHashName,
      name: desc?.market_name?.trim() || desc?.name?.trim() || marketHashName,
      exterior: exteriorFromHashName(marketHashName),
      iconUrl: desc?.icon_url ? `https://community.cloudflare.steamstatic.com/economy/image/${desc.icon_url}` : "",
      tradable: Boolean(desc?.tradable),
      marketable: Boolean(desc?.marketable),
      quantity: Math.max(1, Number(asset.amount) || 1),
    });
  }
  return items;
}

export async function fetchSteamInventory(
  steamId: string,
  fetcher: InventoryFetcher = (url, init) => fetch(url, init),
): Promise<{ items: InventoryItem[]; error?: string }> {
  const id = extractSteamId(steamId);
  if (!id) {
    return {
      items: [],
      error: "Enter a Steam trade URL, SteamID64, or steamcommunity.com/profiles/… link.",
    };
  }

  try {
    const response = await fetcher(
      `https://steamcommunity.com/inventory/${id}/730/2?l=english&count=5000`,
      {
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Accept-Language": "en-GB,en;q=0.9",
          "User-Agent": "LifeHub/1.0 (personal portfolio tracker)",
        },
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (response.status === 403) {
      return { items: [], error: "That inventory is private. Set it to Public in Steam privacy settings." };
    }
    if (response.status === 429) {
      return { items: [], error: "Steam is rate-limiting inventory requests. Try again in a minute." };
    }
    if (!response.ok) {
      return { items: [], error: `Steam inventory request failed (${response.status}).` };
    }
    const text = await response.text();
    if (!text || text === "null") {
      return { items: [], error: "Steam returned an empty inventory response. Try again shortly." };
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { items: [], error: "Steam returned a non-JSON inventory page. Try again shortly." };
    }
    const items = parseInventory(json);
    if (items.length === 0) {
      return { items: [], error: "No marketable CS2 items found in that inventory." };
    }
    return { items };
  } catch {
    return { items: [], error: "Could not reach Steam. Check your connection and try again." };
  }
}

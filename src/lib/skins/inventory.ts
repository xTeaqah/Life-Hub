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
/** Steam rejects large page sizes with HTTP 400; 75 is the stable page size. */
const PAGE_SIZE = 75;
const MAX_PAGES = 40;

export function isSteamId64(value: string): boolean {
  return STEAM_ID_RE.test(value.trim());
}

/** Convert a trade-URL partner / account id into SteamID64. */
export function steamIdFromPartner(partner: string | number): string | null {
  const raw = String(partner).trim();
  if (!/^\d+$/.test(raw)) return null;
  try {
    const accountId = BigInt(raw);
    if (accountId <= BigInt(0)) return null;
    return String(accountId + STEAM_ACCOUNT_OFFSET);
  } catch {
    return null;
  }
}

/** Pull the partner id out of a Steam trade URL or query string. */
export function partnerFromTradeUrl(input: string): string | null {
  const trimmed = sanitizeSteamInput(input);
  try {
    const url = new URL(
      trimmed.includes("://") ? trimmed : `https://steamcommunity.com/?${trimmed.replace(/^\?/, "")}`,
    );
    const partner = url.searchParams.get("partner");
    if (partner && /^\d+$/.test(partner)) return partner;
  } catch {
    // fall through to a looser match
  }
  const match = trimmed.match(/[?&]partner=(\d+)/i);
  return match?.[1] ?? null;
}

/** Strip copy/paste noise from trade URLs and profile links. */
export function sanitizeSteamInput(input: string): string {
  return input
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replaceAll("&amp;", "&")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
}

/** Accept SteamID64, profile link, or trade URL and return SteamID64 when possible. */
export function extractSteamId(input: string): string | null {
  const trimmed = sanitizeSteamInput(input);
  if (isSteamId64(trimmed)) return trimmed;
  const fromProfiles = trimmed.match(/steamcommunity\.com\/profiles\/(7656119\d{10})/i);
  if (fromProfiles?.[1]) return fromProfiles[1];
  const partner = partnerFromTradeUrl(trimmed);
  if (partner) return steamIdFromPartner(partner);
  const bare = trimmed.match(/(7656119\d{10})/);
  return bare?.[1] ?? null;
}

export function exteriorFromHashName(marketHashName: string): string {
  const match = marketHashName.match(
    /\((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/,
  );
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

interface SteamInventoryPage {
  success?: number | boolean;
  assets?: SteamAsset[];
  descriptions?: SteamDescription[];
  more_items?: number | boolean;
  last_assetid?: string;
  total_inventory_count?: number;
}

export function parseInventory(json: unknown): InventoryItem[] {
  if (!json || typeof json !== "object") return [];
  const data = json as SteamInventoryPage;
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
      iconUrl: desc?.icon_url
        ? `https://community.cloudflare.steamstatic.com/economy/image/${desc.icon_url}`
        : "",
      tradable: Boolean(desc?.tradable),
      marketable: Boolean(desc?.marketable),
      quantity: Math.max(1, Number(asset.amount) || 1),
    });
  }
  return items;
}

function steamHeaders(steamId: string): HeadersInit {
  return {
    Accept: "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "en-GB,en;q=0.9",
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    Referer: `https://steamcommunity.com/profiles/${steamId}/inventory`,
    Origin: "https://steamcommunity.com",
    "X-Requested-With": "XMLHttpRequest",
  };
}

function inventoryError(status: number): string {
  if (status === 400) {
    return "Steam could not return that inventory. Make sure CS2 inventory is Public, then try again.";
  }
  if (status === 401 || status === 403) {
    return "That inventory is private. In Steam → Profile → Privacy, set Game details and Inventory to Public.";
  }
  if (status === 429) {
    return "Steam is rate-limiting inventory requests. Wait a minute and try again.";
  }
  return `Steam inventory request failed (${status}).`;
}

async function fetchInventoryPage(
  steamId: string,
  startAssetId: string | null,
  fetcher: InventoryFetcher,
): Promise<{ ok: true; json: SteamInventoryPage } | { ok: false; status: number; empty: boolean }> {
  const params = new URLSearchParams({ l: "english", count: String(PAGE_SIZE) });
  if (startAssetId) params.set("start_assetid", startAssetId);
  const response = await fetcher(
    `https://steamcommunity.com/inventory/${steamId}/730/2?${params.toString()}`,
    {
      cache: "no-store",
      headers: steamHeaders(steamId),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const text = await response.text();
  if (!response.ok) {
    return { ok: false, status: response.status, empty: !text || text === "null" };
  }
  if (!text || text === "null") {
    return { ok: false, status: response.status || 200, empty: true };
  }
  try {
    return { ok: true, json: JSON.parse(text) as SteamInventoryPage };
  } catch {
    return { ok: false, status: response.status || 200, empty: true };
  }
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
    const items: InventoryItem[] = [];
    const seen = new Set<string>();
    let startAssetId: string | null = null;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await fetchInventoryPage(id, startAssetId, fetcher);
      if (!result.ok) {
        if (items.length > 0) break;
        if (result.empty && (result.status === 200 || result.status === 400)) {
          return {
            items: [],
            error:
              "Steam returned an empty inventory. Set Game details and Inventory to Public, then retry.",
          };
        }
        return { items: [], error: inventoryError(result.status) };
      }

      if (result.json.success === false || result.json.success === 0) {
        if (items.length > 0) break;
        return {
          items: [],
          error:
            "Steam blocked the inventory request. Set Game details and Inventory to Public, then retry.",
        };
      }

      for (const item of parseInventory(result.json)) {
        if (seen.has(item.assetId)) continue;
        seen.add(item.assetId);
        items.push(item);
      }

      const more = Boolean(result.json.more_items);
      const next = result.json.last_assetid;
      if (!more || !next) break;
      startAssetId = next;
    }

    if (items.length === 0) {
      return { items: [], error: "No marketable CS2 items found in that inventory." };
    }
    return { items };
  } catch {
    return { items: [], error: "Could not reach Steam. Check your connection and try again." };
  }
}

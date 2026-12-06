import crypto from "node:crypto";
import { sql } from "../db";
import type { CurrencyCode } from "../types";
import { extractSteamId, fetchSteamInventory } from "./inventory";
import { exteriorFromHashName } from "./inventory";
import { buildSkinAnalytics, priceSkins, summarizeSkins, topHoldings } from "./portfolio";
import { fetchSteamPrice } from "./prices";
import type {
  PricedSkin,
  SkinAnalytics,
  SkinHolding,
  SkinProfile,
  SkinQuote,
  SkinSummary,
} from "./types";

const PRICE_TTL_MS = 45 * 60 * 1000;
const MAX_REFRESH = 12;

export interface SkinsState {
  profile: SkinProfile;
  holdings: PricedSkin[];
  summary: SkinSummary;
  top: PricedSkin[];
  analytics: SkinAnalytics;
  quotesEnabled: boolean;
  lastPriceUpdate: string | null;
  currency: CurrencyCode;
}

interface HoldingRow {
  id: string;
  market_hash_name: string;
  name: string;
  exterior: string;
  quantity: number | string;
  avg_cost: number | string;
  manual_price: number | string | null;
  asset_id: string;
  classid: string;
  instanceid: string;
  icon_url: string;
  tradable: boolean;
}

interface QuoteRow {
  market_hash_name: string;
  lowest_price: number | string | null;
  median_price: number | string | null;
  volume: number | string | null;
  currency: string;
  source: string;
  fetched_at: string;
}

interface ProfileRow {
  steam_id: string;
  steam_label: string;
  last_synced_at: string | null;
}

function num(value: number | string | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function mapHolding(row: HoldingRow): SkinHolding {
  return {
    id: row.id,
    marketHashName: row.market_hash_name,
    name: row.name,
    exterior: row.exterior,
    quantity: Math.max(1, Math.round(num(row.quantity, 1))),
    avgCost: num(row.avg_cost),
    manualPrice: row.manual_price === null ? null : num(row.manual_price),
    assetId: row.asset_id,
    classid: row.classid,
    instanceid: row.instanceid,
    iconUrl: row.icon_url,
    tradable: Boolean(row.tradable),
  };
}

function mapQuote(row: QuoteRow): SkinQuote {
  return {
    marketHashName: row.market_hash_name,
    lowestPrice: row.lowest_price === null ? null : num(row.lowest_price),
    medianPrice: row.median_price === null ? null : num(row.median_price),
    volume: row.volume === null ? null : Math.round(num(row.volume)),
    currency: row.currency,
    source: row.source,
    fetchedAt: new Date(row.fetched_at).toISOString(),
  };
}

export async function loadSkinProfile(ownerSub: string): Promise<SkinProfile> {
  const rows = await sql<ProfileRow>(
    `select steam_id, steam_label, last_synced_at from skin_profile where owner_sub = $1`,
    [ownerSub],
  );
  const row = rows[0];
  return {
    steamId: row?.steam_id ?? "",
    steamLabel: row?.steam_label ?? "",
    lastSyncedAt: row?.last_synced_at ? new Date(row.last_synced_at).toISOString() : null,
  };
}

export async function saveSteamId(ownerSub: string, steamIdInput: string): Promise<SkinProfile> {
  const steamId = extractSteamId(steamIdInput);
  if (!steamId) {
    throw new Error("Enter a Steam trade URL, SteamID64, or profile link.");
  }
  await sql(
    `insert into skin_profile (owner_sub, steam_id, steam_label, updated_at)
     values ($1, $2, $3, now())
     on conflict (owner_sub) do update set
       steam_id = excluded.steam_id,
       steam_label = excluded.steam_label,
       updated_at = now()`,
    [ownerSub, steamId, steamIdInput.trim()],
  );
  return loadSkinProfile(ownerSub);
}

async function listHoldings(ownerSub: string): Promise<SkinHolding[]> {
  const rows = await sql<HoldingRow>(
    `select id, market_hash_name, name, exterior, quantity, avg_cost, manual_price,
            asset_id, classid, instanceid, icon_url, tradable
     from skin_holdings
     where owner_sub = $1
     order by updated_at desc, created_at desc`,
    [ownerSub],
  );
  return rows.map(mapHolding);
}

async function loadQuotes(names: string[]): Promise<SkinQuote[]> {
  if (names.length === 0) return [];
  const rows = await sql<QuoteRow>(
    `select market_hash_name, lowest_price, median_price, volume, currency, source, fetched_at
     from skin_prices
     where market_hash_name = any($1::text[])`,
    [names],
  );
  return rows.map(mapQuote);
}

export async function createSkinHolding(
  ownerSub: string,
  input: {
    marketHashName: string;
    name?: string;
    exterior?: string;
    quantity: number;
    avgCost: number;
    manualPrice?: number | null;
  },
): Promise<void> {
  const marketHashName = input.marketHashName.trim();
  const exterior = input.exterior?.trim() || exteriorFromHashName(marketHashName);
  await sql(
    `insert into skin_holdings (
       id, owner_sub, market_hash_name, name, exterior, quantity, avg_cost, manual_price, updated_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
    [
      crypto.randomUUID(),
      ownerSub,
      marketHashName,
      (input.name?.trim() || marketHashName),
      exterior,
      input.quantity,
      input.avgCost,
      input.manualPrice ?? null,
    ],
  );
}

export async function updateSkinHolding(
  ownerSub: string,
  id: string,
  patch: {
    quantity?: number;
    avgCost?: number;
    manualPrice?: number | null;
    name?: string;
    exterior?: string;
  },
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update skin_holdings set
       quantity = coalesce($3, quantity),
       avg_cost = coalesce($4, avg_cost),
       manual_price = case when $5::boolean then $6 else manual_price end,
       name = coalesce($7, name),
       exterior = coalesce($8, exterior),
       updated_at = now()
     where owner_sub = $1 and id = $2::uuid
     returning id`,
    [
      ownerSub,
      id,
      patch.quantity ?? null,
      patch.avgCost ?? null,
      Object.prototype.hasOwnProperty.call(patch, "manualPrice"),
      patch.manualPrice ?? null,
      patch.name ?? null,
      patch.exterior ?? null,
    ],
  );
  return rows.length > 0;
}

export async function deleteSkinHolding(ownerSub: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from skin_holdings where owner_sub = $1 and id = $2::uuid returning id`,
    [ownerSub, id],
  );
  return rows.length > 0;
}

async function upsertQuote(
  marketHashName: string,
  currency: CurrencyCode,
  price: { lowestPrice: number | null; medianPrice: number | null; volume: number | null },
): Promise<void> {
  await sql(
    `insert into skin_prices (market_hash_name, lowest_price, median_price, volume, currency, source, fetched_at)
     values ($1, $2, $3, $4, $5, 'steam', now())
     on conflict (market_hash_name) do update set
       lowest_price = excluded.lowest_price,
       median_price = excluded.median_price,
       volume = excluded.volume,
       currency = excluded.currency,
       source = excluded.source,
       fetched_at = now()`,
    [marketHashName, price.lowestPrice, price.medianPrice, price.volume, currency],
  );
}

export async function refreshSkinPrices(ownerSub: string, currency: CurrencyCode): Promise<number> {
  const holdings = await listHoldings(ownerSub);
  const names = [...new Set(holdings.map((h) => h.marketHashName))];
  if (names.length === 0) return 0;

  const existing = await loadQuotes(names);
  const fresh = new Set(
    existing
      .filter((quote) => Date.now() - new Date(quote.fetchedAt).getTime() < PRICE_TTL_MS)
      .map((quote) => quote.marketHashName),
  );

  const stale = names.filter((name) => !fresh.has(name)).slice(0, MAX_REFRESH);
  let updated = 0;
  for (const name of stale) {
    const price = await fetchSteamPrice(name, currency);
    if (!price) continue;
    await upsertQuote(name, currency, price);
    updated += 1;
  }
  return updated;
}

export async function syncSteamInventory(
  ownerSub: string,
  steamIdInput: string,
): Promise<{ added: number; total: number; error?: string; profile: SkinProfile }> {
  let profile: SkinProfile;
  try {
    profile = await saveSteamId(ownerSub, steamIdInput);
  } catch (err) {
    return {
      added: 0,
      total: 0,
      error: err instanceof Error ? err.message : "Enter a Steam trade URL, SteamID64, or profile link.",
      profile: await loadSkinProfile(ownerSub),
    };
  }
  const result = await fetchSteamInventory(profile.steamId);
  if (result.error) return { added: 0, total: 0, error: result.error, profile };

  const existing = await listHoldings(ownerSub);
  const byAsset = new Set(existing.map((h) => h.assetId).filter(Boolean));
  const byName = new Map(existing.filter((h) => !h.assetId).map((h) => [h.marketHashName, h]));

  let added = 0;
  for (const item of result.items) {
    if (byAsset.has(item.assetId)) continue;
    const manual = byName.get(item.marketHashName);
    if (manual && !manual.assetId) {
      await sql(
        `update skin_holdings set
           asset_id = $3, classid = $4, instanceid = $5, icon_url = $6, tradable = $7,
           name = $8, exterior = $9, quantity = greatest(quantity, $10), updated_at = now()
         where owner_sub = $1 and id = $2::uuid`,
        [
          ownerSub,
          manual.id,
          item.assetId,
          item.classid,
          item.instanceid,
          item.iconUrl,
          item.tradable,
          item.name,
          item.exterior,
          item.quantity,
        ],
      );
      byName.delete(item.marketHashName);
      byAsset.add(item.assetId);
      continue;
    }

    await sql(
      `insert into skin_holdings (
         id, owner_sub, market_hash_name, name, exterior, quantity, avg_cost, manual_price,
         asset_id, classid, instanceid, icon_url, tradable, updated_at
       ) values ($1,$2,$3,$4,$5,$6,0,null,$7,$8,$9,$10,$11,now())`,
      [
        crypto.randomUUID(),
        ownerSub,
        item.marketHashName,
        item.name,
        item.exterior,
        item.quantity,
        item.assetId,
        item.classid,
        item.instanceid,
        item.iconUrl,
        item.tradable,
      ],
    );
    added += 1;
    byAsset.add(item.assetId);
  }

  await sql(
    `update skin_profile set last_synced_at = now(), updated_at = now() where owner_sub = $1`,
    [ownerSub],
  );

  return {
    added,
    total: result.items.length,
    profile: await loadSkinProfile(ownerSub),
  };
}

export async function buildSkinsState(ownerSub: string, currency: CurrencyCode): Promise<SkinsState> {
  const [profile, holdings] = await Promise.all([loadSkinProfile(ownerSub), listHoldings(ownerSub)]);
  const names = [...new Set(holdings.map((h) => h.marketHashName))];
  const quotes = await loadQuotes(names);
  const priced = priceSkins(holdings, quotes);
  const lastPriceUpdate =
    quotes
      .map((q) => q.fetchedAt)
      .sort()
      .at(-1) ?? null;

  return {
    profile,
    holdings: priced,
    summary: summarizeSkins(priced),
    top: topHoldings(priced),
    analytics: buildSkinAnalytics(priced),
    quotesEnabled: true,
    lastPriceUpdate,
    currency,
  };
}

import crypto from "node:crypto";
import { sql } from "../db";
import {
  listSignals,
  markPosition,
  pickSignals,
  positionPnl,
  shouldCloseAtMark,
  sizeNotional,
  stopTakePrices,
} from "./bot";
import { fetchAllForexQuotes } from "./quotes";
import type {
  ForexAccount,
  ForexAdvice,
  ForexBotSettings,
  ForexEquityPoint,
  ForexPair,
  ForexPosition,
  ForexQuote,
  ForexSide,
  ForexStrategy,
  ForexTickResult,
  ForexTrade,
} from "./types";
import { FOREX_PAIRS } from "./types";

const QUOTE_TTL_MS = 60_000;

interface AccountRow {
  cash_balance: number | string;
  total_funded: number | string;
  total_withdrawn: number | string;
}

interface BotRow {
  enabled: boolean;
  strategy: string;
  risk_percent: number | string;
  max_positions: number | string;
  last_tick_at: string | null;
}

interface QuoteRow {
  pair: string;
  price: number | string;
  change_percent: number | string | null;
  source: string;
  fetched_at: string;
}

interface PositionRow {
  id: string;
  pair: string;
  side: string;
  notional: number | string;
  entry_price: number | string;
  stop_loss: number | string | null;
  take_profit: number | string | null;
  opened_at: string;
  status: string;
  close_price: number | string | null;
  closed_at: string | null;
  realized_pnl: number | string | null;
  close_reason: string;
}

interface TradeRow {
  id: string;
  position_id: string | null;
  pair: string;
  side: string;
  action: string;
  price: number | string | null;
  notional: number | string;
  pnl: number | string | null;
  reason: string;
  created_at: string;
}

interface EquityRow {
  cash: number | string;
  equity: number | string;
  open_pnl: number | string;
  created_at: string;
}

function num(value: number | string | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function isPair(value: string): value is ForexPair {
  return (FOREX_PAIRS as readonly string[]).includes(value);
}

async function ensureAccount(ownerSub: string): Promise<void> {
  await sql(
    `insert into forex_account (owner_sub) values ($1) on conflict (owner_sub) do nothing`,
    [ownerSub],
  );
  await sql(
    `insert into forex_bot (owner_sub) values ($1) on conflict (owner_sub) do nothing`,
    [ownerSub],
  );
}

async function loadAccountRow(ownerSub: string): Promise<AccountRow> {
  await ensureAccount(ownerSub);
  const rows = await sql<AccountRow>(
    `select cash_balance, total_funded, total_withdrawn from forex_account where owner_sub = $1`,
    [ownerSub],
  );
  return rows[0]!;
}

async function loadBotRow(ownerSub: string): Promise<BotRow> {
  await ensureAccount(ownerSub);
  const rows = await sql<BotRow>(
    `select enabled, strategy, risk_percent, max_positions, last_tick_at from forex_bot where owner_sub = $1`,
    [ownerSub],
  );
  return rows[0]!;
}

async function loadQuotes(): Promise<ForexQuote[]> {
  const rows = await sql<QuoteRow>(
    `select pair, price, change_percent, source, fetched_at from forex_quotes order by pair`,
  );
  return rows
    .filter((row) => isPair(row.pair))
    .map((row) => ({
      pair: row.pair as ForexPair,
      price: num(row.price),
      changePercent: row.change_percent === null ? null : num(row.change_percent),
      source: row.source,
      fetchedAt: new Date(row.fetched_at).toISOString(),
    }));
}

async function upsertQuotes(quotes: ForexQuote[]): Promise<void> {
  for (const quote of quotes) {
    await sql(
      `insert into forex_quotes (pair, price, change_percent, source, fetched_at)
       values ($1, $2, $3, $4, now())
       on conflict (pair) do update set
         price = excluded.price,
         change_percent = excluded.change_percent,
         source = excluded.source,
         fetched_at = now()`,
      [quote.pair, quote.price, quote.changePercent, quote.source],
    );
  }
}

function mapPosition(row: PositionRow, quote?: ForexQuote): ForexPosition {
  const base = {
    id: row.id,
    pair: (isPair(row.pair) ? row.pair : "EUR/USD") as ForexPair,
    side: row.side as ForexSide,
    notional: num(row.notional),
    entryPrice: num(row.entry_price),
    stopLoss: row.stop_loss === null ? null : num(row.stop_loss),
    takeProfit: row.take_profit === null ? null : num(row.take_profit),
    openedAt: new Date(row.opened_at).toISOString(),
    status: row.status as "open" | "closed",
    closePrice: row.close_price === null ? null : num(row.close_price),
    closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
    realizedPnl: row.realized_pnl === null ? null : num(row.realized_pnl),
    closeReason: row.close_reason,
  };
  return markPosition(base, quote);
}

async function listPositions(ownerSub: string, quotes: ForexQuote[]): Promise<ForexPosition[]> {
  const byPair = new Map(quotes.map((quote) => [quote.pair, quote]));
  const rows = await sql<PositionRow>(
    `select * from forex_positions where owner_sub = $1 order by opened_at desc limit 100`,
    [ownerSub],
  );
  return rows.map((row) => mapPosition(row, byPair.get(row.pair as ForexPair)));
}

async function listTrades(ownerSub: string): Promise<ForexTrade[]> {
  const rows = await sql<TradeRow>(
    `select * from forex_trades where owner_sub = $1 order by created_at desc limit 80`,
    [ownerSub],
  );
  return rows.map((row) => ({
    id: row.id,
    positionId: row.position_id,
    pair: row.pair,
    side: row.side as ForexSide,
    action: row.action as ForexTrade["action"],
    price: row.price === null ? null : num(row.price),
    notional: num(row.notional),
    pnl: row.pnl === null ? null : num(row.pnl),
    reason: row.reason,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

async function listEquity(ownerSub: string): Promise<ForexEquityPoint[]> {
  const rows = await sql<EquityRow>(
    `select cash, equity, open_pnl, created_at from forex_equity
     where owner_sub = $1 order by created_at asc limit 120`,
    [ownerSub],
  );
  return rows.map((row) => ({
    at: new Date(row.created_at).toISOString(),
    cash: num(row.cash),
    equity: num(row.equity),
    openPnl: num(row.open_pnl),
  }));
}

async function recordTrade(input: {
  ownerSub: string;
  positionId?: string | null;
  pair: string;
  side: ForexSide;
  action: ForexTrade["action"];
  price?: number | null;
  notional: number;
  pnl?: number | null;
  reason: string;
}): Promise<void> {
  await sql(
    `insert into forex_trades (
       id, owner_sub, position_id, pair, side, action, price, notional, pnl, reason, created_at
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())`,
    [
      crypto.randomUUID(),
      input.ownerSub,
      input.positionId ?? null,
      input.pair,
      input.side,
      input.action,
      input.price ?? null,
      input.notional,
      input.pnl ?? null,
      input.reason,
    ],
  );
}

async function snapshotEquity(
  ownerSub: string,
  cash: number,
  openPnl: number,
): Promise<void> {
  const equity = Math.round((cash + openPnl) * 100) / 100;
  await sql(
    `insert into forex_equity (id, owner_sub, cash, equity, open_pnl, created_at)
     values ($1,$2,$3,$4,$5,now())`,
    [crypto.randomUUID(), ownerSub, cash, equity, openPnl],
  );
  // Keep the curve lean.
  await sql(
    `delete from forex_equity where owner_sub = $1 and id in (
       select id from forex_equity where owner_sub = $1 order by created_at desc offset 120
     )`,
    [ownerSub],
  );
}

export async function refreshForexQuotes(): Promise<ForexQuote[]> {
  const previous = await loadQuotes();
  const stale =
    previous.length === 0 ||
    previous.some((quote) => Date.now() - new Date(quote.fetchedAt).getTime() > QUOTE_TTL_MS);
  if (!stale) return previous;
  const next = await fetchAllForexQuotes(previous);
  await upsertQuotes(next);
  return next;
}

async function closePosition(
  ownerSub: string,
  position: ForexPosition,
  mark: number,
  reason: string,
): Promise<number> {
  const pnl = positionPnl(position.side, position.notional, position.entryPrice, mark);
  const cashBack = Math.round((position.notional + pnl) * 100) / 100;
  await sql(
    `update forex_positions set
       status = 'closed', close_price = $3, closed_at = now(),
       realized_pnl = $4, close_reason = $5
     where owner_sub = $1 and id = $2::uuid and status = 'open'`,
    [ownerSub, position.id, mark, pnl, reason],
  );
  await sql(
    `update forex_account set cash_balance = cash_balance + $2, updated_at = now()
     where owner_sub = $1`,
    [ownerSub, cashBack],
  );
  await recordTrade({
    ownerSub,
    positionId: position.id,
    pair: position.pair,
    side: position.side,
    action: "close",
    price: mark,
    notional: position.notional,
    pnl,
    reason,
  });
  return pnl;
}

async function openPosition(
  ownerSub: string,
  signal: ReturnType<typeof pickSignals>[number],
  quote: ForexQuote,
  notional: number,
): Promise<boolean> {
  if (notional < 10) return false;
  const levels = stopTakePrices(signal.side, quote.price, signal.stopPct, signal.takePct);
  const id = crypto.randomUUID();
  const reserved = await sql<{ cash_balance: number | string }>(
    `update forex_account set cash_balance = cash_balance - $2, updated_at = now()
     where owner_sub = $1 and cash_balance >= $2
     returning cash_balance`,
    [ownerSub, notional],
  );
  if (reserved.length === 0) return false;

  await sql(
    `insert into forex_positions (
       id, owner_sub, pair, side, notional, entry_price, stop_loss, take_profit, opened_at, status
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,now(),'open')`,
    [
      id,
      ownerSub,
      signal.pair,
      signal.side,
      notional,
      quote.price,
      levels.stopLoss,
      levels.takeProfit,
    ],
  );
  await recordTrade({
    ownerSub,
    positionId: id,
    pair: signal.pair,
    side: signal.side,
    action: "open",
    price: quote.price,
    notional,
    reason: signal.reason,
  });
  return true;
}

export async function fundAccount(ownerSub: string, amount: number): Promise<void> {
  await ensureAccount(ownerSub);
  await sql(
    `update forex_account set
       cash_balance = cash_balance + $2,
       total_funded = total_funded + $2,
       updated_at = now()
     where owner_sub = $1`,
    [ownerSub, amount],
  );
  await recordTrade({
    ownerSub,
    pair: "CASH",
    side: "long",
    action: "fund",
    notional: amount,
    reason: "Paper deposit",
  });
  const account = await loadAccountRow(ownerSub);
  await snapshotEquity(ownerSub, num(account.cash_balance), 0);
}

export async function withdrawAccount(ownerSub: string, amount: number): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureAccount(ownerSub);
  const account = await loadAccountRow(ownerSub);
  if (num(account.cash_balance) < amount) {
    return { ok: false, error: "Not enough free cash — close positions or deposit less." };
  }
  await sql(
    `update forex_account set
       cash_balance = cash_balance - $2,
       total_withdrawn = total_withdrawn + $2,
       updated_at = now()
     where owner_sub = $1`,
    [ownerSub, amount],
  );
  await recordTrade({
    ownerSub,
    pair: "CASH",
    side: "short",
    action: "withdraw",
    notional: amount,
    reason: "Paper withdrawal",
  });
  const next = await loadAccountRow(ownerSub);
  await snapshotEquity(ownerSub, num(next.cash_balance), 0);
  return { ok: true };
}

export async function updateBot(
  ownerSub: string,
  patch: Partial<ForexBotSettings>,
): Promise<void> {
  await ensureAccount(ownerSub);
  const current = await loadBotRow(ownerSub);
  await sql(
    `update forex_bot set
       enabled = $2,
       strategy = $3,
       risk_percent = $4,
       max_positions = $5,
       updated_at = now()
     where owner_sub = $1`,
    [
      ownerSub,
      patch.enabled ?? current.enabled,
      patch.strategy ?? current.strategy,
      patch.riskPercent ?? num(current.risk_percent),
      patch.maxPositions ?? Number(current.max_positions),
    ],
  );
}

export async function runBotTick(ownerSub: string): Promise<ForexTickResult> {
  await ensureAccount(ownerSub);
  const bot = await loadBotRow(ownerSub);
  const quotes = await refreshForexQuotes();
  const quoteMap = new Map(quotes.map((quote) => [quote.pair, quote]));
  const positions = await listPositions(ownerSub, quotes);
  const open = positions.filter((position) => position.status === "open");

  let closed = 0;
  for (const position of open) {
    const quote = quoteMap.get(position.pair);
    if (!quote) continue;
    const hit = shouldCloseAtMark(position.side, quote.price, position.stopLoss, position.takeProfit);
    if (!hit) continue;
    await closePosition(
      ownerSub,
      position,
      quote.price,
      hit === "stop" ? "Stop loss" : "Take profit",
    );
    closed += 1;
  }

  const afterClose = (await listPositions(ownerSub, quotes)).filter((p) => p.status === "open");
  let opened = 0;
  let skipped: string | null = null;

  if (!bot.enabled) {
    skipped = "Bot is paused";
  } else {
    const account = await loadAccountRow(ownerSub);
    const cash = num(account.cash_balance);
    const openPnl = afterClose.reduce((sum, p) => sum + (p.unrealizedPnl ?? 0), 0);
    const equity = cash + openPnl;
    const slots = Math.max(0, Number(bot.max_positions) - afterClose.length);
    if (cash < 25) {
      skipped = "Need at least £25 free cash for the bot to open a trade";
    } else if (slots === 0) {
      skipped = "At max open positions";
    } else {
      const openPairs = new Set(afterClose.map((p) => p.pair));
      const signals = pickSignals(bot.strategy as ForexStrategy, quotes, openPairs, slots);
      if (signals.length === 0) {
        skipped = "No signal on this tick";
      }
      for (const signal of signals) {
        const quote = quoteMap.get(signal.pair);
        if (!quote) continue;
        const latest = await loadAccountRow(ownerSub);
        const latestOpen = (await listPositions(ownerSub, quotes)).filter((p) => p.status === "open");
        const latestPnl = latestOpen.reduce((sum, p) => sum + (p.unrealizedPnl ?? 0), 0);
        const latestEquity = num(latest.cash_balance) + latestPnl;
        const notional = Math.min(
          num(latest.cash_balance) * 0.95,
          sizeNotional(latestEquity, num(bot.risk_percent), latestOpen.length),
        );
        if (notional < 10) {
          skipped = "Position size too small";
          break;
        }
        if (await openPosition(ownerSub, signal, quote, notional)) opened += 1;
      }
    }
  }

  await sql(`update forex_bot set last_tick_at = now(), updated_at = now() where owner_sub = $1`, [
    ownerSub,
  ]);

  const finalQuotes = quotes;
  const finalOpen = (await listPositions(ownerSub, finalQuotes)).filter((p) => p.status === "open");
  const finalAccount = await loadAccountRow(ownerSub);
  const finalPnl = finalOpen.reduce((sum, p) => sum + (p.unrealizedPnl ?? 0), 0);
  await snapshotEquity(ownerSub, num(finalAccount.cash_balance), finalPnl);

  return { closed, opened, skipped };
}

function buildAdviceList(
  strategy: ForexStrategy,
  riskPercent: number,
  quotes: ForexQuote[],
  openPositions: ForexPosition[],
  cash: number,
  equity: number,
): ForexAdvice[] {
  const openPairs = new Set(openPositions.map((position) => position.pair));
  const openCount = openPositions.length;
  return listSignals(strategy, quotes).map(({ quote, signal }) => {
    const levels = stopTakePrices(signal.side, quote.price, signal.stopPct, signal.takePct);
    const suggestedNotional = Math.min(
      cash * 0.95,
      sizeNotional(equity, riskPercent, openCount),
    );
    return {
      pair: signal.pair,
      side: signal.side,
      reason: signal.reason,
      entryPrice: quote.price,
      stopLoss: levels.stopLoss,
      takeProfit: levels.takeProfit,
      suggestedNotional: Math.round(suggestedNotional * 100) / 100,
      changePercent: quote.changePercent,
      alreadyOpen: openPairs.has(signal.pair),
      canAfford: suggestedNotional >= 10 && cash >= suggestedNotional,
    };
  });
}

export async function takeAdvice(
  ownerSub: string,
  pair: ForexPair,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureAccount(ownerSub);
  const bot = await loadBotRow(ownerSub);
  const quotes = await refreshForexQuotes();
  const quote = quotes.find((row) => row.pair === pair);
  if (!quote) return { ok: false, error: "No quote for that pair right now." };

  const positions = (await listPositions(ownerSub, quotes)).filter((p) => p.status === "open");
  if (positions.some((p) => p.pair === pair)) {
    return { ok: false, error: "You already have that pair open." };
  }
  if (positions.length >= Number(bot.max_positions)) {
    return { ok: false, error: "At max open positions — close one first." };
  }

  const signal = listSignals(bot.strategy as ForexStrategy, quotes).find((row) => row.signal.pair === pair)?.signal;
  if (!signal) return { ok: false, error: "That setup is no longer active. Refresh advice." };

  const account = await loadAccountRow(ownerSub);
  const cash = num(account.cash_balance);
  const openPnl = positions.reduce((sum, p) => sum + (p.unrealizedPnl ?? 0), 0);
  const equity = cash + openPnl;
  const notional = Math.min(cash * 0.95, sizeNotional(equity, num(bot.risk_percent), positions.length));
  if (notional < 10) return { ok: false, error: "Need more free cash to take this trade." };

  const opened = await openPosition(ownerSub, signal, quote, notional);
  if (!opened) return { ok: false, error: "Could not reserve cash for that trade." };

  const finalOpen = (await listPositions(ownerSub, quotes)).filter((p) => p.status === "open");
  const finalAccount = await loadAccountRow(ownerSub);
  const finalPnl = finalOpen.reduce((sum, p) => sum + (p.unrealizedPnl ?? 0), 0);
  await snapshotEquity(ownerSub, num(finalAccount.cash_balance), finalPnl);
  return { ok: true };
}

export interface ForexState {
  account: ForexAccount;
  bot: ForexBotSettings;
  quotes: ForexQuote[];
  positions: ForexPosition[];
  openPositions: ForexPosition[];
  trades: ForexTrade[];
  equity: ForexEquityPoint[];
  advice: ForexAdvice[];
  lastTick: ForexTickResult | null;
  quotesLive: boolean;
}

export async function buildForexState(
  ownerSub: string,
  lastTick: ForexTickResult | null = null,
): Promise<ForexState> {
  await ensureAccount(ownerSub);
  let quotes = await loadQuotes();
  if (quotes.length === 0) quotes = await refreshForexQuotes();

  const [accountRow, botRow, positions, trades, equity] = await Promise.all([
    loadAccountRow(ownerSub),
    loadBotRow(ownerSub),
    listPositions(ownerSub, quotes),
    listTrades(ownerSub),
    listEquity(ownerSub),
  ]);

  const openPositions = positions.filter((p) => p.status === "open");
  const openPnl = openPositions.reduce((sum, p) => sum + (p.unrealizedPnl ?? 0), 0);
  const cash = num(accountRow.cash_balance);
  const equityValue = Math.round((cash + openPnl) * 100) / 100;
  const realizedClosed = positions
    .filter((p) => p.status === "closed")
    .reduce((sum, p) => sum + (p.realizedPnl ?? 0), 0);
  const strategy = botRow.strategy as ForexStrategy;
  const riskPercent = num(botRow.risk_percent);
  const advice = buildAdviceList(strategy, riskPercent, quotes, openPositions, cash, equityValue);

  return {
    account: {
      cash,
      equity: equityValue,
      openPnl: Math.round(openPnl * 100) / 100,
      totalFunded: num(accountRow.total_funded),
      totalWithdrawn: num(accountRow.total_withdrawn),
      realizedPnl: Math.round(realizedClosed * 100) / 100,
    },
    bot: {
      enabled: botRow.enabled,
      strategy,
      riskPercent,
      maxPositions: Number(botRow.max_positions),
      lastTickAt: botRow.last_tick_at ? new Date(botRow.last_tick_at).toISOString() : null,
    },
    quotes,
    positions,
    openPositions,
    trades,
    equity,
    advice,
    lastTick,
    quotesLive: quotes.some((quote) => quote.source === "twelve"),
  };
}

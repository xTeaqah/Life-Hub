import crypto from "node:crypto";
import { addDays } from "../dates";
import { sql } from "../db";
import { todayFor } from "../recurring-todos";
import { modelPortfolio, type ModelPortfolio } from "./funds";
import {
  allocationBy,
  classWeights,
  concentrationWarnings,
  driftFrom,
  priceHoldings,
  quoteKey,
  rebalanceWithContribution,
  summarize,
  type PortfolioSummary,
  type RebalancePlan,
  type Slice,
  type Warning,
} from "./portfolio";
import { explainerEnabled } from "./explain";
import { fetchRate, fetchRawQuote, quotesEnabled, toPounds } from "./quotes";
import { assessReadiness, type ReadinessResult } from "./readiness";
import { profileFor, riskScore, targetAllocation } from "./risk";
import { allowanceUsage, taxYearOf, type AllowanceUsage, type Contribution, type TaxYear } from "./tax";
import type {
  AccountType,
  AssetClass,
  Holding,
  HoldingKind,
  PricedHolding,
  Quote,
  Region,
  RiskAnswers,
  RiskProfileName,
  Target,
  Weights,
} from "./types";

export const QUOTE_TTL_MINUTES = 15;
const MAX_QUOTES_PER_REFRESH = 8;

export interface InvestProfile {
  answers: RiskAnswers;
  score: number;
  profile: RiskProfileName;
  target: Target;
  monthlyContribution: number;
  highInterestDebt: boolean;
}

export interface WatchItem {
  id: string;
  symbol: string;
  exchange: string;
  name: string;
  price: number | null;
  changePercent: number | null;
  fetchedAt: string | null;
}

export interface InvestState {
  today: string;
  quotesEnabled: boolean;
  profile: InvestProfile | null;
  holdings: PricedHolding[];
  summary: PortfolioSummary;
  weights: Weights;
  drift: (Target & { other: number; max: number }) | null;
  classes: Slice[];
  regions: Slice[];
  accounts: Slice[];
  warnings: Warning[];
  rebalance: RebalancePlan | null;
  readiness: ReadinessResult;
  finance: { monthlySpend: number; liquid: number; monthlySurplus: number | null; suggestedMonthly: number | null };
  taxYear: TaxYear;
  allowance: AllowanceUsage;
  contributions: Contribution[];
  model: ModelPortfolio | null;
  watchlist: WatchItem[];
  lastPriceUpdate: string | null;
  explainerEnabled: boolean;
}

interface ProfileRow {
  answers: RiskAnswers;
  score: number;
  profile: RiskProfileName;
  target_equity: number;
  target_bonds: number;
  target_cash: number;
  monthly_contribution: string | number;
  high_interest_debt: boolean;
}

export async function loadProfile(ownerSub: string): Promise<InvestProfile | null> {
  const rows = await sql<ProfileRow>(
    `select answers, score, profile, target_equity, target_bonds, target_cash,
            monthly_contribution, high_interest_debt
     from invest_profile where owner_sub = $1`,
    [ownerSub],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    answers: typeof row.answers === "string" ? JSON.parse(row.answers) : row.answers,
    score: Number(row.score),
    profile: row.profile,
    target: {
      equity: Number(row.target_equity),
      bonds: Number(row.target_bonds),
      cash: Number(row.target_cash),
    },
    monthlyContribution: Number(row.monthly_contribution),
    highInterestDebt: row.high_interest_debt,
  };
}

export interface ProfileInput {
  answers: RiskAnswers;
  monthlyContribution: number;
  highInterestDebt: boolean;
}

export async function saveProfile(ownerSub: string, input: ProfileInput): Promise<void> {
  const score = riskScore(input.answers);
  const target = targetAllocation(input.answers);
  await sql(
    `insert into invest_profile
       (owner_sub, answers, score, profile, target_equity, target_bonds, target_cash,
        monthly_contribution, high_interest_debt, updated_at)
     values ($1, $2::jsonb, $3, $4, $5, $6, $7, $8, $9, now())
     on conflict (owner_sub) do update set
       answers = excluded.answers, score = excluded.score, profile = excluded.profile,
       target_equity = excluded.target_equity, target_bonds = excluded.target_bonds,
       target_cash = excluded.target_cash, monthly_contribution = excluded.monthly_contribution,
       high_interest_debt = excluded.high_interest_debt, updated_at = now()`,
    [
      ownerSub,
      JSON.stringify(input.answers),
      score,
      profileFor(score),
      target.equity,
      target.bonds,
      target.cash,
      input.monthlyContribution,
      input.highInterestDebt,
    ],
  );
}

interface HoldingRow {
  id: string;
  name: string;
  symbol: string;
  exchange: string;
  kind: HoldingKind;
  asset_class: AssetClass;
  region: Region;
  account: AccountType;
  units: string | number;
  avg_cost: string | number;
  manual_price: string | number | null;
}

async function listHoldings(ownerSub: string): Promise<Holding[]> {
  const rows = await sql<HoldingRow>(
    `select id, name, symbol, exchange, kind, asset_class, region, account, units, avg_cost, manual_price
     from invest_holdings where owner_sub = $1 order by created_at asc`,
    [ownerSub],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    symbol: row.symbol,
    exchange: row.exchange,
    kind: row.kind,
    assetClass: row.asset_class,
    region: row.region,
    account: row.account,
    units: Number(row.units),
    avgCost: Number(row.avg_cost),
    manualPrice: row.manual_price === null ? null : Number(row.manual_price),
  }));
}

export interface HoldingInput {
  name: string;
  symbol: string;
  exchange: string;
  kind: HoldingKind;
  assetClass: AssetClass;
  region: Region;
  account: AccountType;
  units: number;
  avgCost: number;
  manualPrice: number | null;
}

export async function createHolding(ownerSub: string, input: HoldingInput): Promise<void> {
  await sql(
    `insert into invest_holdings
       (id, owner_sub, name, symbol, exchange, kind, asset_class, region, account, units, avg_cost, manual_price)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      crypto.randomUUID(),
      ownerSub,
      input.name,
      input.symbol.toUpperCase(),
      input.exchange.toUpperCase(),
      input.kind,
      input.assetClass,
      input.region,
      input.account,
      input.units,
      input.avgCost,
      input.manualPrice,
    ],
  );
}

export async function updateHolding(
  ownerSub: string,
  id: string,
  patch: Partial<Pick<HoldingInput, "name" | "account" | "units" | "avgCost" | "manualPrice">>,
): Promise<void> {
  await sql(
    `update invest_holdings set
       name = coalesce($3, name),
       account = coalesce($4, account),
       units = coalesce($5, units),
       avg_cost = coalesce($6, avg_cost),
       manual_price = case when $7::boolean then $8::numeric else manual_price end
     where id = $1 and owner_sub = $2`,
    [
      id,
      ownerSub,
      patch.name ?? null,
      patch.account ?? null,
      patch.units ?? null,
      patch.avgCost ?? null,
      patch.manualPrice !== undefined,
      patch.manualPrice ?? null,
    ],
  );
}

export async function deleteHolding(ownerSub: string, id: string): Promise<void> {
  await sql("delete from invest_holdings where id = $1 and owner_sub = $2", [id, ownerSub]);
}

interface ContributionRow {
  id: string;
  account: AccountType;
  amount: string | number;
  contributed_on: string;
  note: string;
}

async function listContributions(ownerSub: string, from: string, to: string): Promise<Contribution[]> {
  const rows = await sql<ContributionRow>(
    `select id, account, amount, to_char(contributed_on, 'YYYY-MM-DD') as contributed_on, note
     from invest_contributions
     where owner_sub = $1 and contributed_on >= $2::date and contributed_on <= $3::date
     order by contributed_on desc, created_at desc`,
    [ownerSub, from, to],
  );
  return rows.map((row) => ({
    id: row.id,
    account: row.account,
    amount: Number(row.amount),
    date: row.contributed_on,
    note: row.note,
  }));
}

export async function addContribution(
  ownerSub: string,
  input: { account: AccountType; amount: number; date: string; note: string },
): Promise<void> {
  await sql(
    `insert into invest_contributions (id, owner_sub, account, amount, contributed_on, note)
     values ($1, $2, $3, $4, $5::date, $6)`,
    [crypto.randomUUID(), ownerSub, input.account, input.amount, input.date, input.note],
  );
}

export async function deleteContribution(ownerSub: string, id: string): Promise<void> {
  await sql("delete from invest_contributions where id = $1 and owner_sub = $2", [id, ownerSub]);
}

export async function addWatch(
  ownerSub: string,
  input: { symbol: string; exchange: string; name: string },
): Promise<void> {
  await sql(
    `insert into invest_watchlist (id, owner_sub, symbol, exchange, name)
     values ($1, $2, $3, $4, $5)
     on conflict (owner_sub, symbol, exchange) do nothing`,
    [crypto.randomUUID(), ownerSub, input.symbol.toUpperCase(), input.exchange.toUpperCase(), input.name],
  );
}

export async function deleteWatch(ownerSub: string, id: string): Promise<void> {
  await sql("delete from invest_watchlist where id = $1 and owner_sub = $2", [id, ownerSub]);
}

interface PriceRow {
  symbol: string;
  exchange: string;
  price: string | number;
  change_percent: string | number | null;
  fetched_at: string;
}

async function loadQuotes(): Promise<(Quote & { stale: boolean })[]> {
  const rows = await sql<PriceRow>(
    `select symbol, exchange, price, change_percent, fetched_at from invest_prices where exchange <> 'FX'`,
  );
  const cutoff = Date.now() - QUOTE_TTL_MINUTES * 60_000;
  return rows.map((row) => {
    const fetchedAt = new Date(row.fetched_at).toISOString();
    return {
      symbol: row.symbol,
      exchange: row.exchange,
      price: Number(row.price),
      changePercent: row.change_percent === null ? null : Number(row.change_percent),
      fetchedAt,
      stale: new Date(fetchedAt).getTime() < cutoff,
    };
  });
}

async function upsertPrice(symbol: string, exchange: string, price: number, change: number | null) {
  await sql(
    `insert into invest_prices (symbol, exchange, price, change_percent, fetched_at)
     values ($1, $2, $3, $4, now())
     on conflict (symbol, exchange) do update set
       price = excluded.price, change_percent = excluded.change_percent, fetched_at = now()`,
    [symbol, exchange, price, change],
  );
}

/** Fetches prices that are missing or older than the cache time, a few at a time to respect the free plan. */
export async function refreshQuotes(ownerSub: string): Promise<number> {
  if (!quotesEnabled()) return 0;
  const [holdings, watch, cached] = await Promise.all([
    listHoldings(ownerSub),
    sql<{ symbol: string; exchange: string }>(
      "select symbol, exchange from invest_watchlist where owner_sub = $1",
      [ownerSub],
    ),
    loadQuotes(),
  ]);

  const wanted = new Map<string, { symbol: string; exchange: string }>();
  for (const holding of holdings) {
    if (holding.symbol) wanted.set(quoteKey(holding.symbol, holding.exchange), holding);
  }
  for (const item of watch) wanted.set(quoteKey(item.symbol, item.exchange), item);

  const fresh = new Set(cached.filter((q) => !q.stale).map((q) => quoteKey(q.symbol, q.exchange)));
  const todo = [...wanted.entries()].filter(([key]) => !fresh.has(key)).slice(0, MAX_QUOTES_PER_REFRESH);

  const rates: Record<string, number> = {};
  let updated = 0;
  for (const [, item] of todo) {
    const raw = await fetchRawQuote(item.symbol, item.exchange);
    if (!raw) continue;
    const currency = raw.currency.toUpperCase();
    if (currency && !["GBP", "GBX"].includes(currency) && raw.currency !== "GBp" && !rates[currency]) {
      const rate = await fetchRate(currency);
      if (rate) rates[currency] = rate;
    }
    const price = toPounds(raw, rates);
    if (price === null) continue;
    await upsertPrice(item.symbol.toUpperCase(), item.exchange.toUpperCase(), price, raw.changePercent);
    updated += 1;
  }
  return updated;
}

async function financeBasics(ownerSub: string, today: string) {
  const since = addDays(today, -90);
  const [flow, settings] = await Promise.all([
    sql<{ income: string | null; spend: string | null }>(
      `select
         sum(amount) filter (where type = 'income') as income,
         sum(amount) filter (where type = 'expense' and source = 'personal') as spend
       from finance_transactions where owner_sub = $1 and tx_date > $2::date`,
      [ownerSub, since],
    ),
    sql<{ bank: string | null; cash: string | null }>(
      "select bank_balance as bank, cash_balance as cash from user_settings where owner_sub = $1",
      [ownerSub],
    ),
  ]);
  const monthlySpend = Number(flow[0]?.spend ?? 0) / 3;
  const monthlyIncome = Number(flow[0]?.income ?? 0) / 3;
  const liquid = Number(settings[0]?.bank ?? 0) + Number(settings[0]?.cash ?? 0);
  const hasData = monthlySpend > 0 || monthlyIncome > 0;
  const monthlySurplus = hasData ? monthlyIncome - monthlySpend : null;
  const suggestedMonthly =
    monthlySurplus !== null && monthlySurplus > 0 ? Math.floor(monthlySurplus / 2 / 10) * 10 : null;
  return { monthlySpend, liquid, monthlySurplus, suggestedMonthly };
}

export async function buildInvestState(ownerSub: string): Promise<InvestState> {
  const today = await todayFor(ownerSub);
  const taxYear = taxYearOf(today);

  const [profile, holdings, quotes, contributions, finance, watchRows] = await Promise.all([
    loadProfile(ownerSub),
    listHoldings(ownerSub),
    loadQuotes(),
    listContributions(ownerSub, taxYear.start, taxYear.end),
    financeBasics(ownerSub, today),
    sql<{ id: string; symbol: string; exchange: string; name: string }>(
      "select id, symbol, exchange, name from invest_watchlist where owner_sub = $1 order by created_at asc",
      [ownerSub],
    ),
  ]);

  const priced = priceHoldings(holdings, quotes);
  const weights = classWeights(priced);
  const allowance = allowanceUsage(contributions, taxYear);
  const monthly = profile?.monthlyContribution ?? 0;

  const quoteByKey = new Map(quotes.map((q) => [quoteKey(q.symbol, q.exchange), q]));
  const watchlist: WatchItem[] = watchRows.map((row) => {
    const quote = quoteByKey.get(quoteKey(row.symbol, row.exchange));
    return {
      ...row,
      price: quote?.price ?? null,
      changePercent: quote?.changePercent ?? null,
      fetchedAt: quote?.fetchedAt ?? null,
    };
  });

  const used = new Set(
    holdings.filter((h) => h.symbol).map((h) => quoteKey(h.symbol, h.exchange)),
  );
  watchRows.forEach((w) => used.add(quoteKey(w.symbol, w.exchange)));
  const lastPriceUpdate =
    quotes
      .filter((q) => used.has(quoteKey(q.symbol, q.exchange)))
      .map((q) => q.fetchedAt)
      .sort()
      .at(-1) ?? null;

  return {
    today,
    quotesEnabled: quotesEnabled(),
    profile,
    holdings: priced,
    summary: summarize(priced),
    weights,
    drift: profile && priced.length > 0 ? driftFrom(weights, profile.target) : null,
    classes: allocationBy(priced, (h) => h.assetClass),
    regions: allocationBy(priced, (h) => h.region),
    accounts: allocationBy(priced, (h) => h.account),
    warnings: concentrationWarnings(priced),
    rebalance: profile && priced.length > 0 ? rebalanceWithContribution(priced, profile.target, monthly) : null,
    readiness: assessReadiness({
      monthlySpend: finance.monthlySpend,
      liquid: finance.liquid,
      highInterestDebt: profile?.highInterestDebt ?? false,
      monthlyContribution: monthly,
      isaRemaining: allowance.isaRemaining,
    }),
    finance,
    taxYear,
    allowance,
    contributions,
    model: profile ? modelPortfolio(profile.target) : null,
    watchlist,
    lastPriceUpdate,
    explainerEnabled: explainerEnabled(),
  };
}

import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "../db";
import { parseQuote, toPounds } from "./quotes";
import {
  addContribution,
  addWatch,
  buildInvestState,
  createHolding,
  deleteHolding,
  saveProfile,
  updateHolding,
} from "./store";
import type { HoldingInput } from "./store";

const owner = () => `test-${crypto.randomUUID()}`;

const answers = { horizonYears: 20, drop: "hold", experience: "some", income: "stable" } as const;

const fund = (over: Partial<HoldingInput> = {}): HoldingInput => ({
  name: "Global fund",
  symbol: "",
  exchange: "",
  kind: "fund",
  assetClass: "equity",
  region: "global",
  account: "isa",
  units: 100,
  avgCost: 10,
  manualPrice: null,
  ...over,
});

describe("invest state", () => {
  it("starts empty with no profile", async () => {
    const state = await buildInvestState(owner());
    expect(state.profile).toBeNull();
    expect(state.holdings).toEqual([]);
    expect(state.summary.value).toBe(0);
    expect(state.model).toBeNull();
    expect(state.rebalance).toBeNull();
    expect(state.readiness.level).toBe("go");
  });

  it("saves a profile and works out the target from the answers", async () => {
    const sub = owner();
    await saveProfile(sub, { answers, monthlyContribution: 250, highInterestDebt: false });
    const state = await buildInvestState(sub);
    expect(state.profile).toMatchObject({ profile: "growth", monthlyContribution: 250 });
    const t = state.profile!.target;
    expect(t.equity + t.bonds + t.cash).toBe(100);
    expect(state.model?.lines.length).toBeGreaterThan(0);

    await saveProfile(sub, { answers, monthlyContribution: 400, highInterestDebt: true });
    const again = await buildInvestState(sub);
    expect(again.profile?.monthlyContribution).toBe(400);
    expect(again.readiness.level).toBe("wait");
  });

  it("prices holdings, shows drift and a rebalancing split", async () => {
    const sub = owner();
    await saveProfile(sub, { answers: { ...answers, drop: "sell_some" }, monthlyContribution: 500, highInterestDebt: false });
    await createHolding(sub, fund({ manualPrice: 12 }));
    await createHolding(sub, fund({ name: "Gilts", assetClass: "bonds", region: "uk", units: 10, avgCost: 10 }));

    const state = await buildInvestState(sub);
    expect(state.holdings).toHaveLength(2);
    expect(state.summary.value).toBe(1300);
    expect(state.summary.gain).toBe(200);
    expect(state.drift).not.toBeNull();
    expect(state.rebalance).not.toBeNull();
    const split = state.rebalance!;
    expect(split.equity + split.bonds + split.cash).toBeCloseTo(500, 1);
    expect(state.accounts[0]).toMatchObject({ key: "isa" });
  });

  it("updates and deletes only your own holdings", async () => {
    const mine = owner();
    const theirs = owner();
    await createHolding(mine, fund());
    const id = (await buildInvestState(mine)).holdings[0].id;

    await updateHolding(theirs, id, { units: 1 });
    await deleteHolding(theirs, id);
    expect((await buildInvestState(mine)).holdings).toHaveLength(1);

    await updateHolding(mine, id, { units: 50, manualPrice: 20 });
    expect((await buildInvestState(mine)).summary.value).toBe(1000);
    await updateHolding(mine, id, { manualPrice: null });
    expect((await buildInvestState(mine)).summary.value).toBe(500);
    await deleteHolding(mine, id);
    expect((await buildInvestState(mine)).holdings).toEqual([]);
  });

  it("uses a cached live quote over a typed price", async () => {
    const sub = owner();
    await createHolding(sub, fund({ symbol: "tst1", exchange: "lse", manualPrice: 5, units: 10 }));
    await sql(
      "insert into invest_prices (symbol, exchange, price, change_percent) values ('TST1', 'LSE', 8, 1.5)",
    );
    const state = await buildInvestState(sub);
    expect(state.holdings[0]).toMatchObject({ priceSource: "live", value: 80, changePercent: 1.5 });
    expect(state.lastPriceUpdate).not.toBeNull();
  });

  it("counts contributions in this tax year against the ISA allowance", async () => {
    const sub = owner();
    const today = (await buildInvestState(sub)).today;
    await addContribution(sub, { account: "isa", amount: 3000, date: today, note: "" });
    await addContribution(sub, { account: "lisa", amount: 1000, date: today, note: "bonus" });
    await addContribution(sub, { account: "isa", amount: 500, date: "2001-01-01", note: "old" });
    const state = await buildInvestState(sub);
    expect(state.allowance).toMatchObject({ isaUsed: 4000, isaRemaining: 16000, lisaRemaining: 3000 });
    expect(state.contributions).toHaveLength(2);
  });

  it("keeps a watchlist without duplicates", async () => {
    const sub = owner();
    await addWatch(sub, { symbol: "vwrl", exchange: "lse", name: "All-World" });
    await addWatch(sub, { symbol: "VWRL", exchange: "LSE", name: "All-World" });
    const state = await buildInvestState(sub);
    expect(state.watchlist).toHaveLength(1);
    expect(state.watchlist[0]).toMatchObject({ symbol: "VWRL", price: null });
  });
});

describe("price provider", () => {
  it("reads a good quote and rejects errors", () => {
    expect(parseQuote({ close: "123.45", currency: "GBp", percent_change: "-0.8" })).toEqual({
      price: 123.45,
      currency: "GBp",
      changePercent: -0.8,
    });
    expect(parseQuote({ code: 400, message: "bad", status: "error" })).toBeNull();
    expect(parseQuote({ close: "0" })).toBeNull();
    expect(parseQuote(null)).toBeNull();
  });

  it("turns pence and dollars into pounds", () => {
    expect(toPounds({ price: 5000, currency: "GBp", changePercent: null }, {})).toBe(50);
    expect(toPounds({ price: 50, currency: "GBP", changePercent: null }, {})).toBe(50);
    expect(toPounds({ price: 127, currency: "USD", changePercent: null }, { USD: 1.27 })).toBe(100);
    expect(toPounds({ price: 10, currency: "JPY", changePercent: null }, {})).toBeNull();
  });
});

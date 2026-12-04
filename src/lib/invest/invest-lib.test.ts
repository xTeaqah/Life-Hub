import { describe, expect, it } from "vitest";
import { feeDrag, futureValue } from "./fees";
import { FUND_IDEAS, modelPortfolio } from "./funds";
import {
  allocationBy,
  classWeights,
  concentrationWarnings,
  driftFrom,
  priceHoldings,
  rebalanceWithContribution,
  summarize,
} from "./portfolio";
import { normalizeWeights, portfolioStats, simulate } from "./projection";
import { assessReadiness } from "./readiness";
import { profileFor, riskScore, targetAllocation } from "./risk";
import { stressTest } from "./stress";
import { allowanceUsage, taxYearOf } from "./tax";
import type { Holding, RiskAnswers } from "./types";

const holding = (over: Partial<Holding>): Holding => ({
  id: crypto.randomUUID(),
  name: "Fund",
  symbol: "",
  exchange: "",
  kind: "fund",
  assetClass: "equity",
  region: "global",
  account: "isa",
  units: 10,
  avgCost: 10,
  manualPrice: null,
  ...over,
});

const bold: RiskAnswers = { horizonYears: 25, drop: "buy_more", experience: "lots", income: "stable" };
const nervous: RiskAnswers = { horizonYears: 1, drop: "sell_all", experience: "none", income: "unstable" };

describe("risk profile", () => {
  it("scores bold long-term investors high and nervous short-term ones low", () => {
    expect(riskScore(bold)).toBe(100);
    expect(riskScore(nervous)).toBe(0);
    expect(profileFor(riskScore(bold))).toBe("growth");
    expect(profileFor(riskScore(nervous))).toBe("cautious");
    expect(profileFor(50)).toBe("balanced");
  });

  it("always sums to 100 and keeps short-term money out of shares", () => {
    for (const answers of [bold, nervous, { ...bold, horizonYears: 4 }, { ...bold, horizonYears: 2 }]) {
      const t = targetAllocation(answers);
      expect(t.equity + t.bonds + t.cash).toBe(100);
    }
    expect(targetAllocation(bold).equity).toBe(90);
    expect(targetAllocation({ ...bold, horizonYears: 2 }).equity).toBeLessThanOrEqual(20);
    expect(targetAllocation({ ...bold, horizonYears: 4 }).equity).toBeLessThanOrEqual(40);
    expect(targetAllocation(nervous).equity).toBeLessThan(30);
  });
});

describe("portfolio", () => {
  it("prices from a live quote, then a typed price, then cost", () => {
    const priced = priceHoldings(
      [
        holding({ symbol: "VUSA", exchange: "LSE", units: 10, avgCost: 50 }),
        holding({ units: 5, avgCost: 20, manualPrice: 30 }),
        holding({ units: 2, avgCost: 100 }),
      ],
      [{ symbol: "vusa", exchange: "lse", price: 60, changePercent: 1.2, fetchedAt: "2026-12-04T10:00:00Z" }],
    );
    expect(priced.map((h) => h.priceSource)).toEqual(["live", "manual", "cost"]);
    expect(priced.map((h) => h.value)).toEqual([600, 150, 200]);
    expect(priced[0].gain).toBe(100);
    expect(priced.reduce((sum, h) => sum + h.weight, 0)).toBeCloseTo(100);
    expect(summarize(priced).value).toBe(950);
  });

  it("groups value by class and account", () => {
    const priced = priceHoldings(
      [
        holding({ units: 60, avgCost: 1, assetClass: "equity", account: "isa" }),
        holding({ units: 30, avgCost: 1, assetClass: "bonds", account: "gia" }),
        holding({ units: 10, avgCost: 1, assetClass: "property", account: "gia" }),
      ],
      [],
    );
    expect(classWeights(priced)).toEqual({ equity: 60, bonds: 30, cash: 0, other: 10 });
    expect(allocationBy(priced, (h) => h.account).map((s) => [s.key, s.weight])).toEqual([
      ["isa", 60],
      ["gia", 40],
    ]);
    const drift = driftFrom(classWeights(priced), { equity: 50, bonds: 40, cash: 10 });
    expect(drift.equity).toBe(10);
    expect(drift.max).toBe(10);
  });

  it("sends new money to what is underweight first", () => {
    const priced = priceHoldings([holding({ units: 100, avgCost: 10 })], []);
    const plan = rebalanceWithContribution(priced, { equity: 60, bonds: 40, cash: 0 }, 1000);
    expect(plan).toMatchObject({ equity: 200, bonds: 800, cash: 0 });
    expect(plan.fixesDrift).toBe(true);
  });

  it("scales the split when the money cannot fix the gap", () => {
    const priced = priceHoldings([holding({ units: 1000, avgCost: 10 })], []);
    const plan = rebalanceWithContribution(priced, { equity: 50, bonds: 50, cash: 0 }, 500);
    expect(plan.bonds).toBe(500);
    expect(plan.equity).toBe(0);
    expect(plan.fixesDrift).toBe(false);
  });

  it("splits by target when already balanced", () => {
    const priced = priceHoldings(
      [holding({ units: 60, avgCost: 1 }), holding({ units: 40, avgCost: 1, assetClass: "bonds" })],
      [],
    );
    const plan = rebalanceWithContribution(priced, { equity: 60, bonds: 40, cash: 0 }, 100);
    expect(plan.equity).toBe(60);
    expect(plan.bonds).toBe(40);
  });

  it("warns about concentrated bets", () => {
    const priced = priceHoldings(
      [
        holding({ name: "Acme", kind: "stock", units: 40, avgCost: 1, region: "us" }),
        holding({ name: "World", units: 60, avgCost: 1, region: "global" }),
      ],
      [],
    );
    const titles = concentrationWarnings(priced).map((w) => w.title);
    expect(titles[0]).toContain("Acme is 40%");
    expect(concentrationWarnings(priceHoldings([holding({ units: 10 })], []))).toEqual([]);
    expect(concentrationWarnings([])).toEqual([]);
  });

  it("warns about one region taking over", () => {
    const priced = priceHoldings([holding({ region: "us", units: 90 }), holding({ region: "uk", units: 10 })], []);
    expect(concentrationWarnings(priced).some((w) => w.title.includes("US"))).toBe(true);
  });

  it("measures region share against the whole portfolio", () => {
    const priced = priceHoldings([holding({ region: "global", units: 70 }), holding({ region: "uk", units: 30 })], []);
    expect(concentrationWarnings(priced)).toEqual([]);
  });
});

describe("projection", () => {
  it("has more risk in shares than bonds", () => {
    const shares = portfolioStats({ equity: 1, bonds: 0, cash: 0 });
    const bonds = portfolioStats({ equity: 0, bonds: 1, cash: 0 });
    expect(shares.vol).toBeGreaterThan(bonds.vol);
    expect(shares.mean).toBeGreaterThan(bonds.mean);
    expect(portfolioStats({ equity: 0.5, bonds: 0.5, cash: 0 }).vol).toBeLessThan(
      (shares.vol + bonds.vol) / 2,
    );
  });

  it("normalises weights", () => {
    expect(normalizeWeights({ equity: 30, bonds: 10, cash: 0, other: 10 })).toEqual({
      equity: 0.8,
      bonds: 0.2,
      cash: 0,
    });
    expect(normalizeWeights({ equity: 0, bonds: 0, cash: 0, other: 0 }).cash).toBe(1);
  });

  it("is repeatable and fans out over time", () => {
    const input = { startValue: 1000, monthlyContribution: 200, years: 20, weights: { equity: 0.8, bonds: 0.2, cash: 0 } };
    const a = simulate(input);
    const b = simulate(input);
    expect(a.p50).toEqual(b.p50);
    expect(a.years).toHaveLength(21);
    for (let i = 1; i <= 20; i += 1) {
      expect(a.p10[i]).toBeLessThanOrEqual(a.p50[i]);
      expect(a.p50[i]).toBeLessThanOrEqual(a.p90[i]);
    }
    expect(a.p90[20] - a.p10[20]).toBeGreaterThan(a.p90[5] - a.p10[5]);
    expect(a.contributed[20]).toBe(1000 + 200 * 12 * 20);
    expect(a.chanceOfTarget).toBeNull();
  });

  it("gives a falling chance for higher targets", () => {
    const base = { startValue: 5000, monthlyContribution: 300, years: 15, weights: { equity: 0.7, bonds: 0.3, cash: 0 } };
    const easy = simulate({ ...base, target: 50_000 }).chanceOfTarget ?? 0;
    const hard = simulate({ ...base, target: 120_000 }).chanceOfTarget ?? 0;
    expect(easy).toBeGreaterThan(0.9);
    expect(hard).toBeLessThan(easy);
  });

  it("is a straight line for cash with no contributions", () => {
    const r = simulate({ startValue: 1000, monthlyContribution: 0, years: 5, weights: { equity: 0, bonds: 0, cash: 1 } });
    expect(r.p50[5]).toBeGreaterThan(900);
    expect(r.p50[5]).toBeLessThan(1100);
  });
});

describe("stress, fees and tax", () => {
  it("hurts shares more than bonds in a crash", () => {
    const allShares = stressTest({ equity: 100, bonds: 0, cash: 0, other: 0 }, 10_000);
    const gfc = allShares.find((r) => r.scenario.id === "gfc");
    expect(gfc?.changeAmount).toBe(-4000);
    const mixed = stressTest({ equity: 50, bonds: 50, cash: 0, other: 0 }, 10_000);
    expect(mixed.find((r) => r.scenario.id === "gfc")?.changePercent).toBe(-17.5);
  });

  it("compounds, and shows what fees cost", () => {
    expect(futureValue(1000, 0, 1, 0)).toBe(1000);
    expect(futureValue(0, 100, 1, 0)).toBe(1200);
    const drag = feeDrag(10_000, 300, 25, 0.06, 0.001, 0.015);
    expect(drag.cost).toBeGreaterThan(20_000);
    expect(drag.cheap).toBeGreaterThan(drag.expensive);
  });

  it("finds the UK tax year", () => {
    expect(taxYearOf("2026-12-04")).toMatchObject({ label: "2026/27", start: "2026-04-06", end: "2027-04-05" });
    expect(taxYearOf("2027-04-05").label).toBe("2026/27");
    expect(taxYearOf("2027-04-06").label).toBe("2027/28");
    expect(taxYearOf("2027-03-05").daysLeft).toBe(31);
  });

  it("tracks the ISA allowance, with the Lifetime ISA counting inside it", () => {
    const year = taxYearOf("2026-12-04");
    const usage = allowanceUsage(
      [
        { id: "1", account: "isa", amount: 5000, date: "2026-05-01", note: "" },
        { id: "2", account: "lisa", amount: 1000, date: "2026-06-01", note: "" },
        { id: "3", account: "isa", amount: 9999, date: "2026-03-01", note: "last year" },
        { id: "4", account: "sipp", amount: 2000, date: "2026-07-01", note: "" },
      ],
      year,
    );
    expect(usage).toMatchObject({ isaUsed: 6000, isaRemaining: 14000, lisaRemaining: 3000, sippPaidIn: 2000 });
  });
});

describe("readiness and ideas", () => {
  const base = { monthlySpend: 1000, liquid: 4000, highInterestDebt: false, monthlyContribution: 0, isaRemaining: 20000 };

  it("says wait with debt or under a month of cover", () => {
    expect(assessReadiness({ ...base, highInterestDebt: true }).level).toBe("wait");
    expect(assessReadiness({ ...base, liquid: 500 }).level).toBe("wait");
  });

  it("says start small under three months, and go after", () => {
    expect(assessReadiness({ ...base, liquid: 2000 }).level).toBe("start_small");
    const go = assessReadiness({ ...base, monthlyContribution: 200 });
    expect(go.level).toBe("go");
    expect(go.steps.find((s) => s.id === "emergency")?.status).toBe("done");
    expect(go.steps.find((s) => s.id === "regular")?.status).toBe("done");
  });

  it("copes with no spending data", () => {
    const r = assessReadiness({ ...base, monthlySpend: 0 });
    expect(r.monthsCovered).toBeNull();
    expect(r.level).toBe("go");
  });

  it("builds a model portfolio that matches the target", () => {
    const m = modelPortfolio({ equity: 75, bonds: 25, cash: 0 });
    expect(m.lines.reduce((sum, l) => sum + l.weight, 0)).toBe(100);
    expect(m.blendedFee).toBeGreaterThan(0);
    expect(m.blendedFee).toBeLessThan(0.005);
    expect(m.singleFund?.equityShare).toBe(80);
    expect(modelPortfolio({ equity: 20, bonds: 40, cash: 40 }).singleFund).toBeNull();
    expect(FUND_IDEAS.every((f) => f.fee >= 0 && f.fee < 0.01)).toBe(true);
  });
});

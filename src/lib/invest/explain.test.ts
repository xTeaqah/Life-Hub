import { afterEach, describe, expect, it, vi } from "vitest";
import { allowanceUsage, taxYearOf } from "./tax";
import { assessReadiness } from "./readiness";
import { classWeights, concentrationWarnings, priceHoldings, summarize } from "./portfolio";
import {
  buildExplainerRequest,
  buildFacts,
  explainForOwner,
  explainPlan,
  explainerEnabled,
  parseGeminiText,
  type ExplainInput,
} from "./explain";
import type { Holding } from "./types";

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

function input(): ExplainInput {
  const priced = priceHoldings(
    [
      holding({ name: "Acme Corp", kind: "stock", units: 40, avgCost: 1, region: "us" }),
      holding({ name: "Secret World Fund", units: 60, avgCost: 1, region: "global", account: "sipp" }),
    ],
    [],
  );
  const taxYear = taxYearOf("2026-12-04");
  return {
    today: "2026-12-04",
    profile: {
      answers: { horizonYears: 20, drop: "hold", experience: "some", income: "stable" },
      score: 62,
      profile: "balanced",
      target: { equity: 60, bonds: 30, cash: 10 },
      monthlyContribution: 300,
      highInterestDebt: false,
    },
    holdings: priced,
    summary: summarize(priced),
    weights: classWeights(priced),
    warnings: concentrationWarnings(priced),
    readiness: assessReadiness({
      monthlySpend: 2000,
      liquid: 9000,
      highInterestDebt: false,
      monthlyContribution: 300,
      isaRemaining: 20000,
    }),
    taxYear,
    allowance: allowanceUsage([], taxYear),
  };
}

describe("explainer facts", () => {
  it("keeps fund names, tickers and account names out of what the model sees", () => {
    const text = JSON.stringify(buildFacts(input()));
    expect(text).not.toContain("Acme");
    expect(text).not.toContain("Secret World");
    expect(text).not.toContain("sipp");
  });

  it("reports the current mix, target and drift as whole numbers", () => {
    const facts = buildFacts(input());
    expect(facts.profile.targetMix).toEqual({ shares: 60, bonds: 30, cash: 10 });
    expect(facts.currentMix).toEqual({ shares: 100, bonds: 0, cash: 0 });
    expect(facts.driftPoints).toBe(40);
    expect(facts.regionShares).toEqual({ us: 40 });
    expect(Number.isInteger(facts.projection.typicalValue)).toBe(true);
    expect(facts.stressTests).toHaveLength(4);
  });

  it("builds a system prompt that forbids invented figures and product picks", () => {
    const request = buildExplainerRequest(buildFacts(input()));
    expect(request.system).toContain("Never invent figures");
    expect(request.system).toContain("Do not tell the person to buy or sell");
    expect(JSON.parse(request.user).profile.name).toBe("balanced");
  });
});

describe("explainer model call", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is disabled without a Google key and never calls out", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "");
    const fetcher = vi.fn();
    expect(explainerEnabled()).toBe(false);
    expect(await explainPlan(buildFacts(input()), fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends the key in a header, not the URL, and joins the returned text", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-key-123");
    const fetcher = vi.fn(async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: "Your mix is " }, { text: "close to target." }] } }] }),
    );
    const text = await explainPlan(buildFacts(input()), fetcher);
    expect(text).toBe("Your mix is close to target.");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("test-key-123");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key-123");
  });

  it("returns null when the model call fails or returns nothing usable", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-key-123");
    const failing = vi.fn(async () => new Response("nope", { status: 500 }));
    expect(await explainPlan(buildFacts(input()), failing)).toBeNull();
    const empty = vi.fn(async () => Response.json({ candidates: [] }));
    expect(await explainPlan(buildFacts(input()), empty)).toBeNull();
  });

  it("reuses a recent answer for the same owner and plan", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-key-123");
    const owner = `owner-${crypto.randomUUID()}`;
    const facts = buildFacts(input());
    const fetcher = vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text: "Hi" }] } }] }));
    expect(await explainForOwner(owner, facts, fetcher)).toBe("Hi");
    expect(await explainForOwner(owner, facts, fetcher)).toBe("Hi");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("parses only text parts from a Gemini response", () => {
    expect(parseGeminiText(null)).toBeNull();
    expect(parseGeminiText({ candidates: [{ content: { parts: [{ text: "  " }] } }] })).toBeNull();
    expect(parseGeminiText({ candidates: [{ content: { parts: [{ text: "ok" }] } }] })).toBe("ok");
  });
});

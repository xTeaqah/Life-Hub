import crypto from "node:crypto";
import { feeDrag } from "./fees";
import { normalizeWeights, simulate } from "./projection";
import { stressTest } from "./stress";
import { ALLOWANCES } from "./tax";
import type { InvestProfile, InvestState } from "./store";
import type { Target, Weights } from "./types";

export type ExplainInput = Pick<
  InvestState,
  "today" | "holdings" | "summary" | "weights" | "warnings" | "readiness" | "taxYear" | "allowance"
> & { profile: InvestProfile };

export interface MixPercent {
  shares: number;
  bonds: number;
  cash: number;
}

/** Numbers and plain statements only: no fund names, account names or holding details leave the server. */
export interface PlanFacts {
  asOf: string;
  profile: { name: string; score: number; monthlyInvestment: number; targetMix: MixPercent };
  holdings: { count: number; value: number; paidIn: number; gainPercent: number | null };
  currentMix: MixPercent;
  driftPoints: number;
  regionShares: Record<string, number>;
  warnings: string[];
  readiness: { level: string; headline: string; steps: { title: string; done: boolean }[] };
  taxYear: { label: string; daysLeft: number; isaUsed: number; isaLimit: number; lisaUsed: number; lisaLimit: number };
  projection: {
    years: number;
    typicalValue: number;
    likelyLow: number;
    likelyHigh: number;
    paidIn: number;
    expectedRealReturnPercent: number;
    typicalYearlySwingPercent: number;
  };
  stressTests: { name: string; period: string; changePercent: number }[];
  fees: { years: number; assumedReturnPercent: number; lowFeePercent: number; highFeePercent: number; extraCost: number };
}

const PROJECTION_YEARS = 20;
const FEE_CHECK = { years: 25, grossReturn: 0.06, lowFee: 0.002, highFee: 0.015 };
const CACHE_MS = 6 * 60 * 60 * 1000;
const CACHE_LIMIT = 500;
const GEMINI_TIMEOUT_MS = 20_000;
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export const EXPLAINER_INSTRUCTIONS = `You are a calm, plain-English investing tutor inside a personal finance app for someone in the UK.
You receive a JSON summary of one person's plan. A deterministic engine calculated every number in it.

Rules:
- Use only the numbers and facts in the JSON. Never invent figures, funds, returns, fees or tax rules.
- Do not tell the person to buy or sell any specific product, and do not promise returns.
- Explain what the numbers mean for them, then suggest up to three sensible next steps (for example rebalancing with new money, checking the emergency fund, or using the ISA allowance before the tax year ends).
- Mention a tax-free wrapper (ISA, Lifetime ISA or pension) only where the JSON makes it relevant.
- Use British English and pounds sterling. Keep it under 180 words, in short paragraphs or a brief list.
- End with one sentence saying this is education, not regulated financial advice.`;

export function explainerEnabled(): boolean {
  return Boolean(process.env.GOOGLE_API_KEY?.trim());
}

const round0 = (value: number) => Math.round(value);
const round1 = (value: number) => Math.round(value * 10) / 10;

function mixPercent(weights: { equity: number; bonds: number; cash: number }): MixPercent {
  return { shares: round0(weights.equity), bonds: round0(weights.bonds), cash: round0(weights.cash) };
}

export function buildFacts(input: ExplainInput): PlanFacts {
  const { profile, holdings, summary, weights, warnings, readiness, taxYear, allowance, today } = input;
  const target: Target = profile.target;
  const mix: Weights = holdings.length > 0 ? weights : { ...target, other: 0 };
  const share = normalizeWeights(mix);
  const current = { equity: share.equity * 100, bonds: share.bonds * 100, cash: share.cash * 100 };
  const currentMix = mixPercent(current);
  const targetMix = mixPercent(target);
  const driftPoints = round0(
    Math.max(
      Math.abs(current.equity - target.equity),
      Math.abs(current.bonds - target.bonds),
      Math.abs(current.cash - target.cash),
    ),
  );

  const regionTotals = new Map<string, number>();
  for (const holding of holdings) {
    if (holding.region === "global" || holding.region === "none") continue;
    regionTotals.set(holding.region, (regionTotals.get(holding.region) ?? 0) + holding.weight);
  }

  const projection = simulate({
    startValue: summary.value,
    monthlyContribution: profile.monthlyContribution,
    years: PROJECTION_YEARS,
    weights: share,
    runs: 1200,
  });
  const last = projection.years.length - 1;

  const fees = feeDrag(
    summary.value,
    profile.monthlyContribution,
    FEE_CHECK.years,
    FEE_CHECK.grossReturn,
    FEE_CHECK.lowFee,
    FEE_CHECK.highFee,
  );

  return {
    asOf: today,
    profile: {
      name: profile.profile,
      score: profile.score,
      monthlyInvestment: round0(profile.monthlyContribution),
      targetMix,
    },
    holdings: {
      count: holdings.length,
      value: round0(summary.value),
      paidIn: round0(summary.cost),
      gainPercent: summary.gainPercent === null ? null : round1(summary.gainPercent),
    },
    currentMix,
    driftPoints,
    regionShares: Object.fromEntries([...regionTotals.entries()].map(([key, value]) => [key, round0(value)])),
    warnings: warnings.map((warning) => `${warning.level}: ${warning.detail}`),
    readiness: {
      level: readiness.level,
      headline: readiness.headline,
      steps: readiness.steps.map((step) => ({ title: step.title, done: step.status === "done" })),
    },
    taxYear: {
      label: taxYear.label,
      daysLeft: taxYear.daysLeft,
      isaUsed: round0(allowance.isaUsed),
      isaLimit: ALLOWANCES.isa,
      lisaUsed: round0(allowance.lisaUsed),
      lisaLimit: ALLOWANCES.lisa,
    },
    projection: {
      years: PROJECTION_YEARS,
      typicalValue: round0(projection.p50[last]),
      likelyLow: round0(projection.p10[last]),
      likelyHigh: round0(projection.p90[last]),
      paidIn: round0(projection.contributed[last]),
      expectedRealReturnPercent: round1(projection.stats.mean * 100),
      typicalYearlySwingPercent: round0(projection.stats.vol * 100),
    },
    stressTests: stressTest(mix, 1).map((result) => ({
      name: result.scenario.name,
      period: result.scenario.period,
      changePercent: round0(result.changePercent),
    })),
    fees: {
      years: FEE_CHECK.years,
      assumedReturnPercent: FEE_CHECK.grossReturn * 100,
      lowFeePercent: FEE_CHECK.lowFee * 100,
      highFeePercent: FEE_CHECK.highFee * 100,
      extraCost: round0(fees.cost),
    },
  };
}

export function buildExplainerRequest(facts: PlanFacts) {
  return { system: EXPLAINER_INSTRUCTIONS, user: JSON.stringify(facts, null, 2) };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

export function parseGeminiText(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const parts = (json as GeminiResponse).candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((part) => part.text ?? "").join("").trim();
  return text === "" ? null : text;
}

export type ExplainFetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function explainPlan(
  facts: PlanFacts,
  fetcher: ExplainFetcher = (url, init) => fetch(url, init),
): Promise<string | null> {
  const key = process.env.GOOGLE_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const { system, user } = buildExplainerRequest(facts);

  try {
    const response = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
        }),
      },
    );
    if (!response.ok) return null;
    return parseGeminiText(await response.json());
  } catch {
    return null;
  }
}

const cache = new Map<string, { text: string; at: number }>();

/** Same plan asked again within a few hours reuses the last answer, which keeps repeat clicks cheap. */
export async function explainForOwner(
  ownerSub: string,
  facts: PlanFacts,
  fetcher?: ExplainFetcher,
): Promise<string | null> {
  const key = crypto.createHash("sha256").update(ownerSub).update("\n").update(JSON.stringify(facts)).digest("hex");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.text;

  const text = await explainPlan(facts, fetcher);
  if (text) {
    cache.set(key, { text, at: Date.now() });
    if (cache.size > CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  }
  return text;
}

import type { RiskAnswers, RiskProfileName, Target } from "./types";

const HORIZON_POINTS: [number, number][] = [
  [2, 0],
  [5, 10],
  [10, 25],
  [20, 35],
  [Infinity, 40],
];
const DROP_POINTS: Record<RiskAnswers["drop"], number> = {
  sell_all: 0,
  sell_some: 10,
  hold: 25,
  buy_more: 35,
};
const EXPERIENCE_POINTS: Record<RiskAnswers["experience"], number> = { none: 0, some: 8, lots: 15 };
const INCOME_POINTS: Record<RiskAnswers["income"], number> = { unstable: 0, stable: 10 };

/** 0 to 100: how much risk you can both afford to take and stomach. */
export function riskScore(answers: RiskAnswers): number {
  const horizon = HORIZON_POINTS.find(([limit]) => answers.horizonYears < limit)?.[1] ?? 40;
  return (
    horizon +
    DROP_POINTS[answers.drop] +
    EXPERIENCE_POINTS[answers.experience] +
    INCOME_POINTS[answers.income]
  );
}

export function profileFor(score: number): RiskProfileName {
  if (score < 35) return "cautious";
  if (score < 65) return "balanced";
  return "growth";
}

export const PROFILE_BLURB: Record<RiskProfileName, string> = {
  cautious: "You value stability. Smaller swings, slower growth.",
  balanced: "A mix of growth and stability. Expect some bumpy years.",
  growth: "You can ride out big drops for higher long-run growth.",
};

function roundTo5(value: number): number {
  return Math.round(value / 5) * 5;
}

/**
 * Turns the answers into a split between shares, bonds and cash.
 * Money needed within a few years is kept out of shares however brave you feel.
 */
export function targetAllocation(answers: RiskAnswers): Target {
  const score = riskScore(answers);
  let equity = roundTo5(Math.min(90, Math.max(10, 20 + score * 0.7)));
  if (answers.horizonYears < 3) equity = Math.min(equity, 20);
  else if (answers.horizonYears < 5) equity = Math.min(equity, 40);

  const rest = 100 - equity;
  const bondShare = answers.horizonYears < 3 ? 0.4 : 0.8;
  const bonds = roundTo5(rest * bondShare);
  return { equity, bonds, cash: 100 - equity - bonds };
}

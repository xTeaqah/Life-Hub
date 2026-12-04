import type { Weights } from "./types";

export interface Scenario {
  id: string;
  name: string;
  period: string;
  /** Rough peak-to-trough change in percent, rounded for illustration. */
  equity: number;
  bonds: number;
}

export const SCENARIOS: Scenario[] = [
  { id: "dotcom", name: "Dot-com crash", period: "2000 to 2002", equity: -45, bonds: 15 },
  { id: "gfc", name: "Financial crisis", period: "2007 to 2009", equity: -40, bonds: 5 },
  { id: "covid", name: "Covid crash", period: "Feb to Mar 2020", equity: -28, bonds: -3 },
  { id: "rates", name: "Rising rates", period: "2022", equity: -18, bonds: -17 },
];

export interface StressResult {
  scenario: Scenario;
  changePercent: number;
  changeAmount: number;
}

export function stressTest(weights: Weights, value: number): StressResult[] {
  const equity = (weights.equity + weights.other) / 100;
  const bonds = weights.bonds / 100;
  return SCENARIOS.map((scenario) => {
    const changePercent = equity * scenario.equity + bonds * scenario.bonds;
    return { scenario, changePercent, changeAmount: (changePercent / 100) * value };
  });
}

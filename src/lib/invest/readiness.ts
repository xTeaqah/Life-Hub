export interface ReadinessInput {
  monthlySpend: number;
  liquid: number;
  highInterestDebt: boolean;
  monthlyContribution: number;
  isaRemaining: number;
}

export type StepStatus = "done" | "todo" | "info";

export interface Step {
  id: string;
  title: string;
  detail: string;
  status: StepStatus;
}

export type Readiness = "wait" | "start_small" | "go";

export interface ReadinessResult {
  level: Readiness;
  monthsCovered: number | null;
  steps: Step[];
  headline: string;
}

function pounds(value: number): string {
  return `£${Math.round(value).toLocaleString("en-GB")}`;
}

export function assessReadiness(input: ReadinessInput): ReadinessResult {
  const months = input.monthlySpend > 0 ? input.liquid / input.monthlySpend : null;

  let level: Readiness = "go";
  if (input.highInterestDebt || (months !== null && months < 1)) level = "wait";
  else if (months !== null && months < 3) level = "start_small";

  const steps: Step[] = [
    {
      id: "emergency",
      title: "Build an emergency fund",
      status: months !== null && months >= 3 ? "done" : "todo",
      detail:
        months === null
          ? "Add your spending to Finances to see how many months your bank and cash would cover. Aim for 3 to 6."
          : `Your bank and cash cover about ${months.toFixed(1)} months of spending. Aim for 3 to 6 before investing much.`,
    },
    {
      id: "debt",
      title: "Clear high-interest debt",
      status: input.highInterestDebt ? "todo" : "done",
      detail: input.highInterestDebt
        ? "Paying off a card charging 20% or more is a better, guaranteed return than investing."
        : "No expensive debt. Nothing is holding you back here.",
    },
    {
      id: "wrapper",
      title: "Use your tax-free allowance",
      status: input.isaRemaining <= 0 ? "done" : "todo",
      detail:
        input.isaRemaining <= 0
          ? "You have used this year's ISA allowance."
          : `${pounds(input.isaRemaining)} of this year's ISA allowance is left. Money inside an ISA grows free of UK tax.`,
    },
    {
      id: "regular",
      title: "Invest a set amount every month",
      status: input.monthlyContribution > 0 ? "done" : "todo",
      detail:
        input.monthlyContribution > 0
          ? `${pounds(input.monthlyContribution)} a month, on autopilot.`
          : "A fixed monthly amount beats trying to time the market.",
    },
    {
      id: "review",
      title: "Check your mix once a year",
      status: "info",
      detail: "Rebalance back to your target using new money first, so you rarely need to sell.",
    },
  ];

  const headline =
    level === "wait"
      ? "Sort the basics first. Investing is not the next step yet."
      : level === "start_small"
        ? "You can start small while you keep building your emergency fund."
        : "The foundations look solid. You are ready to invest.";

  return { level, monthsCovered: months, steps, headline };
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { gbp, Field } from "./shared";
import type { RiskAnswers } from "@/lib/invest/types";

export interface QuizValue {
  answers: RiskAnswers;
  monthlyContribution: number;
  highInterestDebt: boolean;
}

const HORIZONS = [
  { label: "Under 3 years", value: 2 },
  { label: "3 to 5 years", value: 4 },
  { label: "5 to 10 years", value: 7 },
  { label: "10 to 20 years", value: 15 },
  { label: "20 years or more", value: 25 },
];

const DROPS: { label: string; value: RiskAnswers["drop"] }[] = [
  { label: "Sell everything", value: "sell_all" },
  { label: "Sell some", value: "sell_some" },
  { label: "Do nothing", value: "hold" },
  { label: "Buy more", value: "buy_more" },
];

const EXPERIENCE: { label: string; value: RiskAnswers["experience"] }[] = [
  { label: "New to this", value: "none" },
  { label: "Some", value: "some" },
  { label: "Experienced", value: "lots" },
];

const INCOME: { label: string; value: RiskAnswers["income"] }[] = [
  { label: "Up and down (shifts, freelance)", value: "unstable" },
  { label: "Steady", value: "stable" },
];

function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              value === option.value
                ? "border-foreground bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function RiskQuiz({
  initial,
  suggestedMonthly,
  busy,
  submitLabel,
  onSubmit,
}: {
  initial?: QuizValue;
  suggestedMonthly: number | null;
  busy: boolean;
  submitLabel: string;
  onSubmit: (value: QuizValue) => Promise<void>;
}) {
  const [answers, setAnswers] = useState<RiskAnswers>(
    initial?.answers ?? { horizonYears: 15, drop: "hold", experience: "some", income: "stable" },
  );
  const [monthly, setMonthly] = useState(String(initial?.monthlyContribution ?? ""));
  const [debt, setDebt] = useState(initial?.highInterestDebt ?? false);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit({
          answers,
          monthlyContribution: Math.max(0, Number(monthly) || 0),
          highInterestDebt: debt,
        });
      }}
    >
      <Choices
        label="When will you need this money?"
        options={HORIZONS}
        value={answers.horizonYears}
        onChange={(horizonYears) => setAnswers({ ...answers, horizonYears })}
      />
      <Choices
        label="Your investments drop 20% in a month. You…"
        options={DROPS}
        value={answers.drop}
        onChange={(drop) => setAnswers({ ...answers, drop })}
      />
      <Choices
        label="Investing experience"
        options={EXPERIENCE}
        value={answers.experience}
        onChange={(experience) => setAnswers({ ...answers, experience })}
      />
      <Choices
        label="Your income"
        options={INCOME}
        value={answers.income}
        onChange={(income) => setAnswers({ ...answers, income })}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Invest each month (£)"
          hint={
            suggestedMonthly !== null
              ? `Half your average monthly surplus would be about ${gbp(suggestedMonthly)}.`
              : undefined
          }
        >
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
            placeholder="0"
            aria-label="Monthly investment"
          />
        </Field>
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <Label htmlFor="debt-switch" className="text-sm">
            I owe on cards or loans charging 20%+
          </Label>
          <Switch id="debt-switch" checked={debt} onCheckedChange={setDebt} />
        </div>
      </div>

      <Button type="submit" disabled={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Settings2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PROFILE_BLURB } from "@/lib/invest/risk";
import type { InvestState } from "@/lib/invest/store";
import type { AccountType } from "@/lib/invest/types";
import { ProjectionCard, RiskCard, ThisMonthCard } from "./analysis";
import { ExplainerCard } from "./explainer";
import { IdeasCard, ReadinessCard, TaxCard, WatchlistCard } from "./planning";
import { PortfolioCard, type HoldingPatch, type HoldingPayload } from "./portfolio";
import { RiskQuiz, type QuizValue } from "./quiz";
import { CLASS_COLOR, Disclaimer, TargetBar, gbp } from "./shared";

const PROFILE_LABEL = { cautious: "Cautious", balanced: "Balanced", growth: "Growth" } as const;

export function InvestPanel() {
  const [state, setState] = useState<InvestState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editPlan, setEditPlan] = useState(false);
  const started = useRef(false);

  const call = useCallback(async (url: string, method: string, body?: unknown): Promise<InvestState | null> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        cache: "no-store",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Something went wrong. Please try again.");
      }
      const next = (await res.json()) as InvestState;
      setState(next);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const first = await call("/api/invest", "GET");
      if (first?.quotesEnabled && (first.holdings.some((h) => h.symbol) || first.watchlist.length > 0)) {
        await call("/api/invest/refresh", "POST");
      }
    })();
  }, [call]);

  if (!state) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground" role="status">
        {error ?? "Loading your investing plan..."}
      </p>
    );
  }

  async function saveQuiz(value: QuizValue) {
    const next = await call("/api/invest/profile", "PUT", value);
    if (next) setEditPlan(false);
  }

  const errorBanner = error && (
    <p className="rounded-lg border border-red-500/40 bg-red-500/5 p-3 text-sm text-red-700 dark:text-red-400" role="alert">
      {error}
    </p>
  );

  if (!state.profile) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Card>
          <CardContent className="space-y-2 pt-5">
            <p className="flex items-center gap-2 text-lg font-semibold">
              <Sparkles className="size-5 text-emerald-600" />
              Build your investing plan
            </p>
            <p className="text-sm text-muted-foreground">
              Answer a few questions and we will work out a sensible mix of shares, bonds and cash for you, then
              track your holdings, test them against past crashes, and show where your money could go. UK
              tax-free accounts (ISA, Lifetime ISA, pension) are built in.
            </p>
          </CardContent>
        </Card>
        {errorBanner}
        <RiskQuiz
          suggestedMonthly={state.finance.suggestedMonthly}
          busy={busy}
          submitLabel="Create my plan"
          onSubmit={saveQuiz}
        />
        <Disclaimer />
      </div>
    );
  }

  const { profile } = state;

  return (
    <div className="space-y-6" data-testid="invest-panel">
      {errorBanner}

      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                {PROFILE_LABEL[profile.profile]} investor
                <Badge variant="secondary" data-testid="invest-score">Score {profile.score}/100</Badge>
              </p>
              <p className="text-sm text-muted-foreground">{PROFILE_BLURB[profile.profile]}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Investing {gbp(profile.monthlyContribution)} a month
                {state.lastPriceUpdate && ` · prices updated ${new Date(state.lastPriceUpdate).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={() => setEditPlan(true)}>
              <Settings2 className="size-4" />
              Edit plan
            </Button>
          </div>
          <div className="space-y-2">
            <TargetBar label="Shares" value={profile.target.equity} color={CLASS_COLOR.equity} />
            <TargetBar label="Bonds" value={profile.target.bonds} color={CLASS_COLOR.bonds} />
            <TargetBar label="Cash" value={profile.target.cash} color={CLASS_COLOR.cash} />
          </div>
          <p className="text-xs text-muted-foreground">Your target mix</p>
        </CardContent>
      </Card>

      {state.explainerEnabled && <ExplainerCard hasHoldings={state.holdings.length > 0} />}

      <ReadinessCard state={state} />

      <PortfolioCard
        state={state}
        busy={busy}
        onAdd={async (payload: HoldingPayload) => void (await call("/api/invest/holdings", "POST", payload))}
        onUpdate={async (id: string, patch: HoldingPatch) => void (await call(`/api/invest/holdings/${id}`, "PATCH", patch))}
        onDelete={async (id: string) => void (await call(`/api/invest/holdings/${id}`, "DELETE"))}
        onRefresh={async () => void (await call("/api/invest/refresh", "POST"))}
      />

      <ThisMonthCard state={state} />
      <ProjectionCard key={`${state.summary.value}-${profile.monthlyContribution}`} state={state} />
      <RiskCard state={state} />

      <TaxCard
        state={state}
        busy={busy}
        onAdd={async (payload: { account: AccountType; amount: number; date: string; note: string }) =>
          void (await call("/api/invest/contributions", "POST", payload))
        }
        onDelete={async (id: string) => void (await call(`/api/invest/contributions/${id}`, "DELETE"))}
      />

      <IdeasCard state={state} />

      <WatchlistCard
        state={state}
        busy={busy}
        onAdd={async (payload) => void (await call("/api/invest/watchlist", "POST", payload))}
        onDelete={async (id: string) => void (await call(`/api/invest/watchlist/${id}`, "DELETE"))}
      />

      <Disclaimer />

      <Dialog open={editPlan} onOpenChange={setEditPlan}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit your plan</DialogTitle>
            <DialogDescription>Change your answers and your target mix updates.</DialogDescription>
          </DialogHeader>
          <RiskQuiz
            initial={{ answers: profile.answers, monthlyContribution: profile.monthlyContribution, highInterestDebt: profile.highInterestDebt }}
            suggestedMonthly={state.finance.suggestedMonthly}
            busy={busy}
            submitLabel="Save plan"
            onSubmit={saveQuiz}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

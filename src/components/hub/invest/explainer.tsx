"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SectionTitle } from "./shared";

export function ExplainerCard({ hasHoldings }: { hasHoldings: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function explain() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/invest/explain", { method: "POST", cache: "no-store" });
      const data = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!res.ok || !data?.text) {
        throw new Error(data?.error ?? "Something went wrong. Please try again.");
      }
      setText(data.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-3" aria-label="Plan explanation">
      <SectionTitle icon={<Sparkles className="size-4" />} title="Explain my plan" />
      <Card>
        <CardContent className="space-y-3 pt-4">
          {text ? (
            <p className="whitespace-pre-line text-sm leading-relaxed" data-testid="plan-explanation">
              {text}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Get a plain-English reading of your numbers: what they mean and what to look at next.
            </p>
          )}
          {error && (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-muted-foreground">
              Written by an AI from the numbers above only. Not advice.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || !hasHoldings}
              onClick={() => void explain()}
              className="shrink-0"
            >
              {loading ? "Thinking..." : text ? "Explain again" : "Explain my plan"}
            </Button>
          </div>
          {!hasHoldings && (
            <p className="text-xs text-muted-foreground">Add a holding first so there is something to explain.</p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

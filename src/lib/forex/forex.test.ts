import { describe, expect, it } from "vitest";
import {
  listSignals,
  pickSignals,
  positionPnl,
  shouldCloseAtMark,
  signalForQuote,
  sizeNotional,
  stopTakePrices,
} from "./bot";
import { demoQuote } from "./quotes";
import type { ForexQuote } from "./types";

describe("forex bot math", () => {
  it("computes long and short pnl from notional", () => {
    expect(positionPnl("long", 1000, 1.1, 1.21)).toBe(100);
    expect(positionPnl("short", 1000, 1.1, 1.21)).toBe(-100);
  });

  it("sizes risk as a damped percent of equity", () => {
    expect(sizeNotional(10_000, 2, 0)).toBe(200);
    expect(sizeNotional(10_000, 2, 2)).toBeLessThan(200);
  });

  it("honours stop and take levels", () => {
    const levels = stopTakePrices("long", 100, 1, 2);
    expect(levels.stopLoss).toBeCloseTo(99);
    expect(levels.takeProfit).toBeCloseTo(102);
    expect(shouldCloseAtMark("long", 98.5, levels.stopLoss, levels.takeProfit)).toBe("stop");
    expect(shouldCloseAtMark("long", 102.5, levels.stopLoss, levels.takeProfit)).toBe("take");
  });

  it("emits momentum and mean-reversion signals", () => {
    const up: ForexQuote = {
      pair: "EUR/USD",
      price: 1.1,
      changePercent: 0.4,
      source: "demo",
      fetchedAt: new Date().toISOString(),
    };
    expect(signalForQuote("momentum", up)?.side).toBe("long");
    expect(signalForQuote("mean_reversion", up)?.side).toBe("short");
    expect(signalForQuote("balanced", { ...up, changePercent: 0.05 })).toBeNull();
  });

  it("skips pairs that are already open", () => {
    const quotes = FOREX_DEMO_QUOTES();
    const signals = pickSignals("momentum", quotes, new Set(["EUR/USD"]), 2);
    expect(signals.every((signal) => signal.pair !== "EUR/USD")).toBe(true);
  });

  it("lists advice-ready signals including open pairs", () => {
    const quotes = FOREX_DEMO_QUOTES();
    const listed = listSignals("momentum", quotes);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed[0]?.signal.pair).toBeTruthy();
  });
});

describe("demo quotes", () => {
  it("returns a positive price for each major pair", () => {
    const quote = demoQuote("GBP/USD");
    expect(quote.price).toBeGreaterThan(0);
    expect(quote.source).toBe("demo");
  });
});

function FOREX_DEMO_QUOTES(): ForexQuote[] {
  return [
    { ...demoQuote("EUR/USD"), changePercent: 0.5 },
    { ...demoQuote("GBP/USD"), changePercent: -0.4 },
    { ...demoQuote("USD/JPY"), changePercent: 0.02 },
  ];
}

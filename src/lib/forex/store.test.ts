import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "../db";
import { buildForexState, fundAccount, runBotTick, updateBot } from "./store";

const owner = () => `forex-${crypto.randomUUID()}`;

async function seedOwner(sub: string) {
  await sql(
    `insert into user_settings (owner_sub, display_name, currency)
     values ($1, 'Jack', 'GBP')
     on conflict (owner_sub) do nothing`,
    [sub],
  );
}

describe("forex store", () => {
  it("funds paper cash and can run a bot tick", async () => {
    const sub = owner();
    await seedOwner(sub);
    await fundAccount(sub, 1000);
    let state = await buildForexState(sub);
    expect(state.account.cash).toBe(1000);
    expect(state.account.equity).toBe(1000);

    await updateBot(sub, { enabled: true, strategy: "momentum", riskPercent: 5, maxPositions: 3 });
    const tick = await runBotTick(sub);
    state = await buildForexState(sub, tick);
    expect(state.quotes.length).toBeGreaterThan(0);
    expect(state.equity.length).toBeGreaterThan(0);
    expect(state.bot.enabled).toBe(true);
  });
});

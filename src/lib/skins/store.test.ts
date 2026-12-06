import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "../db";
import {
  buildSkinsState,
  createSkinHolding,
  deleteSkinHolding,
  updateSkinHolding,
} from "./store";

const owner = () => `skins-${crypto.randomUUID()}`;

async function seedOwner(sub: string) {
  await sql(
    `insert into user_settings (owner_sub, display_name, currency)
     values ($1, 'Jack', 'GBP')
     on conflict (owner_sub) do nothing`,
    [sub],
  );
}

describe("skins store", () => {
  it("creates, prices from cost, updates and deletes holdings", async () => {
    const sub = owner();
    await seedOwner(sub);

    await createSkinHolding(sub, {
      marketHashName: "AK-47 | Redline (Field-Tested)",
      quantity: 2,
      avgCost: 15,
    });

    let state = await buildSkinsState(sub, "GBP");
    expect(state.holdings).toHaveLength(1);
    expect(state.summary.value).toBe(30);
    expect(state.holdings[0]?.exterior).toBe("Field-Tested");
    expect(state.holdings[0]?.priceSource).toBe("cost");

    const id = state.holdings[0]!.id;
    await updateSkinHolding(sub, id, { manualPrice: 20, quantity: 1 });
    state = await buildSkinsState(sub, "GBP");
    expect(state.summary.value).toBe(20);
    expect(state.holdings[0]?.priceSource).toBe("manual");

    await deleteSkinHolding(sub, id);
    state = await buildSkinsState(sub, "GBP");
    expect(state.holdings).toEqual([]);
  });
});

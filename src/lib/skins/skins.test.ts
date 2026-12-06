import { describe, expect, it } from "vitest";
import {
  exteriorFromHashName,
  extractSteamId,
  isSteamId64,
  parseInventory,
  partnerFromTradeUrl,
  sanitizeSteamInput,
  steamIdFromPartner,
} from "./inventory";
import { classifySkin } from "./classify";
import {
  buildSkinAnalytics,
  concentrationWarnings,
  priceSkins,
  steamNetProceeds,
  summarizeSkins,
} from "./portfolio";
import { parsePriceOverview, parseSteamMoney } from "./prices";
import type { SkinHolding } from "./types";

describe("steam helpers", () => {
  it("parses SteamID64 from raw ids, profile links and trade URLs", () => {
    expect(isSteamId64("76561198034397570")).toBe(true);
    expect(extractSteamId("76561198034397570")).toBe("76561198034397570");
    expect(
      extractSteamId("https://steamcommunity.com/profiles/76561198034397570/inventory"),
    ).toBe("76561198034397570");
    expect(partnerFromTradeUrl("https://steamcommunity.com/tradeoffer/new/?partner=74131842&token=AbCdEf")).toBe(
      "74131842",
    );
    expect(steamIdFromPartner("74131842")).toBe("76561198034397570");
    expect(
      extractSteamId("https://steamcommunity.com/tradeoffer/new/?partner=74131842&token=AbCdEf"),
    ).toBe("76561198034397570");
    expect(extractSteamId("partner=74131842&token=AbCdEf")).toBe("76561198034397570");
    expect(
      extractSteamId(
        '"https://steamcommunity.com/tradeoffer/new/?partner=74131842&amp;token=AbCdEf"',
      ),
    ).toBe("76561198034397570");
    expect(sanitizeSteamInput("  &amp;partner=1  ")).toBe("&partner=1");
    expect(extractSteamId("not-an-id")).toBeNull();
  });

  it("maps Steam HTTP failures to clear sync errors", async () => {
    const { fetchSteamInventory } = await import("./inventory");
    const result = await fetchSteamInventory("76561198034397570", async () =>
      new Response("null", { status: 400 }),
    );
    expect(result.items).toEqual([]);
    expect(result.error).toMatch(/Public/i);
  });

  it("reads exterior from a market hash name", () => {
    expect(exteriorFromHashName("AK-47 | Redline (Field-Tested)")).toBe("Field-Tested");
    expect(exteriorFromHashName("Fever Case")).toBe("");
  });
});

describe("steam prices", () => {
  it("parses localised Steam money strings", () => {
    expect(parseSteamMoney("£21.33")).toBe(21.33);
    expect(parseSteamMoney("$11.43")).toBe(11.43);
    expect(parseSteamMoney("1,234.56")).toBe(1234.56);
    expect(parseSteamMoney("11,43€")).toBe(11.43);
    expect(parseSteamMoney("")).toBeNull();
  });

  it("parses a successful priceoverview payload", () => {
    expect(
      parsePriceOverview({
        success: true,
        lowest_price: "£21.33",
        median_price: "£20.14",
        volume: "81",
      }),
    ).toEqual({ lowestPrice: 21.33, medianPrice: 20.14, volume: 81 });
    expect(parsePriceOverview({ success: false })).toBeNull();
  });
});

describe("inventory parsing", () => {
  it("maps Steam inventory assets onto marketable skins", () => {
    const items = parseInventory({
      success: 1,
      assets: [
        { assetid: "1", classid: "10", instanceid: "0", amount: "1" },
        { assetid: "2", classid: "11", instanceid: "0", amount: "1" },
      ],
      descriptions: [
        {
          classid: "10",
          instanceid: "0",
          market_hash_name: "AK-47 | Redline (Field-Tested)",
          market_name: "AK-47 | Redline (Field-Tested)",
          icon_url: "abc",
          tradable: 1,
          marketable: 1,
        },
        {
          classid: "11",
          instanceid: "0",
          market_hash_name: "Hidden Drop",
          name: "Hidden Drop",
          tradable: 0,
          marketable: 0,
        },
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.marketHashName).toBe("AK-47 | Redline (Field-Tested)");
    expect(items[0]?.exterior).toBe("Field-Tested");
    expect(items[0]?.iconUrl).toContain("abc");
  });
});

describe("skin classification", () => {
  it("buckets weapons, knives, gloves and cases", () => {
    expect(classifySkin("AK-47 | Redline (Field-Tested)").category).toBe("Rifles");
    expect(classifySkin("USP-S | Kill Confirmed (Field-Tested)").category).toBe("Pistols");
    expect(classifySkin("★ Karambit | Doppler (Factory New)").category).toBe("Knives");
    expect(classifySkin("★ Sport Gloves | Pandora's Box (Minimal Wear)").category).toBe("Gloves");
    expect(classifySkin("Fever Case").category).toBe("Cases");
    expect(classifySkin("StatTrak™ AK-47 | Redline (Field-Tested)").isStatTrak).toBe(true);
  });
});

describe("skin portfolio", () => {
  const holding = (over: Partial<SkinHolding> = {}): SkinHolding => ({
    id: crypto.randomUUID(),
    marketHashName: "AK-47 | Redline (Field-Tested)",
    name: "AK-47 | Redline",
    exterior: "Field-Tested",
    quantity: 1,
    avgCost: 15,
    manualPrice: null,
    assetId: "",
    classid: "",
    instanceid: "",
    iconUrl: "",
    tradable: true,
    ...over,
  });

  it("prefers live prices, then manual, then cost", () => {
    const priced = priceSkins(
      [
        holding({ id: "a", avgCost: 10 }),
        holding({ id: "b", marketHashName: "Fever Case", avgCost: 1, manualPrice: 2 }),
        holding({ id: "c", marketHashName: "Kilowatt Case", avgCost: 3 }),
      ],
      [
        {
          marketHashName: "AK-47 | Redline (Field-Tested)",
          lowestPrice: 20,
          medianPrice: 19,
          volume: 10,
          currency: "GBP",
          source: "steam",
          fetchedAt: new Date().toISOString(),
        },
      ],
    );
    expect(priced.find((p) => p.id === "a")?.priceSource).toBe("live");
    expect(priced.find((p) => p.id === "a")?.value).toBe(20);
    expect(priced.find((p) => p.id === "a")?.category).toBe("Rifles");
    expect(priced.find((p) => p.id === "b")?.priceSource).toBe("manual");
    expect(priced.find((p) => p.id === "c")?.priceSource).toBe("cost");
    const summary = summarizeSkins(priced);
    expect(summary.value).toBe(25);
    expect(summary.steamNet).toBe(steamNetProceeds(25));
    expect(summary.livePriced).toBe(1);
  });

  it("builds mix, concentration and stress analytics", () => {
    const priced = priceSkins(
      [
        holding({
          id: "knife",
          marketHashName: "★ Karambit | Doppler (Factory New)",
          name: "Karambit | Doppler",
          exterior: "Factory New",
          avgCost: 400,
        }),
        holding({ id: "ak", avgCost: 10 }),
        holding({
          id: "case",
          marketHashName: "Fever Case",
          name: "Fever Case",
          exterior: "",
          avgCost: 1,
        }),
      ],
      [
        {
          marketHashName: "★ Karambit | Doppler (Factory New)",
          lowestPrice: 800,
          medianPrice: 790,
          volume: 3,
          currency: "GBP",
          source: "steam",
          fetchedAt: new Date().toISOString(),
        },
        {
          marketHashName: "AK-47 | Redline (Field-Tested)",
          lowestPrice: 20,
          medianPrice: 19,
          volume: 80,
          currency: "GBP",
          source: "steam",
          fetchedAt: new Date().toISOString(),
        },
        {
          marketHashName: "Fever Case",
          lowestPrice: 0.8,
          medianPrice: 0.75,
          volume: 200,
          currency: "GBP",
          source: "steam",
          fetchedAt: new Date().toISOString(),
        },
      ],
    );

    const analytics = buildSkinAnalytics(priced);
    expect(analytics.byCategory[0]?.key).toBe("Knives");
    expect(analytics.byExterior.some((slice) => slice.key === "Factory New")).toBe(true);
    expect(analytics.concentration).toBeGreaterThan(90);
    expect(analytics.winners[0]?.id).toBe("knife");
    expect(analytics.stress).toHaveLength(3);
    expect(concentrationWarnings(priced).some((w) => /Karambit|Knives|thinly/i.test(w.title))).toBe(
      true,
    );
  });
});

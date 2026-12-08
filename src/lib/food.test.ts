import { describe, expect, it } from "vitest";
import {
  defaultAmountMode,
  gramsFromAmount,
  inferServingsPerPack,
  macrosForGrams,
  normalizeOpenFoodFactsProduct,
  parsePackGrams,
} from "./food";

describe("pack quantity parsing", () => {
  it("reads net weight and multi-packs", () => {
    expect(parsePackGrams("800 g", null)).toBe(800);
    expect(parsePackGrams("6 x 50g", null)).toBe(300);
    expect(parsePackGrams("", 750)).toBe(750);
  });

  it("infers servings in a pack", () => {
    expect(inferServingsPerPack(800, 40)).toBe(20);
    expect(inferServingsPerPack(40, 40)).toBeNull();
  });
});

describe("normalizeOpenFoodFactsProduct", () => {
  it("flags multi-serve packs and keeps serving size", () => {
    const product = normalizeOpenFoodFactsProduct("5012345678901", {
      product: {
        product_name: "Soft White Bread",
        brands: "Bakery Co",
        serving_quantity: 40,
        quantity: "800 g",
        product_quantity: 800,
        product_quantity_unit: "g",
        nutriments: {
          "energy-kcal_100g": 250,
          proteins_100g: 9,
          carbohydrates_100g: 45,
          fat_100g: 3,
        },
      },
    });
    expect(product?.looksLikePack).toBe(true);
    expect(product?.packGrams).toBe(800);
    expect(product?.servingGrams).toBe(40);
    expect(product?.servingsPerPack).toBe(20);
    expect(defaultAmountMode(product!)).toBe("serving");
    expect(gramsFromAmount(product!, "serving", 2)).toBe(80);
    expect(macrosForGrams(product!.per100g, 80).calories).toBe(200);
  });
});

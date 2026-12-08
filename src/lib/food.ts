import { z } from "zod";

export const barcodeSchema = z.string().regex(/^\d{8,14}$/);

export interface Per100g {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface FoodProduct {
  barcode: string;
  name: string;
  brand: string;
  servingGrams: number | null;
  /** Whole pack / net weight in grams when known (e.g. loaf, bag). */
  packGrams: number | null;
  /** Estimated servings in the pack when pack + serving size are known. */
  servingsPerPack: number | null;
  /** True when the product looks like a multi-serve pack rather than a single item. */
  looksLikePack: boolean;
  quantityLabel: string;
  per100g: Per100g;
}

export type AmountMode = "serving" | "grams" | "pack";

const OPEN_FOOD_FACTS_URL = "https://world.openfoodfacts.org/api/v2/product";
const USER_AGENT = "LifeHub/0.1 (personal health tracker)";

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Parse OFF quantity strings like "800 g", "6 x 50g", "12 slices". */
export function parsePackGrams(quantity: string, productQuantity: number | null): number | null {
  if (productQuantity !== null && productQuantity > 0) {
    return Math.round(productQuantity);
  }
  const cleaned = quantity.trim().toLowerCase();
  if (!cleaned) return null;

  const multi = cleaned.match(
    /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l)\b/i,
  );
  if (multi) {
    const count = Number(multi[1].replace(",", "."));
    const each = Number(multi[2].replace(",", "."));
    const unit = multi[3].toLowerCase();
    if (Number.isFinite(count) && Number.isFinite(each) && count > 0 && each > 0) {
      const gramsEach = unit === "kg" || unit === "l" ? each * 1000 : each;
      return Math.round(count * gramsEach);
    }
  }

  const single = cleaned.match(/(\d+(?:[.,]\d+)?)\s*(g|kg)\b/i);
  if (single) {
    const amount = Number(single[1].replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return Math.round(single[2].toLowerCase() === "kg" ? amount * 1000 : amount);
  }

  return null;
}

export function inferServingsPerPack(
  packGrams: number | null,
  servingGrams: number | null,
): number | null {
  if (!packGrams || !servingGrams || servingGrams <= 0 || packGrams < servingGrams) return null;
  const servings = Math.round(packGrams / servingGrams);
  return servings >= 2 ? servings : null;
}

export function defaultAmountMode(product: FoodProduct): AmountMode {
  if (product.looksLikePack && product.servingGrams) return "serving";
  if (product.servingGrams) return "serving";
  return "grams";
}

/** Convert UI amount (servings / grams / packs) into grams eaten. */
export function gramsFromAmount(
  product: FoodProduct,
  mode: AmountMode,
  amount: number,
): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (mode === "grams") return Math.round(amount);
  if (mode === "serving") {
    if (!product.servingGrams) return null;
    return Math.round(product.servingGrams * amount);
  }
  if (mode === "pack") {
    if (product.packGrams) return Math.round(product.packGrams * amount);
    if (product.servingGrams && product.servingsPerPack) {
      return Math.round(product.servingGrams * product.servingsPerPack * amount);
    }
  }
  return null;
}

export function normalizeOpenFoodFactsProduct(
  barcode: string,
  raw: unknown,
): FoodProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const product = (raw as { product?: unknown }).product;
  if (!product || typeof product !== "object") return null;
  const p = product as Record<string, unknown>;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;

  const kcalDirect = num(n["energy-kcal_100g"]);
  const kilojoules = num(n["energy_100g"]);
  const kcal = kcalDirect ?? (kilojoules !== null ? kilojoules / 4.184 : null);
  if (kcal === null) return null;

  const name = typeof p.product_name === "string" ? p.product_name.trim() : "";
  if (name === "") return null;

  const brandRaw = typeof p.brands === "string" ? p.brands : "";
  const brand = brandRaw.split(",")[0]?.trim() ?? "";
  const servingGramsRaw = num(p.serving_quantity);
  const servingGrams =
    servingGramsRaw && servingGramsRaw > 0 ? Math.round(servingGramsRaw) : null;

  const quantityLabel = typeof p.quantity === "string" ? p.quantity.trim() : "";
  const productQuantity = num(p.product_quantity);
  const unit =
    typeof p.product_quantity_unit === "string" ? p.product_quantity_unit.trim().toLowerCase() : "";
  const quantityAsGrams =
    productQuantity !== null && (unit === "" || unit === "g" || unit === "ml")
      ? productQuantity
      : productQuantity !== null && (unit === "kg" || unit === "l")
        ? productQuantity * 1000
        : null;
  const packGrams = parsePackGrams(quantityLabel, quantityAsGrams);
  const servingsPerPack = inferServingsPerPack(packGrams, servingGrams);
  const looksLikePack =
    (packGrams !== null && (servingGrams === null || packGrams >= servingGrams * 1.5)) ||
    (servingsPerPack !== null && servingsPerPack >= 2);

  return {
    barcode,
    name,
    brand,
    servingGrams,
    packGrams,
    servingsPerPack,
    looksLikePack,
    quantityLabel,
    per100g: {
      calories: Math.round(kcal),
      protein: roundOne(num(n["proteins_100g"]) ?? 0),
      carbs: roundOne(num(n["carbohydrates_100g"]) ?? 0),
      fat: roundOne(num(n["fat_100g"]) ?? 0),
    },
  };
}

export async function lookupBarcode(barcode: string): Promise<FoodProduct | null> {
  const fields =
    "code,product_name,brands,serving_quantity,quantity,product_quantity,product_quantity_unit,nutriments";
  const res = await fetch(`${OPEN_FOOD_FACTS_URL}/${barcode}.json?fields=${fields}`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Food database responded with ${res.status}`);
  const body = (await res.json()) as { status?: number };
  if (body.status !== 1) return null;
  return normalizeOpenFoodFactsProduct(barcode, body);
}

export function macrosForGrams(per100g: Per100g, grams: number) {
  const factor = grams / 100;
  return {
    calories: Math.round(per100g.calories * factor),
    protein: Math.round(per100g.protein * factor),
    carbs: Math.round(per100g.carbs * factor),
    fat: Math.round(per100g.fat * factor),
  };
}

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
  per100g: Per100g;
}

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
  const servingGrams = num(p.serving_quantity);

  return {
    barcode,
    name,
    brand,
    servingGrams: servingGrams && servingGrams > 0 ? Math.round(servingGrams) : null,
    per100g: {
      calories: Math.round(kcal),
      protein: roundOne(num(n["proteins_100g"]) ?? 0),
      carbs: roundOne(num(n["carbohydrates_100g"]) ?? 0),
      fat: roundOne(num(n["fat_100g"]) ?? 0),
    },
  };
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

export async function lookupBarcode(barcode: string): Promise<FoodProduct | null> {
  const fields = "code,product_name,brands,serving_quantity,nutriments";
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

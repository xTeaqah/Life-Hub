import type { SkinCategory } from "./classify";

export type { SkinCategory, SkinClassification } from "./classify";

export const EXTERIORS = [
  "Factory New",
  "Minimal Wear",
  "Field-Tested",
  "Well-Worn",
  "Battle-Scarred",
  "",
] as const;

export type Exterior = (typeof EXTERIORS)[number];

export interface SkinHolding {
  id: string;
  marketHashName: string;
  name: string;
  exterior: string;
  quantity: number;
  avgCost: number;
  manualPrice: number | null;
  assetId: string;
  classid: string;
  instanceid: string;
  iconUrl: string;
  tradable: boolean;
}

export interface SkinQuote {
  marketHashName: string;
  lowestPrice: number | null;
  medianPrice: number | null;
  volume: number | null;
  currency: string;
  source: string;
  fetchedAt: string;
}

export type SkinPriceSource = "live" | "manual" | "cost";

export interface PricedSkin extends SkinHolding {
  price: number;
  priceSource: SkinPriceSource;
  value: number;
  cost: number;
  gain: number;
  gainPercent: number | null;
  weight: number;
  category: SkinCategory;
  weapon: string;
  finish: string;
  isStatTrak: boolean;
  isSouvenir: boolean;
  isSpecial: boolean;
  volume: number | null;
  medianPrice: number | null;
}

export interface SkinSummary {
  value: number;
  cost: number;
  gain: number;
  gainPercent: number | null;
  items: number;
  quantity: number;
  /** Approximate cash if sold on Steam Market after ~15% fees. */
  steamNet: number;
  steamFee: number;
  livePriced: number;
  missingCost: number;
  untradableValue: number;
}

export interface SkinSlice {
  key: string;
  value: number;
  weight: number;
  items: number;
}

export interface SkinWarning {
  level: "info" | "warn" | "high";
  title: string;
  detail: string;
}

export interface SkinStressRow {
  label: string;
  dropPercent: number;
  value: number;
  steamNet: number;
  vsCost: number;
}

export interface SkinAnalytics {
  byCategory: SkinSlice[];
  byExterior: SkinSlice[];
  byWeapon: SkinSlice[];
  warnings: SkinWarning[];
  winners: PricedSkin[];
  losers: PricedSkin[];
  stress: SkinStressRow[];
  concentration: number;
}

export interface SkinProfile {
  steamId: string;
  steamLabel: string;
  lastSyncedAt: string | null;
}

/** Common CS2 market names for the add-skin picker. Exact Steam market_hash_name. */
export const SKIN_IDEAS: { name: string; marketHashName: string }[] = [
  { name: "AK-47 | Redline FT", marketHashName: "AK-47 | Redline (Field-Tested)" },
  { name: "AK-47 | Asiimov FT", marketHashName: "AK-47 | Asiimov (Field-Tested)" },
  { name: "AWP | Asiimov FT", marketHashName: "AWP | Asiimov (Field-Tested)" },
  { name: "AWP | Neo-Noir FT", marketHashName: "AWP | Neo-Noir (Field-Tested)" },
  { name: "M4A1-S | Printstream FT", marketHashName: "M4A1-S | Printstream (Field-Tested)" },
  { name: "M4A4 | Neo-Noir FT", marketHashName: "M4A4 | Neo-Noir (Field-Tested)" },
  { name: "USP-S | Kill Confirmed FT", marketHashName: "USP-S | Kill Confirmed (Field-Tested)" },
  { name: "Glock-18 | Fade FN", marketHashName: "Glock-18 | Fade (Factory New)" },
  { name: "Desert Eagle | Blaze FN", marketHashName: "Desert Eagle | Blaze (Factory New)" },
  { name: "Karambit | Doppler FN", marketHashName: "★ Karambit | Doppler (Factory New)" },
  { name: "Butterfly Knife | Slaughter FN", marketHashName: "★ Butterfly Knife | Slaughter (Factory New)" },
  { name: "Classic Knife | Fade FN", marketHashName: "★ Classic Knife | Fade (Factory New)" },
  { name: "Sport Gloves | Pandora's Box MW", marketHashName: "★ Sport Gloves | Pandora's Box (Minimal Wear)" },
  { name: "Fever Case", marketHashName: "Fever Case" },
  { name: "Kilowatt Case", marketHashName: "Kilowatt Case" },
  { name: "Revolution Case", marketHashName: "Revolution Case" },
];

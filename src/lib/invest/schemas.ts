import { z } from "zod";
import { ACCOUNTS, ASSET_CLASSES, REGIONS } from "./types";

export const idSchema = z.string().uuid();

export const profileSchema = z.object({
  answers: z.object({
    horizonYears: z.number().int().min(0).max(60),
    drop: z.enum(["sell_all", "sell_some", "hold", "buy_more"]),
    experience: z.enum(["none", "some", "lots"]),
    income: z.enum(["unstable", "stable"]),
  }),
  monthlyContribution: z.number().min(0).max(1_000_000),
  highInterestDebt: z.boolean(),
});

export const holdingSchema = z.object({
  name: z.string().trim().min(1).max(100),
  symbol: z.string().trim().max(20).default(""),
  exchange: z.string().trim().max(10).default(""),
  kind: z.enum(["fund", "stock"]),
  assetClass: z.enum(ASSET_CLASSES),
  region: z.enum(REGIONS),
  account: z.enum(ACCOUNTS),
  units: z.number().positive().max(1e9),
  avgCost: z.number().min(0).max(1e9),
  manualPrice: z.number().min(0).max(1e9).nullable().default(null),
});

export const holdingPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  account: z.enum(ACCOUNTS).optional(),
  units: z.number().positive().max(1e9).optional(),
  avgCost: z.number().min(0).max(1e9).optional(),
  manualPrice: z.number().min(0).max(1e9).nullable().optional(),
});

export const contributionSchema = z.object({
  account: z.enum(ACCOUNTS),
  amount: z.number().positive().max(1e9),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(200).default(""),
});

export const watchSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  exchange: z.string().trim().max(10).default("LSE"),
  name: z.string().trim().max(100).default(""),
});

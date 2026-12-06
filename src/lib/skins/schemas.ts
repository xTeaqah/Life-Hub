import { z } from "zod";

export const holdingSchema = z.object({
  marketHashName: z.string().trim().min(1).max(200),
  name: z.string().trim().max(200).default(""),
  exterior: z.string().trim().max(40).default(""),
  quantity: z.number().int().positive().max(10_000),
  avgCost: z.number().min(0).max(1_000_000),
  manualPrice: z.number().min(0).max(1_000_000).nullable().default(null),
});

export const holdingPatchSchema = z.object({
  quantity: z.number().int().positive().max(10_000).optional(),
  avgCost: z.number().min(0).max(1_000_000).optional(),
  manualPrice: z.number().min(0).max(1_000_000).nullable().optional(),
  name: z.string().trim().max(200).optional(),
  exterior: z.string().trim().max(40).optional(),
});

export const steamSchema = z.object({
  steamId: z.string().trim().min(1).max(500),
});

export const idSchema = z.object({
  id: z.string().uuid(),
});

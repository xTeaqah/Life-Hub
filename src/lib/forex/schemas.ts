import { z } from "zod";
import { FOREX_PAIRS } from "./types";

export const fundSchema = z.object({
  amount: z.number().positive().max(1_000_000),
});

export const botSchema = z.object({
  enabled: z.boolean().optional(),
  strategy: z.enum(["momentum", "mean_reversion", "balanced"]).optional(),
  riskPercent: z.number().min(0.5).max(10).optional(),
  maxPositions: z.number().int().min(1).max(8).optional(),
});

export const adviceSchema = z.object({
  pair: z
    .string()
    .refine((value): value is (typeof FOREX_PAIRS)[number] =>
      (FOREX_PAIRS as readonly string[]).includes(value),
    ),
});

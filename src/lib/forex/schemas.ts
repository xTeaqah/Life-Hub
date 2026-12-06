import { z } from "zod";

export const fundSchema = z.object({
  amount: z.number().positive().max(1_000_000),
});

export const botSchema = z.object({
  enabled: z.boolean().optional(),
  strategy: z.enum(["momentum", "mean_reversion", "balanced"]).optional(),
  riskPercent: z.number().min(0.5).max(10).optional(),
  maxPositions: z.number().int().min(1).max(8).optional(),
});

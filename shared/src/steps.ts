import { z } from "zod";
import { LocalDateSchema } from "./dates.js";

/** Most steps accepted for one day; anything above is a typo. */
export const MAX_STEPS = 150_000;

/** Height range accepted in Settings, in inches. */
export const MIN_HEIGHT_IN = 36;
export const MAX_HEIGHT_IN = 96;
const HEIGHT_MESSAGE = `Enter a whole number of inches from ${MIN_HEIGHT_IN} to ${MAX_HEIGHT_IN}`;
export const HeightInSchema = z
  .number({ error: HEIGHT_MESSAGE })
  .int(HEIGHT_MESSAGE)
  .min(MIN_HEIGHT_IN, HEIGHT_MESSAGE)
  .max(MAX_HEIGHT_IN, HEIGHT_MESSAGE);

/** Height used for the stride when none is set in Settings: 67 in (5′7″, about an average adult). */
export const DEFAULT_HEIGHT_IN = 67;

/** Stride length as a share of height: the usual pedometer rule of thumb. */
const STRIDE_PER_HEIGHT = 0.414;
/**
 * Net (above resting) cost of walking on level ground. ACSM's walking equation puts it at 0.1 mL O₂ per kg per
 * metre; at about 5 kcal per litre of O₂ that is 0.5 kcal per kg per km, more or less independent of pace.
 */
const KCAL_PER_KG_KM = 0.5;
const KG_PER_LB = 0.45359237;
const M_PER_IN = 0.0254;

/**
 * Active calories (on top of resting burn, like a watch's "active" number) for a day's steps.
 * Distance is steps × stride (0.414 × height); the cost is 0.5 kcal per kg per km. 10,000 steps at 5′10″ and
 * 180 lb is about 300 kcal. Ignores pace and hills, so treat it as an estimate.
 */
export function estimateStepKcal({ steps, weightLb, heightIn }: { steps: number; weightLb: number; heightIn: number }): number {
  const km = (steps * heightIn * M_PER_IN * STRIDE_PER_HEIGHT) / 1000;
  return Math.round(km * weightLb * KG_PER_LB * KCAL_PER_KG_KM);
}

/**
 * A day's step count (at most one per day, like weight) and the calories it is estimated to burn.
 * `kcal` is null when no weight has been logged on any day, since the estimate needs one.
 */
export const StepsSchema = z.object({
  steps: z.number(),
  kcal: z.number().nullable(),
  created_at: z.string(),
});
export type Steps = z.infer<typeof StepsSchema>;

/** `PUT /api/steps/:date`. The date comes from the path (`YYYY-MM-DD` or `today`); a new count replaces the old one. */
export const PutStepsRequestSchema = z.object({
  steps: z.number().int().positive().max(MAX_STEPS),
});
export type PutStepsRequest = z.infer<typeof PutStepsRequestSchema>;

/** The saved count and its estimate, with the resolved day (so a request for `today` also says which day that was). */
export const PutStepsResponseSchema = StepsSchema.extend({ local_date: LocalDateSchema });
export type PutStepsResponse = z.infer<typeof PutStepsResponseSchema>;

export const DeleteStepsResponseSchema = z.object({ local_date: LocalDateSchema });
export type DeleteStepsResponse = z.infer<typeof DeleteStepsResponseSchema>;

/**
 * Where a day's burned calories come from. A logged total (e.g. from a watch) wins over the step estimate,
 * because it already counts the walking; adding both would count those calories twice.
 */
export const BurnedSourceSchema = z.enum(["logged", "steps"]);
export type BurnedSource = z.infer<typeof BurnedSourceSchema>;

/** The calories a day counts as burned, and where they come from (null when there's nothing to count). */
export function dayBurned(
  logged: { calories: number } | null,
  steps: { kcal: number | null } | null,
): { kcal: number; source: BurnedSource | null } {
  if (logged) return { kcal: logged.calories, source: "logged" };
  if (steps?.kcal != null) return { kcal: steps.kcal, source: "steps" };
  return { kcal: 0, source: null };
}

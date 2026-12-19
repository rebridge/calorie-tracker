import { z } from "zod";
import { LocalDateSchema } from "./dates.js";
import { MealTypeSchema } from "./meals.js";

/** How far back `GET /api/meals/history` looks for meals to offer again. */
export const MEAL_HISTORY_DAYS = 365;

/** What groups two entries as the same meal: case, runs of spaces and a trailing full stop don't count. */
export const mealKey = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "");

/** Most distinct meals `GET /api/meals/history` returns. */
export const MEAL_HISTORY_LIMIT = 300;

/**
 * One meal you've logged before, grouped by what you typed (case, spacing and a trailing full stop don't matter).
 * `source_id` is the entry `POST /api/entries/:id/repeat` copies: the newest full-portion one, so its items carry
 * any edits you made, and a half portion logged last time doesn't shrink the next one.
 */
export const PastMealSchema = z.object({
  source_id: z.number(),
  text: z.string(),
  calories: z.number(),
  item_names: z.array(z.string()),
  /** Times logged in the window, and how many of those were each meal. */
  count: z.number(),
  meal_counts: z.object({ breakfast: z.number(), lunch: z.number(), dinner: z.number(), snack: z.number() }),
  last_date: LocalDateSchema,
  last_meal_type: MealTypeSchema,
});
export type PastMeal = z.infer<typeof PastMealSchema>;

/** `GET /api/meals/history`: newest first. `today` is the server's, for "yesterday" and leftovers. */
export const MealHistoryResponseSchema = z.object({
  today: LocalDateSchema,
  meals: z.array(PastMealSchema),
});
export type MealHistoryResponse = z.infer<typeof MealHistoryResponseSchema>;

/** Portion sizes the app offers when logging a meal again. */
export const REPEAT_SCALES = [0.5, 0.75, 1, 1.5, 2] as const;

/**
 * `POST /api/entries/:id/repeat`: log that entry's items again without asking the model.
 * - `date`: the day to log it on (default today).
 * - `meal_type`: default is the time of day for today, or the copied entry's meal for a past day.
 * - `scale`: multiplies every item (½ portion = 0.5).
 * - `replace_id`: an earlier copy of the same entry to delete in the same step, so changing the portion of a meal
 *   just logged swaps it rather than adding a second one.
 */
export const RepeatEntryRequestSchema = z.object({
  date: LocalDateSchema.optional(),
  meal_type: MealTypeSchema.optional(),
  scale: z.number().positive().max(10).optional(),
  replace_id: z.number().int().positive().optional(),
});
export type RepeatEntryRequest = z.infer<typeof RepeatEntryRequestSchema>;

const FRACTIONS: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾", "1.5": "1½", "2.5": "2½" };

/** "½", "1½", "2", "1.2": how a portion scale reads in front of a portion ("½ × 1 sandwich"). */
export function formatScale(scale: number): string {
  const key = String(Math.round(scale * 100) / 100);
  return FRACTIONS[key] ?? key;
}

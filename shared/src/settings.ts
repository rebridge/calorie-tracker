import { z } from "zod";
import { HeightInSchema } from "./steps.js";

const GOAL_MESSAGE = "Enter a whole number greater than 0";
const goal = z.number({ error: GOAL_MESSAGE }).int(GOAL_MESSAGE).positive(GOAL_MESSAGE);

/** The user's daily goals (spec §3 `settings`); `PUT /api/settings` takes these plus `height_in`. */
export const SettingsSchema = z.object({
  calorie_goal: goal,
  protein_goal_g: goal,
  carbs_goal_g: goal,
  fat_goal_g: goal,
});
export type Settings = z.infer<typeof SettingsSchema>;

/**
 * `PUT /api/settings`: the goals, plus the height used to estimate calories from steps (null clears it, so the
 * estimate falls back to `DEFAULT_HEIGHT_IN`). Leaving `height_in` out keeps the saved one, so a page loaded
 * before height existed can still save goals.
 */
export const UpdateSettingsRequestSchema = SettingsSchema.extend({
  height_in: HeightInSchema.nullable().optional(),
});
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;

/** `GET`/`PUT /api/settings`: the goals and height plus read-only info shown on the Settings page. */
export const SettingsResponseSchema = SettingsSchema.extend({
  height_in: z.number().nullable(),
  model: z.string(),
  database_path: z.string(),
  /** Model tokens summed over every saved entry; deleted entries and failed calls aren't counted. */
  token_usage: z.object({
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
  }),
});
export type SettingsResponse = z.infer<typeof SettingsResponseSchema>;

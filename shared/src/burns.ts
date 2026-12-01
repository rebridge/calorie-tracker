import { z } from "zod";
import { LocalDateSchema } from "./dates.js";

/** A day's total calories burned (spec §3 `burns`; at most one per day, entered as the end-of-day total). */
export const BurnSchema = z.object({
  calories: z.number(),
  created_at: z.string(),
});
export type Burn = z.infer<typeof BurnSchema>;

/** `PUT /api/burns/:date`. The date comes from the path (`YYYY-MM-DD` or `today`); a new total replaces the old one. */
export const PutBurnRequestSchema = z.object({
  calories: z.number().int().positive(),
});
export type PutBurnRequest = z.infer<typeof PutBurnRequestSchema>;

/** The saved total, with the resolved day (so a request for `today` also says which day that was). */
export const PutBurnResponseSchema = BurnSchema.extend({ local_date: LocalDateSchema });
export type PutBurnResponse = z.infer<typeof PutBurnResponseSchema>;

export const DeleteBurnResponseSchema = z.object({ local_date: LocalDateSchema });
export type DeleteBurnResponse = z.infer<typeof DeleteBurnResponseSchema>;

import { Hono } from "hono";
import { PutBurnRequestSchema, type Burn, type DeleteBurnResponse, type PutBurnResponse } from "@calorie-tracker/shared";
import { eq } from "drizzle-orm";
import { invalidDateBody, parseDateParam } from "./date-param.js";
import type { Db } from "./db/index.js";
import { burns } from "./db/schema.js";
import { firstIssue } from "./first-issue.js";

/** A day's total calories burned, or null if none was logged. `getDay` returns this as `burned`. */
export function getBurn(db: Db, date: string): Burn | null {
  const row = db.select().from(burns).where(eq(burns.localDate, date)).get();
  return row ? { calories: row.calories, created_at: row.createdAt } : null;
}

/** `PUT`/`DELETE /burns/:date`, mounted under `/api`. One end-of-day total per day. */
export function burnRoutes(db: Db, now: () => Date) {
  const routes = new Hono();

  routes.put("/burns/:date", async (c) => {
    const date = parseDateParam(c.req.param("date"), now());
    if (!date) return c.json(invalidDateBody, 400);
    const body = PutBurnRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_request", reason: firstIssue(body.error) }, 400);
    // A new total for the same day replaces the old one, including its timestamp.
    const row = { calories: body.data.calories, createdAt: now().toISOString() };
    db.insert(burns)
      .values({ localDate: date, ...row })
      .onConflictDoUpdate({ target: burns.localDate, set: row })
      .run();
    return c.json({ local_date: date, calories: row.calories, created_at: row.createdAt } satisfies PutBurnResponse);
  });

  routes.delete("/burns/:date", (c) => {
    const date = parseDateParam(c.req.param("date"), now());
    if (!date) return c.json(invalidDateBody, 400);
    const deleted = db.delete(burns).where(eq(burns.localDate, date)).returning().all();
    if (deleted.length === 0) return c.json({ error: "not_found", reason: "No calories burned logged for that day" }, 404);
    return c.json({ local_date: date } satisfies DeleteBurnResponse);
  });

  return routes;
}

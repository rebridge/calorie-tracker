import { Hono } from "hono";
import {
  DEFAULT_HEIGHT_IN,
  estimateStepKcal,
  PutStepsRequestSchema,
  type DeleteStepsResponse,
  type PutStepsResponse,
  type Steps,
} from "@calorie-tracker/shared";
import { and, asc, desc, eq, gt, gte, lt, lte } from "drizzle-orm";
import { invalidDateBody, parseDateParam } from "./date-param.js";
import type { Db } from "./db/index.js";
import { steps, weights } from "./db/schema.js";
import { firstIssue } from "./first-issue.js";
import { getHeightIn } from "./settings.js";

type Reading = { date: string; weightLb: number };

/**
 * Weights from `from` through `to`, plus the last one before `from`, plus (only if there's none on or before `to`)
 * the first one after `to`: enough for `nearestWeight` to answer for any day in the range. Oldest first.
 */
function weightsAround(db: Db, from: string, to: string): Reading[] {
  const cols = { date: weights.localDate, weightLb: weights.weightLb };
  const before = db.select(cols).from(weights).where(lt(weights.localDate, from)).orderBy(desc(weights.localDate)).limit(1).all();
  const inRange = db
    .select(cols)
    .from(weights)
    .where(and(gte(weights.localDate, from), lte(weights.localDate, to)))
    .orderBy(asc(weights.localDate))
    .all();
  const readings = [...before, ...inRange];
  if (readings.length) return readings;
  return db.select(cols).from(weights).where(gt(weights.localDate, to)).orderBy(asc(weights.localDate)).limit(1).all();
}

/** The latest weight on or before `date`, else the earliest after it (weight changes slowly), else null. `readings` is oldest first. */
function nearestWeight(readings: Reading[], date: string): number | null {
  let found: number | null = null;
  for (const r of readings) {
    if (r.date > date) return found ?? r.weightLb;
    found = r.weightLb;
  }
  return found;
}

/**
 * Step counts from `from` through `to` (inclusive), each with its calorie estimate, keyed by date.
 * Estimates are worked out on every read, so a later weight or a new height updates them.
 */
export function getStepsRange(db: Db, from: string, to: string): Map<string, Steps> {
  const rows = db
    .select()
    .from(steps)
    .where(and(gte(steps.localDate, from), lte(steps.localDate, to)))
    .all();
  const result = new Map<string, Steps>();
  if (rows.length === 0) return result;
  const readings = weightsAround(db, from, to);
  const height = getHeightIn(db) ?? DEFAULT_HEIGHT_IN;
  for (const r of rows) {
    const weightLb = nearestWeight(readings, r.localDate);
    result.set(r.localDate, {
      steps: r.steps,
      kcal: weightLb === null ? null : estimateStepKcal({ steps: r.steps, weightLb, heightIn: height }),
      created_at: r.createdAt,
    });
  }
  return result;
}

/** A day's step count and estimate, or null if none was logged. `getDay` returns this as `steps`. */
export function getSteps(db: Db, date: string): Steps | null {
  return getStepsRange(db, date, date).get(date) ?? null;
}

/** `PUT`/`DELETE /steps/:date`, mounted under `/api`. One step count per day. */
export function stepRoutes(db: Db, now: () => Date) {
  const routes = new Hono();

  routes.put("/steps/:date", async (c) => {
    const date = parseDateParam(c.req.param("date"), now());
    if (!date) return c.json(invalidDateBody, 400);
    const body = PutStepsRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_request", reason: firstIssue(body.error) }, 400);
    // A new count for the same day replaces the old one, including its timestamp.
    const row = { steps: body.data.steps, createdAt: now().toISOString() };
    db.insert(steps)
      .values({ localDate: date, ...row })
      .onConflictDoUpdate({ target: steps.localDate, set: row })
      .run();
    const saved = getSteps(db, date)!;
    return c.json({ local_date: date, ...saved } satisfies PutStepsResponse);
  });

  routes.delete("/steps/:date", (c) => {
    const date = parseDateParam(c.req.param("date"), now());
    if (!date) return c.json(invalidDateBody, 400);
    const deleted = db.delete(steps).where(eq(steps.localDate, date)).returning().all();
    if (deleted.length === 0) return c.json({ error: "not_found", reason: "No steps logged for that day" }, 404);
    return c.json({ local_date: date } satisfies DeleteStepsResponse);
  });

  return routes;
}

import { Hono } from "hono";
import {
  addDays,
  MEAL_HISTORY_DAYS,
  MEAL_HISTORY_LIMIT,
  RepeatEntryRequestSchema,
  formatScale,
  mealKey,
  type Entry,
  type MealHistoryResponse,
  type MealType,
  type PastMeal,
} from "@calorie-tracker/shared";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { invalidDateBody, parseDateParam } from "./date-param.js";
import type { Db } from "./db/index.js";
import { entries, entryItems } from "./db/schema.js";
import { getEntry } from "./entries.js";
import { firstIssue } from "./first-issue.js";
import { mealTypeForTime } from "./meal-type.js";
import { localTime, today } from "./today.js";

/**
 * A copy's `model_response` is `{"repeat_of":<id>,"scale":<n>}`, written with those keys first so a cheap prefix
 * match finds copies without parsing every stored model response.
 */
const REPEAT_PREFIX = '{"repeat_of":';
const repeatScale = sql<number | null>`case when ${entries.modelResponse} like ${`${REPEAT_PREFIX}%`} then json_extract(${entries.modelResponse}, '$.scale') end`;
const repeatOf = sql<number | null>`case when ${entries.modelResponse} like ${`${REPEAT_PREFIX}%`} then json_extract(${entries.modelResponse}, '$.repeat_of') end`;

/** Distinct meals logged in the last `MEAL_HISTORY_DAYS`, newest first. */
export function getMealHistory(db: Db, now: Date): MealHistoryResponse {
  const end = today(now);
  const rows = db
    .select({
      id: entries.id,
      text: entries.rawText,
      date: entries.localDate,
      mealType: entries.mealType,
      scale: repeatScale,
      calories: sql<number>`sum(${entryItems.calories})`,
      // Unit separator: item names never contain it.
      names: sql<string>`group_concat(${entryItems.name}, char(31))`,
    })
    .from(entries)
    .innerJoin(entryItems, eq(entryItems.entryId, entries.id))
    .where(and(gte(entries.localDate, addDays(end, -MEAL_HISTORY_DAYS)), lte(entries.localDate, end)))
    .groupBy(entries.id)
    .orderBy(sql`${entries.localDate} desc, ${entries.createdAt} desc, ${entries.id} desc`)
    .all();

  const meals = new Map<string, PastMeal & { full: boolean }>();
  for (const r of rows) {
    const key = mealKey(r.text);
    const full = r.scale === null || r.scale === 1;
    const meal = meals.get(key);
    if (!meal) {
      if (meals.size >= MEAL_HISTORY_LIMIT) continue;
      meals.set(key, {
        source_id: r.id,
        text: r.text,
        calories: r.calories,
        item_names: r.names.split("\u001f"),
        count: 1,
        meal_counts: { breakfast: 0, lunch: 0, dinner: 0, snack: 0, [r.mealType]: 1 },
        last_date: r.date,
        last_meal_type: r.mealType,
        full,
      });
      continue;
    }
    meal.count += 1;
    meal.meal_counts[r.mealType] += 1;
    // Rows come newest first: the first full portion seen is the newest one.
    if (full && !meal.full) {
      Object.assign(meal, { source_id: r.id, text: r.text, calories: r.calories, item_names: r.names.split("\u001f"), full });
    }
  }
  return { today: end, meals: [...meals.values()].map(({ full: _, ...meal }) => meal) };
}

type RepeatResult = { entry: Entry } | { error: "not_found" | "replace_not_found" | "replace_mismatch" };

/**
 * Logs entry `sourceId`'s items again, each multiplied by `scale`, and deletes `replaceId` (an earlier copy of the
 * same entry) in the same transaction. No model call: the copy keeps the source's model name, records what it copied
 * in `model_response` and counts no tokens.
 */
export function repeatEntry(
  db: Db,
  {
    sourceId,
    localDate,
    mealType,
    scale,
    replaceId,
    now,
  }: { sourceId: number; localDate: string; mealType: MealType | null; scale: number; replaceId?: number; now: Date },
): RepeatResult {
  return db.transaction((tx) => {
    const source = tx.select().from(entries).where(eq(entries.id, sourceId)).get();
    if (!source) return { error: "not_found" };
    if (replaceId !== undefined) {
      const replaced = tx.select({ id: entries.id, repeatOf }).from(entries).where(eq(entries.id, replaceId)).get();
      if (!replaced) return { error: "replace_not_found" };
      if (replaced.repeatOf !== sourceId) return { error: "replace_mismatch" };
      tx.delete(entries).where(eq(entries.id, replaceId)).run();
    }
    const items = tx.select().from(entryItems).where(eq(entryItems.entryId, sourceId)).orderBy(asc(entryItems.id)).all();
    const copy = tx
      .insert(entries)
      .values({
        createdAt: now.toISOString(),
        localDate,
        mealType: mealType ?? source.mealType,
        rawText: source.rawText,
        model: source.model,
        modelResponse: JSON.stringify({ repeat_of: sourceId, scale }),
        inputTokens: 0,
        outputTokens: 0,
      })
      .returning()
      .get();
    const round1 = (n: number) => Math.round(n * scale * 10) / 10;
    if (items.length) {
      tx.insert(entryItems)
        .values(
          items.map((i) => ({
            entryId: copy.id,
            name: i.name,
            portion: scale === 1 ? i.portion : `${formatScale(scale)} × ${i.portion}`,
            calories: Math.round(i.calories * scale),
            proteinG: round1(i.proteinG),
            carbsG: round1(i.carbsG),
            fatG: round1(i.fatG),
            confidence: i.confidence,
            assumption: i.assumption,
            edited: i.edited,
          })),
        )
        .run();
    }
    return { entry: getEntry(tx, copy.id)! };
  });
}

/** `GET /meals/history` and `POST /entries/:id/repeat`, mounted under `/api`. */
export function historyRoutes(db: Db, now: () => Date) {
  const routes = new Hono();

  routes.get("/meals/history", (c) => c.json(getMealHistory(db, now()) satisfies MealHistoryResponse));

  routes.post("/entries/:id/repeat", async (c) => {
    const param = c.req.param("id");
    const sourceId = /^[1-9]\d*$/.test(param) ? Number(param) : null;
    const body = RepeatEntryRequestSchema.safeParse(await c.req.json().catch(() => ({})));
    if (sourceId === null) return c.json({ error: "not_found", reason: "Entry not found" }, 404);
    if (!body.success) return c.json({ error: "invalid_request", reason: firstIssue(body.error) }, 400);

    const instant = now();
    const localDate = parseDateParam(body.data.date ?? "today", instant);
    if (!localDate) return c.json(invalidDateBody, 400);
    // Today, the clock picks the meal; a past day keeps the copied entry's (the clock says nothing about it).
    const mealType = body.data.meal_type ?? (localDate === today(instant) ? mealTypeForTime(localTime(instant)) : null);

    const result = repeatEntry(db, {
      sourceId,
      localDate,
      mealType,
      scale: body.data.scale ?? 1,
      replaceId: body.data.replace_id,
      now: instant,
    });
    if ("entry" in result) return c.json(result.entry satisfies Entry, 201);
    if (result.error === "not_found") return c.json({ error: "not_found", reason: "Entry not found" }, 404);
    if (result.error === "replace_not_found") return c.json({ error: "not_found", reason: "Entry to replace not found" }, 404);
    return c.json({ error: "invalid_request", reason: "replace_id must be a copy of this entry" }, 400);
  });

  return routes;
}

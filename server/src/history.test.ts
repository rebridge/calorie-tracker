import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mealKey, type Entry, type Meal, type MealHistoryResponse } from "@calorie-tracker/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import type { MealEstimator } from "./claude.js";
import { openDb } from "./db/index.js";
import { entries } from "./db/schema.js";

const club: Meal = {
  meal_type: "lunch",
  items: [
    {
      name: "Turkey club",
      portion: "1 sandwich",
      calories: 610,
      protein_g: 36,
      carbs_g: 44,
      fat_g: 32,
      confidence: "medium",
      assumption: "Assumed white bread",
    },
    { name: "Chips", portion: "1 bag (1 oz)", calories: 155, protein_g: 2, carbs_g: 15, fat_g: 10, confidence: "high", assumption: null },
  ],
  not_food_reason: null,
};

let tmp: string;
let handle: ReturnType<typeof openDb>;
let clock: Date;
let nextMeal: Meal;
const estimateMeal = vi.fn<MealEstimator>(async () => ({
  meal: nextMeal,
  model: "claude-haiku-5-5",
  response: { id: "msg_test", parsed_output: nextMeal },
  inputTokens: 400,
  outputTokens: 250,
}));
let app: ReturnType<typeof createApp>;
const prevTz = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "America/New_York";
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "calorie-tracker-"));
  handle = openDb(path.join(tmp, "calories.db"));
  app = createApp({ db: handle.db, estimateMeal, now: () => clock });
});

afterAll(() => {
  handle.sqlite.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  if (prevTz === undefined) delete process.env.TZ;
  else process.env.TZ = prevTz;
});

beforeEach(() => {
  handle.db.delete(entries).run();
  estimateMeal.mockClear();
  // 12:20 in New York on Sat Dec 19.
  clock = new Date("2026-12-19T17:20:00Z");
  nextMeal = club;
});

const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function log(text: string, extra: Record<string, unknown> = {}): Promise<Entry> {
  const res = await app.request("/api/entries", json({ text, ...extra }));
  expect(res.status).toBe(201);
  return (await res.json()) as Entry;
}

async function repeat(id: number, body: Record<string, unknown> = {}) {
  const res = await app.request(`/api/entries/${id}/repeat`, json(body));
  return { status: res.status, body: (await res.json()) as Entry & { error?: string; reason?: string } };
}

async function history(): Promise<MealHistoryResponse> {
  const res = await app.request("/api/meals/history");
  expect(res.status).toBe(200);
  return (await res.json()) as MealHistoryResponse;
}

describe("mealKey", () => {
  it("ignores case, extra spaces and a trailing full stop", () => {
    expect(mealKey("  Turkey  club and chips. ")).toBe("turkey club and chips");
    expect(mealKey("turkey club and chips")).toBe(mealKey("Turkey Club and Chips"));
  });
});

describe("GET /api/meals/history", () => {
  it("groups the same meal, counts it per meal type and lists the newest first", async () => {
    await log("Turkey club and chips", { date: "2026-12-10", meal_type: "lunch" });
    await log("turkey club  and chips.", { date: "2026-12-12", meal_type: "dinner" });
    const newest = await log("Turkey club and chips", { date: "2026-12-15", meal_type: "lunch" });
    await log("Oatmeal with berries", { date: "2026-12-18", meal_type: "breakfast" });

    const { today, meals } = await history();
    expect(today).toBe("2026-12-19");
    expect(meals.map((m) => m.text)).toEqual(["Oatmeal with berries", "Turkey club and chips"]);
    expect(meals[1]).toEqual({
      source_id: newest.id,
      text: "Turkey club and chips",
      calories: 765,
      item_names: ["Turkey club", "Chips"],
      count: 3,
      meal_counts: { breakfast: 0, lunch: 2, dinner: 1, snack: 0 },
      last_date: "2026-12-15",
      last_meal_type: "lunch",
    });
  });

  it("leaves out meals from more than a year ago", async () => {
    await log("Turkey club and chips", { date: "2025-12-18" });
    await log("Turkey club and chips", { date: "2025-12-19" });
    expect((await history()).meals[0]).toMatchObject({ count: 1, last_date: "2025-12-19" });
  });

  it("is empty with nothing logged", async () => {
    expect((await history()).meals).toEqual([]);
  });
});

describe("POST /api/entries/:id/repeat", () => {
  it("copies the items without calling the model, for today at the meal the clock says", async () => {
    const source = await log("Turkey club and chips", { date: "2026-12-15", meal_type: "dinner" });
    estimateMeal.mockClear();

    const { status, body } = await repeat(source.id);
    expect(status).toBe(201);
    expect(estimateMeal).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      local_date: "2026-12-19",
      meal_type: "lunch",
      raw_text: "Turkey club and chips",
      calories: 765,
      protein_g: 38,
      created_at: "2026-12-19T17:20:00.000Z",
    });
    expect(body.items.map(({ id: _, entry_id: __, ...i }) => i)).toEqual([
      { name: "Turkey club", portion: "1 sandwich", calories: 610, protein_g: 36, carbs_g: 44, fat_g: 32, confidence: "medium", assumption: "Assumed white bread", edited: false },
      { name: "Chips", portion: "1 bag (1 oz)", calories: 155, protein_g: 2, carbs_g: 15, fat_g: 10, confidence: "high", assumption: null, edited: false },
    ]);

    const row = handle.db.select().from(entries).all().find((r) => r.id === body.id)!;
    expect(row).toMatchObject({ model: "claude-haiku-5-5", inputTokens: 0, outputTokens: 0 });
    expect(JSON.parse(row.modelResponse)).toEqual({ repeat_of: source.id, scale: 1 });
  });

  it("carries item edits forward", async () => {
    const source = await log("Turkey club and chips");
    await app.request(`/api/items/${source.items[0]!.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ calories: 540 }),
    });
    const { body } = await repeat(source.id);
    expect(body.items[0]).toMatchObject({ calories: 540, edited: true });
    expect(body.calories).toBe(695);
  });

  it("scales every item and marks the portion", async () => {
    const source = await log("Turkey club and chips");
    const { body } = await repeat(source.id, { scale: 0.5 });
    expect(body.calories).toBe(305 + 78);
    expect(body.items[0]).toMatchObject({ portion: "½ × 1 sandwich", calories: 305, protein_g: 18, fat_g: 16 });
    expect(body.items[1]).toMatchObject({ portion: "½ × 1 bag (1 oz)", calories: 78, carbs_g: 7.5 });
  });

  it("keeps offering the newest full portion after a scaled copy", async () => {
    const source = await log("Turkey club and chips", { date: "2026-12-18" });
    await repeat(source.id, { scale: 0.5 });
    const [meal] = (await history()).meals;
    expect(meal).toMatchObject({ source_id: source.id, calories: 765, count: 2, last_date: "2026-12-19" });
  });

  it("swaps an earlier copy when replace_id is given", async () => {
    const source = await log("Turkey club and chips", { date: "2026-12-18" });
    const first = (await repeat(source.id)).body;
    const { status, body } = await repeat(source.id, { scale: 2, replace_id: first.id });
    expect(status).toBe(201);
    expect(body.calories).toBe(1530);
    const ids = handle.db.select({ id: entries.id }).from(entries).all().map((r) => r.id);
    expect(ids).toEqual([source.id, body.id]);
  });

  it("refuses to replace an entry that isn't a copy of this one", async () => {
    const source = await log("Turkey club and chips", { date: "2026-12-18" });
    const other = await log("Oatmeal");
    const res = await repeat(source.id, { replace_id: other.id });
    expect(res.status).toBe(400);
    expect(handle.db.select().from(entries).all()).toHaveLength(2);

    expect((await repeat(source.id, { replace_id: 9999 })).status).toBe(404);
    expect(handle.db.select().from(entries).all()).toHaveLength(2);
  });

  it("logs to a past day with the copied entry's meal unless one is given", async () => {
    const source = await log("Turkey club and chips", { date: "2026-12-15", meal_type: "dinner" });
    expect((await repeat(source.id, { date: "2026-12-17" })).body).toMatchObject({ local_date: "2026-12-17", meal_type: "dinner" });
    expect((await repeat(source.id, { date: "2026-12-17", meal_type: "snack" })).body.meal_type).toBe("snack");
  });

  it("rejects a future date, a bad body and an unknown entry", async () => {
    const source = await log("Turkey club and chips");
    expect((await repeat(source.id, { date: "2026-12-20" })).status).toBe(400);
    expect((await repeat(source.id, { scale: 0 })).status).toBe(400);
    expect((await repeat(9999)).status).toBe(404);
    expect((await repeat(Number.NaN)).status).toBe(404);
  });
});

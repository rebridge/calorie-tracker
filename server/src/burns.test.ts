import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { remainingKcal, type DayResponse, type DeleteBurnResponse, type Meal, type PutBurnResponse } from "@calorie-tracker/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import type { MealEstimator } from "./claude.js";
import { openDb } from "./db/index.js";
import { burns, entries } from "./db/schema.js";

const lunch: Meal = {
  meal_type: "lunch",
  items: [{ name: "Burrito", portion: "1", calories: 800, protein_g: 30, carbs_g: 90, fat_g: 30, confidence: "high", assumption: null }],
  not_food_reason: null,
};

let tmp: string;
let handle: ReturnType<typeof openDb>;
let clock: Date;
const estimateMeal = vi.fn<MealEstimator>(async () => ({
  meal: lunch,
  model: "claude-haiku-5-5",
  response: { id: "msg_test" },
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
  handle.db.delete(burns).run();
  handle.db.delete(entries).run();
  // 08:14 in New York on Tue Oct 13.
  clock = new Date("2026-10-13T12:14:00Z");
});

const put = (date: string, body: unknown) =>
  app.request(`/api/burns/${date}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const del = (date: string) => app.request(`/api/burns/${date}`, { method: "DELETE" });
const getDay = async (date = "today") => (await (await app.request(`/api/day/${date}`)).json()) as DayResponse;
const rows = () => handle.db.select().from(burns).all();

describe("PUT /api/burns/:date", () => {
  it("saves today's total (from TZ, not UTC) and returns it with the resolved date", async () => {
    // 22:00 on Oct 13 in New York is already Oct 14 in UTC.
    clock = new Date("2026-10-14T02:00:00Z");
    const res = await put("today", { calories: 650 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      local_date: "2026-10-13",
      calories: 650,
      created_at: "2026-10-14T02:00:00.000Z",
    } satisfies PutBurnResponse);
    expect(rows()).toEqual([{ localDate: "2026-10-13", calories: 650, createdAt: "2026-10-14T02:00:00.000Z" }]);
  });

  it("replaces the day's total rather than adding to it", async () => {
    await put("today", { calories: 300 });
    clock = new Date("2026-10-13T23:00:00Z");
    // The explicit date and the `today` alias address the same row.
    expect((await put("2026-10-13", { calories: 720 })).status).toBe(200);

    expect(rows()).toEqual([{ localDate: "2026-10-13", calories: 720, createdAt: "2026-10-13T23:00:00.000Z" }]);
    const day = await getDay();
    expect(day.burned).toEqual({ calories: 720, created_at: "2026-10-13T23:00:00.000Z" });
    expect(day.totals.burned_kcal).toBe(720);
  });

  it("accepts a past date and keeps days separate", async () => {
    await put("2026-10-05", { calories: 250 });
    await put("today", { calories: 100 });
    expect(rows()).toHaveLength(2);
    expect((await getDay("2026-10-05")).totals.burned_kcal).toBe(250);
    expect((await getDay()).totals.burned_kcal).toBe(100);
  });

  it("rejects a future date with 400 and saves nothing", async () => {
    const res = await put("2026-10-14", { calories: 300 });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("invalid_date");
    expect(rows()).toEqual([]);
  });

  it("judges the future by the server's local day", async () => {
    // Still Oct 13 in New York, so Oct 14 is tomorrow even though UTC is already on Oct 14.
    clock = new Date("2026-10-14T02:00:00Z");
    expect((await put("2026-10-14", { calories: 50 })).status).toBe(400);
    expect((await put("2026-10-13", { calories: 50 })).status).toBe(200);
  });

  it.each(["2026-02-30", "yesterday", "20261013"])("rejects malformed date %s with 400", async (date) => {
    expect((await put(date, { calories: 300 })).status).toBe(400);
  });

  it.each([
    ["zero", { calories: 0 }],
    ["negative", { calories: -5 }],
    ["fractional", { calories: 12.5 }],
    ["a string", { calories: "300" }],
    ["null", { calories: null }],
    ["missing", {}],
    ["not JSON", "nope"],
  ])("rejects an invalid total (%s) with 400", async (_name, body) => {
    const res = await put("today", body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("invalid_request");
    expect(rows()).toEqual([]);
  });

  it("keeps the old total when a replacement is invalid", async () => {
    await put("today", { calories: 400 });
    expect((await put("today", { calories: -1 })).status).toBe(400);
    expect(rows()[0]?.calories).toBe(400);
  });
});

describe("DELETE /api/burns/:date", () => {
  it("deletes that day's total and leaves other days alone", async () => {
    await put("today", { calories: 100 });
    await put("2026-10-05", { calories: 300 });

    const res = await del("2026-10-05");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ local_date: "2026-10-05" } satisfies DeleteBurnResponse);
    expect((await getDay("2026-10-05")).burned).toBeNull();
    expect((await getDay()).burned?.calories).toBe(100);
  });

  it("returns 404 when the day has no total, including on a repeat delete", async () => {
    expect((await del("today")).status).toBe(404);
    await put("today", { calories: 300 });
    expect((await del("2026-10-13")).status).toBe(200);
    const again = await del("2026-10-13");
    expect(again.status).toBe(404);
    expect(((await again.json()) as { error: string }).error).toBe("not_found");
  });

  it("rejects future and malformed dates with 400", async () => {
    expect((await del("2026-10-14")).status).toBe(400);
    expect((await del("nope")).status).toBe(400);
  });
});

describe("GET /api/day/:date burned", () => {
  it("is null with zero burned until a total is logged", async () => {
    const day = await getDay("2026-10-01");
    expect(day.burned).toBeNull();
    expect(day.totals.burned_kcal).toBe(0);
  });

  it("makes Remaining go up by the burned calories", async () => {
    await app.request("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "burrito" }),
    });
    const budget = (day: DayResponse) =>
      remainingKcal({ goal: day.goals.calorie_goal, eaten: day.totals.eaten_kcal, burned: day.totals.burned_kcal });

    const before = await getDay();
    expect(budget(before)).toBe(2000 - 800);

    await put("today", { calories: 300 });
    const after = await getDay();
    expect(after.totals).toMatchObject({ eaten_kcal: 800, burned_kcal: 300 });
    expect(budget(after)).toBe(budget(before) + 300);

    await del("today");
    expect(budget(await getDay())).toBe(budget(before));
  });

  it("keeps the burned total out of the meal groups", async () => {
    await put("today", { calories: 300 });
    const day = await getDay();
    expect(day.meals.every((m) => m.entries.length === 0 && m.calories === 0)).toBe(true);
    expect(day.totals.eaten_kcal).toBe(0);
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_HEIGHT_IN,
  estimateStepKcal,
  remainingKcal,
  type CaloriesResponse,
  type DayResponse,
  type DeleteStepsResponse,
  type PutStepsResponse,
} from "@calorie-tracker/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { openDb } from "./db/index.js";
import { burns, settings, steps, weights } from "./db/schema.js";

let tmp: string;
let handle: ReturnType<typeof openDb>;
let clock: Date;
let app: ReturnType<typeof createApp>;
const prevTz = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "America/New_York";
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "calorie-tracker-steps-"));
  handle = openDb(path.join(tmp, "calories.db"));
  app = createApp({ db: handle.db, estimateMeal: () => Promise.reject(new Error("not used")), now: () => clock });
});

afterAll(() => {
  handle.sqlite.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  if (prevTz === undefined) delete process.env.TZ;
  else process.env.TZ = prevTz;
});

beforeEach(() => {
  handle.db.delete(steps).run();
  handle.db.delete(burns).run();
  handle.db.delete(weights).run();
  handle.db.update(settings).set({ heightIn: 70 }).run();
  // 08:14 in New York on Tue Oct 13.
  clock = new Date("2026-10-13T12:14:00Z");
});

const json = (method: string, url: string, body: unknown) =>
  app.request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const put = (date: string, body: unknown) => json("PUT", `/api/steps/${date}`, body);
const del = (date: string) => app.request(`/api/steps/${date}`, { method: "DELETE" });
const putWeight = (date: string, weight_lb: number) => json("PUT", `/api/weights/${date}`, { weight_lb });
const putBurn = (date: string, calories: number) => json("PUT", `/api/burns/${date}`, { calories });
const getDay = async (date = "today") => (await (await app.request(`/api/day/${date}`)).json()) as DayResponse;
const rows = () => handle.db.select().from(steps).all();
/** The estimate at the test's 5′10″ height. */
const kcal = (count: number, weightLb: number) => estimateStepKcal({ steps: count, weightLb, heightIn: 70 });

describe("estimateStepKcal", () => {
  it("puts 10,000 steps at 5′10″ and 180 lb at about 300 kcal", () => {
    expect(estimateStepKcal({ steps: 10_000, weightLb: 180, heightIn: 70 })).toBe(300);
  });

  it("scales with steps, weight and height", () => {
    expect(estimateStepKcal({ steps: 5_000, weightLb: 180, heightIn: 70 })).toBe(150);
    expect(estimateStepKcal({ steps: 10_000, weightLb: 240, heightIn: 70 })).toBe(401);
    expect(estimateStepKcal({ steps: 10_000, weightLb: 180, heightIn: 64 })).toBeLessThan(300);
  });
});

describe("PUT /api/steps/:date", () => {
  it("saves today's count (from TZ, not UTC) and returns it with its estimate", async () => {
    await putWeight("2026-10-10", 180);
    // 22:00 on Oct 13 in New York is already Oct 14 in UTC.
    clock = new Date("2026-10-14T02:00:00Z");
    const res = await put("today", { steps: 10_000 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      local_date: "2026-10-13",
      steps: 10_000,
      kcal: 300,
      created_at: "2026-10-14T02:00:00.000Z",
    } satisfies PutStepsResponse);
    expect(rows()).toEqual([{ localDate: "2026-10-13", steps: 10_000, createdAt: "2026-10-14T02:00:00.000Z" }]);
  });

  it("replaces the day's count rather than adding to it", async () => {
    await put("today", { steps: 4_000 });
    clock = new Date("2026-10-13T23:00:00Z");
    expect((await put("2026-10-13", { steps: 9_500 })).status).toBe(200);
    expect(rows()).toEqual([{ localDate: "2026-10-13", steps: 9_500, createdAt: "2026-10-13T23:00:00.000Z" }]);
  });

  it("saves the count without an estimate when no weight has ever been logged", async () => {
    const res = await put("today", { steps: 8_000 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ steps: 8_000, kcal: null });
  });

  it("rejects a future date with 400 and saves nothing", async () => {
    const res = await put("2026-10-14", { steps: 5_000 });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("invalid_date");
    expect(rows()).toEqual([]);
  });

  it.each(["2026-02-30", "yesterday", "20261013"])("rejects malformed date %s with 400", async (date) => {
    expect((await put(date, { steps: 5_000 })).status).toBe(400);
  });

  it.each([
    ["zero", { steps: 0 }],
    ["negative", { steps: -5 }],
    ["fractional", { steps: 12.5 }],
    ["a string", { steps: "5000" }],
    ["implausibly many", { steps: 1_000_000 }],
    ["missing", {}],
    ["not JSON", "nope"],
  ])("rejects an invalid count (%s) with 400", async (_name, body) => {
    const res = await put("today", body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("invalid_request");
    expect(rows()).toEqual([]);
  });
});

describe("DELETE /api/steps/:date", () => {
  it("deletes that day's count and leaves other days alone", async () => {
    await put("today", { steps: 3_000 });
    await put("2026-10-05", { steps: 7_000 });
    const res = await del("2026-10-05");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ local_date: "2026-10-05" } satisfies DeleteStepsResponse);
    expect((await getDay("2026-10-05")).steps).toBeNull();
    expect((await getDay()).steps?.steps).toBe(3_000);
  });

  it("returns 404 when the day has no count", async () => {
    const res = await del("today");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe("not_found");
  });

  it("rejects future and malformed dates with 400", async () => {
    expect((await del("2026-10-14")).status).toBe(400);
    expect((await del("nope")).status).toBe(400);
  });
});

describe("GET /api/day/:date steps", () => {
  it("is null, with nothing burned, until steps are logged", async () => {
    const day = await getDay();
    expect(day.steps).toBeNull();
    expect(day.totals).toMatchObject({ burned_kcal: 0, burned_source: null });
  });

  it("counts the step estimate as burned when there's no logged total, so Remaining goes up by it", async () => {
    await putWeight("today", 180);
    await put("today", { steps: 10_000 });
    const day = await getDay();
    expect(day.steps).toEqual({ steps: 10_000, kcal: 300, created_at: clock.toISOString() });
    expect(day.burned).toBeNull();
    expect(day.totals).toMatchObject({ burned_kcal: 300, burned_source: "steps" });
    expect(remainingKcal({ goal: day.goals.calorie_goal, eaten: 0, burned: day.totals.burned_kcal })).toBe(2300);
  });

  it("uses the logged total instead of the step estimate when the day has both, and still reports the estimate", async () => {
    await putWeight("today", 180);
    await put("today", { steps: 10_000 });
    await putBurn("today", 650);
    const day = await getDay();
    expect(day.totals).toMatchObject({ burned_kcal: 650, burned_source: "logged" });
    expect(day.steps?.kcal).toBe(300);

    // Deleting the logged total falls back to the steps.
    await app.request("/api/burns/today", { method: "DELETE" });
    expect((await getDay()).totals).toMatchObject({ burned_kcal: 300, burned_source: "steps" });
  });

  it("counts nothing burned for steps when no weight has ever been logged", async () => {
    await put("today", { steps: 10_000 });
    const day = await getDay();
    expect(day.steps).toMatchObject({ steps: 10_000, kcal: null });
    expect(day.totals).toMatchObject({ burned_kcal: 0, burned_source: null });
  });

  it("estimates from the latest weight on or before the day", async () => {
    await putWeight("2026-10-01", 200);
    await putWeight("2026-10-08", 180);
    await putWeight("2026-10-12", 160); // after the day: ignored
    await put("2026-10-10", { steps: 10_000 });
    expect((await getDay("2026-10-10")).steps?.kcal).toBe(kcal(10_000, 180));
    // A weight logged on the day itself wins.
    await putWeight("2026-10-10", 170);
    expect((await getDay("2026-10-10")).steps?.kcal).toBe(kcal(10_000, 170));
  });

  it("falls back to the earliest later weight when none was logged before the day", async () => {
    await put("2026-10-02", { steps: 10_000 });
    await putWeight("2026-10-09", 190);
    await putWeight("2026-10-11", 150);
    expect((await getDay("2026-10-02")).steps?.kcal).toBe(kcal(10_000, 190));
  });

  it("uses the height from settings, or the default height when none is set", async () => {
    await putWeight("today", 180);
    await put("today", { steps: 10_000 });
    handle.db.update(settings).set({ heightIn: 64 }).run();
    expect((await getDay()).steps?.kcal).toBe(estimateStepKcal({ steps: 10_000, weightLb: 180, heightIn: 64 }));
    handle.db.update(settings).set({ heightIn: null }).run();
    expect((await getDay()).steps?.kcal).toBe(estimateStepKcal({ steps: 10_000, weightLb: 180, heightIn: DEFAULT_HEIGHT_IN }));
  });
});

describe("GET /api/calories with steps", () => {
  const trend = async () => (await (await app.request("/api/calories?range=7d")).json()) as CaloriesResponse;

  it("counts the step estimate on days without a logged total, and the logged total where there is one", async () => {
    await putWeight("2026-10-01", 180);
    await put("2026-10-10", { steps: 10_000 });
    await put("2026-10-11", { steps: 10_000 });
    await putBurn("2026-10-11", 500);
    await putBurn("2026-10-12", 400);
    expect((await trend()).points).toEqual([
      { date: "2026-10-10", eaten_kcal: 0, burned_kcal: 300 },
      { date: "2026-10-11", eaten_kcal: 0, burned_kcal: 500 },
      { date: "2026-10-12", eaten_kcal: 0, burned_kcal: 400 },
    ]);
  });

  it("uses each day's own nearest weight across the range", async () => {
    await putWeight("2026-09-01", 200); // before the range: still the weight for its first days
    await putWeight("2026-10-10", 160);
    await put("2026-10-08", { steps: 10_000 });
    await put("2026-10-12", { steps: 10_000 });
    expect((await trend()).points).toEqual([
      { date: "2026-10-08", eaten_kcal: 0, burned_kcal: kcal(10_000, 200) },
      { date: "2026-10-12", eaten_kcal: 0, burned_kcal: kcal(10_000, 160) },
    ]);
  });

  it("leaves out a day whose steps can't be estimated and has nothing else", async () => {
    await put("2026-10-10", { steps: 10_000 });
    expect((await trend()).points).toEqual([]);
  });
});

import fs from "node:fs";
import path from "node:path";
import { Hono, type Context } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import {
  CreateEntryRequestSchema,
  formatShortDate,
  UpdateEntryRequestSchema,
  UpdateItemRequestSchema,
  type DayResponse,
  type DeleteEntryResponse,
  type DeleteItemResponse,
  type Entry,
  type HealthResponse,
  type UpdateEntryResponse,
  type UpdateItemResponse,
} from "@calorie-tracker/shared";
import { sql } from "drizzle-orm";
import { burnRoutes } from "./burns.js";
import { calorieRoutes } from "./calories.js";
import { ModelError, type Estimate, type MealEstimator } from "./claude.js";
import { invalidDateBody, parseDateParam } from "./date-param.js";
import type { Db } from "./db/index.js";
import { createEntry, deleteEntry, deleteItem, getDay, repeatEntry, updateEntry, updateItem } from "./entries.js";
import { firstIssue } from "./first-issue.js";
import { resolveMealType } from "./meal-type.js";
import { settingsRoutes } from "./settings.js";
import { localTime, today } from "./today.js";
import { weightRoutes } from "./weights.js";

/**
 * The path the app is served under, from a reverse proxy's X-Forwarded-Prefix ("/calories" -> "/calories/").
 * Anything missing or not a plain path (no "..", quotes or other characters that could escape the attribute) is "/".
 */
export function basePath(prefix: string | undefined): string {
  const segments = (prefix ?? "").split("/").filter(Boolean);
  const plain = segments.every((s) => /^[A-Za-z0-9._~-]+$/.test(s) && !/^\.+$/.test(s));
  return plain && segments.length ? `/${segments.join("/")}/` : "/";
}

export function createApp({
  db,
  webDist,
  mountPath,
  estimateMeal,
  now = () => new Date(),
}: {
  db: Db;
  webDist?: string;
  /** The path a proxy serves the app under (BASE_PATH), when it doesn't send X-Forwarded-Prefix. */
  mountPath?: string;
  estimateMeal: MealEstimator;
  /** Injectable clock for tests. "Today" always comes from the server, never the client. */
  now?: () => Date;
}) {
  const app = new Hono();

  const api = new Hono();
  api.get("/health", (c) => {
    db.run(sql`select 1`);
    return c.json({ ok: true } satisfies HealthResponse);
  });

  api.post("/entries", async (c) => {
    const body = CreateEntryRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_request", reason: firstIssue(body.error) }, 400);
    const { text, date, meal_type } = body.data;

    const instant = now();
    // Defaults to today; null means the date is in the future.
    const localDate = parseDateParam(date ?? "today", instant);
    if (!localDate) return c.json(invalidDateBody, 400);

    // A past day gets no local time: the clock says when it was logged, not when it was eaten.
    const current = today(instant);
    const time = localDate === current ? localTime(instant) : null;
    let estimate: Estimate;
    try {
      estimate = await estimateMeal({
        text,
        ...(time === null ? { pastDay: formatShortDate(localDate, current) } : { localTime: time }),
      });
    } catch (err) {
      const failure = err instanceof ModelError ? err : new ModelError("api_error", "The model call failed", {}, { cause: err });
      console.error("[entries] model error, nothing saved", {
        kind: failure.kind,
        reason: failure.message,
        ...failure.context,
        text,
        local_date: localDate,
        ...(failure.cause instanceof Error && { cause: failure.cause.message }),
      });
      return c.json({ error: "model_error", reason: failure.message }, 502);
    }

    const { items, not_food_reason } = estimate.meal;
    if (items.length === 0 || not_food_reason) {
      const reason = not_food_reason ?? "No food or drink found";
      console.warn("[entries] not food, nothing saved", { reason, text, local_date: localDate });
      return c.json({ error: "not_food", reason }, 422);
    }

    const entry = createEntry(db, {
      text,
      localDate,
      mealType: resolveMealType({ requested: meal_type, fromModel: estimate.meal.meal_type, localTime: time }),
      estimate,
      now: instant,
    });
    return c.json(entry satisfies Entry, 201);
  });

  api.get("/day/:date", (c) => {
    const date = parseDateParam(c.req.param("date"), now());
    if (!date) return c.json(invalidDateBody, 400);
    return c.json(getDay(db, date) satisfies DayResponse);
  });
  /** A positive integer id from the path; anything else can't match a row. */
  const parseId = (param: string) => (/^[1-9]\d*$/.test(param) ? Number(param) : null);
  const notFound = (what: string) => ({ error: "not_found", reason: `${what} not found` });
  const invalid = (reason: string) => ({ error: "invalid_request", reason });

  api.patch("/items/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const body = UpdateItemRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (id === null) return c.json(notFound("Item"), 404);
    if (!body.success) return c.json(invalid(firstIssue(body.error)), 400);
    const result = updateItem(db, id, body.data);
    if (!result) return c.json(notFound("Item"), 404);
    return c.json(result satisfies UpdateItemResponse);
  });

  api.delete("/items/:id", (c) => {
    const id = parseId(c.req.param("id"));
    const result = id === null ? undefined : deleteItem(db, id);
    if (!result) return c.json(notFound("Item"), 404);
    return c.json(result satisfies DeleteItemResponse);
  });

  api.patch("/entries/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const body = UpdateEntryRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (id === null) return c.json(notFound("Entry"), 404);
    if (!body.success) return c.json(invalid(firstIssue(body.error)), 400);
    const result = updateEntry(db, id, body.data);
    if (!result) return c.json(notFound("Entry"), 404);
    return c.json(result satisfies UpdateEntryResponse);
  });

  // Logs an existing entry again today. Nothing goes to the model, so it's instant and keeps the user's edits.
  api.post("/entries/:id/repeat", (c) => {
    const id = parseId(c.req.param("id"));
    const instant = now();
    const entry = id === null ? undefined : repeatEntry(db, id, { localDate: today(instant), now: instant });
    if (!entry) return c.json(notFound("Entry"), 404);
    return c.json(entry satisfies Entry, 201);
  });

  api.delete("/entries/:id", (c) => {
    const id = parseId(c.req.param("id"));
    const result = id === null ? undefined : deleteEntry(db, id);
    if (!result) return c.json(notFound("Entry"), 404);
    return c.json(result satisfies DeleteEntryResponse);
  });

  api.route("/", burnRoutes(db, now));
  api.route("/", calorieRoutes(db, now));
  api.route("/", settingsRoutes(db));
  api.route("/", weightRoutes(db, now));
  app.route("/api", api);
  // Registered before the SPA fallback so unknown API paths never get index.html.
  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  if (webDist && fs.existsSync(webDist)) {
    const indexHtml = fs.readFileSync(path.join(webDist, "index.html"), "utf8");
    // index.html carries `<base href="/">`; behind a reverse proxy that mounts the app under a path, the proxy's
    // X-Forwarded-Prefix (or else BASE_PATH) replaces it, so assets, API calls and client routes resolve under it.
    const page = (c: Context) => {
      c.header("Vary", "X-Forwarded-Prefix");
      const base = basePath(c.req.header("x-forwarded-prefix") || mountPath);
      return c.html(indexHtml.replace('<base href="/"', `<base href="${base}"`));
    };
    app.get("/", page);
    app.get("/index.html", page);
    app.use("*", serveStatic({ root: webDist }));
    // SPA fallback: client-side routes like /day or /settings get index.html.
    app.get("*", page);
  }

  return app;
}

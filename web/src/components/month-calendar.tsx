import { remainingKcal, type CaloriesResponse } from "@calorie-tracker/shared";
import { useMemo } from "react";
import { fmt } from "@/lib/meals";
import { cn } from "@/lib/utils";

/** Calories left (negative = over) for each day that has a meal logged, from the calories trend. */
export function useRemainingByDate(trend: CaloriesResponse | undefined) {
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const p of trend?.points ?? []) {
      if (p.eaten_kcal > 0) map.set(p.date, remainingKcal({ goal: trend!.goal_kcal, eaten: p.eaten_kcal, burned: p.burned_kcal }));
    }
    return map;
  }, [trend]);
}

/** "2026-12" → the month's days as YYYY-MM-DD, and the weekday (0 = Sunday) the 1st falls on. */
function monthDays(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  return { days, firstWeekday };
}

export const monthName = (month: string, withYear = false) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC", ...(withYear && { year: "numeric" }) });

/** How strongly a day is shaded: 600 kcal under or over is full strength. */
const strength = (remaining: number) => Math.min(1, Math.abs(remaining) / 600);

/** Background for a day: green under the goal, red over it, stronger the further off. */
function dayColor(remaining: number) {
  const k = strength(remaining);
  const color = remaining >= 0 ? "var(--good)" : "var(--bad)";
  return `color-mix(in srgb, ${color} ${Math.round(18 + k * 72)}%, var(--group))`;
}

/**
 * A month as a calendar, each logged day shaded by how far under (green) or over (red) the calorie goal it closed.
 * Days with no meals are plain; days after today are faded. Tapping a day opens it.
 */
export function MonthCalendar({
  month,
  remaining,
  today,
  onSelect,
  compact = false,
}: {
  month: string;
  remaining: Map<string, number>;
  today: string;
  onSelect: (date: string) => void;
  compact?: boolean;
}) {
  const { days, firstWeekday } = monthDays(month);
  return (
    <div>
      <div className="grid grid-cols-7 text-center text-[0.6875rem] font-semibold text-label-2" aria-hidden>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={i} className="pb-1.5">
            {d}
          </span>
        ))}
      </div>
      <div className={cn("grid grid-cols-7", compact ? "gap-1" : "gap-1.5")}>
        {Array.from({ length: firstWeekday }, (_, i) => (
          <span key={`pad-${i}`} />
        ))}
        {days.map((date) => {
          // Today is still going, so it isn't judged yet.
          const r = date === today ? undefined : remaining.get(date);
          const future = date > today;
          const day = Number(date.slice(8));
          const label =
            date === today
              ? `${date}, today`
              : r === undefined
                ? `${date}, nothing logged`
                : `${date}, ${fmt(Math.abs(r))} kcal ${r >= 0 ? "under" : "over"}`;
          return (
            <button
              key={date}
              type="button"
              disabled={future}
              onClick={() => onSelect(date)}
              aria-label={label}
              className={cn(
                "grid aspect-square place-items-center rounded-[0.55rem] font-medium tabular-nums",
                compact ? "text-[0.75rem]" : "text-[0.875rem]",
                r === undefined && !future && "bg-fill/60 text-label-2",
                future && "text-label-3",
                date === today && "ring-2 ring-label ring-offset-1 ring-offset-group",
              )}
              style={r === undefined ? undefined : { background: dayColor(r), color: strength(r) > 0.45 ? "#fff" : undefined }}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Under / over / not logged key for the calendar. */
export function CalendarLegend() {
  const swatch = (bg: string) => <span className="inline-block size-3 rounded-[0.2rem]" style={{ background: bg }} />;
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.75rem] text-label-2">
      <span className="flex items-center gap-1.5">{swatch(dayColor(500))} Under goal</span>
      <span className="flex items-center gap-1.5">{swatch(dayColor(-500))} Over goal</span>
      <span className="flex items-center gap-1.5">{swatch("var(--fill)")} No meals logged</span>
    </p>
  );
}

/** Totals for one month of the calendar's finished days: logged days, how many closed under, and the average left. */
export function monthStats(month: string, remaining: Map<string, number>, today: string) {
  const values = [...remaining].filter(([date]) => date.startsWith(month) && date < today).map(([, r]) => r);
  const under = values.filter((r) => r >= 0).length;
  const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
  return { logged: values.length, under, avg };
}

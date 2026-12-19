import { ChevronLeft, ChevronRight } from "lucide-react";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { HeaderButton, LargeTitle, SectionHeader } from "@/components/ios";
import { CalendarLegend, MonthCalendar, monthName, monthStats, useRemainingByDate } from "@/components/month-calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { useCalorieTrend } from "@/hooks/use-calories";
import { useDay } from "@/hooks/use-day";
import { useWeightTrend } from "@/hooks/use-weight";
import { fmt } from "@/lib/meals";
import { cn } from "@/lib/utils";

// Recharts is big; it loads after the calendar is on screen.
const CalorieTrendChart = lazy(() => import("@/components/calorie-trend-chart").then((m) => ({ default: m.CalorieTrendChart })));
const WeightTrendChart = lazy(() => import("@/components/weight-trend-chart").then((m) => ({ default: m.WeightTrendChart })));

/** "2026-12" plus or minus whole months. */
function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * `/history`: a month at a time as a calendar shaded by how each day closed against the goal, that month's
 * numbers, and the calories and weight charts. Tapping a day opens it.
 */
export function HistoryPage() {
  const navigate = useNavigate();
  const today = useDay("today").data?.date;
  const trend = useCalorieTrend("1y");
  const weights = useWeightTrend("1y");
  const remaining = useRemainingByDate(trend.data);
  const [month, setMonth] = useState<string | null>(null);
  const shown = month ?? today?.slice(0, 7);
  const earliest = today ? shiftMonth(today.slice(0, 7), -11) : undefined;

  const stats = shown && today ? monthStats(shown, remaining, today) : null;
  const weightChange = useMemo(() => {
    const inMonth = weights.data?.points.filter((p) => shown && p.date.startsWith(shown)) ?? [];
    return inMonth.length >= 2 ? Math.round((inMonth[inMonth.length - 1]!.weight_lb - inMonth[0]!.weight_lb) * 10) / 10 : null;
  }, [weights.data, shown]);

  return (
    <div>
      <LargeTitle title="History" back={{ to: "/", label: "Today" }} />

      <div className="group-box p-3">
        <div className="mb-2 flex items-center justify-between">
          <HeaderButton label="Previous month" disabled={!shown || !earliest || shown <= earliest} onClick={() => shown && setMonth(shiftMonth(shown, -1))}>
            <ChevronLeft className="size-5" />
          </HeaderButton>
          <h2 className="text-[1.0625rem] font-semibold">{shown ? monthName(shown, true) : " "}</h2>
          <HeaderButton
            label="Next month"
            disabled={!shown || !today || shown >= today.slice(0, 7)}
            onClick={() => shown && setMonth(shiftMonth(shown, 1))}
          >
            <ChevronRight className="size-5" />
          </HeaderButton>
        </div>
        {trend.isPending || !shown || !today ? (
          <Skeleton className="h-72 w-full" />
        ) : trend.isError ? (
          <p role="alert" className="py-12 text-center text-bad">
            Couldn't load your history: {trend.error.message}
          </p>
        ) : (
          <>
            <MonthCalendar month={shown} remaining={remaining} today={today} onSelect={(d) => navigate(d === today ? "/" : `/day/${d}`)} />
            <CalendarLegend />
          </>
        )}
      </div>

      {stats && (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          <Tile label="Avg. left / day" value={stats.avg === null ? "—" : `${stats.avg >= 0 ? "+" : "−"}${fmt(Math.abs(stats.avg))}`} tone={stats.avg === null ? undefined : stats.avg >= 0 ? "good" : "bad"} />
          <Tile label="Days under" value={stats.logged ? `${stats.under} / ${stats.logged}` : "—"} />
          <Tile
            label="Weight"
            value={weightChange === null ? "—" : `${weightChange > 0 ? "+" : weightChange < 0 ? "−" : ""}${Math.abs(weightChange).toFixed(1)}`}
            unit={weightChange === null ? undefined : "lb"}
          />
        </div>
      )}

      <ChartCard title="Calories vs goal">{today && <CalorieTrendChart date={today} />}</ChartCard>
      <ChartCard title="Weight">{today && <WeightTrendChart date={today} />}</ChartCard>
      <div className="h-8" />
    </div>
  );
}

function Tile({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone?: "good" | "bad" }) {
  return (
    <div className="group-box px-3 py-2.5">
      <p className="text-[0.75rem] text-label-2">{label}</p>
      <p className={cn("mt-0.5 text-[1.375rem] font-bold tabular-nums", tone === "good" && "text-good", tone === "bad" && "text-bad")}>
        {value}
        {unit && <span className="ml-0.5 text-[0.8125rem] font-medium text-label-2">{unit}</span>}
      </p>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <SectionHeader>{title}</SectionHeader>
      <div className="group-box px-3 pt-1 pb-3">
        <ErrorBoundary
          fallback={
            <p role="alert" className="py-8 text-center text-[0.9375rem] text-bad">
              Couldn't load the chart. Reload to try again.
            </p>
          }
        >
          <Suspense fallback={<Skeleton className="mt-3 h-64 w-full" />}>{children}</Suspense>
        </ErrorBoundary>
      </div>
    </section>
  );
}

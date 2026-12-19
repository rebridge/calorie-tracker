import { addDays } from "@calorie-tracker/shared";
import { CalendarDays, ChevronRight, Settings } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { DayView } from "@/components/day-view";
import { HeaderButton, LargeTitle, SectionHeader } from "@/components/ios";
import { MonthCalendar, monthName, monthStats, useRemainingByDate } from "@/components/month-calendar";
import { Usuals } from "@/components/usuals";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCalorieTrend } from "@/hooks/use-calories";
import { useDay } from "@/hooks/use-day";
import { useSwipe } from "@/hooks/use-swipe";

const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

/** `/`: today. Usual meals up top for one-tap logging, then what's logged, body and activity, and this month. */
export function TodayPage() {
  const day = useDay("today");
  const navigate = useNavigate();
  const today = day.data?.date;
  const swipe = useSwipe((step) => {
    if (step === -1 && today) navigate(`/day/${addDays(today, -1)}`);
  });

  return (
    <div className="touch-pan-y touch-pinch-zoom" {...swipe}>
      <LargeTitle
        title="Today"
        subtitle={today ? longDate(today) : " "}
        actions={
          <>
            <HeaderButton label="History" onClick={() => navigate("/history")}>
              <CalendarDays className="size-5" />
            </HeaderButton>
            <HeaderButton label="Settings" onClick={() => navigate("/settings")}>
              <Settings className="size-5" />
            </HeaderButton>
          </>
        }
      />
      {day.isError ? (
        <div role="alert" className="space-y-3 py-12 text-center">
          <p className="text-bad">Couldn't load today: {day.error.message}</p>
          <Button variant="outline" className="h-11" onClick={() => day.refetch()} disabled={day.isFetching}>
            Try again
          </Button>
        </div>
      ) : day.isPending ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading today">
          <Skeleton className="h-36 rounded-[var(--radius)] bg-group" />
          <Skeleton className="h-64 rounded-[var(--radius)] bg-group" />
        </div>
      ) : (
        <DayView day={day.data} today={day.data.date} between={<Usuals day={day.data} />} after={<ThisMonth today={day.data.date} />} />
      )}
    </div>
  );
}

/** This month's calendar, small, linking to History. */
function ThisMonth({ today }: { today: string }) {
  const navigate = useNavigate();
  const trend = useCalorieTrend("90d");
  const remaining = useRemainingByDate(trend.data);
  const month = today.slice(0, 7);
  const { logged, under } = monthStats(month, remaining, today);

  return (
    <section aria-labelledby="month-heading">
      <SectionHeader
        id="month-heading"
        action={
          <Link to="/history" className="flex items-center text-[0.9375rem] text-tint">
            History <ChevronRight className="size-4" />
          </Link>
        }
      >
        {monthName(month)}
      </SectionHeader>
      <div className="group-box p-3">
        {trend.isPending ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <>
            <MonthCalendar month={month} remaining={remaining} today={today} compact onSelect={(d) => navigate(d === today ? "/" : `/day/${d}`)} />
            <p className="mt-2.5 text-[0.8125rem] text-label-2">
              {logged === 0 ? "Nothing logged this month yet." : `${under} of ${logged} logged days under your goal.`}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

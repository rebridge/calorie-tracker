import { addDays, formatDayLabel, LocalDateSchema } from "@calorie-tracker/shared";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { DayView } from "@/components/day-view";
import { HeaderButton, LargeTitle } from "@/components/ios";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dayQueryOptions, useDay } from "@/hooks/use-day";
import { useSwipe } from "@/hooks/use-swipe";
import { ApiError } from "@/lib/api";

/**
 * `/day/:date`: a past day, opened from the calendar or by swiping. Today's date comes from the server, and
 * `/day/<today>` (or no date) goes to `/`. Queries are keyed ['day', 'YYYY-MM-DD'], today's ['day', 'today'].
 */
export function DayPage() {
  const { date: param } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayQuery = useDay("today");
  const valid = param !== undefined && LocalDateSchema.safeParse(param).success;
  const day = useDay(valid ? param : "today");
  const today = todayQuery.data?.date;

  const goTo = (date: string) => navigate(date === today ? "/" : `/day/${date}`);
  const swipe = useSwipe((step) => {
    if (!valid || !today) return;
    const next = addDays(param, step);
    if (next <= today) goTo(next);
  });

  // Warm the cache for the neighbouring days so stepping to them is instant.
  const loaded = day.data?.date;
  useEffect(() => {
    if (!loaded || !today || loaded >= today) return;
    void queryClient.prefetchQuery(dayQueryOptions(addDays(loaded, -1)));
    const next = addDays(loaded, 1);
    if (next < today) void queryClient.prefetchQuery(dayQueryOptions(next));
  }, [queryClient, loaded, today]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [param]);

  if (param === undefined || (today !== undefined && param === today)) return <Navigate to="/" replace />;

  const title = valid && today ? formatDayLabel(param, today) : "Day";
  return (
    <div className="touch-pan-y touch-pinch-zoom" {...swipe}>
      <LargeTitle
        title={title}
        subtitle={valid && today && param.slice(0, 4) !== today.slice(0, 4) ? param.slice(0, 4) : undefined}
        back={{ to: "/history", label: "History" }}
        actions={
          valid &&
          today && (
            <>
              <HeaderButton label="Previous day" onClick={() => goTo(addDays(param, -1))}>
                <ChevronLeft className="size-5" />
              </HeaderButton>
              <HeaderButton label="Next day" onClick={() => goTo(addDays(param, 1))} disabled={param >= today}>
                <ChevronRight className="size-5" />
              </HeaderButton>
            </>
          )
        }
      />
      {!valid ? (
        <DayError error={new ApiError(400, "That isn't a date")} />
      ) : day.isError ? (
        <DayError error={day.error} onRetry={() => day.refetch()} retrying={day.isFetching} />
      ) : day.isPending || !today ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading day">
          <Skeleton className="h-36 rounded-[var(--radius)] bg-group" />
          <Skeleton className="h-48 rounded-[var(--radius)] bg-group" />
        </div>
      ) : (
        // Keyed by date so no sheet or draft carries over from one day to the next.
        <DayView key={day.data.date} day={day.data} today={today} />
      )}
    </div>
  );
}

function DayError({ error, onRetry, retrying }: { error: Error; onRetry?: () => void; retrying?: boolean }) {
  // A 4xx is a date the server refuses (in the future or malformed); trying again can't change that.
  const refused = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return (
    <div role="alert" className="space-y-3 py-12 text-center">
      <p className="text-bad">{refused ? `Can't show this day: ${error.message}` : `Couldn't load this day: ${error.message}`}</p>
      {refused || !onRetry ? (
        <Link to="/" className={buttonVariants({ variant: "outline", className: "h-11" })}>
          Go to today
        </Link>
      ) : (
        <Button variant="outline" className="h-11" onClick={onRetry} disabled={retrying}>
          Try again
        </Button>
      )}
    </div>
  );
}

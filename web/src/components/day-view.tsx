import { formatShortDate, type CreateEntryRequest, type DayResponse, type MealType, type PastMeal } from "@calorie-tracker/shared";
import { Search } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ActivitySheet } from "@/components/activity-sheet";
import { BodyActivity } from "@/components/body-activity";
import { LoggedList } from "@/components/logged-list";
import { useLoggedBanner } from "@/components/logged-banner";
import { SearchSheet } from "@/components/search-sheet";
import { SummaryCard } from "@/components/summary-card";
import { WeightSheet } from "@/components/weight-sheet";
import { useCreateEntry, usePendingEstimates } from "@/hooks/use-day";
import { ApiError } from "@/lib/api";
import { mealTitle } from "@/lib/meals";

function failureMessage(err: Error) {
  if (err instanceof ApiError && err.status === 422) return `That doesn't look like food: ${err.message}`;
  // 502 (model refused, errored or returned junk), network errors, anything else.
  return "Couldn't estimate that. Try again.";
}

type Sheet = { kind: "search" } | { kind: "weight" } | { kind: "activity"; focus: "steps" | "burned" } | null;

/**
 * One day's page body, shared by Today and past days: the summary, what's logged, body and activity, and the
 * floating dock (search, weight, burned) with the sheets it opens. `between` goes after the summary (Today's
 * usual meals) and `after` at the end.
 */
export function DayView({ day, today, between, after }: { day: DayResponse; today: string; between?: ReactNode; after?: ReactNode }) {
  const isToday = day.date === today;
  // Today's requests carry no date: the server decides what today is.
  const dateParam = isToday ? "today" : day.date;
  const pastDate = isToday ? undefined : day.date;
  const [sheet, setSheet] = useState<Sheet>(null);
  const [draft, setDraft] = useState("");
  const [mealType, setMealType] = useState<MealType | null>(null);
  const createEntry = useCreateEntry();
  const pending = usePendingEstimates(pastDate);
  const { logAgain, showLogged } = useLoggedBanner();
  const close = useCallback(() => setSheet(null), []);

  function estimate(text: string) {
    const body: CreateEntryRequest = { text };
    if (pastDate) {
      body.date = pastDate;
      if (mealType) body.meal_type = mealType;
    }
    setSheet(null);
    setDraft("");
    createEntry.mutate(body, {
      onSuccess: (entry) => showLogged(entry),
      // Put the text back so reopening search picks up where it left off.
      onError: (err) => {
        setDraft((d) => d || text);
        toast.error(failureMessage(err));
      },
    });
  }

  function pick(meal: PastMeal) {
    setSheet(null);
    setDraft("");
    logAgain(meal, isToday ? {} : { date: day.date, mealType: mealType ?? undefined });
  }

  return (
    <>
      <div className="pb-[var(--dock-h)]">
        <SummaryCard day={day} />
        {between}
        <LoggedList day={day} today={today} pending={pending} />
        <BodyActivity
          day={day}
          today={today}
          onWeight={() => setSheet({ kind: "weight" })}
          onActivity={(focus) => setSheet({ kind: "activity", focus })}
        />
        {after}
      </div>

      <Dock
        draft={draft}
        pastDay={pastDate && formatShortDate(pastDate, today)}
        onSearch={() => setSheet({ kind: "search" })}
        onWeight={() => setSheet({ kind: "weight" })}
        onBurned={() => setSheet({ kind: "activity", focus: "burned" })}
      />

      <SearchSheet
        open={sheet?.kind === "search"}
        onClose={close}
        draft={draft}
        setDraft={setDraft}
        pastDay={pastDate && formatShortDate(pastDate, today)}
        mealType={mealType}
        setMealType={setMealType}
        onPick={pick}
        onEstimate={estimate}
      />
      <WeightSheet
        date={day.date}
        today={today}
        weight={day.weight}
        open={sheet?.kind === "weight"}
        onOpenChange={(open) => !open && close()}
      />
      <ActivitySheet
        day={day}
        dateParam={dateParam}
        focus={sheet?.kind === "activity" ? sheet.focus : "burned"}
        open={sheet?.kind === "activity"}
        onOpenChange={(open) => !open && close()}
      />
    </>
  );
}

/** Floating bar at the bottom: the meal search field, and round buttons for weight and calories burned. */
function Dock({
  draft,
  pastDay,
  onSearch,
  onWeight,
  onBurned,
}: {
  draft: string;
  pastDay?: string;
  onSearch: () => void;
  onWeight: () => void;
  onBurned: () => void;
}) {
  const round =
    "grid size-[3.25rem] shrink-0 place-items-center rounded-full bg-group/90 text-xl shadow-[0_6px_20px_rgba(0,0,0,0.12)] ring-1 ring-black/5 backdrop-blur-xl active:scale-95 dark:ring-white/10";
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
      {/* Fades the list out under the dock so rows don't show through between the buttons. */}
      <div className="h-8 bg-gradient-to-b from-transparent to-grouped" />
      <div className="pb-safe pointer-events-auto bg-grouped">
        <div className="mx-auto flex max-w-md items-center gap-2 px-3 pt-1 pb-3">
          <button
            type="button"
            onClick={onSearch}
            className="flex h-[3.25rem] min-w-0 flex-1 items-center gap-2.5 rounded-full bg-group/90 px-4 text-left shadow-[0_6px_20px_rgba(0,0,0,0.12)] ring-1 ring-black/5 backdrop-blur-xl dark:ring-white/10"
          >
            <Search className="size-5 shrink-0 text-label-2" aria-hidden />
            <span className={draft ? "truncate text-[1.0625rem]" : "truncate text-[1.0625rem] text-label-2"}>
              {draft ? mealTitle(draft) : pastDay ? `Add to ${pastDay}…` : "Describe a meal…"}
            </span>
          </button>
          <button type="button" onClick={onWeight} aria-label="Log weight" className={round}>
            <span aria-hidden>⚖️</span>
          </button>
          <button type="button" onClick={onBurned} aria-label="Log calories burned or steps" className={round}>
            <span aria-hidden>🔥</span>
          </button>
        </div>
      </div>
    </div>
  );
}

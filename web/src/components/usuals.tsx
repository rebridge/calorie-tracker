import { MEAL_TYPES, mealKey, mealTypeForTime, type DayResponse, type MealType } from "@calorie-tracker/shared";
import { Check, ChevronDown, Plus } from "lucide-react";
import { useState } from "react";
import { SectionHeader } from "@/components/ios";
import { useLoggedBanner } from "@/components/logged-banner";
import { Skeleton } from "@/components/ui/skeleton";
import { pickUsuals, useMealHistory, type Usual } from "@/hooks/use-meal-history";
import { fmt, foodEmoji, mealLabels, mealTitle, nowHHMM } from "@/lib/meals";
import { cn } from "@/lib/utils";

/**
 * Today's one-tap tiles: the meals you usually eat at this time of day. The header picks another meal (say, a
 * breakfast you forgot to log). A tap logs the meal straight away; the banner offers Undo and a portion change.
 */
export function Usuals({ day }: { day: DayResponse }) {
  const [mealType, setMealType] = useState<MealType>(() => mealTypeForTime(nowHHMM()));
  const history = useMealHistory();
  const { logAgain, pendingSource } = useLoggedBanner();

  const usuals = history.data ? pickUsuals(history.data.meals, mealType, history.data.today) : [];
  // Already eaten at this meal today: the tile shows a tick (another tap still logs another one).
  const loggedToday = new Set(
    day.meals.find((m) => m.meal_type === mealType)?.entries.map((e) => mealKey(e.raw_text)) ?? [],
  );

  return (
    <section aria-labelledby="usuals-heading">
      <SectionHeader id="usuals-heading">
        <span className="relative inline-flex items-center gap-1">
          {mealLabels[mealType]} · your usuals
          <ChevronDown className="size-3.5" strokeWidth={2.5} aria-hidden />
          {/* A native picker over the label: the phone's own menu, and it says what it does to screen readers. */}
          <select
            aria-label="Show usuals for"
            value={mealType}
            onChange={(e) => setMealType(e.target.value as MealType)}
            // 16px, or iOS zooms the page in when the picker opens.
            className="absolute inset-0 cursor-pointer text-base opacity-0"
          >
            {MEAL_TYPES.map((m) => (
              <option key={m} value={m}>
                {mealLabels[m]}
              </option>
            ))}
          </select>
        </span>
      </SectionHeader>

      {history.isPending ? (
        <div className="grid grid-cols-2 gap-2.5" aria-busy="true" aria-label="Loading your usual meals">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[8.25rem] rounded-[var(--radius)] bg-group" />
          ))}
        </div>
      ) : usuals.length === 0 ? (
        <p className="group-box px-4 py-5 text-center text-[0.9375rem] text-label-2">
          {history.isError ? "Couldn't load your past meals." : "Meals you log show up here, ready to log again with one tap."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5">
          {usuals.map((u) => (
            <li key={u.source_id}>
              <UsualTile
                usual={u}
                done={loggedToday.has(mealKey(u.text)) || pendingSource === u.source_id}
                onLog={() => logAgain(u, { mealType })}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UsualTile({ usual, done, onLog }: { usual: Usual; done: boolean; onLog: () => void }) {
  const title = mealTitle(usual.text);
  return (
    <button
      type="button"
      onClick={onLog}
      aria-label={`Log ${title}, ${usual.calories} calories`}
      className={cn(
        "relative flex h-[8.25rem] w-full flex-col rounded-[var(--radius)] bg-group p-3 text-left ring-inset transition active:scale-[0.97]",
        done && "ring-2 ring-good",
      )}
    >
      <span className="grid size-9 place-items-center rounded-[0.6rem] bg-tint-soft text-lg" aria-hidden>
        {foodEmoji(`${usual.text} ${usual.item_names.join(" ")}`)}
      </span>
      <span
        className={cn("absolute top-3 right-3 grid size-7 place-items-center rounded-full text-white", done ? "bg-good" : "bg-tint")}
        aria-hidden
      >
        {done ? <Check className="size-4" strokeWidth={3} /> : <Plus className="size-4.5" strokeWidth={2.75} />}
      </span>
      <span className="mt-2 line-clamp-2 text-[0.9375rem] leading-[1.3] font-semibold">
        {usual.leftover && <span className="text-tint">Leftover · </span>}
        {title}
      </span>
      <span className="mt-auto flex items-baseline justify-between pt-1 text-[0.8125rem]">
        <span className="font-medium tabular-nums">{fmt(usual.calories)} kcal</span>
        <span className="text-label-2 tabular-nums">{usual.count}×</span>
      </span>
    </button>
  );
}

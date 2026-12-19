import { remainingKcal, type DayResponse } from "@calorie-tracker/shared";
import { fmt } from "@/lib/meals";
import { cn } from "@/lib/utils";

/** The day's headline: calories left (or over), what was eaten and burned, and a bar of eaten against the budget. */
export function SummaryCard({ day }: { day: DayResponse }) {
  const goal = day.goals.calorie_goal;
  const { eaten_kcal: eaten, burned_kcal: burned, protein_g, carbs_g, fat_g } = day.totals;
  const left = remainingKcal({ goal, eaten, burned });
  const budget = goal + burned;
  const share = budget > 0 ? Math.min(1, eaten / budget) : 0;
  const over = left < 0;

  return (
    <section aria-label="Calories today" className="group-box p-4">
      <div className="flex items-end justify-between gap-3">
        <p className="flex items-baseline gap-1.5">
          <span className={cn("text-[2.75rem] leading-none font-bold tracking-tight tabular-nums", over && "text-bad")}>
            {fmt(Math.abs(left))}
          </span>
          <span className="text-[1.0625rem] text-label-2">{over ? "over" : "left"}</span>
        </p>
        <p className="pb-0.5 text-right text-[0.8125rem] leading-snug text-label-2">
          <b className="font-semibold text-label tabular-nums">{fmt(eaten)}</b> eaten ·{" "}
          <b className="font-semibold text-label tabular-nums">{fmt(burned)}</b> burned
          <br />
          goal {fmt(goal)}
        </p>
      </div>
      <div
        className="mt-3.5 h-2 overflow-hidden rounded-full bg-fill"
        role="meter"
        aria-label="Eaten of today's budget"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={eaten}
      >
        <div className={cn("h-full rounded-full", over ? "bg-bad" : "bg-tint")} style={{ width: `${share * 100}%` }} />
      </div>
      <p className="mt-2.5 flex gap-4 text-[0.8125rem] text-label-2 tabular-nums">
        <span>
          P <b className="font-semibold text-label">{fmt(Math.round(protein_g))}</b>/{day.goals.protein_goal_g}g
        </span>
        <span>
          C <b className="font-semibold text-label">{fmt(Math.round(carbs_g))}</b>/{day.goals.carbs_goal_g}g
        </span>
        <span>
          F <b className="font-semibold text-label">{fmt(Math.round(fat_g))}</b>/{day.goals.fat_goal_g}g
        </span>
      </p>
    </section>
  );
}

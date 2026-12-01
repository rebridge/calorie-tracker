import { formatShortDate, type DayResponse } from "@calorie-tracker/shared";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { BurnDrawer } from "@/components/burn-drawer";
import { Button } from "@/components/ui/button";
import { fmt } from "@/lib/meals";

/**
 * That day's total calories burned with an edit button, or a prompt to log one. Sits beside the weight card.
 * One number per day: the end-of-day total, not each workout. `today` is the server's today (YYYY-MM-DD).
 */
export function BurnedCard({ day, today }: { day: DayResponse; today: string }) {
  const [open, setOpen] = useState(false);
  const { burned } = day;

  return (
    <section aria-label="Calories burned" className="rounded-xl border bg-card p-4 text-card-foreground shadow-xs">
      <h2 className="text-sm font-medium text-muted-foreground">Calories burned</h2>
      {burned ? (
        <div className="mt-1 flex items-center justify-between gap-3">
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl leading-none font-bold">{fmt(burned.calories)}</span>
            <span className="text-sm font-medium text-muted-foreground">kcal</span>
          </p>
          <Button variant="ghost" size="icon" className="-mr-2 size-11" aria-label="Edit calories burned" onClick={() => setOpen(true)}>
            <Pencil />
          </Button>
        </div>
      ) : (
        <Button variant="outline" className="mt-2 h-11 w-full justify-start text-base" onClick={() => setOpen(true)}>
          <Plus /> {day.date === today ? "Log today's calories burned" : `Log calories burned for ${formatShortDate(day.date, today)}`}
        </Button>
      )}
      <BurnDrawer date={day.date} burn={burned} open={open} onOpenChange={setOpen} />
    </section>
  );
}

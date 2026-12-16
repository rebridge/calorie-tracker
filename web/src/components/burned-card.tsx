import type { Burn, DayResponse, Steps } from "@calorie-tracker/shared";
import { Flame, Footprints, Pencil, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BurnDrawer } from "@/components/burn-drawer";
import { StepsDrawer } from "@/components/steps-drawer";
import { fmt } from "@/lib/meals";

/**
 * The calories that day counts as burned, then its two sources: a logged total (the end-of-day number from a
 * watch) and a step count with its estimate. The logged total wins when there are both, since it already
 * includes the walking. Sits beside the weight card.
 */
export function BurnedCard({ day }: { day: DayResponse }) {
  const [open, setOpen] = useState<"logged" | "steps" | null>(null);
  const { burned, steps, totals } = day;

  return (
    <section aria-label="Calories burned" className="rounded-xl border bg-card p-4 text-card-foreground shadow-xs">
      <h2 className="text-sm font-medium text-muted-foreground">Calories burned</h2>
      {totals.burned_source && (
        <div className="mt-1">
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl leading-none font-bold">{fmt(totals.burned_kcal)}</span>
            <span className="text-sm font-medium text-muted-foreground">kcal</span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {totals.burned_source === "logged" ? "Your logged total" : "Estimated from your steps"}
          </p>
        </div>
      )}
      <div className="mt-3 divide-y border-t">
        <SourceRow
          icon={<Flame />}
          label="Logged total"
          note={burned ? null : "From a watch or other tracker"}
          value={burned && `${fmt(burned.calories)} kcal`}
          actionLabel={burned ? `Edit logged total, ${fmt(burned.calories)} kcal` : "Log calories burned"}
          onClick={() => setOpen("logged")}
        />
        <SourceRow
          icon={<Footprints />}
          label="Steps"
          note={stepsNote(steps, burned)}
          value={steps && fmt(steps.steps)}
          actionLabel={steps ? `Edit steps, ${fmt(steps.steps)}` : "Log steps"}
          onClick={() => setOpen("steps")}
        />
      </div>
      <BurnDrawer date={day.date} burn={burned} open={open === "logged"} onOpenChange={(o) => setOpen(o ? "logged" : null)} />
      <StepsDrawer
        date={day.date}
        steps={steps}
        hasLoggedTotal={!!burned}
        open={open === "steps"}
        onOpenChange={(o) => setOpen(o ? "steps" : null)}
      />
    </section>
  );
}

/** What the steps row says under its label: what the count came to, and whether it's the number counted. */
function stepsNote(steps: Steps | null, logged: Burn | null): string {
  if (!steps) return "Counted when there's no logged total";
  if (steps.kcal === null) return "Log a weight to estimate calories";
  return logged ? `≈${fmt(steps.kcal)} kcal, not counted: the logged total is used` : `≈${fmt(steps.kcal)} kcal`;
}

/** One tappable source line: icon, label and note on the left, the value (or "Add") and an edit/add icon on the right. */
function SourceRow({
  icon,
  label,
  note,
  value,
  actionLabel,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  note: string | null;
  value: string | null;
  actionLabel: string;
  onClick: () => void;
}) {
  // The wrapper carries the divider at the card's content width; the button reaches past it so its hover fill has room.
  return (
    <div>
      <button
        type="button"
        aria-label={actionLabel}
        onClick={onClick}
        className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{label}</span>
          {note && <span className="block text-xs text-muted-foreground">{note}</span>}
        </span>
        {value ? (
          <span className="text-base font-semibold tabular-nums">{value}</span>
        ) : (
          <span className="text-sm font-medium text-muted-foreground">Add</span>
        )}
        {value ? <Pencil /> : <Plus />}
      </button>
    </div>
  );
}

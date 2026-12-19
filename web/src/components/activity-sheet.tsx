import { DEFAULT_HEIGHT_IN, estimateStepKcal, MAX_STEPS, type DayResponse } from "@calorie-tracker/shared";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { SheetAction, SheetBar } from "@/components/ios";
import { usePreviousWeight } from "@/components/weight-sheet";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { useDeleteBurn, useSaveBurn } from "@/hooks/use-burns";
import { useSettings } from "@/hooks/use-settings";
import { useDeleteSteps, useSaveSteps } from "@/hooks/use-steps";
import { fmt } from "@/lib/meals";

/** A whole number in range, null for empty, or "bad" for anything else. */
function parseCount(text: string, max: number): number | null | "bad" {
  const t = text.trim().replace(/[,\s]/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n > 0 && n <= max ? n : "bad";
}

/**
 * Bottom sheet for what a day burned: its steps (estimated to calories) and a workout total from a watch, which
 * replaces the steps estimate. Clearing a field deletes that number.
 */
export function ActivitySheet({
  day,
  dateParam,
  focus,
  open,
  onOpenChange,
}: {
  day: DayResponse;
  /** "today" or the YYYY-MM-DD the day was saved under. */
  dateParam: string;
  /** Which field gets the keyboard when the sheet opens. */
  focus: "steps" | "burned";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <ActivityForm day={day} dateParam={dateParam} focus={focus} close={() => onOpenChange(false)} />
      </DrawerContent>
    </Drawer>
  );
}

function ActivityForm({
  day,
  dateParam,
  focus,
  close,
}: {
  day: DayResponse;
  dateParam: string;
  focus: "steps" | "burned";
  close: () => void;
}) {
  const [stepsText, setStepsText] = useState(day.steps ? String(day.steps.steps) : "");
  const [burnText, setBurnText] = useState(day.burned ? String(day.burned.calories) : "");
  const saveSteps = useSaveSteps(dateParam);
  const deleteSteps = useDeleteSteps(dateParam);
  const saveBurn = useSaveBurn(dateParam);
  const deleteBurn = useDeleteBurn(dateParam);
  const busy = [saveSteps, deleteSteps, saveBurn, deleteBurn].some((m) => m.isPending);

  // Focus inside the opening tap so iOS raises the keyboard; no scroll, or the page jumps under the sheet.
  useLayoutEffect(() => {
    document.getElementById(focus === "steps" ? "activity-steps" : "activity-burned")?.focus({ preventScroll: true });
  }, []);

  const steps = parseCount(stepsText, MAX_STEPS);
  const burn = parseCount(burnText, 20_000);
  const valid = steps !== "bad" && burn !== "bad";

  // Live estimate, the same way the server does it: the day's weight, else the last one before it.
  const prev = usePreviousWeight(day.date);
  const height = useSettings().data?.height_in ?? DEFAULT_HEIGHT_IN;
  const weightLb = day.weight?.weight_lb ?? prev?.weight_lb;
  const stepKcal = typeof steps === "number" && weightLb ? estimateStepKcal({ steps, weightLb, heightIn: height }) : null;

  async function submit() {
    if (!valid || busy) return;
    const jobs: Promise<unknown>[] = [];
    if (steps !== (day.steps?.steps ?? null)) {
      jobs.push(steps === null ? deleteSteps.mutateAsync() : saveSteps.mutateAsync({ steps }));
    }
    if (burn !== (day.burned?.calories ?? null)) {
      jobs.push(burn === null ? deleteBurn.mutateAsync() : saveBurn.mutateAsync({ calories: burn }));
    }
    // Each mutation shows its own error toast; the sheet stays open so nothing typed is lost.
    const results = await Promise.allSettled(jobs);
    if (results.every((r) => r.status === "fulfilled")) close();
  }

  const big = "w-full bg-transparent text-[2.5rem] leading-none font-bold tracking-tight tabular-nums outline-none placeholder:text-label-3 aria-invalid:text-bad";

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void submit();
      }}
    >
      <SheetBar
        title="Burned"
        description="Steps and a workout total for the day. A workout total replaces the steps estimate."
        onCancel={close}
        action={
          <SheetAction type="submit" disabled={!valid || busy}>
            {busy ? <LoaderCircle className="size-5 animate-spin" /> : "Save"}
          </SheetAction>
        }
      />
      <div className="min-h-0 space-y-3 overflow-y-auto px-4 pb-4">
        <label htmlFor="activity-steps" className="group-box block px-4 py-3">
          <span className="section-label">Steps</span>
          <span className="mt-1 flex items-baseline gap-2">
            <input
              id="activity-steps"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              aria-invalid={steps === "bad"}
              className={big}
            />
            <span className="shrink-0 text-[0.9375rem] text-label-2 tabular-nums">
              {stepKcal !== null ? `≈ ${fmt(stepKcal)} kcal` : typeof steps === "number" ? "log a weight to estimate" : ""}
            </span>
          </span>
          <span className="mt-1 block text-[0.8125rem] text-label-2">From your phone's Health app.</span>
        </label>

        <label htmlFor="activity-burned" className="group-box block px-4 py-3">
          <span className="section-label">Workout total</span>
          <span className="mt-1 flex items-baseline gap-2">
            <input
              id="activity-burned"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={burnText}
              onChange={(e) => setBurnText(e.target.value)}
              aria-invalid={burn === "bad"}
              className={big}
            />
            <span className="shrink-0 text-[0.9375rem] text-label-2">kcal</span>
          </span>
          <span className="mt-1 block text-[0.8125rem] text-label-2">The day's active calories from your watch.</span>
        </label>

        <p className="px-4 text-[0.8125rem] leading-snug text-label-2">
          A workout total replaces the steps estimate for the day, since your watch's number already includes the walking.
          Clear a box to remove it.
        </p>
      </div>
    </form>
  );
}

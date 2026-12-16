import { MAX_STEPS, type Steps } from "@calorie-tracker/shared";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeleteSteps, useSaveSteps } from "@/hooks/use-steps";
import { fmt } from "@/lib/meals";

/** A whole number of steps up to the server's limit, or null if the text isn't one. Thousands separators ("10,432") are fine. */
function parseSteps(text: string): number | null {
  const digits = text.replace(/[\s,]/g, "");
  if (digits === "") return null;
  const n = Number(digits);
  return Number.isInteger(n) && n > 0 && n <= MAX_STEPS ? n : null;
}

/**
 * Bottom sheet with one input for a day's step count (e.g. from the phone's Health app), prefilled when `steps`
 * exists. Saving replaces the count. `date` is YYYY-MM-DD or "today". `hasLoggedTotal` says the day already has a
 * logged calories-burned total, which is counted instead of the step estimate.
 */
export function StepsDrawer({
  date,
  steps,
  hasLoggedTotal,
  open,
  onOpenChange,
}: {
  date: string;
  steps: Steps | null;
  hasLoggedTotal: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        {/* Mounted only while open, so the input starts from the saved count every time. */}
        <StepsForm date={date} steps={steps} hasLoggedTotal={hasLoggedTotal} close={() => onOpenChange(false)} />
      </DrawerContent>
    </Drawer>
  );
}

function StepsForm({
  date,
  steps,
  hasLoggedTotal,
  close,
}: {
  date: string;
  steps: Steps | null;
  hasLoggedTotal: boolean;
  close: () => void;
}) {
  const [text, setText] = useState(steps ? String(steps.steps) : "");
  const save = useSaveSteps(date);
  const remove = useDeleteSteps(date);
  const busy = save.isPending || remove.isPending;
  const value = parseSteps(text);
  const invalid = text.trim() !== "" && value === null;

  // Focus the input of a new count as the sheet mounts; see BurnForm for why this isn't `autoFocus`.
  useLayoutEffect(() => {
    if (!steps) document.getElementById("steps-count")?.focus({ preventScroll: true });
    // Only on mount.
  }, []);

  function submit() {
    if (value === null || busy) return;
    if (value === steps?.steps) return close();
    save.mutate(
      { steps: value },
      {
        onSuccess: (saved) => {
          // The Log page has no Burned card, so say what the steps came to here.
          if (saved.kcal === null) toast.success("Steps saved. Log a weight to estimate the calories they burned.");
          else if (hasLoggedTotal) toast.success(`About ${fmt(saved.kcal)} kcal from steps. Not counted: this day has a logged total.`);
          else toast.success(`About ${fmt(saved.kcal)} kcal burned from ${fmt(saved.steps)} steps`);
          close();
        },
      },
    );
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        // React bubbles events through portals: without this the composer's form (the chip lives in it) would submit too.
        e.stopPropagation();
        submit();
      }}
    >
      <DrawerHeader>
        <DrawerTitle>{steps ? "Edit steps" : "Log steps"}</DrawerTitle>
        <DrawerDescription>
          The day&apos;s step count from your phone. Calories burned are estimated from it unless the day has a logged total.
        </DrawerDescription>
      </DrawerHeader>
      <div className="space-y-2 px-4 pb-2">
        <Label htmlFor="steps-count">Steps</Label>
        <Input
          id="steps-count"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 8,500"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={invalid}
          aria-describedby={invalid ? "steps-count-error" : undefined}
          className="h-11 text-base tabular-nums"
        />
        {invalid && (
          <p id="steps-count-error" className="text-sm text-destructive">
            A whole number up to {fmt(MAX_STEPS)}, please
          </p>
        )}
      </div>
      <DrawerFooter>
        <Button type="submit" className="h-11 text-base" disabled={value === null || busy}>
          {save.isPending && <LoaderCircle className="animate-spin" />}
          Save
        </Button>
        {steps && (
          <Button
            type="button"
            variant="outline"
            className="h-11 text-base text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => remove.mutate(undefined, { onSuccess: close })}
          >
            {remove.isPending && <LoaderCircle className="animate-spin" />}
            Delete
          </Button>
        )}
      </DrawerFooter>
    </form>
  );
}

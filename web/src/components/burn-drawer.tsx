import type { Burn } from "@calorie-tracker/shared";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeleteBurn, useSaveBurn } from "@/hooks/use-burns";

/** A positive whole number, or null if the text isn't one. */
function parseCalories(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Bottom sheet with one input for a day's total calories burned (the end-of-day number, not one workout),
 * prefilled when `burn` exists. Saving replaces the total. `date` is YYYY-MM-DD or "today".
 */
export function BurnDrawer({
  date,
  burn,
  open,
  onOpenChange,
}: {
  date: string;
  burn: Burn | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        {/* Mounted only while open, so the input starts from the saved total every time. */}
        <BurnForm date={date} burn={burn} close={() => onOpenChange(false)} />
      </DrawerContent>
    </Drawer>
  );
}

function BurnForm({ date, burn, close }: { date: string; burn: Burn | null; close: () => void }) {
  const [text, setText] = useState(burn ? String(burn.calories) : "");
  const save = useSaveBurn(date);
  const remove = useDeleteBurn(date);
  const busy = save.isPending || remove.isPending;
  const value = parseCalories(text);

  // Focus the input of a new total as the sheet mounts (still inside the tap, so iOS raises the keyboard).
  // Not `autoFocus`: the sheet is still below the screen at this point, and a plain focus() makes the browser
  // scroll the page up to reach it, taking the sheet off the top once it has slid in.
  useLayoutEffect(() => {
    if (!burn) document.getElementById("burn-calories")?.focus({ preventScroll: true });
    // Only on mount.
  }, []);

  function submit() {
    if (value === null || busy) return;
    if (value === burn?.calories) return close();
    save.mutate({ calories: value }, { onSuccess: close });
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
        <DrawerTitle>{burn ? "Edit calories burned" : "Log calories burned"}</DrawerTitle>
        <DrawerDescription>Enter the day&apos;s total. Saving replaces any earlier total.</DrawerDescription>
      </DrawerHeader>
      <div className="space-y-2 px-4 pb-2">
        <Label htmlFor="burn-calories">Total burned (kcal)</Label>
        <Input
          id="burn-calories"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 650"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={text.trim() !== "" && value === null}
          aria-describedby={text.trim() !== "" && value === null ? "burn-calories-error" : undefined}
          className="h-11 text-base tabular-nums"
        />
        {text.trim() !== "" && value === null && (
          <p id="burn-calories-error" className="text-sm text-destructive">
            Whole number, please
          </p>
        )}
      </div>
      <DrawerFooter>
        <Button type="submit" className="h-11 text-base" disabled={value === null || busy}>
          {save.isPending && <LoaderCircle className="animate-spin" />}
          Save
        </Button>
        {burn && (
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

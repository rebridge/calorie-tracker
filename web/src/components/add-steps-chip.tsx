import { Footprints } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StepsDrawer } from "@/components/steps-drawer";
import { useDay } from "@/hooks/use-day";

/**
 * Quick-action chip above the composer: "+ Steps", or "Edit steps" when the day already has a count.
 * `date` is YYYY-MM-DD or "today"; the day's steps come from the shared ['day', date] query.
 */
export function AddStepsChip({ date = "today" }: { date?: string }) {
  const [open, setOpen] = useState(false);
  const day = useDay(date).data;
  const steps = day?.steps ?? null;

  return (
    <>
      <Button type="button" variant="outline" className="h-11 rounded-full" onClick={() => setOpen(true)}>
        <Footprints />
        {steps ? "Edit steps" : "+ Steps"}
      </Button>
      <StepsDrawer date={date} steps={steps} hasLoggedTotal={!!day?.burned} open={open} onOpenChange={setOpen} />
    </>
  );
}

import { Flame } from "lucide-react";
import { useState } from "react";
import { BurnDrawer } from "@/components/burn-drawer";
import { Button } from "@/components/ui/button";
import { useDay } from "@/hooks/use-day";

/**
 * Quick-action chip above the composer: "+ Burned", or "Edit burned" when the day already has a total.
 * `date` is YYYY-MM-DD or "today"; the day's total comes from the shared ['day', date] query.
 */
export function AddBurnedChip({ date = "today" }: { date?: string }) {
  const [open, setOpen] = useState(false);
  const burn = useDay(date).data?.burned ?? null;

  return (
    <>
      <Button type="button" variant="outline" className="h-11 rounded-full" onClick={() => setOpen(true)}>
        <Flame />
        {burn ? "Edit burned" : "+ Burned"}
      </Button>
      <BurnDrawer date={date} burn={burn} open={open} onOpenChange={setOpen} />
    </>
  );
}

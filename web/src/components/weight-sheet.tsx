import { MAX_WEIGHT_LB, type Weight } from "@calorie-tracker/shared";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useMemo, useState } from "react";
import { Group, Row, SheetAction, SheetBar } from "@/components/ios";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { WheelBand, WheelColumn } from "@/components/wheel";
import { useDeleteWeight, useSaveWeight, useWeightTrend } from "@/hooks/use-weight";
import { whenLabel } from "@/lib/meals";
import { cn } from "@/lib/utils";

const MIN_LB = 50;
const MAX_LB = 500;
const WHOLE = Array.from({ length: MAX_LB - MIN_LB + 1 }, (_, i) => String(MIN_LB + i));
const TENTHS = Array.from({ length: 10 }, (_, i) => `.${i}`);

/** A positive number in lb, up to the server's limit (comma decimals from some keyboards are fine), or null. */
function parseWeight(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(n) && n > 0 && n <= MAX_WEIGHT_LB ? Math.round(n * 10) / 10 : null;
}

/** The newest weight logged before `date` in the last 90 days, from the cached trend. */
export function usePreviousWeight(date: string) {
  const trend = useWeightTrend("90d");
  return useMemo(() => {
    const before = trend.data?.points.filter((p) => p.date < date);
    return before?.length ? before[before.length - 1]! : null;
  }, [trend.data, date]);
}

/**
 * Bottom sheet for a day's weight. Opens on that day's weight, else the last one, so most mornings it's a nudge:
 * the chips step it by ±0.2 lb, the wheel covers bigger changes, and tapping the number lets you type it.
 */
export function WeightSheet({
  date,
  today,
  weight,
  open,
  onOpenChange,
}: {
  date: string;
  today: string;
  weight: Weight | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <WeightForm date={date} today={today} weight={weight} close={() => onOpenChange(false)} />
      </DrawerContent>
    </Drawer>
  );
}

function WeightForm({ date, today, weight, close }: { date: string; today: string; weight: Weight | null; close: () => void }) {
  const prev = usePreviousWeight(date);
  const [text, setText] = useState(() => {
    const start = weight?.weight_lb ?? prev?.weight_lb;
    return start === undefined ? "" : start.toFixed(1);
  });
  // The trend may arrive after the sheet opened: start from it then, unless something was typed.
  const [touched, setTouched] = useState(false);
  useLayoutEffect(() => {
    if (!touched && !weight && prev && text === "") setText(prev.weight_lb.toFixed(1));
  }, [prev, weight, touched, text]);

  const save = useSaveWeight(date === today ? "today" : date);
  const remove = useDeleteWeight(date === today ? "today" : date);
  const busy = save.isPending || remove.isPending;
  const value = parseWeight(text);
  const shown = value ?? prev?.weight_lb ?? 170;
  const whole = Math.min(MAX_LB, Math.max(MIN_LB, Math.floor(shown)));
  const tenth = Math.round((shown - Math.floor(shown)) * 10) % 10;

  const set = (n: number) => {
    setTouched(true);
    setText((Math.round(n * 10) / 10).toFixed(1));
  };

  function submit() {
    if (value === null || busy) return;
    if (value === weight?.weight_lb) return close();
    save.mutate({ weight_lb: value }, { onSuccess: close });
  }

  const diff = value !== null && prev ? Math.round((value - prev.weight_lb) * 10) / 10 : null;

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        submit();
      }}
    >
      <SheetBar
        title="Weight"
        description="Your weight in pounds. Nudge it with the chips or the wheel, or tap the number to type it."
        onCancel={close}
        action={
          <SheetAction type="submit" disabled={value === null || busy}>
            {save.isPending ? <LoaderCircle className="size-5 animate-spin" /> : "Save"}
          </SheetAction>
        }
      />
      <div className="min-h-0 overflow-y-auto px-4 pb-4">
        <label className="flex items-baseline justify-center gap-1">
          <span className="sr-only">Weight in pounds</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={text}
            placeholder="—"
            onChange={(e) => {
              setTouched(true);
              setText(e.target.value);
            }}
            aria-invalid={text.trim() !== "" && value === null}
            style={{ width: `${Math.max(3, text.length || 1) * 0.6}em` }}
            className="bg-transparent text-center text-[4rem] leading-none font-bold tracking-tight tabular-nums outline-none aria-invalid:text-bad"
          />
          <span className="text-2xl font-semibold text-label-2">lb</span>
        </label>
        <p className="mt-2 flex h-7 justify-center">
          {diff !== null && prev && (
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold tabular-nums",
                diff < 0 ? "bg-good-soft text-good" : "bg-fill text-label-2",
              )}
            >
              {diff === 0 ? "Same as" : `${diff < 0 ? "▼" : "▲"} ${Math.abs(diff).toFixed(1)} since`} {whenLabel(prev.date, today)}
            </span>
          )}
        </p>

        {prev && (
          <div className="mt-3 flex justify-center gap-2" role="group" aria-label="Quick adjust">
            {[
              { label: `Same · ${prev.weight_lb.toFixed(1)}`, n: prev.weight_lb },
              { label: "−0.2", n: prev.weight_lb - 0.2 },
              { label: "−0.4", n: prev.weight_lb - 0.4 },
              { label: "+0.2", n: prev.weight_lb + 0.2 },
            ].map((chip) => {
              const on = value !== null && Math.abs(value - chip.n) < 0.05;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => set(chip.n)}
                  aria-pressed={on}
                  className={cn("h-9 rounded-full px-3.5 text-[0.9375rem] font-medium tabular-nums", on ? "bg-tint text-white" : "bg-group")}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="group-box relative mt-4 grid grid-cols-[1fr_1fr_3rem] items-center py-1">
          <WheelBand />
          <WheelColumn values={WHOLE} index={whole - MIN_LB} onChange={(i) => set(MIN_LB + i + tenth / 10)} />
          <WheelColumn values={TENTHS} index={tenth} onChange={(i) => set(whole + i / 10)} />
          <span className="relative text-[1.0625rem] text-label-2">lb</span>
        </div>

        <Sparkline current={value} today={today} />

        {weight && (
          <Group className="mt-5">
            <Row
              title={
                <span className="flex items-center gap-2 text-bad">
                  {remove.isPending && <LoaderCircle className="size-4 animate-spin" />}
                  Delete this weight
                </span>
              }
              onClick={() => remove.mutate(undefined, { onSuccess: close })}
            />
          </Group>
        )}
      </div>
    </form>
  );
}

/** The last 30 days of weights with today's value on the end, and the change over them. */
function Sparkline({ current, today }: { current: number | null; today: string }) {
  const trend = useWeightTrend("30d");
  const points = (trend.data?.points ?? []).filter((p) => p.date < today).map((p) => p.weight_lb);
  if (current !== null) points.push(current);
  if (points.length < 2) return null;
  const lo = Math.min(...points) - 0.3;
  const hi = Math.max(...points) + 0.3;
  const W = 320;
  const H = 44;
  const x = (i: number) => (i / (points.length - 1)) * (W - 8) + 4;
  const y = (v: number) => H - 4 - ((v - lo) / (hi - lo)) * (H - 8);
  const change = Math.round((points[points.length - 1]! - points[0]!) * 10) / 10;

  return (
    <div className="group-box mt-4 px-4 py-3">
      <p className="flex justify-between text-[0.8125rem] text-label-2">
        <span>Last 30 days</span>
        <span className="tabular-nums">
          {change === 0 ? "No change" : `${change < 0 ? "▼" : "▲"} ${Math.abs(change).toFixed(1)} lb`}
        </span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" aria-hidden>
        <polyline
          points={points.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
          fill="none"
          stroke="var(--label-3)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx={x(points.length - 1)} cy={y(points[points.length - 1]!)} r="4" fill="var(--tint)" />
      </svg>
    </div>
  );
}

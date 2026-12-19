import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const ROW = 36;
const VISIBLE = 5;

/**
 * One column of an iOS-style picker wheel: a scroll-snapping list whose centre row is the value. Reports the
 * centre row as it scrolls; follows `index` when it changes from outside, but never while a finger is on it.
 */
export function WheelColumn({
  values,
  index,
  onChange,
  className,
}: {
  values: string[];
  index: number;
  onChange: (index: number) => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scrolling = useRef(false);
  const idle = useRef<number | undefined>(undefined);
  const reported = useRef(index);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || scrolling.current) return;
    reported.current = index;
    el.scrollTop = index * ROW;
  }, [index]);

  function onScroll() {
    const el = ref.current!;
    scrolling.current = true;
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => (scrolling.current = false), 160);
    const i = Math.max(0, Math.min(values.length - 1, Math.round(el.scrollTop / ROW)));
    if (i !== reported.current) {
      reported.current = i;
      onChange(i);
    }
  }

  return (
    <div
      ref={ref}
      onScroll={onScroll}
      aria-hidden
      className={cn("no-scrollbar relative snap-y snap-mandatory overflow-y-scroll overscroll-contain", className)}
      style={{
        height: ROW * VISIBLE,
        paddingBlock: ROW * Math.floor(VISIBLE / 2),
        maskImage: "linear-gradient(transparent, #000 32%, #000 68%, transparent)",
        WebkitMaskImage: "linear-gradient(transparent, #000 32%, #000 68%, transparent)",
      }}
    >
      {values.map((v, i) => (
        <div
          key={v}
          className={cn("flex snap-center items-center justify-center text-[1.375rem] tabular-nums", i === index ? "font-semibold" : "text-label-2")}
          style={{ height: ROW }}
        >
          {v}
        </div>
      ))}
    </div>
  );
}

/** The grey band behind the picker's centre row. Put it in a `relative` parent of the columns. */
export function WheelBand() {
  return <div aria-hidden className="pointer-events-none absolute inset-x-2 rounded-lg bg-fill" style={{ top: ROW * 2, height: ROW }} />;
}

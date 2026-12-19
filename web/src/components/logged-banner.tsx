import { formatScale, REPEAT_SCALES, type Entry, type MealType, type PastMeal } from "@calorie-tracker/shared";
import { Check, LoaderCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useDeleteEntry } from "@/hooks/use-edit-entries";
import { useRepeatEntry } from "@/hooks/use-meal-history";
import { fmt, mealTitle } from "@/lib/meals";
import { cn } from "@/lib/utils";

type Banner = {
  key: number;
  title: string;
  calories: number;
  /** The entry just logged; null until the server answers. */
  entry: Pick<Entry, "id" | "local_date" | "meal_type"> | null;
  /** Set for a meal logged again from history: the entry it copies and the portion, so the strip can swap it. */
  repeat: { sourceId: number; scale: number } | null;
  busy: boolean;
};

type LogAgainOptions = { mealType?: MealType; date?: string };

const BannerContext = createContext<{
  /** Logs a past meal again right away and shows the banner with Undo and a portion strip. */
  logAgain: (meal: Pick<PastMeal, "source_id" | "text" | "calories">, options?: LogAgainOptions) => void;
  /** Shows the banner (with Undo) for an entry saved some other way, e.g. a new estimate. */
  showLogged: (entry: Entry) => void;
  /** Source ids being logged right now, so a tile can show it's done before the server answers. */
  pendingSource: number | null;
} | null>(null);

export function useLoggedBanner() {
  const ctx = useContext(BannerContext);
  if (!ctx) throw new Error("useLoggedBanner needs a LoggedBannerProvider");
  return ctx;
}

/** How long the banner stays after the last thing that happened in it. */
const DISMISS_MS = 7000;

export function LoggedBannerProvider({ children }: { children: ReactNode }) {
  const [banner, setBanner] = useState<Banner | null>(null);
  // `mutate` is stable across renders, so the callbacks below (and the context value) are too.
  const { mutate: repeatMutate } = useRepeatEntry();
  const remove = useDeleteEntry();
  const current = useRef<Banner | null>(null);
  current.current = banner;

  const update = (key: number, patch: Partial<Banner>) => setBanner((b) => (b?.key === key ? { ...b, ...patch } : b));

  const logAgain = useCallback(
    (meal: Pick<PastMeal, "source_id" | "text" | "calories">, { mealType, date }: LogAgainOptions = {}) => {
      const key = Date.now();
      setBanner({
        key,
        title: mealTitle(meal.text),
        calories: meal.calories,
        entry: null,
        repeat: { sourceId: meal.source_id, scale: 1 },
        busy: true,
      });
      repeatMutate(
        { id: meal.source_id, meal_type: mealType, date },
        {
          onSuccess: (entry) => update(key, { entry, calories: entry.calories, busy: false }),
          onError: (err) => {
            setBanner((b) => (b?.key === key ? null : b));
            toast.error(`Couldn't log that: ${err.message}`);
          },
        },
      );
    },
    [repeatMutate],
  );

  const showLogged = useCallback((entry: Entry) => {
    setBanner({ key: Date.now(), title: mealTitle(entry.raw_text), calories: entry.calories, entry, repeat: null, busy: false });
  }, []);

  function setScale(scale: number) {
    const b = current.current;
    if (!b?.entry || !b.repeat || b.busy || b.repeat.scale === scale) return;
    const { key, entry } = b;
    const sourceId = b.repeat.sourceId;
    update(key, { busy: true, repeat: { sourceId, scale } });
    repeatMutate(
      { id: sourceId, scale, replace_id: entry.id, meal_type: entry.meal_type, date: entry.local_date },
      {
        onSuccess: (next) => update(key, { entry: next, calories: next.calories, busy: false }),
        onError: (err) => {
          update(key, { busy: false, repeat: b.repeat });
          toast.error(`Couldn't change the portion: ${err.message}`);
        },
      },
    );
  }

  function undo() {
    const b = current.current;
    if (!b?.entry || b.busy) return;
    remove.mutate(b.entry.id);
    setBanner(null);
  }

  // Dismiss after a quiet spell; any change (portion, saved) restarts the clock.
  useEffect(() => {
    if (!banner || banner.busy) return;
    const timer = window.setTimeout(() => setBanner(null), DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const pendingSource = banner?.busy && banner.repeat ? banner.repeat.sourceId : null;
  const value = useMemo(() => ({ logAgain, showLogged, pendingSource }), [logAgain, showLogged, pendingSource]);

  return (
    <BannerContext.Provider value={value}>
      {children}
      {banner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto w-full max-w-md px-3 animate-in fade-in slide-in-from-bottom-4"
        >
          <div className="rounded-[1.375rem] bg-group/95 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.18)] ring-1 ring-black/5 backdrop-blur-xl dark:ring-white/10">
            <div className="flex items-center gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-good text-white">
                {banner.busy && !banner.entry ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" strokeWidth={3} />}
              </span>
              <p className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold">
                Logged {banner.title}
                <span className="font-normal text-label-2"> · {fmt(banner.calories)}</span>
              </p>
              <button
                type="button"
                onClick={undo}
                disabled={!banner.entry || banner.busy}
                className="-my-2 -mr-1 h-11 shrink-0 px-2 text-[0.9375rem] font-semibold text-tint disabled:opacity-40"
              >
                Undo
              </button>
            </div>
            {banner.repeat && (
              <div role="group" aria-label="Portion" className="mt-2.5 flex rounded-[0.6rem] bg-fill p-0.5">
                {REPEAT_SCALES.map((scale) => {
                  const on = banner.repeat!.scale === scale;
                  return (
                    <button
                      key={scale}
                      type="button"
                      aria-pressed={on}
                      disabled={!banner.entry}
                      onClick={() => setScale(scale)}
                      className={cn(
                        "h-8 flex-1 rounded-[0.5rem] text-sm font-medium tabular-nums transition-colors",
                        on ? "bg-group font-semibold shadow-sm" : "text-label",
                      )}
                    >
                      {formatScale(scale)}×
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </BannerContext.Provider>
  );
}

import { MAX_ENTRY_TEXT_LENGTH, MEAL_TYPES, type MealType, type PastMeal } from "@calorie-tracker/shared";
import { Search, Sparkles, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Group, Row, Segmented, SectionHeader } from "@/components/ios";
import { searchMeals, useMealHistory } from "@/hooks/use-meal-history";
import { fmt, foodEmoji, mealLabels, mealTitle, whenLabel } from "@/lib/meals";

/**
 * Full-screen meal search. Matches your past meals as you type (one tap logs one again, no model call); anything
 * new goes to Claude with Return or the Estimate row. For a past day there's also a meal picker, since the clock
 * can't say which meal it was.
 */
export function SearchSheet({
  open,
  onClose,
  draft,
  setDraft,
  pastDay,
  mealType,
  setMealType,
  onPick,
  onEstimate,
}: {
  open: boolean;
  onClose: () => void;
  draft: string;
  setDraft: (text: string) => void;
  /** The day it adds to, when that isn't today ("Thu, Dec 17"). */
  pastDay?: string;
  mealType: MealType | null;
  setMealType: (meal: MealType | null) => void;
  onPick: (meal: PastMeal) => void;
  onEstimate: (text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const history = useMealHistory();
  const query = draft.trim();
  const matches = history.data ? searchMeals(history.data.meals, query) : [];
  const today = history.data?.today;

  // Focus while the opening tap is still being handled, so iOS raises the keyboard.
  useLayoutEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // The page behind shouldn't scroll under the sheet.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Add a meal" className="pt-safe px-safe fixed inset-0 z-50 flex flex-col bg-grouped animate-in fade-in">
      <form
        className="mx-auto flex w-full max-w-md items-center gap-2 px-4 pt-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (query) onEstimate(query);
        }}
      >
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-fill px-3">
          <Search className="size-4.5 shrink-0 text-label-2" aria-hidden />
          <input
            ref={input}
            type="search"
            enterKeyHint="go"
            autoComplete="off"
            maxLength={MAX_ENTRY_TEXT_LENGTH}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={pastDay ? `Add to ${pastDay}…` : "Describe a meal…"}
            aria-label="Describe a meal, or search the ones you've had"
            className="min-w-0 flex-1 bg-transparent text-[1.0625rem] outline-none placeholder:text-label-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {draft && (
            <button type="button" aria-label="Clear" onClick={() => setDraft("")} className="-mr-1 grid size-7 place-items-center rounded-full text-label-2">
              <X className="size-4" />
            </button>
          )}
        </label>
        <button type="button" onClick={onClose} className="h-11 shrink-0 px-1 text-[1.0625rem] text-tint">
          Cancel
        </button>
      </form>

      <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto overscroll-contain px-4 pb-8">
        {pastDay && (
          <Segmented
            className="mt-1"
            label="Which meal"
            value={mealType}
            options={MEAL_TYPES.map((m) => ({ value: m, label: mealLabels[m] }))}
            // Tap the chosen meal again to leave it to the estimate.
            onChange={(m) => setMealType(m === mealType ? null : m)}
          />
        )}

        {matches.length > 0 && (
          <>
            <SectionHeader>{query ? "From your history" : "Recent"}</SectionHeader>
            <Group>
              {matches.map((m) => (
                <Row
                  key={m.source_id}
                  icon={<span aria-hidden>{foodEmoji(`${m.text} ${m.item_names.join(" ")}`)}</span>}
                  title={mealTitle(m.text)}
                  subtitle={`${m.count}× · ${today ? whenLabel(m.last_date, today) : m.last_date}`}
                  right={
                    <span className="text-[1.0625rem] tabular-nums">
                      {fmt(m.calories)}
                      <span className="block text-[0.75rem] text-label-2">kcal</span>
                    </span>
                  }
                  onClick={() => onPick(m)}
                  label={`Log ${mealTitle(m.text)} again, ${m.calories} calories`}
                />
              ))}
            </Group>
          </>
        )}

        {query && (
          <>
            <SectionHeader>New</SectionHeader>
            <Group>
              <Row
                icon={<Sparkles className="size-4.5 text-tint" aria-hidden />}
                title={`Estimate “${query}”`}
                subtitle="Something new: Claude works out the calories"
                onClick={() => onEstimate(query)}
              />
            </Group>
          </>
        )}

        {query && history.data && matches.length === 0 && (
          <p className="mt-4 px-4 text-[0.9375rem] text-label-2">Nothing like that in your history yet.</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

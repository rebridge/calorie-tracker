import {
  addDays,
  EntrySchema,
  MealHistoryResponseSchema,
  type MealType,
  type PastMeal,
  type RepeatEntryRequest,
} from "@calorie-tracker/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidateDay } from "@/hooks/use-day";
import { apiGet, apiPost } from "@/lib/api";

export const mealHistoryKey = ["meal-history"];

/** Distinct meals logged in the last year, newest first. Every entry change invalidates it (see `invalidateDay`). */
export function useMealHistory() {
  return useQuery({
    queryKey: mealHistoryKey,
    queryFn: () => apiGet("/api/meals/history", MealHistoryResponseSchema),
    staleTime: 5 * 60_000,
  });
}

/** Logs a past entry's items again (no model call), optionally scaled or swapping an earlier copy. */
export function useRepeatEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: RepeatEntryRequest & { id: number }) =>
      apiPost(`/api/entries/${id}/repeat`, body, EntrySchema),
    onSuccess: (entry) => invalidateDay(queryClient, entry.local_date),
  });
}

export type Usual = PastMeal & { leftover: boolean };

/**
 * Up to `n` meals to offer as one-tap tiles for `mealType`: the ones most often eaten at that meal, then (at lunch)
 * last night's dinner as leftovers, then whatever is eaten most overall to fill the row.
 */
export function pickUsuals(meals: PastMeal[], mealType: MealType, today: string, n = 4): Usual[] {
  const yesterday = addDays(today, -1);
  const leftover =
    mealType === "lunch" ? meals.find((m) => m.last_date === yesterday && m.last_meal_type === "dinner") : undefined;
  const picked: Usual[] = meals
    .filter((m) => m.meal_counts[mealType] > 0 && m.source_id !== leftover?.source_id)
    .sort((a, b) => b.meal_counts[mealType] - a.meal_counts[mealType] || b.last_date.localeCompare(a.last_date))
    .slice(0, leftover ? n - 1 : n)
    .map((m) => ({ ...m, leftover: false }));
  if (leftover) picked.push({ ...leftover, leftover: true });

  for (const m of [...meals].sort((a, b) => b.count - a.count || b.last_date.localeCompare(a.last_date))) {
    if (picked.length >= n) break;
    if (!picked.some((p) => p.source_id === m.source_id)) picked.push({ ...m, leftover: false });
  }
  return picked;
}

/** Past meals matching every word of `query` (word starts, in the text or an item name), most eaten first. */
export function searchMeals(meals: PastMeal[], query: string, limit = 8): PastMeal[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
  if (words.length === 0) return meals.slice(0, limit);
  const matches = meals.filter((m) => {
    const hay = ` ${[m.text, ...m.item_names].join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ")}`;
    return words.every((w) => hay.includes(` ${w}`));
  });
  return matches.sort((a, b) => b.count - a.count || b.last_date.localeCompare(a.last_date)).slice(0, limit);
}

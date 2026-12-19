import { mealTypeForTime, type MealType } from "@calorie-tracker/shared";

export { mealTypeForTime };

/**
 * Request's meal_type wins, then Claude's, then the time-of-day fallback.
 * `localTime` is today's local HH:MM, or null for a past day, where the time of day says nothing and it's a snack.
 */
export function resolveMealType({
  requested,
  fromModel,
  localTime,
}: {
  requested: MealType | null | undefined;
  fromModel: MealType | null;
  localTime: string | null;
}): MealType {
  return requested ?? fromModel ?? (localTime === null ? "snack" : mealTypeForTime(localTime));
}

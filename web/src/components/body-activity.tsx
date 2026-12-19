import type { DayResponse } from "@calorie-tracker/shared";
import { Group, Row, SectionHeader } from "@/components/ios";
import { usePreviousWeight } from "@/components/weight-sheet";
import { fmt, timeOf, whenLabel } from "@/lib/meals";

/** Weight, steps and workout total for a day. Each row opens its sheet. */
export function BodyActivity({
  day,
  today,
  onWeight,
  onActivity,
}: {
  day: DayResponse;
  today: string;
  onWeight: () => void;
  onActivity: (focus: "steps" | "burned") => void;
}) {
  const prev = usePreviousWeight(day.date);
  const logged = <span className="text-[1.0625rem] text-tint">Log</span>;
  const value = (text: string, unit: string) => (
    <span className="text-[1.0625rem] tabular-nums">
      {text}
      <span className="text-[0.8125rem] text-label-2"> {unit}</span>
    </span>
  );
  const stepsCount = day.totals.burned_source === "steps";

  return (
    <section aria-labelledby="body-heading">
      <SectionHeader id="body-heading">Body &amp; activity</SectionHeader>
      <Group>
        <Row
          icon="⚖️"
          title="Weight"
          subtitle={
            day.weight
              ? `Logged ${day.date === today ? timeOf(day.weight.created_at) : whenLabel(day.date, today)}`
              : prev
                ? `${prev.weight_lb.toFixed(1)} lb ${whenLabel(prev.date, today)}`
                : "Not logged yet"
          }
          right={day.weight ? value(day.weight.weight_lb.toFixed(1), "lb") : logged}
          onClick={onWeight}
          label={day.weight ? `Weight ${day.weight.weight_lb} lb. Edit` : "Log weight"}
        />
        <Row
          icon="👟"
          title={day.steps ? `${fmt(day.steps.steps)} steps` : "Steps"}
          subtitle={
            !day.steps
              ? "Not logged"
              : day.steps.kcal === null
                ? "Log a weight to estimate calories"
                : stepsCount
                  ? `≈ ${fmt(day.steps.kcal)} kcal, counted as burned`
                  : `≈ ${fmt(day.steps.kcal)} kcal, not counted: workout total wins`
          }
          right={day.steps?.kcal != null ? value(fmt(day.steps.kcal), "kcal") : logged}
          onClick={() => onActivity("steps")}
          label={day.steps ? `${day.steps.steps} steps. Edit` : "Log steps"}
        />
        <Row
          icon="🔥"
          title="Workout total"
          subtitle={day.burned ? "From your watch · replaces the steps estimate" : "Not logged"}
          right={day.burned ? value(fmt(day.burned.calories), "kcal") : logged}
          onClick={() => onActivity("burned")}
          label={day.burned ? `Workout total ${day.burned.calories} calories. Edit` : "Log workout total"}
        />
      </Group>
    </section>
  );
}

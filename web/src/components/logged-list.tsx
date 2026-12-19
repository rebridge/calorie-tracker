import { MEAL_TYPES, type DayResponse, type Entry } from "@calorie-tracker/shared";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { EntrySheet } from "@/components/entry-sheet";
import { Group, Row, SectionHeader } from "@/components/ios";
import { fmt, foodEmoji, mealLabels, mealTitle, timeOf } from "@/lib/meals";

/**
 * The day's meals, breakfast to snack and in the order they were logged within each. A row opens the meal's
 * items for editing. `pending` are meals being estimated right now, shown as placeholder rows.
 */
export function LoggedList({ day, today, pending = [] }: { day: DayResponse; today: string; pending?: string[] }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const entries = MEAL_TYPES.flatMap((m) => [...(day.meals.find((g) => g.meal_type === m)?.entries ?? [])].reverse());
  const open = entries.find((e) => e.id === openId) ?? null;

  return (
    <section aria-labelledby="logged-heading">
      <SectionHeader id="logged-heading" action={<span className="text-[0.8125rem] text-label-2 tabular-nums">{fmt(day.totals.eaten_kcal)} kcal</span>}>
        Logged
      </SectionHeader>
      <Group>
        {entries.map((e) => (
          <EntryRow key={e.id} entry={e} onOpen={() => setOpenId(e.id)} />
        ))}
        {pending.map((text, i) => (
          <Row
            key={`pending-${i}`}
            icon={<LoaderCircle className="size-4.5 animate-spin text-tint" aria-hidden />}
            title={mealTitle(text)}
            subtitle="Estimating…"
            className="opacity-80"
          />
        ))}
        {entries.length === 0 && pending.length === 0 && (
          <p className="px-4 py-4 text-[0.9375rem] text-label-2">Nothing logged yet.</p>
        )}
      </Group>
      <EntrySheet entry={open} today={today} onClose={() => setOpenId(null)} />
    </section>
  );
}

function EntryRow({ entry, onOpen }: { entry: Entry; onOpen: () => void }) {
  return (
    <Row
      icon={<span aria-hidden>{foodEmoji(`${entry.raw_text} ${entry.items.map((i) => i.name).join(" ")}`)}</span>}
      title={mealTitle(entry.raw_text)}
      subtitle={`${mealLabels[entry.meal_type]} · ${timeOf(entry.created_at)} · ${entry.items.map((i) => i.name).join(", ")}`}
      right={<span className="text-[1.0625rem] tabular-nums">{fmt(entry.calories)}</span>}
      onClick={onOpen}
      label={`${mealTitle(entry.raw_text)}, ${entry.calories} calories. Open to edit`}
    />
  );
}

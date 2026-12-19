import { MEAL_TYPES, type Entry, type EntryItem, type UpdateItemRequest } from "@calorie-tracker/shared";
import { ChevronRight, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Group, Row, Segmented, SectionHeader, SheetAction, SheetBar } from "@/components/ios";
import { useLoggedBanner } from "@/components/logged-banner";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { useDeleteEntry, useDeleteItem, useUpdateEntry, useUpdateItem } from "@/hooks/use-edit-entries";
import { fmt, mealLabels, mealTitle, timeOf, whenLabel } from "@/lib/meals";
import { cn } from "@/lib/utils";

/**
 * Bottom sheet for one logged meal: its items (tap one to edit it), which meal it counts as, Log again and Delete.
 * `entry` null closes it; it follows the entry as the day refetches, and closes if the entry goes away.
 */
export function EntrySheet({ entry, today, onClose }: { entry: Entry | null; today: string; onClose: () => void }) {
  // Keep showing the last entry while the sheet animates closed.
  const [shown, setShown] = useState(entry);
  useEffect(() => {
    if (entry) setShown(entry);
  }, [entry]);

  return (
    <Drawer open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>{shown && <EntryDetails key={shown.id} entry={entry ?? shown} today={today} close={onClose} />}</DrawerContent>
    </Drawer>
  );
}

function EntryDetails({ entry, today, close }: { entry: Entry; today: string; close: () => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const updateEntry = useUpdateEntry();
  const deleteEntry = useDeleteEntry();
  const { logAgain } = useLoggedBanner();
  const item = entry.items.find((i) => i.id === editing);

  if (item) return <ItemEditor item={item} back={() => setEditing(null)} />;

  const when = entry.local_date === today ? timeOf(entry.created_at) : whenLabel(entry.local_date, today);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SheetBar title={mealLabels[entry.meal_type]} description="This meal's items. Tap one to edit it." onCancel={close} cancelLabel="Done" />
      <div className="min-h-0 overflow-y-auto px-4 pb-4">
        <div className="px-1 pt-1">
          <p className="text-[1.375rem] leading-tight font-bold">{mealTitle(entry.raw_text)}</p>
          <p className="mt-1 text-[0.9375rem] text-label-2">
            <b className="font-semibold text-label tabular-nums">{fmt(entry.calories)} kcal</b> · P {fmt(entry.protein_g)}g · C{" "}
            {fmt(entry.carbs_g)}g · F {fmt(entry.fat_g)}g · {when}
          </p>
        </div>

        <Segmented
          className="mt-4"
          label="Meal"
          value={entry.meal_type}
          options={MEAL_TYPES.map((m) => ({ value: m, label: mealLabels[m] }))}
          onChange={(meal) => meal !== entry.meal_type && updateEntry.mutate({ id: entry.id, meal_type: meal })}
        />

        <SectionHeader>Items · tap to edit</SectionHeader>
        <Group>
          {entry.items.map((i) => (
            <Row
              key={i.id}
              title={
                <>
                  {i.name}
                  {i.edited && <span className="text-[0.8125rem] text-label-2"> · edited</span>}
                </>
              }
              subtitle={
                i.confidence === "low" && i.assumption ? (
                  <span className="text-tint">{i.assumption}</span>
                ) : (
                  `${i.portion} · P ${fmt(i.protein_g)} · C ${fmt(i.carbs_g)} · F ${fmt(i.fat_g)}`
                )
              }
              right={
                <span className="flex items-center gap-1 text-[1.0625rem] tabular-nums">
                  {fmt(i.calories)}
                  <ChevronRight className="size-4 text-label-3" aria-hidden />
                </span>
              }
              onClick={() => setEditing(i.id)}
              label={`Edit ${i.name}, ${i.calories} calories`}
            />
          ))}
        </Group>

        <Group className="mt-6">
          <Row
            title={<span className="text-tint">{entry.local_date === today ? "Log again" : "Log again today"}</span>}
            onClick={() => {
              logAgain({ source_id: entry.id, text: entry.raw_text, calories: entry.calories });
              close();
            }}
          />
          <Row
            title={
              <span className="flex items-center gap-2 text-bad">
                {deleteEntry.isPending && <LoaderCircle className="size-4 animate-spin" />}
                {confirmDelete ? "Tap again to delete this meal" : "Delete meal"}
              </span>
            }
            onClick={() => {
              if (!confirmDelete) return setConfirmDelete(true);
              deleteEntry.mutate(entry.id, { onSuccess: close });
            }}
          />
        </Group>
      </div>
    </div>
  );
}

type NumericField = "calories" | "protein_g" | "carbs_g" | "fat_g";
const numericFields: { key: NumericField; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
];

/** A non-negative number, or null if the text isn't one. */
function parseNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Every field of one item, as an iOS form: label on the left, value on the right. Only changed fields are sent. */
function ItemEditor({ item, back }: { item: EntryItem; back: () => void }) {
  const [name, setName] = useState(item.name);
  const [portion, setPortion] = useState(item.portion);
  const [numbers, setNumbers] = useState<Record<NumericField, string>>({
    calories: String(item.calories),
    protein_g: String(item.protein_g),
    carbs_g: String(item.carbs_g),
    fat_g: String(item.fat_g),
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const updateItem = useUpdateItem();
  const deleteItem = useDeleteItem();
  const busy = updateItem.isPending || deleteItem.isPending;

  // Only changed fields are sent, so saving without edits doesn't mark the item edited.
  const patch: UpdateItemRequest = {};
  if (name.trim() !== item.name) patch.name = name.trim();
  if (portion.trim() !== item.portion) patch.portion = portion.trim();
  let valid = name.trim() !== "" && portion.trim() !== "";
  const invalid = new Set<NumericField>();
  for (const { key } of numericFields) {
    const n = parseNumber(numbers[key]);
    if (n === null) {
      invalid.add(key);
      valid = false;
    } else if (n !== item[key]) {
      patch[key] = n;
    }
  }

  function save() {
    if (!valid || busy) return;
    if (Object.keys(patch).length === 0) return back();
    updateItem.mutate({ id: item.id, ...patch }, { onSuccess: back });
  }

  const field = (id: string, label: string, input: React.ReactNode) => (
    <label htmlFor={id} className="row-sep flex min-h-12 items-center gap-3 px-4">
      <span className="w-20 shrink-0 text-[1.0625rem]">{label}</span>
      {input}
    </label>
  );
  const inputClass = "h-12 min-w-0 flex-1 bg-transparent text-right text-[1.0625rem] outline-none aria-invalid:text-bad";

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <SheetBar
        title="Edit item"
        description="Change any field, then save, or delete the item."
        onCancel={back}
        action={
          <SheetAction type="submit" disabled={!valid || busy}>
            {updateItem.isPending ? <LoaderCircle className="size-5 animate-spin" /> : "Save"}
          </SheetAction>
        }
      />
      <div className="min-h-0 overflow-y-auto px-4 pb-4">
        <Group>
          {field("item-name", "Name", <input id="item-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={name.trim() === ""} />)}
          {field(
            "item-portion",
            "Portion",
            <input id="item-portion" className={inputClass} value={portion} onChange={(e) => setPortion(e.target.value)} aria-invalid={portion.trim() === ""} />,
          )}
        </Group>
        <Group className="mt-5">
          {numericFields.map(({ key, label, unit }) =>
            field(
              `item-${key}`,
              label,
              <>
                <input
                  id={`item-${key}`}
                  inputMode="decimal"
                  autoComplete="off"
                  className={cn(inputClass, "tabular-nums")}
                  value={numbers[key]}
                  onChange={(e) => setNumbers((prev) => ({ ...prev, [key]: e.target.value }))}
                  aria-invalid={invalid.has(key)}
                />
                <span className="w-8 text-[0.9375rem] text-label-2">{unit}</span>
              </>,
            ),
          )}
        </Group>
        {item.assumption && <p className="mt-2 px-4 text-[0.8125rem] text-label-2">Estimate assumed: {item.assumption}</p>}
        <Group className="mt-6">
          <Row
            title={
              <span className="flex items-center gap-2 text-bad">
                {deleteItem.isPending && <LoaderCircle className="size-4 animate-spin" />}
                {confirmDelete ? "Tap again to delete this item" : "Delete item"}
              </span>
            }
            onClick={() => {
              if (!confirmDelete) return setConfirmDelete(true);
              deleteItem.mutate(item.id, { onSuccess: back });
            }}
          />
        </Group>
      </div>
    </form>
  );
}

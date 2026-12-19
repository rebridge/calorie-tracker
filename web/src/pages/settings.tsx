import { DEFAULT_HEIGHT_IN, UpdateSettingsRequestSchema, type SettingsResponse } from "@calorie-tracker/shared";
import { LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { HealthStatus } from "@/components/health-status";
import { Group, LargeTitle, Row, SectionHeader } from "@/components/ios";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";

const FIELDS = [
  { key: "calorie_goal", label: "Calories", unit: "kcal" },
  { key: "protein_goal_g", label: "Protein", unit: "g" },
  { key: "carbs_goal_g", label: "Carbs", unit: "g" },
  { key: "fat_goal_g", label: "Fat", unit: "g" },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"] | "height_in";
type Draft = Record<FieldKey, string>;

/** Empty text becomes NaN (Number("") would be 0); both fail the shared schema with its message. */
const toNumber = (s: string) => (s.trim() === "" ? NaN : Number(s));

/** The request body. Unlike the goals, height is optional: empty clears it. */
const toRequest = (draft: Draft) => ({
  ...Object.fromEntries(FIELDS.map(({ key }) => [key, toNumber(draft[key])])),
  height_in: draft.height_in.trim() === "" ? null : Number(draft.height_in),
});

/** Per-field messages from the same schema the server uses; empty when everything is valid. */
function validate(draft: Draft): Partial<Record<FieldKey, string>> {
  const result = UpdateSettingsRequestSchema.safeParse(toRequest(draft));
  if (result.success) return {};
  const errors: Partial<Record<FieldKey, string>> = {};
  for (const issue of result.error.issues) errors[issue.path[0] as FieldKey] ??= issue.message;
  return errors;
}

function GoalsForm({ settings }: { settings: SettingsResponse }) {
  const id = useId();
  const update = useUpdateSettings();
  const [draft, setDraft] = useState<Draft>(() => ({
    calorie_goal: String(settings.calorie_goal),
    protein_goal_g: String(settings.protein_goal_g),
    carbs_goal_g: String(settings.carbs_goal_g),
    fat_goal_g: String(settings.fat_goal_g),
    height_in: settings.height_in === null ? "" : String(settings.height_in),
  }));
  // Errors only appear after a save attempt, then track edits so they clear as soon as fixed.
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? validate(draft) : {};

  function save() {
    setSubmitted(true);
    const parsed = UpdateSettingsRequestSchema.safeParse(toRequest(draft));
    if (!parsed.success || update.isPending) return;
    update.mutate(parsed.data, {
      onSuccess: () => toast.success("Settings saved"),
      onError: (err) => toast.error(`Couldn't save settings: ${err.message}`),
    });
  }

  function field(key: FieldKey, label: string, unit: string) {
    const describedBy = [key === "height_in" && `${id}-height-hint`, errors[key] && `${id}-${key}-error`].filter(Boolean).join(" ");
    return (
      <div key={key} className="row-sep">
        <label htmlFor={`${id}-${key}`} className="flex min-h-12 items-center gap-3 px-4">
          <span className="flex-1 text-[1.0625rem]">{label}</span>
          <input
            id={`${id}-${key}`}
            inputMode="numeric"
            autoComplete="off"
            value={draft[key]}
            placeholder={key === "height_in" ? String(DEFAULT_HEIGHT_IN) : undefined}
            onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
            aria-invalid={errors[key] ? true : undefined}
            aria-describedby={describedBy || undefined}
            className="h-12 w-24 bg-transparent text-right text-[1.0625rem] tabular-nums outline-none placeholder:text-label-3 aria-invalid:text-bad"
          />
          <span className="w-10 text-[0.9375rem] text-label-2">{unit}</span>
        </label>
        {errors[key] && (
          <p id={`${id}-${key}-error`} role="alert" className="px-4 pb-2 text-[0.8125rem] text-bad">
            {errors[key]}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <SectionHeader>Daily goals</SectionHeader>
      <Group>{FIELDS.map(({ key, label, unit }) => field(key, label, unit))}</Group>
      <SectionHeader>Calories from steps</SectionHeader>
      <Group>{field("height_in", "Height", "in")}</Group>
      <p id={`${id}-height-hint`} className="mt-1.5 px-4 text-[0.8125rem] text-label-2">
        Sets your stride, e.g. 70 for 5′10″. Leave empty to assume {DEFAULT_HEIGHT_IN} in. Weight comes from your logged weights.
      </p>
      <button
        type="submit"
        disabled={update.isPending}
        className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius)] bg-tint text-[1.0625rem] font-semibold text-white disabled:opacity-60"
      >
        {update.isPending && <LoaderCircle className="size-4 animate-spin" />}
        Save
      </button>
    </form>
  );
}

export function SettingsPage() {
  const { data, isPending, isError, refetch, isFetching } = useSettings();

  return (
    <div className="pb-10">
      <LargeTitle title="Settings" back={{ to: "/", label: "Today" }} />
      {isPending ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading settings">
          <Skeleton className="h-48 rounded-[var(--radius)] bg-group" />
          <Skeleton className="h-12 rounded-[var(--radius)] bg-group" />
        </div>
      ) : isError ? (
        <div role="alert" className="space-y-3 py-12 text-center">
          <p className="text-bad">Couldn't load settings. Check your connection and try again.</p>
          <Button variant="outline" className="h-11" onClick={() => refetch()} disabled={isFetching}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <GoalsForm settings={data} />
          <SectionHeader>About</SectionHeader>
          <Group>
            <Row title="Model" right={<span className="font-mono text-[0.8125rem] text-label-2">{data.model}</span>} />
            <Row
              title="Tokens used"
              subtitle={`${data.token_usage.input_tokens.toLocaleString()} in · ${data.token_usage.output_tokens.toLocaleString()} out`}
              right={
                <span className="text-[1.0625rem] text-label-2 tabular-nums">
                  {(data.token_usage.input_tokens + data.token_usage.output_tokens).toLocaleString()}
                </span>
              }
            />
            <div className="row-sep px-4 py-2.5">
              <p className="text-[1.0625rem]">Database</p>
              <p className="font-mono text-[0.8125rem] break-all text-label-2">{data.database_path}</p>
            </div>
          </Group>
          <div className="mt-4 px-4">
            <HealthStatus />
          </div>
        </>
      )}
    </div>
  );
}

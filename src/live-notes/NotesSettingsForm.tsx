import { useT } from "@/i18n";
import type { NotetakerSettings } from "../lib/types";
import { Segmented, Select, Switch } from "../ui";
import { ModelField } from "../models/ModelField";

export const CAP_CHOICES = [30000, 60000, 120000, 240000, 500000];

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) {
    const k = n / 1000;
    return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`;
  }
  return String(n);
}

const LANGUAGES: Array<[string, string]> = [
  ["meeting", "The meeting's language"],
  ["en", "English"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["nl", "Dutch"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["zh", "Chinese"],
  ["ar", "Arabic"],
  ["hi", "Hindi"],
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="ui-section">{label}</div>
      {children}
    </div>
  );
}

/** Every notes setting, in one place (the panel's dialog and the Settings page share it). */
export function NotesSettingsForm({
  settings,
  onChange,
}: {
  settings: NotetakerSettings;
  onChange: (patch: Partial<NotetakerSettings>) => void;
}) {
  const tr = useT("meeting");
  const caps = CAP_CHOICES.includes(settings.cap) ? CAP_CHOICES : [...CAP_CHOICES, settings.cap].sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-4">
      <Switch
        checked={settings.enabled}
        onChange={(enabled) => onChange({ enabled })}
        label={tr("Take live notes")}
        description={tr("Sends only the transcript of the call to the model you choose. Never your documents, folders or workspace.")}
      />
      {settings.enabled && (
        <Field label={tr("Turn on for")}>
          <Segmented
            label={tr("Turn on for")}
            value={settings.scope}
            onChange={(scope) => onChange({ scope })}
            options={[
              { value: "meeting", label: tr("This meeting") },
              { value: "every", label: tr("Every meeting") },
            ]}
          />
        </Field>
      )}
      <Field label={tr("Updates")}>
        <Segmented
          label={tr("Updates")}
          value={settings.update_mode}
          onChange={(update_mode) => onChange({ update_mode })}
          options={[
            { value: "automatic", label: tr("Automatic") },
            { value: "manual", label: tr("Manual") },
          ]}
        />
        <p className="ui-meta text-muted-foreground">{tr("Manual updates when you press Update now or N in the meeting window.")}</p>
      </Field>
      <Field label={tr("Detail")}>
        <Segmented
          label={tr("Detail")}
          value={settings.detail}
          onChange={(detail) => onChange({ detail })}
          options={[
            { value: "brief", label: tr("Brief", undefined, "meeting.notes.detailBrief") },
            { value: "standard", label: tr("Standard") },
            { value: "detailed", label: tr("Detailed") },
          ]}
        />
      </Field>
      <Field label={tr("Language of the notes")}>
        <Select
          label={tr("Language of the notes")}
          value={settings.language}
          onChange={(language) => onChange({ language })}
          options={LANGUAGES.map(([value, label]) => ({ value, label }))}
        />
      </Field>
      <Field label={tr("Model")}>
        <ModelField
          value={{ provider: settings.provider, model: settings.model, effort: settings.effort }}
          onChange={(c) => onChange(c)}
        />
      </Field>
      <Field label={tr("Limit per meeting")}>
        <Select
          label={tr("Limit per meeting")}
          value={String(settings.cap)}
          onChange={(v) => onChange({ cap: Number(v) })}
          options={caps.map((c) => ({ value: String(c), label: tr("{count} tokens", { count: formatTokens(c) }) }))}
        />
        <p className="ui-meta text-muted-foreground">{tr("At the limit, notes pause and ask whether to keep going.")}</p>
      </Field>
      <Switch
        checked={settings.colors}
        onChange={(colors) => onChange({ colors })}
        label={tr("Colour people and places")}
        description={tr("Dates and numbers are set in heavier type either way.")}
      />
    </div>
  );
}

import { useId, useState } from "react";
import { changeInterfaceLanguage, INTERFACE_LOCALES, isInterfaceLanguage, useInterfaceLanguage, useMessages } from "@/i18n";

export function InterfaceLanguageSetting() {
  const id = useId();
  const { preference } = useInterfaceLanguage();
  const t = useMessages();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function select(value: string) {
    if (!isInterfaceLanguage(value)) return;
    setSaving(true);
    setError(false);
    try {
      await changeInterfaceLanguage(value);
    } catch (error) {
      console.warn("Could not save the interface language", error);
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-border/50 bg-card/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <label htmlFor={id} className="text-sm font-medium text-foreground">{t("interfaceLanguage.label")}</label>
          <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted-foreground">
            {t("interfaceLanguage.description")}
          </p>
        </div>
        <select
          id={id}
          aria-describedby={`${id}-hint`}
          className="min-w-40 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground ui-focus"
          value={preference}
          disabled={saving}
          onChange={(event) => { void select(event.currentTarget.value); }}
        >
          <option value="system">{t("interfaceLanguage.followSystem")}</option>
          {INTERFACE_LOCALES.map(({ id, name }) => <option key={id} value={id} lang={id}>{name}</option>)}
        </select>
      </div>
      {error && <p className="mt-2 text-xs text-destructive-text" role="alert">{t("interfaceLanguage.saveError")}</p>}
    </div>
  );
}

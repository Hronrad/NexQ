import { useId, useState } from "react";
import { changeInterfaceLanguage, useInterfaceLanguage, useT } from "@/i18n";

export function InterfaceLanguageSetting() {
  const id = useId();
  const { preference } = useInterfaceLanguage();
  const t = useT();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function select(value: string) {
    if (value !== "system" && value !== "en" && value !== "zh-CN") return;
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
          <label htmlFor={id} className="text-sm font-medium text-foreground">{t("Interface language")}</label>
          <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted-foreground">
            {t("Applies to menus and controls. Transcription and translation keep their own language settings.")}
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
          <option value="system">{t("Follow system")}</option>
          <option value="en" lang="en">English</option>
          <option value="zh-CN" lang="zh-CN">简体中文</option>
        </select>
      </div>
      {error && <p className="mt-2 text-xs text-destructive-text" role="alert">{t("Could not save the interface language. Try again.")}</p>}
    </div>
  );
}

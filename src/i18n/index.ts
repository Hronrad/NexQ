import { useCallback, useSyncExternalStore } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getInterfaceLanguage, setInterfaceLanguage } from "@/lib/ipc";
import { onInterfaceLanguageChanged } from "@/lib/events";
import type { InterfaceLanguage, InterfaceLanguageState, InterfaceLocale } from "@/lib/types";

const catalogs = import.meta.glob<Record<string, string>>("./catalogs/*.json", {
  eager: true,
  import: "default",
});
const chinese: Record<string, string> = Object.assign(Object.create(null), ...Object.values(catalogs));

const BROWSER_PREFERENCE = "nexq.interfaceLanguage";
const listeners = new Set<() => void>();
let initialized: Promise<void> | undefined;

export function resolveSystemLocale(value: string | undefined): InterfaceLocale {
  const parts = value?.split(/[.@]/, 1)[0].toLowerCase().split(/[-_]/) ?? [];
  if (parts[0] !== "zh" || parts.includes("hant")) return "en";
  if (parts.includes("hans")) return "zh-CN";
  return parts.length === 1 || parts.includes("cn") || parts.includes("sg") ? "zh-CN" : "en";
}

function browserLocale(): InterfaceLocale {
  return resolveSystemLocale(typeof navigator === "undefined" ? undefined : navigator.language);
}

let state: InterfaceLanguageState = { preference: "system", locale: browserLocale() };

function apply(next: InterfaceLanguageState) {
  if (typeof document !== "undefined") document.documentElement.lang = next.locale;
  if (state.preference === next.preference && state.locale === next.locale) return;
  state = next;
  for (const listener of listeners) listener();
}

function browserState(): InterfaceLanguageState {
  let saved: string | null = null;
  try { saved = localStorage.getItem(BROWSER_PREFERENCE); } catch { /* Storage is optional in browser previews. */ }
  const preference = saved === "zh-CN" || saved === "en" ? saved : "system";
  return { preference, locale: preference === "system" ? browserLocale() : preference };
}

export function initializeInterfaceLanguage(): Promise<void> {
  apply(state);
  return initialized ??= (async () => {
    if (!isTauri()) {
      apply(browserState());
      window.addEventListener("storage", (event) => {
        if (event.key === BROWSER_PREFERENCE || event.key === null) apply(browserState());
      });
      window.addEventListener("languagechange", () => apply(browserState()));
      return;
    }
    let receivedChange = false;
    try {
      await onInterfaceLanguageChanged((next) => {
        receivedChange = true;
        apply(next);
      });
    } catch (error) {
      console.warn("Could not subscribe to interface language changes", error);
    }
    try {
      const next = await getInterfaceLanguage();
      if (!receivedChange) apply(next);
    } catch (error) {
      console.warn("Could not load the interface language", error);
    }
  })();
}

export async function changeInterfaceLanguage(preference: InterfaceLanguage) {
  if (isTauri()) {
    const baseline = state;
    const next = await setInterfaceLanguage(preference);
    // An event from this or another window may already have a newer result.
    if (state === baseline) apply(next);
  } else {
    localStorage.setItem(BROWSER_PREFERENCE, preference);
    apply(browserState());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getState() { return state; }
export function getInterfaceLocale() { return state.locale; }

export function useInterfaceLanguage() {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function useLocale() {
  return useSyncExternalStore(subscribe, getInterfaceLocale, getInterfaceLocale);
}

type Values = Record<string, string | number>;
export type Translate = (english: string, values?: Values, key?: string) => string;
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9_]*)\}/g;

export function formatText(locale: InterfaceLocale, english: string, values?: Values, key?: string, namespace?: string): string {
  const scoped = namespace ? chinese[`${namespace}.${english}`] : undefined;
  const translated = key === undefined ? scoped ?? chinese[english] : chinese[key];
  const result = locale === "zh-CN" && translated ? translated : english;
  if (!values) return result;
  return result.replace(PLACEHOLDER, (token, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token,
  );
}

/** For UI text formatted outside a React component, such as event toasts. */
export const text: Translate = (english, values, key) => formatText(getInterfaceLocale(), english, values, key);

/** Re-renders the caller when the interface language changes. */
export function useT(namespace?: string): Translate {
  const locale = useLocale();
  return useCallback((english, values, key) => formatText(locale, english, values, key, namespace), [locale, namespace]);
}

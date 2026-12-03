import { useCallback, useSyncExternalStore } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getInterfaceLanguage, setInterfaceLanguage } from "@/lib/ipc";
import { onInterfaceLanguageChanged } from "@/lib/events";
import type { InterfaceLanguage, InterfaceLanguageState, InterfaceLocale } from "@/lib/types";
import { isInterfaceLanguage, resolveSystemLocale } from "./locales";
import { formatMessage, formatText, type Translate, type TranslateMessage } from "./messages";

export { INTERFACE_LOCALES, isInterfaceLanguage, resolveSystemLocale } from "./locales";
export { formatMessage, formatText, type Translate } from "./messages";

const BROWSER_PREFERENCE = "nexq.interfaceLanguage";
const listeners = new Set<() => void>();
let initialized: Promise<void> | undefined;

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
  const preference = isInterfaceLanguage(saved) ? saved : "system";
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

/** For UI text formatted outside a React component, such as event toasts. */
export const text: Translate = (english, values, key) => formatText(getInterfaceLocale(), english, values, key);

export const message: TranslateMessage = (id, values) => formatMessage(getInterfaceLocale(), id, values);

export function useMessages(): TranslateMessage {
  const locale = useLocale();
  return useCallback((id, values) => formatMessage(locale, id, values), [locale]);
}

/** Re-renders the caller when the interface language changes. */
export function useT(namespace?: string): Translate {
  const locale = useLocale();
  return useCallback((english, values, key) => formatText(locale, english, values, key, namespace), [locale, namespace]);
}

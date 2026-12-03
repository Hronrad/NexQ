import { IntlMessageFormat } from "intl-messageformat";
import type { InterfaceLocale } from "@/lib/types";
import { ENGLISH } from "./locales";

export type MessageValues = Record<string, string | number>;
export type Translate = (english: string, values?: MessageValues, key?: string) => string;
export type TranslateMessage = (id: string, values?: MessageValues) => string;
type Catalog = Record<string, string>;

const tables = new Map<string, Catalog>();
const catalogs = import.meta.glob<Catalog>("./catalogs/*/*.json", { eager: true, import: "default" });

for (const [path, catalog] of Object.entries(catalogs)) {
  const locale = path.split("/")[2];
  const table = tables.get(locale) ?? Object.create(null);
  Object.assign(table, catalog);
  tables.set(locale, table);
}

const compiled = new Map<InterfaceLocale, Map<string, IntlMessageFormat>>();
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9_]*)\}/g;

function render(pattern: string, locale: InterfaceLocale, values?: MessageValues): string {
  if (!values || !pattern.includes("{")) return pattern;
  let cache = compiled.get(locale);
  if (!cache) {
    cache = new Map();
    compiled.set(locale, cache);
  }
  try {
    let formatter = cache.get(pattern);
    if (!formatter) {
      formatter = new IntlMessageFormat(pattern, locale, undefined, { ignoreTag: true });
      cache.set(pattern, formatter);
    }
    const result = formatter.format(values);
    return Array.isArray(result) ? result.join("") : String(result);
  } catch {
    // Legacy callers may render a template before all values are available.
    return pattern.replace(PLACEHOLDER, (token, name: string) =>
      Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token,
    );
  }
}

/** Catalog ID lookup for new messages. An absent translation uses the English pattern and rules. */
export function formatMessage(locale: InterfaceLocale, id: string, values?: MessageValues): string {
  const translation = tables.get(locale)?.[id];
  if (translation) return render(translation, locale, values);
  return render(tables.get(ENGLISH)?.[id] ?? id, ENGLISH, values);
}

/** Source messages and existing explicit IDs keep their original English default. */
export function formatText(locale: InterfaceLocale, english: string, values?: MessageValues, key?: string, namespace?: string): string {
  if (locale !== ENGLISH) {
    const table = tables.get(locale);
    const scoped = namespace && table?.[`${namespace}.${english}`];
    const localized = key !== undefined ? table?.[key] : scoped || table?.[english];
    if (localized) return render(localized, locale, values);
  }
  return render(english, ENGLISH, values);
}

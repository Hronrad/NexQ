import type { InterfaceLanguage, InterfaceLocale } from "@/lib/types";
import manifest from "./locales.json";

interface LocaleDefinition {
  name: string;
  language: string;
  script?: string;
  regions?: readonly string[];
}

const localeDefinitions: Readonly<Record<InterfaceLocale, LocaleDefinition>> = manifest;
const localeIds = Object.keys(localeDefinitions) as InterfaceLocale[];
export const INTERFACE_LOCALES = localeIds.map((id) => ({ id, ...localeDefinitions[id] }));
export const ENGLISH: InterfaceLocale = "en";

export function isInterfaceLanguage(value: unknown): value is InterfaceLanguage {
  return value === "system" || (typeof value === "string" && Object.prototype.hasOwnProperty.call(localeDefinitions, value));
}

export function resolveSystemLocale(value: string | undefined): InterfaceLocale {
  if (!value) return ENGLISH;
  try {
    // The native OS plugin can return POSIX locale names as well as BCP 47.
    const locale = new Intl.Locale(value.split(/[.@]/, 1)[0].replaceAll("_", "-"));
    const exact = localeIds.find((id) => id === locale.baseName);
    if (exact) return exact;
    for (const definition of INTERFACE_LOCALES) {
      if (definition.language !== locale.language) continue;
      if (!definition.script) return definition.id;
      if (locale.script) {
        if (locale.script === definition.script) return definition.id;
        continue;
      }
      if (!locale.region || definition.regions?.includes(locale.region)) return definition.id;
    }
  } catch {
    // Malformed and unsupported OS locale identifiers fall back to English.
  }
  return ENGLISH;
}

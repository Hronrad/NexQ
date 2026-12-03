import { IntlMessageFormat } from "intl-messageformat";
import { expect, it } from "vitest";
import { INTERFACE_LOCALES } from "./locales";
import { formatMessage } from "./messages";

const catalogs = import.meta.glob<Record<string, string>>("./catalogs/*/*.json", { eager: true, import: "default" });
type Elements = ReturnType<IntlMessageFormat["getAst"]>;

function variables(elements: Elements): string[] {
  const names = new Set<string>();
  for (const element of elements) {
    if ("value" in element && element.type !== 0) names.add(element.value);
    if ("options" in element) {
      for (const option of Object.values(element.options)) {
        for (const name of variables(option.value)) names.add(name);
      }
    }
  }
  return [...names].sort();
}

it("keeps unique catalog keys, valid ICU patterns and the reference message variables", () => {
  const errors: string[] = [];
  const all = new Map<string, Map<string, string[]>>();
  for (const [path, catalog] of Object.entries(catalogs)) {
    const locale = path.split("/")[2];
    const table = all.get(locale) ?? new Map<string, string[]>();
    all.set(locale, table);
    for (const [id, pattern] of Object.entries(catalog)) {
      if (!pattern.trim()) {
        errors.push(`${locale}: empty translation for ${id}`);
        continue;
      }
      if (table.has(id)) errors.push(`${locale}: duplicate key ${id}`);
      try {
        const ast = new IntlMessageFormat(pattern, locale, undefined, { ignoreTag: true }).getAst();
        table.set(id, variables(ast));
      } catch (error) {
        errors.push(`${locale}: invalid ICU pattern for ${id}: ${String(error)}`);
      }
    }
  }

  expect([...all.keys()].sort()).toEqual(INTERFACE_LOCALES.map(({ id }) => id).sort());
  const english = all.get("en")!;
  for (const [locale, catalog] of all) {
    if (locale === "en") continue;
    for (const [id, args] of catalog) {
      const reference = english.get(id);
      if (!reference) errors.push(`${locale}: unregistered message ${id}`);
      else if (reference.join(",") !== args.join(",")) errors.push(`${locale}: mismatched variables for ${id}`);
    }
  }
  expect(errors).toEqual([]);
});

it("uses the English reference for messages missing from a community catalog", () => {
  const english = Object.assign({}, ...Object.entries(catalogs).filter(([path]) => path.includes("/en/")).map(([, catalog]) => catalog));
  const german = Object.assign({}, ...Object.entries(catalogs).filter(([path]) => path.includes("/de/")).map(([, catalog]) => catalog));
  const missing = Object.entries(english as Record<string, string>)
    .find(([id, pattern]) => !german[id] && !pattern.includes("{"));
  if (missing) expect(formatMessage("de", missing[0])).toBe(missing[1]);
  // A completed catalog may have no untranslated entries.
});

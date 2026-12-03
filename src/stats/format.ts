import { message } from "@/i18n";
import { workspaceText } from "../workspace/locale";
import type { InterfaceLocale, StatsLine, StatsPeriod } from "../lib/types";

/** "11.2 h", "42 min", "0 h": hours to one decimal, minutes under an hour. */
export function formatHours(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return workspaceText("{hours} h", { hours: 0 });
  if (seconds < 3600) return workspaceText("{minutes} min", { minutes: Math.max(1, Math.round(seconds / 60)) });
  const h = Math.round((seconds / 3600) * 10) / 10;
  return workspaceText("{hours} h", { hours: Number.isInteger(h) ? h : h.toFixed(1) });
}

export function meetingCount(count: number): string {
  return message("stats.meetingCount", { count });
}

/** The quiet line on the home: "This month: 14 meetings · 11.2 h · 9 open action items". */
export function statsLineText(line: StatsLine): string {
  if (line.meetings === 0) return workspaceText("This month: no meetings yet");
  const parts = [meetingCount(line.meetings), formatHours(line.seconds)];
  if (line.open_items > 0) parts.push(message("stats.openActionItems", { count: line.open_items }));
  return workspaceText("This month: {details}", { details: parts.join(" · ") });
}

/** Is this what the backend sends? The home line hides itself for anything else rather than show nonsense. */
export function isStatsLine(x: unknown): x is StatsLine {
  const l = x as StatsLine | null;
  return !!l && typeof l === "object" && typeof l.meetings === "number" && typeof l.seconds === "number" && typeof l.open_items === "number" && typeof l.any === "boolean";
}

/** A "YYYY-MM-DD" day as a local date (a bare `new Date("2026-12-01")` is UTC midnight, the evening before in the Americas). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dateFormatters(locale?: string) {
  return {
    day: new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    short: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }),
    month: new Intl.DateTimeFormat(locale, { month: "short" }),
    monthYear: new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }),
  };
}
const dateFormats = new Map<InterfaceLocale, ReturnType<typeof dateFormatters>>();

function formatsFor(locale: InterfaceLocale) {
  const existing = dateFormats.get(locale);
  if (existing) return existing;
  const formats = dateFormatters(locale === "en" ? undefined : locale);
  dateFormats.set(locale, formats);
  return formats;
}

export const dayLabel = (day: string, locale: InterfaceLocale = "en") => formatsFor(locale).day.format(parseDay(day));
export const shortDay = (day: string, locale: InterfaceLocale = "en") => formatsFor(locale).short.format(parseDay(day));
export const monthName = (day: string, locale: InterfaceLocale = "en") => formatsFor(locale).month.format(parseDay(day));

/** "December 2026", "Q4 2026" or "2026": what the period is, from its first day. */
export function periodLabel(period: StatsPeriod, periodStart: string, locale: InterfaceLocale = "en"): string {
  const d = parseDay(periodStart);
  if (period === "month") return formatsFor(locale).monthYear.format(d);
  if (period === "quarter") return workspaceText("Q{quarter} {year}", { quarter: Math.floor(d.getMonth() / 3) + 1, year: d.getFullYear() });
  return String(d.getFullYear());
}

/** What the cell of a day says, to the eye (tooltip) and the ear (label). */
export function dayText(day: string, meetings: number, seconds: number, locale: InterfaceLocale = "en"): string {
  const date = dayLabel(day, locale);
  if (meetings === 0) return workspaceText("{day}: no meetings", { day: date });
  return workspaceText("{day}: {meetings}, {hours}", { day: date, meetings: meetingCount(meetings), hours: formatHours(seconds) });
}

/** Share of `a` in `a + b`, whole percent; null when there is nothing to share. */
export function sharePercent(a: number, b: number): number | null {
  const total = a + b;
  return total > 0 ? Math.round((a / total) * 100) : null;
}

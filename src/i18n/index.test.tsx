import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InterfaceLanguageState } from "@/lib/types";
import { InterfaceLanguageSetting } from "@/settings/InterfaceLanguageSetting";
import { formatMessage, formatText, initializeInterfaceLanguage, resolveSystemLocale, useT } from "./index";

const native = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(),
  subscribe: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("@/lib/ipc", () => ({
  getInterfaceLanguage: native.get,
  setInterfaceLanguage: native.save,
}));
vi.mock("@/lib/events", () => ({ onInterfaceLanguageChanged: native.subscribe }));

afterEach(cleanup);

describe("interface language", () => {
  it("applies the saved language and keeps mounted components in sync with other windows", async () => {
    const savedChinese: InterfaceLanguageState = { preference: "zh-CN", locale: "zh-CN" };
    const followEnglish: InterfaceLanguageState = { preference: "system", locale: "en" };
    native.get.mockResolvedValue(savedChinese);
    native.save.mockResolvedValue(followEnglish);
    native.subscribe.mockResolvedValue(() => {});
    await initializeInterfaceLanguage();

    function MeetingControl() {
      const t = useT("shared");
      return <button>{t("Download recording")}</button>;
    }

    render(<><InterfaceLanguageSetting /><MeetingControl /></>);
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(screen.getByRole("combobox", { name: "界面语言" })).toHaveValue("zh-CN");
    expect(screen.getByRole("button", { name: "下载录音" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Русский" })).toHaveAttribute("lang", "ru");
    expect(screen.getByRole("option", { name: "Deutsch" })).toHaveAttribute("lang", "de");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "system" } });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Interface language" })).toHaveValue("system"));
    expect(native.save).toHaveBeenCalledWith("system");
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("button", { name: "Download recording" })).toBeVisible();

    act(() => native.subscribe.mock.calls[0][0]({ preference: "ru", locale: "ru" }));
    expect(document.documentElement.lang).toBe("ru");
    expect(screen.getByRole("combobox", { name: "Язык интерфейса" })).toHaveValue("ru");
    expect(screen.getByRole("button", { name: "Скачать запись" })).toBeVisible();

    act(() => native.subscribe.mock.calls[0][0]({ preference: "de", locale: "de" }));
    expect(document.documentElement.lang).toBe("de");
    expect(screen.getByRole("combobox", { name: "Oberflächensprache" })).toHaveValue("de");
    expect(screen.getByRole("button", { name: "Aufnahme herunterladen" })).toBeVisible();
  });

  it("resolves region and script variants, and falls back to English for unsupported locales", () => {
    expect(resolveSystemLocale("zh_CN.UTF-8")).toBe("zh-CN");
    expect(resolveSystemLocale("zh-Hans-HK")).toBe("zh-CN");
    expect(resolveSystemLocale("zh-Hant-CN")).toBe("en");
    expect(resolveSystemLocale("zh-TW")).toBe("en");
    expect(resolveSystemLocale("de-CH")).toBe("de");
    expect(resolveSystemLocale("ru_RU.UTF-8")).toBe("ru");
    expect(resolveSystemLocale("ru-Cyrl-RU-u-nu-latn")).toBe("ru");
    expect(resolveSystemLocale("fr-FR")).toBe("en");
  });

  it("preserves user text while interpolating and lets untranslated phrases fall back", () => {
    expect(formatText("zh-CN", "AI provider: {provider}", { provider: "My {provider}" }, undefined, "shared"))
      .toBe("AI 提供方：My {provider}");
    expect(formatText("zh-CN", "New feature: {name}", { name: "NexQ" })).toBe("New feature: NexQ");
    expect(formatText("en", "Download recording", undefined, undefined, "shared")).toBe("Download recording");
  });

  it("formats ICU plurals using each language's rules", () => {
    expect(formatMessage("ru", "stats.meetingCount", { count: 1 })).toBe("1 встреча");
    expect(formatMessage("ru", "stats.meetingCount", { count: 4 })).toBe("4 встречи");
    expect(formatMessage("ru", "stats.meetingCount", { count: 12 })).toBe("12 встреч");
    expect(formatMessage("ru", "stats.meetingCount", { count: 21 })).toBe("21 встреча");
    expect(formatMessage("de", "stats.meetingCount", { count: 2 })).toBe("2 Besprechungen");
    expect(formatMessage("en", "footer.speakersDetected", { count: 1 })).toBe("1 speaker detected");
  });
});

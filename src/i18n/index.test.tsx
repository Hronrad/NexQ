import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InterfaceLanguageState } from "@/lib/types";
import { InterfaceLanguageSetting } from "@/settings/InterfaceLanguageSetting";
import { formatText, initializeInterfaceLanguage, resolveSystemLocale, useT } from "./index";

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

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "system" } });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Interface language" })).toHaveValue("system"));
    expect(native.save).toHaveBeenCalledWith("system");
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("button", { name: "Download recording" })).toBeVisible();

    act(() => native.subscribe.mock.calls[0][0](savedChinese));
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(screen.getByRole("combobox", { name: "界面语言" })).toHaveValue("zh-CN");
    expect(screen.getByRole("button", { name: "下载录音" })).toBeVisible();
  });

  it("resolves Simplified Chinese system locales and falls back to English", () => {
    expect(resolveSystemLocale("zh_CN.UTF-8")).toBe("zh-CN");
    expect(resolveSystemLocale("zh-Hans-HK")).toBe("zh-CN");
    expect(resolveSystemLocale("zh-Hant-CN")).toBe("en");
    expect(resolveSystemLocale("zh-TW")).toBe("en");
    expect(resolveSystemLocale("de-DE")).toBe("en");
  });

  it("preserves user text while interpolating and lets untranslated phrases fall back", () => {
    expect(formatText("zh-CN", "AI provider: {provider}", { provider: "My {provider}" }, undefined, "shared"))
      .toBe("AI 提供方：My {provider}");
    expect(formatText("zh-CN", "New feature: {name}", { name: "NexQ" })).toBe("New feature: NexQ");
    expect(formatText("en", "Download recording", undefined, undefined, "shared")).toBe("Download recording");
  });
});

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMeetingStore } from "../stores/meetingStore";
import { SettingsOverlay } from "./SettingsOverlay";

vi.mock("./GeneralSettings", () => ({
  GeneralSettings: () => <select aria-label="Interface language"><option>English</option></select>,
}));
vi.mock("./AboutSettings", () => ({ AboutSettings: () => <p>About this build</p> }));

function measureWidth(width: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
}

describe("SettingsOverlay viewport", () => {
  beforeEach(() => {
    useMeetingStore.setState({ currentView: "settings", previousView: "overlay", settingsTab: "general" });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("caps the meeting modal at the viewport and keeps the content scrollable", () => {
    measureWidth(400);
    render(<SettingsOverlay isModal />);

    const dialog = screen.getByRole("dialog", { name: "Settings" });
    expect(dialog).toHaveClass("w-full", "max-w-[640px]", "max-h-[min(520px,100%)]");
    expect(within(dialog).getByRole("button", { name: "Close settings" })).toBeVisible();
    expect(within(dialog).getByRole("tabpanel")).toHaveClass("min-h-0", "overflow-y-auto");
    expect(screen.getByRole("combobox", { name: "Interface language" })).toBeVisible();
  });

  it("fits full-page Settings in the minimum meeting window using horizontal tabs", () => {
    measureWidth(400);
    render(<SettingsOverlay />);

    const navigation = screen.getByRole("tablist", { name: "Settings navigation" });
    expect(navigation).toHaveClass("overflow-x-auto");
    expect(navigation.closest("aside")).toBeNull();
    expect(screen.getByRole("button", { name: "Back to launcher" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Run setup wizard" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "General", selected: true })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Interface language" })).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "About" }));
    expect(screen.getByRole("tab", { name: "About", selected: true })).toBeVisible();
    expect(screen.getByText("About this build")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back to launcher" }));
    expect(useMeetingStore.getState().currentView).toBe("overlay");
  });

  it("keeps the grouped sidebar at the minimum launcher width", () => {
    measureWidth(700);
    render(<SettingsOverlay />);

    const navigation = screen.getByRole("tablist", { name: "Settings navigation" });
    expect(navigation.closest("aside")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "General", selected: true })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Interface language" })).toBeVisible();
  });
});

import { useT } from "@/i18n";
import { Radar } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { useMeetingScenarios, useScenarioStore } from "../stores/scenarioStore";
import { isMacPlatform } from "../lib/shortcutLabel";
import { Segmented, Select, Switch } from "../ui";
import { MEETING_APPS } from "../lib/meetingApps";
import { defaultWorkspaceOf, useWorkspaceStore } from "../stores/workspaceStore";
import type { AIScenario, AppPolicy, MeetingDetectionConfig } from "../lib/types";

const POLICY_OPTIONS: Array<{ value: AppPolicy; label: string; ariaLabel: string }> = [
  { value: "ask", label: "Ask", ariaLabel: "Ask" },
  { value: "auto", label: "Auto-start", ariaLabel: "Start automatically" },
  { value: "off", label: "Don't ask", ariaLabel: "Don't ask" },
];

const DISMISS_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 120, label: "2 minutes" },
  { value: 0, label: "Until the call ends" },
];

const CHECK_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: "Every second" },
  { value: 2, label: "Every 2 seconds" },
  { value: 3, label: "Every 3 seconds" },
  { value: 5, label: "Every 5 seconds" },
  { value: 10, label: "Every 10 seconds" },
];

/** Settings → General: offer to start NexQ when a call app starts a meeting. */
export function MeetingDetectionSettings() {
  const t = useT();
  const config = useConfigStore((s) => s.meetingDetection);
  const setConfig = useConfigStore((s) => s.setMeetingDetection);
  const update = (patch: Partial<MeetingDetectionConfig>) => setConfig({ ...config, ...patch });
  const scenarios = useMeetingScenarios();
  const startAs = useScenarioStore((s) => s.resolveScenario(config.default_scenario));
  const filedIn = defaultWorkspaceOf(useWorkspaceStore((s) => s.workspaces));
  // Detection reads Windows audio sessions; macOS support comes later.
  const unsupported = isMacPlatform();

  return (
    <div className="rounded-xl border border-border/30 bg-card/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-2.5">
          <Radar
            className={`mt-0.5 h-4 w-4 shrink-0 transition-colors duration-200 ${config.enabled && !unsupported ? "text-primary" : "text-muted-foreground"}`}
            aria-hidden="true"
          />
          <div>
            <label id="meeting-detection-label" className="text-sm font-medium text-foreground">{t("Detect meetings")}</label>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("When a call starts in one of these apps, a small prompt offers to start NexQ, named after the call. NexQ only checks which app is using your microphone; it never listens until you start.")}</p>
          </div>
        </div>
        <button
          onClick={() => update({ enabled: !config.enabled })}
          disabled={unsupported}
          role="switch"
          aria-checked={config.enabled && !unsupported}
          aria-labelledby="meeting-detection-label"
          className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
            config.enabled && !unsupported ? "bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]" : "bg-muted"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${
              config.enabled && !unsupported ? "translate-x-5 scale-[1.05]" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      {unsupported ? (
        <p className="text-meta text-muted-foreground/70">{t("Available on Windows for now; macOS support is coming.")}</p>
      ) : (
        config.enabled && (
          <>
            <div className="h-px bg-border/20" />
            <div>
              <span className="text-xs font-medium text-foreground/80">{t("When a call starts in")}</span>
              <div className="mt-1.5 grid grid-cols-1 gap-x-6 gap-y-1 lg:grid-cols-2" role="group" aria-label={t("What to do for each app")}>
                {MEETING_APPS.map(({ id, label }) => (
                  <div key={id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="truncate text-xs text-foreground/85">{label}</span>
                    <Segmented
                      label={label}
                      className="max-w-full flex-wrap"
                      value={config.app_policies[id] ?? "off"}
                      onChange={(policy) => update({ app_policies: { ...config.app_policies, [id]: policy } })}
                      options={POLICY_OPTIONS.map(({ value, label, ariaLabel }) => ({
                        value,
                        label: t(label, undefined, `meetingPolicy.${value}`),
                        ariaLabel: t(ariaLabel, undefined, `meetingPolicyAria.${value}`),
                      }))}
                    />
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-meta text-muted-foreground/60">{t("Ask shows the prompt. Auto-start begins a meeting without asking, and Don't ask leaves the app alone. Chat apps default to Don't ask, since a call there is a side feature. Browser calls are recognized from the active tab.")}</p>
            </div>

            <Switch
              checked={config.end_when_call_ends}
              onChange={(on) => update({ end_when_call_ends: on })}
              label={t("End the meeting when the call ends")}
              description={t("Only for a meeting started from a detected call, never a manual or in-person one. A notice counts down 30 seconds first, and Keep going cancels it.")}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <span className="text-xs font-medium text-foreground/80">{t("Start as")}</span>
                <div className="mt-1.5">
                  <Select
                    label={t("Start as")}
                    className="w-full min-w-0"
                    value={startAs}
                    onChange={(v) => update({ default_scenario: v as AIScenario })}
                    options={scenarios.map((sc) => ({ value: sc.id, label: sc.name }))}
                  />
                </div>
              </div>
              <div>
                <span className="text-xs font-medium text-foreground/80">{t("Hide the prompt after")}</span>
                <div className="mt-1.5">
                  <Select
                    label={t("Hide the prompt after")}
                    className="w-full min-w-0"
                    value={String(config.auto_dismiss_secs)}
                    onChange={(v) => update({ auto_dismiss_secs: Number(v) })}
                    options={DISMISS_OPTIONS.map((o) => ({ value: String(o.value), label: t(o.label) }))}
                  />
                </div>
              </div>
              <div>
                <span className="text-xs font-medium text-foreground/80">{t("Check for calls")}</span>
                <div className="mt-1.5">
                  <Select
                    label={t("Check for calls")}
                    className="w-full min-w-0"
                    value={String(config.check_interval_secs)}
                    onChange={(v) => update({ check_interval_secs: Math.max(1, Number(v)) })}
                    options={CHECK_OPTIONS.map((o) => ({ value: String(o.value), label: t(o.label) }))}
                  />
                </div>
              </div>
            </div>
            <p className="text-meta text-muted-foreground/60">{t("Detected meetings are filed in your default workspace,") + " "}{filedIn.name}{t(", and start with its scenario when it has one. You can pick another workspace in the prompt.")}</p>
            <p className="text-meta text-muted-foreground/60">{t("Each check takes a few milliseconds. More often means the prompt appears sooner after a call starts.")}</p>
          </>
        )
      )}
    </div>
  );
}

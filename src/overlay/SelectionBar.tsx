import { useMessages, useT } from "@/i18n";
// The bar that appears at the bottom of the transcript while lines are picked:
// the count, the actions that take the lines as their subject, an Ask box for a
// question about them, and Clear. The same actions as the assistant's buttons,
// with the same names and keys.

import { useEffect, useMemo, useState } from "react";
import { HelpCircle, Send, X } from "lucide-react";
import { Tooltip } from "../ui/Tooltip";
import { MODE_ICONS } from "./ModeButtons";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { useConfigStore } from "../stores/configStore";
import { useStreamStore } from "../stores/streamStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useAutoAnswerRunning } from "../lib/autoAnswer";
import { modeHotkey } from "../lib/hotkeys";
import { getModeLabel } from "../lib/utils";
import { askAboutSelection, SELECTION_MODES } from "../lib/transcriptSelection";
import type { IntelligenceMode } from "../lib/types";

/** An action button of the bar: the look of the assistant's mode buttons. */
const ACTION_BASE =
  "flex items-center gap-1 rounded-lg px-2 py-1 text-meta font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40";
const ACTION = `${ACTION_BASE} text-muted-foreground/60 hover:bg-accent/50 hover:text-foreground`;
const ACTION_ON = `${ACTION_BASE} bg-info/10 text-info`;

export function SelectionBar({ count }: { count: number }) {
  const message = useMessages();
  const tr = useT("meeting");
  const actions = useAIActionsStore((s) => s.configs.actions);
  const hotkeys = useConfigStore((s) => s.hotkeys);
  const streaming = useStreamStore((s) => s.isStreaming || s.phase === "sending");
  const autoRunning = useAutoAnswerRunning();
  // An automatic answer gives way to what you ask for; an answer you asked for does not.
  const locked = streaming && !autoRunning;
  const [askOpen, setAskOpen] = useState(false);
  const [typed, setTyped] = useState("");

  // The Ask key (Settings > Hotkeys) opens this box while lines are picked.
  useEffect(() => {
    const toggle = () => setAskOpen((open) => !open);
    window.addEventListener("nexq:toggle-ask-input", toggle);
    return () => window.removeEventListener("nexq:toggle-ask-input", toggle);
  }, []);

  const modes = useMemo(
    () =>
      SELECTION_MODES.flatMap((mode) => {
        const cfg = actions[mode];
        if (!cfg || !cfg.visible) return [];
        const label = cfg.name === getModeLabel(mode) ? tr(cfg.name) : cfg.name;
        return [{ mode, label, key: modeHotkey(mode as IntelligenceMode, hotkeys), Icon: MODE_ICONS[mode] }];
      }),
    [actions, hotkeys, tr],
  );

  const clear = () => useTranscriptStore.getState().clearSelection();

  const send = () => {
    if (locked || !typed.trim()) return;
    const text = typed;
    if (askAboutSelection("AskQuestion", { typed: text, onFailed: (t) => setTyped((now) => now || t) })) {
      setTyped("");
      setAskOpen(false);
    }
  };

  const askCfg = actions.AskQuestion;
  const askVisible = !askCfg || askCfg.visible;
  const defaultAsk = getModeLabel("AskQuestion");
  const askName = askCfg?.name ?? defaultAsk;
  const askLabel = askName === defaultAsk ? tr(askName) : askName;

  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-2 z-10 flex justify-center">
      {/* One polite announcement per change of the count, for screen readers */}
      <span className="sr-only" role="status">{message("meeting.selectedLineCount", { count })}</span>
      <div
        role="group"
        aria-label={tr("Selected transcript lines")}
        className="selection-bar-enter pointer-events-auto flex max-w-full flex-col gap-1 rounded-xl border border-border/60 bg-popover/95 p-1 shadow-lg backdrop-blur-md"
        // Keys typed or pressed here are not meeting shortcuts. Escape closes the Ask box first, then clears.
        onKeyDown={(e) => {
          if (e.key !== "Escape") {
            if (askOpen) e.stopPropagation();
            return;
          }
          if (askOpen) {
            e.preventDefault();
            e.stopPropagation();
            setAskOpen(false);
          }
        }}
      >
        {askOpen && !locked && (
          <div className="flex items-center gap-1.5 rounded-lg border border-info/20 bg-info/5 px-2 py-1">
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={tr("Ask about these lines")}
              aria-label={tr("Ask about the selected lines")}
              maxLength={2000}
              autoFocus
              className="min-w-0 flex-1 bg-transparent text-xs text-foreground/90 outline-none placeholder:text-muted-foreground/50"
            />
            <button
              type="button"
              onClick={send}
              disabled={!typed.trim()}
              aria-label={tr("Send question about the selected lines")}
              className="rounded-md p-1 text-info/60 transition-colors hover:bg-info/10 hover:text-info disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-0.5">
          <span className="px-2 text-meta font-semibold tabular-nums text-foreground" aria-hidden="true">
            {tr("{count} selected", { count })}
          </span>
          {modes.map(({ mode, label, key, Icon }) => {
            const name = key ? `${label} (${key})` : label;
            return (
              <Tooltip key={mode} content={tr("{action} about the selected lines", { action: name })}>
                <button
                  type="button"
                  onClick={() => askAboutSelection(mode)}
                  disabled={locked}
                  aria-label={tr("{action}, about the selected lines", { action: name })}
                  className={ACTION}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              </Tooltip>
            );
          })}
          {askVisible && (
            <Tooltip content={tr("{action} a question about the selected lines", { action: askLabel })}>
              <button
                type="button"
                onClick={() => setAskOpen((open) => !open)}
                disabled={locked}
                aria-pressed={askOpen}
                aria-label={tr("{action} a question about the selected lines", { action: askLabel })}
                className={askOpen ? ACTION_ON : ACTION}
              >
                <HelpCircle className="h-3 w-3" aria-hidden="true" />
                <span>{askLabel}</span>
              </button>
            </Tooltip>
          )}
          <Tooltip content={tr("Clear selection (Esc)")}>
            <button type="button" onClick={clear} aria-label={tr("Clear selection")} className={`${ACTION} px-1.5`}>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}

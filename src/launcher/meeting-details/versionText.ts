import { workspaceText } from "../../workspace/locale";
import type { InterfaceLocale, TranscriptVersion } from "../../lib/types";

const PROVIDER_NAMES: Record<string, string> = {
  deepgram: "Deepgram",
  groq_whisper: "Groq Whisper",
  whisper_api: "OpenAI Whisper",
  whisper_cpp: "whisper.cpp",
  parakeet_tdt: "Parakeet",
  ort_streaming: "NexQ engine",
  sherpa_onnx: "sherpa-onnx",
};

/** "Deepgram nova-3", "whisper.cpp large-v3". */
export function providerName(id: string | null, model: string | null): string {
  if (!id) return "";
  const base = id === "ort_streaming" ? workspaceText("NexQ engine") : PROVIDER_NAMES[id] ?? id;
  return model ? `${base} ${model}` : base;
}

/** "14 Nov, 10:02". */
export function shortWhen(iso: string, locale: InterfaceLocale = "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale === "zh-CN" ? locale : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** What a version is called in a list or a picker: its label and when it was made. */
export function versionName(version: TranscriptVersion | undefined, locale: InterfaceLocale = "en"): string {
  if (!version) return workspaceText("No transcript picked");
  const when = shortWhen(version.created_at, locale);
  return when ? `${version.label} · ${when}` : version.label;
}

/** Where a version came from, in a few words. */
export function versionOrigin(version: TranscriptVersion): string {
  switch (version.source) {
    case "live":
      return workspaceText("Made while the meeting ran");
    case "import":
      return workspaceText("Made when the recording was added");
    default: {
      const who = providerName(version.provider, version.model);
      return who ? workspaceText("Transcribed again with {provider}", { provider: who }) : workspaceText("Transcribed again");
    }
  }
}

/** "312 lines · 4,810 words". */
export function versionSize(version: TranscriptVersion): string {
  const lines = version.line_count;
  const words = version.word_count;
  const lineCount = workspaceText(lines === 1 ? "{count} line" : "{count} lines", { count: lines.toLocaleString("en-US") });
  const wordCount = workspaceText(words === 1 ? "{count} word" : "{count} words", { count: words.toLocaleString("en-US") });
  return `${lineCount} · ${wordCount}`;
}

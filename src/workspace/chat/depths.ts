import { text } from "@/i18n";
import type { ContextDepth, DepthBudgets } from "../../lib/types";
import { formatTokens } from "../../voiceprint";

export const DEPTHS: Array<{ value: ContextDepth; label: string }> = [
  { value: "lean", label: "Lean" },
  { value: "balanced", label: "Balanced" },
  { value: "deep", label: "Deep" },
];

/**
 * What a depth means, in the budget the chat's model really gets (`ContextReport.depth_budgets`:
 * it differs by model and window). Until the backend has said, the words carry no number.
 */
export function depthText(depth: ContextDepth, budgets?: DepthBudgets | null): string {
  const tokens = budgets ? formatTokens(budgets[depth]) : null;
  const render = (source: string) => text(source, tokens ? { tokens } : undefined, `workspace.${source}`);
  switch (depth) {
    case "lean":
      return render(tokens ? "Quick and cheap. Looks at up to {tokens} tokens of your material." : "Quick and cheap. Looks at a small amount of your material.");
    case "balanced":
      return render(tokens ? "For most questions. Up to {tokens} tokens, and it stops when nothing more is relevant." : "For most questions. It stops when nothing more is relevant.");
    default:
      return render(tokens ? "Searches widely, up to {tokens} tokens. Slower, and it costs more." : "Searches widely. Slower, and it costs more.");
  }
}

import { useT } from "@/i18n";
import { BookmarkPlus, Loader2 } from "lucide-react";
import { showToast } from "../stores/toastStore";
import { cn } from "../lib/utils";
import { useMemoryStore } from "./memoryStore";
import { Button, Dialog } from "../ui";
import { useState } from "react";
import { ModelField, describeModel } from "../models/ModelField";
import { useMemoryModel } from "./useMemoryModel";
import { isUnfiledHome } from "../workspace/unfiled";

/**
 * "Suggest from this meeting" for the meeting details header: one AI call that
 * proposes facts for the workspace the meeting is filed in. The suggestions
 * wait in that workspace's Memory until they are saved or dismissed.
 */
export function SuggestFromMeeting({ meetingId, workspaceId = "general", className }: { meetingId: string; workspaceId?: string; className?: string }) {
  const tUi = useT("workspace");
  const state = useMemoryStore((s) => s.suggest[workspaceId]);
  const run = useMemoryStore((s) => s.runSuggest);
  const mine = state?.meetingId === meetingId ? state : undefined;
  const running = state?.status === "running";
  const [choosing, setChoosing] = useState(false);
  const model = useMemoryModel();

  const click = async () => {
    await run(workspaceId, meetingId);
    const after = useMemoryStore.getState().suggest[workspaceId];
    if (after?.status === "done") showToast(tUi("{count} {value} waiting in this workspace's memory", { count: after.count, value: after.count === 1 ? "suggestion" : "suggestions" }), "success");
    else if (after?.status === "none") showToast(tUi("Nothing new to remember was found in this meeting"), "info");
    else if (after?.status === "failed") showToast(tUi("Couldn't get suggestions: {error}", { error: after.error }), "error");
  };

  // An unfiled meeting has no workspace to remember for: file it first.
  if (isUnfiledHome(workspaceId)) {
    return (
      <>
        <Button variant="ghost" disabled aria-describedby="suggest-unfiled-why" className={cn(className)}>
          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
          {tUi("Suggest from this meeting")}
        </Button>
        <span id="suggest-unfiled-why" className="sr-only">
          {tUi("File this meeting in a workspace first.")}
        </span>
      </>
    );
  }

  return (
    <>
      <Button variant="ghost" onClick={() => void click()} disabled={running} aria-busy={running} className={cn(className)}>
        {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
        {running && mine ? tUi("Reading the meeting") : tUi("Suggest from this meeting")}
      </Button>
      <Button variant="ghost" onClick={() => setChoosing(true)} className={cn(className)} aria-label={tUi("Model for suggestions: {value}", { value: describeModel(model.value) })}>
        {tUi("Model")}
      </Button>
      <Dialog open={choosing} onClose={() => setChoosing(false)} title={tUi("Model for memory suggestions")} description={tUi("Used for this and every later suggestion.")}>
        <ModelField label={tUi("Model for memory suggestions")} value={model.value} onChange={(v) => void model.change(v)} />
        {model.error && <p className="ui-meta mt-1 text-muted-foreground" role="alert">{model.error}</p>}
      </Dialog>
    </>
  );
}

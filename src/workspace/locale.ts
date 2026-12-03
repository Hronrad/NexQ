import { text, type Translate } from "@/i18n";
import { getScenarioById } from "../lib/scenarios";
import type { ScenarioTemplate, WorkspaceSummary } from "../lib/types";
import { GENERAL_ID } from "../stores/workspaceStore";

/** For workspace copy in render-time helpers and actions outside React. */
export const workspaceText: Translate = (source, values) => text(source, values, `workspace.${source}`);

export function workspaceDisplayName(workspace: Pick<WorkspaceSummary, "id" | "name">): string {
  if (workspace.id === GENERAL_ID && workspace.name === "General") return workspaceText("General");
  if (workspace.id === "unfiled" && workspace.name === "Not filed") return workspaceText("Not filed");
  return workspace.name;
}

export function scenarioDisplayText(scenario: Pick<ScenarioTemplate, "id" | "name" | "description">) {
  const builtIn = getScenarioById(scenario.id);
  return {
    name: builtIn?.name === scenario.name ? workspaceText(scenario.name) : scenario.name,
    description: builtIn?.description === scenario.description ? workspaceText(scenario.description) : scenario.description,
  };
}

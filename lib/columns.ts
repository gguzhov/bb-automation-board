import type { Automation, AutomationProblem, Entry } from "../contract";
import { getOneShotLifecycle } from "./format-schedule.ts";

export const COLUMNS = ["todo", "running", "done", "attention"] as const;
export type Column = (typeof COLUMNS)[number];

export type BoardCard = {
  project: Entry["project"];
  automation: Automation | AutomationProblem;
  /** Why the card is in its column. */
  state: "next" | "paused" | "running" | "done" | "failed" | "skipped" | "missed" | "problem";
  /** When it runs or ran; null when there is no time to show. */
  at: number | null;
};

/**
 * A card says what is left to do or what came of the last run, so a repeating
 * automation can have two: its next run under "To do" and its last one under "Done".
 */
export function boardColumns(entries: readonly Entry[], now: number): Record<Column, BoardCard[]> {
  const columns: Record<Column, BoardCard[]> = { todo: [], running: [], done: [], attention: [] };
  for (const { project, automation } of entries) {
    const add = (column: Column, state: BoardCard["state"], at: number | null) =>
      columns[column].push({ project, automation, state, at });
    if ("problem" in automation) {
      add("attention", "problem", null);
      continue;
    }
    const lifecycle = getOneShotLifecycle({ ...automation, now });
    if (automation.enabled && automation.trigger.triggerType === "once" && automation.trigger.runAt < now) {
      add("attention", "missed", automation.trigger.runAt);
    } else if (automation.enabled) add("todo", "next", automation.nextRunAt);
    else if (lifecycle === null || lifecycle === "paused") add("todo", "paused", null);
    else if (lifecycle === "expired" && automation.trigger.triggerType === "once") {
      add("attention", "missed", automation.trigger.runAt);
    }
    if (automation.lastRunStatus === "running") add("running", "running", automation.lastRunAt);
    if (automation.lastRunStatus === "succeeded") add("done", "done", automation.lastRunAt);
    if (automation.lastRunStatus === "failed") add("attention", "failed", automation.lastRunAt);
    if (automation.lastRunStatus === "skipped") add("attention", "skipped", automation.lastRunAt);
  }
  // Nearest first; cards without a time go last.
  columns.todo.sort(
    (a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.automation.name.localeCompare(b.automation.name),
  );
  for (const column of ["running", "done", "attention"] as const) {
    columns[column].sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity));
  }
  return columns;
}

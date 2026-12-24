import { toString as cronstrueToString } from "cronstrue";
import "cronstrue/locales/ru.js";
import type { AutomationTrigger } from "../contract";

const SCHEDULE_RUN_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

interface StatusFilterInput {
  enabled: boolean;
  trigger?: AutomationTrigger;
  runCount?: number;
  lastRunStatus?: "running" | "succeeded" | "failed" | "skipped" | null;
  now?: number;
}

export type AutomationStatusFilter = "active" | "paused";

interface OneShotLifecycleArgs {
  enabled: boolean;
  trigger: AutomationTrigger;
  runCount: number;
  lastRunStatus: "running" | "succeeded" | "failed" | "skipped" | null;
  now?: number;
}

type OneShotLifecycle =
  | "scheduled"
  | "paused"
  | "expired"
  | "running"
  | "completed"
  | "failed"
  | "skipped";

function formatCronCadence(cron: string): string {
  try {
    return cronstrueToString(cron, { locale: "ru", use24HourTimeFormat: true })
      .replace(", только в ", ", в ")
      .replace(", и ", " и ");
  } catch {
    return "Особое расписание";
  }
}

export function formatAutomationTrigger(trigger: AutomationTrigger): string {
  if (trigger.triggerType === "once") {
    return `По плану ${formatScheduleRunTime(trigger.runAt)}`;
  }
  const cadence = formatCronCadence(trigger.cron);
  return trigger.timezone === SCHEDULE_RUN_FORMATTER.resolvedOptions().timeZone ? cadence : `${cadence} · ${trigger.timezone}`;
}

export function getOneShotLifecycle({
  enabled,
  trigger,
  runCount,
  lastRunStatus,
  now = Date.now(),
}: OneShotLifecycleArgs): OneShotLifecycle | null {
  if (trigger.triggerType !== "once") return null;
  if (enabled) return "scheduled";
  if (runCount > 0) {
    if (lastRunStatus === "running") return "running";
    if (lastRunStatus === "failed") return "failed";
    if (lastRunStatus === "skipped") return "skipped";
    return "completed";
  }
  return trigger.runAt <= now ? "expired" : "paused";
}

export function oneShotLifecycleAllowsToggle(
  lifecycle: OneShotLifecycle | null,
): boolean {
  return (
    lifecycle === null || lifecycle === "scheduled" || lifecycle === "paused"
  );
}

export function formatScheduleRunTime(timestamp: number): string {
  return SCHEDULE_RUN_FORMATTER.format(new Date(timestamp));
}

export function matchesAutomationStatusFilters(
  automation: StatusFilterInput,
  filters: readonly AutomationStatusFilter[],
): boolean {
  if (!filters.length || (filters.includes("active") && filters.includes("paused"))) return true;
  if (automation.enabled) return filters.includes("active");
  if (automation.trigger?.triggerType !== "once") {
    return filters.includes("paused");
  }
  const lifecycle = getOneShotLifecycle({
    enabled: automation.enabled,
    trigger: automation.trigger,
    runCount: automation.runCount ?? 0,
    lastRunStatus: automation.lastRunStatus ?? null,
    now: automation.now,
  });
  if (lifecycle === "running") return filters.includes("active");
  if (lifecycle === "paused" || lifecycle === "completed") {
    return filters.includes("paused");
  }
  return false;
}

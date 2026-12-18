import type { Automation, AutomationAction, AutomationProblem, Entry } from "../contract";
import { ActivityMotion } from "@/components/ui/activity-motion";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResourceOverflowMenu } from "@/components/ui/resource-list";
import { cn } from "@/lib/utils";
import { getOneShotLifecycle, oneShotLifecycleAllowsToggle } from "../lib/format-schedule";

export type Target = { projectId: string; automationId: string };

export type Actions = {
  open: (target: Target) => void;
  openThread: (threadId: string) => void;
  act: (action: Exclude<AutomationAction, "delete">, target: Target) => Promise<void>;
  requestDelete: (target: Target, name: string) => void;
};

export function targetOf(automation: Entry["automation"]): Target {
  return { projectId: automation.projectId, automationId: automation.id };
}

export function isProblem(automation: Entry["automation"]): automation is AutomationProblem {
  return "problem" in automation;
}

/** A one-time automation that already ran can't be switched on again without a new time. */
export function canToggle(automation: Automation): boolean {
  return oneShotLifecycleAllowsToggle(getOneShotLifecycle(automation));
}

export type StatusKind = "planned" | "paused" | "running" | "succeeded" | "failed" | "skipped";

const STATUS: Record<Exclude<StatusKind, "running">, { icon: IconName; label: string; className: string }> = {
  planned: { icon: "Clock", label: "Planned", className: "text-muted-foreground" },
  paused: { icon: "Pause", label: "Paused", className: "text-muted-foreground" },
  succeeded: { icon: "CircleCheck", label: "Done", className: "text-success" },
  failed: { icon: "CircleX", label: "Failed", className: "text-destructive" },
  skipped: { icon: "AlertCircle", label: "Skipped", className: "text-warning" },
};

export function StatusIcon({ status, className }: { status: StatusKind; className?: string }) {
  if (status === "running") {
    return (
      <ActivityMotion
        motion="spin"
        icon="Loading"
        iconClassName={cn("text-muted-foreground", className)}
        aria-label="Running"
      />
    );
  }
  const { icon, label, className: tone } = STATUS[status];
  return <Icon name={icon} className={cn(tone, className)} aria-label={label} />;
}

export function AutomationMenu({
  automation,
  actions,
  toggle,
}: {
  automation: Entry["automation"];
  actions: Actions;
  /** Offer Pause or Resume here; the list has a switch for it. */
  toggle: boolean;
}) {
  const target = targetOf(automation);
  const readable = isProblem(automation) ? null : automation;
  const threadId = readable?.lastRunThreadId ?? null;
  return (
    <ResourceOverflowMenu
      label={`${automation.name} actions`}
      items={[
        ...(threadId === null
          ? []
          : [
              {
                label: "Open last chat",
                icon: "MessageSquare" as const,
                onSelect: () => actions.openThread(threadId),
              },
            ]),
        {
          label: "Run now",
          icon: "Play",
          disabled: readable === null,
          disabledReason: readable === null ? "Open it and fix the configuration first." : undefined,
          onSelect: () => void actions.act("run", target),
        },
        ...(toggle && readable !== null && canToggle(readable)
          ? [
              {
                label: readable.enabled ? "Pause" : "Resume",
                icon: readable.enabled ? ("Pause" as const) : ("Repeat" as const),
                onSelect: () => void actions.act(readable.enabled ? "pause" : "resume", target),
              },
            ]
          : []),
        { kind: "separator" },
        {
          label: "Delete",
          icon: "Trash2",
          tone: "destructive",
          onSelect: () => actions.requestDelete(target, automation.name),
        },
      ]}
    />
  );
}

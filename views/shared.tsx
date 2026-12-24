import type { Automation, AutomationAction, AutomationProblem, Entry } from "../contract";
import { ActivityMotion } from "@/components/ui/activity-motion";
import { Icon, type IconName } from "@/components/ui/icon";
import { ResourceOverflowMenu } from "@/components/ui/resource-list";
import { cn } from "@/lib/utils";
import { getOneShotLifecycle, oneShotLifecycleAllowsToggle } from "../lib/format-schedule";

export type Target = { projectId: string; automationId: string };

export type Actions = {
  open: (target: Target) => void;
  inspect: (job: Automation) => void;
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

export const STATUS = {
  planned: {
    label: "В плане",
    icon: "Clock",
    dot: "bg-primary",
    fill: "bg-primary/10",
    ink: "text-[color:color-mix(in_oklab,var(--primary)_62%,var(--foreground))]",
  },
  paused: {
    label: "На паузе",
    icon: "Pause",
    dot: "bg-muted-foreground",
    fill: "bg-muted",
    ink: "text-muted-foreground",
  },
  running: {
    label: "В работе",
    icon: "Loading",
    dot: "bg-violet-500",
    fill: "bg-violet-500/10",
    ink: "text-[color:color-mix(in_oklab,#8b5cf6_70%,var(--foreground))]",
  },
  succeeded: {
    label: "Готово",
    icon: "CircleCheck",
    dot: "bg-success",
    fill: "bg-success/10",
    ink: "text-[color:color-mix(in_oklab,var(--success)_53%,var(--foreground))]",
  },
  failed: {
    label: "Сбой",
    icon: "CircleX",
    dot: "bg-destructive",
    fill: "bg-destructive/10",
    ink: "text-[color:color-mix(in_oklab,var(--destructive)_75%,var(--foreground))]",
  },
  skipped: {
    label: "Пропущено",
    icon: "AlertCircle",
    dot: "bg-warning",
    fill: "bg-warning/10",
    ink: "text-[color:color-mix(in_oklab,var(--warning)_53%,var(--foreground))]",
  },
} as const;

export function StatusIcon({ status, className }: { status: StatusKind; className?: string }) {
  const { icon, label, ink } = STATUS[status];
  if (status === "running") {
    return (
      <ActivityMotion motion="spin" icon="Loading" iconClassName={cn(ink, className)} aria-label={label} />
    );
  }
  return <Icon name={icon} className={cn(ink, className)} aria-label={label} />;
}

export function StatusLabel({ status, label }: { status: StatusKind; label?: string }) {
  const tone = STATUS[status];
  return (
    <span
      className={cn("inline-flex w-fit items-center gap-1.5 whitespace-nowrap text-xs font-medium", tone.ink)}
    >
      <span className={cn("size-1.5 rounded-full", tone.dot)} aria-hidden />
      {label ?? tone.label}
    </span>
  );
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
      label={`Действия с «${automation.name}»`}
      items={[
        ...(readable
          ? [{ label: "Подробности запуска", icon: "Clock", onSelect: () => actions.inspect(readable) }]
          : []),
        { label: "Изменить", icon: "Pencil", onSelect: () => actions.open(target) },
        ...(threadId === null
          ? []
          : [
              {
                label: "Открыть последний чат",
                icon: "MessageSquare" as const,
                onSelect: () => actions.openThread(threadId),
              },
            ]),
        {
          label: "Запустить сейчас",
          icon: "Play",
          disabled: readable === null || readable.lastRunStatus === "running",
          disabledReason: readable === null ? "Сначала исправьте настройки." : undefined,
          onSelect: () =>
            readable && ["failed", "skipped"].includes(readable.lastRunStatus ?? "")
              ? actions.inspect(readable)
              : void actions.act("run", target),
        },
        ...(toggle && readable !== null && canToggle(readable)
          ? [
              {
                label: readable.enabled ? "Приостановить" : "Возобновить",
                icon: readable.enabled ? ("Pause" as const) : ("Repeat" as const),
                onSelect: () => void actions.act(readable.enabled ? "pause" : "resume", target),
              },
            ]
          : []),
        { kind: "separator" },
        {
          label: "Удалить",
          icon: "Trash2",
          tone: "destructive",
          onSelect: () => actions.requestDelete(target, automation.name),
        },
      ]}
    />
  );
}

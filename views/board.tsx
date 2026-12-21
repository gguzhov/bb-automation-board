import type { Entry } from "../contract";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { boardColumns, COLUMNS, type BoardCard } from "../lib/columns";
import { formatAutomationTrigger, formatScheduleRunTime } from "../lib/format-schedule";
import {
  AutomationMenu,
  isProblem,
  STATUS,
  StatusIcon,
  targetOf,
  type Actions,
  type StatusKind,
} from "./shared";

const LANES = {
  todo: { label: "To do", status: "planned", empty: "Nothing scheduled" },
  running: { label: "Running", status: "running", empty: "No active runs" },
  done: { label: "Done", status: "succeeded", empty: "No completed runs" },
  attention: { label: "Needs attention", status: "failed", empty: "No issues" },
} as const;

const STATE: Record<BoardCard["state"], { status: StatusKind; label: string }> = {
  next: { status: "planned", label: "Not scheduled" },
  paused: { status: "paused", label: "Paused" },
  running: { status: "running", label: "Running" },
  done: { status: "succeeded", label: "Done" },
  failed: { status: "failed", label: "Failed" },
  skipped: { status: "skipped", label: "Skipped" },
  missed: { status: "skipped", label: "Missed" },
  problem: { status: "failed", label: "Check configuration" },
};

function Card({ card, actions }: { card: BoardCard; actions: Actions }) {
  const { automation, project, state, at } = card;
  const { status, label } = STATE[state];
  const time = at === null ? null : formatScheduleRunTime(at);
  const error = state === "failed" && !isProblem(automation) ? automation.lastError : null;
  return (
    <li className="relative min-w-0 rounded-xl border border-border bg-card p-3.5 shadow-xs transition-colors hover:border-foreground/25 [overflow-wrap:anywhere]">
      <div className="flex min-h-5 items-center gap-1.5 pr-8 text-xs text-muted-foreground max-md:pr-10">
        <Icon name="Folder" className="size-3.5 shrink-0" aria-hidden />
        {project.name}
      </div>
      <button
        type="button"
        className="mt-1.5 block w-full cursor-pointer text-left text-sm font-medium leading-snug after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        onClick={() => actions.open(targetOf(automation))}
      >
        {automation.name}
      </button>
      <div className="absolute right-2 top-2 z-10 max-md:top-0.5">
        <AutomationMenu automation={automation} actions={actions} toggle />
      </div>
      {!isProblem(automation) && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <Icon
            name={automation.trigger.triggerType === "once" ? "Calendar" : "Repeat"}
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden
          />
          {formatAutomationTrigger(automation.trigger)}
        </p>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      <div
        className={cn(
          "mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-border pt-2.5 text-xs font-medium tabular-nums",
          STATUS[status].ink,
        )}
      >
        <StatusIcon status={status} className="size-4 shrink-0" />
        {(time === null || (state !== "next" && state !== "done" && state !== "running")) && (
          <span>{label}</span>
        )}
        {time && at !== null && <time dateTime={new Date(at).toISOString()}>{time}</time>}
      </div>
    </li>
  );
}

export function BoardView({
  entries,
  now,
  actions,
}: {
  entries: readonly Entry[];
  now: number;
  actions: Actions;
}) {
  const columns = boardColumns(entries, now);
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-5 @xl:grid-cols-2 @[55rem]:grid-cols-4">
        {COLUMNS.map((column) => {
          const { label, status, empty } = LANES[column];
          const cards = columns[column];
          return (
            <section key={column} data-column={column} aria-label={label} className="min-w-0">
              <h2 className="mb-3 flex items-center gap-2 border-b border-border pb-2.5 text-sm font-semibold">
                <span
                  className={cn(
                    "grid size-7 place-items-center rounded-lg",
                    STATUS[status].fill,
                    STATUS[status].ink,
                  )}
                >
                  <Icon name={STATUS[status].icon} className="size-4" aria-hidden />
                </span>
                {label}
                <span className="ml-auto px-1 text-xs font-medium tabular-nums text-muted-foreground">
                  {cards.length}
                </span>
              </h2>
              {cards.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
                  {empty}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {cards.map((card) => (
                    <Card key={`${card.automation.id}:${card.state}`} card={card} actions={actions} />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

import type { Entry } from "../contract";
import { cn } from "@/lib/utils";
import { boardColumns, COLUMNS, type BoardCard, type Column } from "../lib/columns";
import { formatAutomationTrigger, formatScheduleRunTime } from "../lib/format-schedule";
import { AutomationMenu, isProblem, StatusIcon, targetOf, type Actions, type StatusKind } from "./shared";

const COLUMN_LABEL: Record<Column, string> = {
  todo: "To do",
  running: "Running",
  done: "Done",
  attention: "Needs attention",
};

const STATE: Record<BoardCard["state"], { status: StatusKind; label: string }> = {
  next: { status: "planned", label: "Not scheduled" },
  paused: { status: "paused", label: "Paused" },
  running: { status: "running", label: "Running" },
  done: { status: "succeeded", label: "Done" },
  failed: { status: "failed", label: "Failed" },
  skipped: { status: "skipped", label: "Skipped" },
  missed: { status: "skipped", label: "Missed" },
  problem: { status: "failed", label: "Configuration can't be read" },
};

function Card({ card, actions }: { card: BoardCard; actions: Actions }) {
  const { automation, project, state, at } = card;
  const { status, label } = STATE[state];
  const time = at === null ? null : formatScheduleRunTime(at);
  // "Planned" and "Done" are the column titles already; the rest needs the word.
  const text = time === null ? label : state === "next" || state === "done" ? time : `${label} · ${time}`;
  const error = state === "failed" && !isProblem(automation) ? automation.lastError : null;
  return (
    <li className="relative rounded-lg border border-border bg-card p-3 hover:bg-accent/40">
      <button
        type="button"
        className="block w-full cursor-pointer pr-8 max-md:pr-10 text-left text-sm font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        onClick={() => actions.open(targetOf(automation))}
      >
        <span className="block break-words">{automation.name}</span>
      </button>
      <div className="absolute right-1.5 top-1.5 z-10">
        <AutomationMenu automation={automation} actions={actions} toggle />
      </div>
      <p className="mt-1.5 break-words text-xs text-muted-foreground">
        {project.name}
        {isProblem(automation) ? null : ` · ${formatAutomationTrigger(automation.trigger)}`}
      </p>
      <p className="mt-2 flex items-center gap-1.5 text-xs tabular-nums">
        <StatusIcon status={status} className="size-3.5 shrink-0" />
        <span className="min-w-0 break-words">{text}</span>
      </p>
      {error === null ? null : (
        <p className="mt-1.5 break-words text-xs text-destructive" title={error}>
          {error}
        </p>
      )}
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
      <div className="grid grid-cols-1 items-start gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
        {COLUMNS.map((column) => (
          <section
            key={column}
            aria-label={COLUMN_LABEL[column]}
            data-column={column}
            className="min-w-0 rounded-xl border border-border bg-surface-recessed p-2"
          >
            <h2 className="flex h-8 items-center justify-between gap-2 px-1.5 text-sm font-medium">
              <span className="truncate">{COLUMN_LABEL[column]}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{columns[column].length}</span>
            </h2>
            <ul className={cn("space-y-2", columns[column].length > 0 && "pt-1")}>
              {columns[column].map((card) => (
                <Card key={`${card.automation.id}:${card.state}`} card={card} actions={actions} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

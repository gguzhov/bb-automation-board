import type { Entry } from "../contract";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { FailureDetails } from "./metadata";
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
  todo: { label: "План", status: "planned", empty: "Нет запланированных задач" },
  running: { label: "В работе", status: "running", empty: "Сейчас нет запусков" },
  done: { label: "Готово", status: "succeeded", empty: "Нет завершённых запусков" },
  attention: { label: "Требуют внимания", status: "failed", empty: "Проблем нет" },
} as const;

const STATE: Record<BoardCard["state"], { status: StatusKind; label: string }> = {
  next: { status: "planned", label: "Время не назначено" },
  paused: { status: "paused", label: "На паузе" },
  running: { status: "running", label: "В работе" },
  done: { status: "succeeded", label: "Готово" },
  failed: { status: "failed", label: "Сбой" },
  skipped: { status: "skipped", label: "Пропущено" },
  missed: { status: "skipped", label: "Время запуска прошло" },
  problem: { status: "failed", label: "Проверьте настройки" },
};

function Card({ card, actions }: { card: BoardCard; actions: Actions }) {
  const { automation, project, state, at } = card;
  const { status, label } = STATE[state];
  const time = at === null ? null : formatScheduleRunTime(at);
  return (
    <li className="relative min-w-0 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-foreground/25 [overflow-wrap:anywhere]">
      <div className="flex min-h-5 items-center gap-1.5 pr-8 text-xs text-muted-foreground max-md:pr-10">
        <Icon name="Folder" className="size-3.5 shrink-0" aria-hidden />
        {project.name}
      </div>
      <button
        type="button"
        className="mt-1.5 block w-full max-md:pr-9 cursor-pointer text-left text-sm font-medium leading-snug after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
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
          {automation.trigger.triggerType === "once" && (state === "next" || state === "missed")
            ? "Разовый запуск"
            : formatAutomationTrigger(automation.trigger)}
        </p>
      )}
      {(state === "failed" || state === "skipped") && !isProblem(automation) && (
        <FailureDetails job={automation} actions={actions} showRetry />
      )}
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
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-5 @xl:grid-cols-2 @[62rem]:grid-cols-4">
        {COLUMNS.map((column) => {
          const { label, status, empty } = LANES[column];
          const cards = columns[column];
          return (
            <section key={column} data-column={column} aria-label={label} className="min-w-0">
              <h2 className="mb-3 flex items-center gap-2 border-b border-border pb-2.5 text-sm font-medium">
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

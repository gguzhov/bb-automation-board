import { useState } from "react";
import type { DayItem, Entry } from "../contract";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { dayIndex } from "../lib/calendar-days";
import { StatusIcon, targetOf, type Actions } from "./shared";

export type Month = { year: number; month: number };

const MONTH = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const FULL_DAY = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });

const STATUS_WORD: Record<DayItem["status"], string> = {
  planned: "planned",
  running: "running",
  succeeded: "done",
  failed: "failed",
  skipped: "skipped",
};

const DOT: Record<DayItem["status"], string> = {
  planned: "bg-muted-foreground",
  running: "bg-primary",
  succeeded: "bg-success",
  failed: "bg-destructive",
  skipped: "bg-warning",
};

function Item({
  item,
  entry,
  actions,
  wide,
}: {
  item: DayItem;
  entry: Entry;
  actions: Actions;
  wide: boolean;
}) {
  const time = TIME.format(item.at);
  const count = item.count > 1 ? `×${item.count}${item.more ? "+" : ""}` : "";
  const { name } = entry.automation;
  return (
    <button
      type="button"
      title={`${name}\n${entry.project.name} · ${time} ${count} · ${STATUS_WORD[item.status]}`}
      className={cn(
        "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        wide
          ? "min-h-11 px-2 text-sm hover:bg-accent"
          : "flex-wrap gap-y-0.5 bg-accent/60 px-1.5 py-1 text-xs hover:bg-accent",
        !wide && item.status === "succeeded" && "bg-success/10 hover:bg-success/20",
        !wide && item.status === "failed" && "bg-destructive/10 hover:bg-destructive/20",
        !wide && item.status === "skipped" && "bg-warning/10 hover:bg-warning/20",
        !wide && item.status === "running" && "bg-primary/10 hover:bg-primary/20",
      )}
      aria-label={`${name}, ${entry.project.name}, ${time} ${count}, ${STATUS_WORD[item.status]}`}
      onClick={() => actions.open(targetOf(entry.automation))}
    >
      <StatusIcon status={item.status} className="size-3.5 shrink-0" />
      <span className="shrink-0 tabular-nums text-muted-foreground">{time}</span>
      <span className={cn("min-w-0 break-words", wide ? "flex-1" : "order-last basis-full")}>{name}</span>
      {count === "" ? null : <span className="shrink-0 tabular-nums text-muted-foreground">{count}</span>}
    </button>
  );
}

export function CalendarView({
  month,
  onMonthChange,
  days,
  items,
  partial,
  entries,
  now,
  actions,
}: {
  month: Month;
  onMonthChange: (month: Month) => void;
  days: readonly number[];
  items: readonly DayItem[];
  partial: boolean;
  entries: readonly Entry[];
  now: number;
  actions: Actions;
}) {
  const today = dayIndex(days, now);
  const [picked, setPicked] = useState<number | null>(null);
  const pickedIndex = picked === null ? -1 : dayIndex(days, picked);
  const firstOfMonth = new Date(month.year, month.month, 1).getTime();
  const selected =
    pickedIndex >= 0
      ? pickedIndex
      : today >= 0 && new Date(now).getMonth() === month.month
        ? today
        : dayIndex(days, firstOfMonth);
  const byId = new Map(entries.map((entry) => [entry.automation.id, entry]));
  const byDay = days.slice(0, -1).map((): { item: DayItem; entry: Entry }[] => []);
  for (const item of items) {
    const entry = byId.get(item.automationId); // absent when the search or a filter hides it
    if (entry) byDay[item.day]?.push({ item, entry });
  }
  const shift = (by: number) => {
    const next = new Date(month.year, month.month + by, 1);
    setPicked(null);
    onMonthChange({ year: next.getFullYear(), month: next.getMonth() });
  };
  const goToday = () => {
    const date = new Date(now);
    setPicked(null);
    onMonthChange({ year: date.getFullYear(), month: date.getMonth() });
  };
  const dayLabel = (index: number) => {
    const count = byDay[index]!.length;
    return `${FULL_DAY.format(days[index])}, ${count === 0 ? "nothing planned" : `${count} automation${count === 1 ? "" : "s"}`}`;
  };
  return (
    <div className="@container">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-base font-medium first-letter:uppercase" aria-live="polite">
          {MONTH.format(firstOfMonth)}
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="max-md:size-11"
            aria-label="Previous month"
            onClick={() => shift(-1)}
          >
            <Icon name="ChevronLeft" aria-hidden />
          </Button>
          <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={goToday}>
            Today
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="max-md:size-11"
            aria-label="Next month"
            onClick={() => shift(1)}
          >
            <Icon name="ChevronRight" aria-hidden />
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="grid grid-cols-7 border-b border-border bg-surface-recessed">
          {days.slice(0, 7).map((day) => (
            <div key={day} className="py-1.5 @3xl:px-2 text-xs text-muted-foreground @max-3xl:text-center">
              {WEEKDAY.format(day)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-border">
          {byDay.map((dayItems, index) => {
            const date = new Date(days[index]!);
            const outside = date.getMonth() !== month.month;
            return (
              <div
                key={days[index]}
                data-day={index}
                className={cn(
                  "relative min-w-0 bg-background @3xl:min-h-28 @3xl:p-1.5",
                  index === selected && "@max-3xl:bg-accent",
                )}
              >
                <span
                  className={cn(
                    "hidden size-6 items-center justify-center rounded-full text-xs tabular-nums @3xl:flex",
                    outside && "text-muted-foreground/60",
                    index === today && "bg-primary font-medium text-primary-foreground",
                  )}
                >
                  {date.getDate()}
                </span>
                <div className="mt-1 hidden space-y-1 @3xl:block">
                  {dayItems.map(({ item, entry }) => (
                    <Item
                      key={`${item.automationId}:${item.status}`}
                      item={item}
                      entry={entry}
                      actions={actions}
                      wide={false}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={dayLabel(index)}
                  aria-pressed={index === selected}
                  className="flex h-12 w-full !min-w-0 cursor-pointer flex-col items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @3xl:hidden"
                  onClick={() => setPicked(days[index]!)}
                >
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
                      outside && "text-muted-foreground/60",
                      index === today && "bg-primary font-medium text-primary-foreground",
                    )}
                  >
                    {date.getDate()}
                  </span>
                  <span className="flex h-1.5 gap-0.5">
                    {dayItems.slice(0, 4).map(({ item }) => (
                      <span
                        key={`${item.automationId}:${item.status}`}
                        className={cn("size-1.5 rounded-full", DOT[item.status])}
                      />
                    ))}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      {selected < 0 ? null : (
        <section className="mt-4 @3xl:hidden" aria-label={dayLabel(selected)} data-day-list="">
          <h3 className="px-2 text-sm font-medium first-letter:uppercase">
            {FULL_DAY.format(days[selected])}
          </h3>
          <div className="mt-1">
            {byDay[selected]!.length === 0 ? (
              <p className="px-2 py-2 text-sm text-muted-foreground">Nothing planned</p>
            ) : (
              byDay[selected]!.map(({ item, entry }) => (
                <Item
                  key={`${item.automationId}:${item.status}`}
                  item={item}
                  entry={entry}
                  actions={actions}
                  wide
                />
              ))
            )}
          </div>
        </section>
      )}
      {partial ? <p className="mt-3 text-xs text-muted-foreground">Some older runs are not shown.</p> : null}
    </div>
  );
}

import { useState } from "react";
import type { DayItem, Entry } from "../contract";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { agendaDays, dayIndex } from "../lib/calendar-days";
import { STATUS, StatusIcon, StatusLabel, targetOf, type Actions } from "./shared";

export type Month = { year: number; month: number };
type Event = { item: DayItem; entry: Entry };
const MONTH = new Intl.DateTimeFormat("ru-RU", { month: "long" });
const WEEKDAY = new Intl.DateTimeFormat("ru-RU", { weekday: "short" });
const TIME = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const FULL_DAY = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" });

function EventButton({
  event: { item, entry },
  actions,
  agenda = false,
}: {
  event: Event;
  actions: Actions;
  agenda?: boolean;
}) {
  const { name } = entry.automation;
  const time = TIME.format(item.at);
  const count = item.count > 1 ? `×${item.count}${item.more ? "+" : ""}` : "";
  const style = STATUS[item.status];
  const title = [name, entry.project.name, time, count, style.label].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      onClick={() => actions.open(targetOf(entry.automation))}
      className={cn(
        "relative w-full min-w-0 cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring",
        agenda
          ? "flex items-start gap-3 px-2 py-3 hover:bg-accent/60"
          : cn("block px-1.5 py-1 text-xs hover:ring-1 hover:ring-ring", style.fill),
      )}
    >
      {agenda ? (
        <>
          <span className="shrink-0 text-sm font-medium tabular-nums">{time}</span>
          <span className={cn("mt-1 h-8 w-0.5 shrink-0 rounded-full", style.dot)} />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span className="block text-sm font-medium">{name}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{entry.project.name}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              <StatusLabel status={item.status} />
              {count}
            </span>
          </span>
        </>
      ) : (
        <>
          <span className={cn("flex flex-wrap items-center gap-1 font-medium tabular-nums", style.ink)}>
            <StatusIcon status={item.status} className="size-3.5 shrink-0" />
            {time} {count}
          </span>
          <span className="mt-0.5 line-clamp-2 [overflow-wrap:anywhere]">{name}</span>
        </>
      )}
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
  const first = new Date(month.year, month.month, 1);
  const inMonth = (index: number) => new Date(days[index]!).getMonth() === month.month;
  const byId = new Map(entries.map((entry) => [entry.automation.id, entry]));
  const byDay = days.slice(0, -1).map((): Event[] => []);
  for (const item of items) {
    const entry = byId.get(item.automationId);
    if (entry) byDay[item.day]?.push({ item, entry });
  }
  const agenda = agendaDays(
    days,
    month.month,
    byDay.map((events) => events.length > 0),
    picked,
    now,
  );
  const selected = agenda[0]!;
  const change = (date: Date) => {
    setPicked(null);
    onMonthChange({ year: date.getFullYear(), month: date.getMonth() });
  };
  const fullName = (i: number) => FULL_DAY.format(days[i]);
  const keyOf = ({ item }: Event) => `${item.automationId}:${item.status}`;
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium tracking-tight first-letter:uppercase" aria-live="polite">
          {MONTH.format(first)} <span className="font-normal text-muted-foreground">{month.year}</span>
        </h2>
        <div className="flex items-center gap-1 max-md:ml-auto">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Предыдущий месяц"
            onClick={() => change(new Date(month.year, month.month - 1, 1))}
          >
            <Icon name="ChevronLeft" aria-hidden />
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => change(new Date(now))}>
            Сегодня
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Следующий месяц"
            onClick={() => change(new Date(month.year, month.month + 1, 1))}
          >
            <Icon name="ChevronRight" aria-hidden />
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-4 @[62rem]:grid-cols-[minmax(0,1fr)_minmax(15rem,25%)]">
        <div className="min-w-0">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="grid grid-cols-7 border-b border-border bg-surface-recessed">
              {days.slice(0, 7).map((day) => (
                <div
                  key={day}
                  className="py-2 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground @[62rem]:px-3 @[62rem]:text-left"
                >
                  {WEEKDAY.format(day)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-px bg-border">
              {byDay.map((events, i) => {
                const isToday = i === today,
                  chosen = i === selected,
                  outside = !inMonth(i);
                const label = [
                  fullName(i),
                  ...events.map(
                    ({ item, entry }) =>
                      `${TIME.format(item.at)} ${entry.automation.name} ${STATUS[item.status].label}`,
                  ),
                ].join(", ");
                return (
                  <div
                    key={days[i]}
                    data-day={i}
                    className={cn(
                      "relative min-w-0 bg-card @[62rem]:min-h-[clamp(5.5rem,12vh,9rem)] @[62rem]:p-1.5",
                      (outside || i % 7 >= 5) && "bg-surface-recessed",
                      chosen && "bg-card",
                    )}
                  >
                    <button
                      type="button"
                      aria-label={label}
                      aria-current={isToday ? "date" : undefined}
                      aria-pressed={chosen}
                      className={cn(
                        "flex h-11 w-full !min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 after:absolute after:inset-0 hover:after:bg-foreground/5 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring @[62rem]:h-6 @[62rem]:flex-row @[62rem]:justify-start",
                        chosen && "after:bg-primary/5 after:ring-2 after:ring-inset after:ring-primary/65",
                      )}
                      onClick={() => setPicked(days[i]!)}
                    >
                      <span
                        className={cn(
                          "relative grid size-6 place-items-center rounded-full text-sm font-medium tabular-nums @[62rem]:text-xs",
                          outside && "text-muted-foreground",
                          isToday && "bg-primary font-medium text-primary-foreground",
                        )}
                      >
                        {new Date(days[i]!).getDate()}
                      </span>
                      <span className="flex h-1.5 gap-0.5 @[62rem]:hidden">
                        {events.slice(0, 4).map((event) => (
                          <span
                            key={keyOf(event)}
                            className={cn("size-1.5 rounded-full", STATUS[event.item.status].dot)}
                          />
                        ))}
                      </span>
                    </button>
                    <div className="mt-1 hidden space-y-1 @[62rem]:block">
                      {events.slice(0, 2).map((event) => (
                        <EventButton key={keyOf(event)} event={event} actions={actions} />
                      ))}
                      {events.length > 2 && (
                        <button
                          type="button"
                          className="relative w-full cursor-pointer rounded px-1.5 py-1 text-left text-xs font-medium text-muted-foreground hover:bg-accent"
                          onClick={() => setPicked(days[i]!)}
                        >
                          Ещё {events.length - 2}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-1" aria-label="Статусы запусков">
            {(["planned", "running", "succeeded", "failed", "skipped"] as const).map((s) => (
              <StatusLabel key={s} status={s} />
            ))}
          </div>
          {partial && <p className="mt-2 text-xs text-muted-foreground">Часть прошлых запусков не отображается.</p>}
        </div>
        <aside
          key={days[selected]}
          className="min-w-0 overflow-hidden rounded-xl border border-border bg-card @[62rem]:max-h-[max(24rem,calc(100dvh-12rem))] @[62rem]:overflow-y-auto"
          aria-label="Расписание"
        >
          <header className="sticky top-0 z-10 flex items-center gap-2 bg-card border-b border-border px-4 py-3 text-sm font-medium">
            <Icon name="LayoutList" className="size-4 text-muted-foreground" aria-hidden /> Расписание
          </header>
          {agenda.map((i) => (
            <section
              key={days[i]}
              className="mx-2 border-b border-border py-3 last:border-0"
              data-day-list={i === selected ? "" : undefined}
              aria-label={fullName(i)}
            >
              <h3
                className={cn(
                  "mx-2 text-xs font-medium first-letter:uppercase",
                  i === selected ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {fullName(i)}
              </h3>
              {byDay[i]!.length === 0 ? (
                <p className="px-2 pt-2 text-sm text-muted-foreground">На этот день запусков нет</p>
              ) : (
                byDay[i]!.map((event) => (
                  <EventButton key={keyOf(event)} event={event} actions={actions} agenda />
                ))
              )}
            </section>
          ))}
        </aside>
      </div>
    </div>
  );
}

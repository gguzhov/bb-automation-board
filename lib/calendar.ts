import { CronExpressionParser } from "cron-parser";
import type { Automation, DayItem, Run } from "../contract";
import { dayIndex } from "./calendar-days.ts";

/** Past this many runs a day the calendar shows "48+" instead of counting on. */
export const DAY_COUNT_LIMIT = 48;

/** Future runs of an enabled automation, one item per day. */
export function plannedItems(automation: Automation, days: readonly number[], now: number): DayItem[] {
  const end = days[days.length - 1];
  if (!automation.enabled || end === undefined || days.length < 2) return [];
  const item = (day: number, at: number): DayItem => ({
    automationId: automation.id,
    day,
    status: "planned",
    at,
    count: 1,
    more: false,
  });
  const { trigger } = automation;
  if (trigger.triggerType === "once") {
    if (trigger.runAt < now) return [];
    const day = dayIndex(days, trigger.runAt);
    return day < 0 ? [] : [item(day, trigger.runAt)];
  }
  const items: DayItem[] = [];
  let from = Math.max(now, days[0]! - 1);
  while (from < end) {
    let cron;
    try {
      cron = CronExpressionParser.parse(trigger.cron, { currentDate: new Date(from), tz: trigger.timezone });
    } catch {
      return items;
    }
    for (;;) {
      let at: number;
      try {
        at = cron.next().getTime();
      } catch {
        return items; // a date that never comes, such as 30 February
      }
      const day = dayIndex(days, at);
      if (day < 0) return items;
      const last = items[items.length - 1];
      if (last?.day !== day) items.push(item(day, at));
      else if (last.count < DAY_COUNT_LIMIT) last.count++;
      else {
        last.more = true;
        from = days[day + 1]! - 1;
        break;
      }
    }
  }
  return items;
}

/** Past runs, one item per day and result. */
export function runItems(automationId: string, runs: readonly Run[], days: readonly number[]): DayItem[] {
  const items = new Map<string, DayItem>();
  for (const run of runs) {
    const day = dayIndex(days, run.startedAt);
    if (day < 0) continue;
    const key = `${day}:${run.status}`;
    const item = items.get(key);
    if (item) {
      item.count++;
      item.at = Math.min(item.at, run.startedAt);
    } else {
      items.set(key, { automationId, day, status: run.status, at: run.startedAt, count: 1, more: false });
    }
  }
  return [...items.values()];
}

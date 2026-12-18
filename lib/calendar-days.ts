/** Index of the day holding `at`, or -1. `days` are ascending boundaries. */
export function dayIndex(days: readonly number[], at: number): number {
  if (days.length < 2 || at < days[0]! || at >= days[days.length - 1]!) return -1;
  let index = 0;
  while (at >= days[index + 1]!) index++;
  return index;
}

/** Boundaries of the whole weeks that cover a month: 28 to 42 days and the end of the last one. */
export function monthDays(year: number, month: number, firstWeekday: number): number[] {
  const lead = (new Date(year, month, 1).getDay() - (firstWeekday % 7) + 7) % 7;
  const weeks = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7);
  // Calendar days, not 24 hours: a clock change must not shift the grid.
  return Array.from({ length: weeks * 7 + 1 }, (_, index) =>
    new Date(year, month, 1 - lead + index).getTime(),
  );
}

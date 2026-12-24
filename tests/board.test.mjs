import test from "node:test";
import assert from "node:assert/strict";
import { agendaDays, dayIndex, monthDays } from "../lib/calendar-days.ts";
import { plannedItems, runItems } from "../lib/calendar.ts";
import { boardColumns } from "../lib/columns.ts";
import {
  formatAutomationTrigger,
  getOneShotLifecycle,
  oneShotLifecycleAllowsToggle,
  matchesAutomationStatusFilters,
} from "../lib/format-schedule.ts";
import { rpcContract } from "../contract.ts";
import plugin from "../server.ts";

const now = Date.UTC(2026, 11, 12);
const day = 86400000;
const days = [now, now + day, now + 2 * day];
const project = { id: "p", name: "Example" };
const once = { triggerType: "once", runAt: now + day };
const daily = { triggerType: "schedule", cron: "0 1 * * *", timezone: "Asia/Tokyo" };
function entry(id, overrides = {}) {
  return {
    project,
    automation: {
      id,
      projectId: project.id,
      name: id,
      trigger: once,
      enabled: true,
      execution: { mode: "agent" },
      nextRunAt: once.runAt,
      lastRunAt: null,
      runCount: 0,
      lastRunStatus: null,
      lastRunThreadId: null,
      lastError: null,
      ...overrides,
    },
  };
}
function ran(status, overrides = {}) {
  return entry(status, {
    enabled: false,
    lastRunStatus: status,
    runCount: 1,
    lastRunAt: now,
    nextRunAt: null,
    ...overrides,
  });
}

test("month contains whole weeks including leap day and the exclusive end", () => {
  for (const [y, m, len] of [
    [2021, 1, 28],
    [2024, 1, 35],
    [2026, 2, 42],
  ]) {
    const grid = monthDays(y, m, 1);
    assert.equal(grid.length, len + 1);
    assert.ok(grid.every((t) => new Date(t).getHours() === 0));
    assert.equal(new Date(grid[0]).getDay(), 1);
    assert.ok(dayIndex(grid, new Date(y, m + 1, 0).getTime()) >= 0);
    assert.equal(dayIndex(grid, grid.at(-1)), -1);
    assert.equal(dayIndex(grid, grid[0] - 1), -1);
  }
});
test("one-shot dates use half-open days and exclude past, paused and finished jobs", () => {
  assert.deepEqual(
    plannedItems(entry("a").automation, days, now).map((i) => i.day),
    [1],
  );
  assert.deepEqual(plannedItems(entry("a").automation, days, once.runAt + 1), []);
  assert.deepEqual(plannedItems(entry("a", { enabled: false }).automation, days, now), []);
  assert.deepEqual(plannedItems(ran("succeeded").automation, days, now), []);
});
test("cron uses its own zone and groups by the viewer's day boundaries", () => {
  const events = plannedItems(entry("a", { trigger: daily }).automation, days, now - 1);
  assert.deepEqual(
    events.map((i) => i.at),
    [now + 16 * 3600000, now + day + 16 * 3600000],
  );
  const fast = plannedItems(
    entry("b", { trigger: { ...daily, cron: "* * * * *" } }).automation,
    days,
    now - 1,
  );
  assert.deepEqual(
    fast.map((i) => [i.at, i.count, i.more]),
    [
      [now, 48, true],
      [now + day, 48, true],
    ],
  );
  assert.deepEqual(
    plannedItems(entry("c", { trigger: { ...daily, cron: "bad" } }).automation, days, now),
    [],
  );
});
test("group only matching results on the actual run day, keeping the earliest time", () => {
  const events = runItems(
    "a",
    ["failed", "succeeded", "failed", "skipped", "running"].map((status, i) => ({
      status,
      startedAt: [now + 7, now + 3, now + 1, now + day, now - day][i],
      scheduledFor: now,
    })),
    days,
  );
  assert.deepEqual(
    events.map((i) => [i.status, i.day, i.count, i.at]),
    [
      ["failed", 0, 2, now + 1],
      ["succeeded", 0, 1, now + 3],
      ["skipped", 1, 1, now + day],
    ],
  );
});
test("a recurring job has a next card and an independent last result", () => {
  const b = boardColumns(
    [
      ran("succeeded", { enabled: true, trigger: daily, nextRunAt: now + 50 }),
      entry("later"),
      ran("failed"),
      ran("running"),
      ran("skipped"),
      entry("paused", { enabled: false }),
      entry("missed", { enabled: false, trigger: { ...once, runAt: now - 1 } }),
      entry("broken", { problem: "invalid-stored-data" }),
    ],
    now,
  );
  assert.deepEqual(
    b.todo.map((c) => c.automation.id),
    ["succeeded", "later", "paused"],
  );
  assert.deepEqual(
    b.done.map((c) => c.state),
    ["done"],
  );
  assert.deepEqual(
    b.running.map((c) => c.state),
    ["running"],
  );
  assert.deepEqual(
    b.attention.map((c) => c.state),
    ["failed", "skipped", "missed", "problem"],
  );
});
test("completed one-time jobs stay locked and running ones match Active", () => {
  assert.equal(oneShotLifecycleAllowsToggle(getOneShotLifecycle(ran("succeeded").automation)), false);
  assert.equal(matchesAutomationStatusFilters(ran("running").automation, ["active"]), true);
  assert.equal(
    matchesAutomationStatusFilters(entry("paused", { enabled: false, now }).automation, ["paused"]),
    true,
  );
});
test("reject invalid ranges and unsupported commands before forwarding", () => {
  for (const invalid of [[1], [4, 2], [0, day * 2], Array(44).fill(0)]) {
    assert.equal(rpcContract.snapshot.input.safeParse({ days: invalid }).success, false);
  }
  assert.equal(
    rpcContract.act.input.safeParse({ action: "create", projectId: "p", automationId: "a" }).success,
    false,
  );
});
function mock(reply) {
  let handlers;
  plugin({
    storage: { kv: { get: async () => undefined } }, background: { schedule() {} },
    rpc: {
      register: (_, methods) => {
        handlers = methods;
      },
    },
    sdk: {
      plugins: {
        callRpc: async (args) => {
          assert.equal(args.pluginId, "automations");
          return args.outputSchema.parse(reply(args.method, args.input));
        },
      },
    },
  });
  return handlers;
}
test("history pagination is bounded, flagged, and omits prompts, scripts and run output", async () => {
  let pages = 0;
  const h = mock((name, input) => {
    if (name === "automations_overview")
      return {
        automations: [ran("succeeded", { execution: { mode: "agent", prompt: "hidden", script: "hidden" } })],
      };
    assert.equal(name, "automations_runs");
    assert.equal(input.limit, 200);
    assert.equal(input.cursor, pages ? String(pages) : undefined);
    return {
      runs: [{ status: "succeeded", startedAt: now, scheduledFor: now, output: "hidden" }],
      nextCursor: String(++pages),
    };
  });
  const result = await h.snapshot({ days });
  assert.equal(pages, 4);
  assert.equal(result.partial, true);
  assert.equal(result.items[0].count, 4);
  assert.equal(JSON.stringify(result).includes("hidden"), false);
  await h.snapshot({ days: [] });
  assert.equal(pages, 4);
});
test("all actions address the original automation and project", async () => {
  const target = { projectId: "p", automationId: "a" };
  const calls = [];
  const h = mock((method, input) => {
    calls.push(method);
    assert.deepEqual(input, target);
    return { ok: true };
  });
  for (const action of ["resume", "pause", "run", "delete"]) await h.act({ ...target, action });
  assert.deepEqual(calls, [
    "automations_resume",
    "automations_pause",
    "automations_run",
    "automations_delete",
  ]);
});

test("agenda excludes adjacent months, keeps empty selections and never repeats the selected date", () => {
  const grid = monthDays(2026, 11, 1);
  const at = (day) => new Date(2026, 11, day, 12).getTime();
  const index = (day) => dayIndex(grid, at(day));
  const busy = grid.slice(0, -1).map((_, i) => [0, 2, 12, 24, 32].map(index).includes(i));
  assert.deepEqual(agendaDays(grid, 11, busy, null, at(10)), [10, 12, 24].map(index));
  assert.deepEqual(agendaDays(grid, 11, busy, at(12), at(10)), [12, 24].map(index));
  assert.deepEqual(agendaDays(grid, 11, busy, null, at(32)), [2, 12, 24].map(index));
  assert.deepEqual(
    agendaDays(
      grid,
      11,
      busy.map(() => false),
      null,
      at(32),
    ),
    [index(1)],
  );
});

test("schedule labels identify a remote time zone while run dates stay local", () => {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const remote = local === "Asia/Tokyo" ? "Europe/London" : "Asia/Tokyo";
  assert.ok(formatAutomationTrigger({ ...daily, timezone: remote }).endsWith(remote));
  assert.ok(!formatAutomationTrigger({ ...daily, timezone: local }).includes(" · "));
});

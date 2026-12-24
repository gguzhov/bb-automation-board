import { test } from "node:test";
import assert from "node:assert/strict";
import { recovery } from "../lib/recovery.ts";
import { rejection } from "../lib/diagnosis.ts";

function fixture() {
  const startedAt = Date.now() - 3700000;
  const job = {
    id: "a",
    projectId: "p",
    lastRunStatus: "failed",
    lastRunThreadId: "t",
    lastRunAt: startedAt,
    updatedAt: startedAt + 15,
    enabled: false,
    trigger: { triggerType: "once", runAt: startedAt },
    execution: { mode: "agent", targetThreadId: "t" },
  };
  const run = {
    id: "r",
    automationId: "a",
    runMode: "agent",
    trigger: "schedule",
    status: "failed",
    threadId: "t",
    startedAt,
    scheduledFor: startedAt,
    finishedAt: job.updatedAt,
  };
  const events = [
    {
      threadId: "t",
      seq: 2,
      createdAt: startedAt + 11,
      type: "client/turn/rejected",
      data: { requestId: "q", reason: "path_not_found" },
    },
    {
      threadId: "t",
      seq: 1,
      createdAt: startedAt + 10,
      type: "client/turn/requested",
      data: {
        originPluginId: "automations",
        input: [{ type: "text", text: "[bb automation due:a]\n\nprivate" }],
        requestId: "q",
      },
    },
  ];
  const values = new Map([["since", startedAt - 1]]);
  const calls = [];
  const bb = {
    log: {
      warn() {
        assert.fail("Unexpected failure");
      },
    },
    storage: {
      kv: {
        get: (k) => values.get(k),
        set: (k, v) => values.set(k, v),
        delete: (k) => values.delete(k),
      },
    },
    sdk: {
      threads: {
        get: () => ({ projectId: "p", environmentId: "e", status: "idle" }),
        events: { list: () => events },
      },
      environments: { get: () => ({ projectId: "p", hostId: "h", path: "/test" }) },
      files: { list: () => [] },
    },
  };
  const call = async (method, input) => {
    if (method === "automations_overview") return { automations: [{ automation: { ...job } }] };
    if (method === "automations_runs") return { runs: [run] };
    calls.push({ method, input });
    return { run: { ...run, id: "r2", startedAt: Date.now() } };
  };
  return {
    bb,
    job,
    run,
    events,
    values,
    calls,
    make: () => recovery(bb, call),
    target: { projectId: "p", automationId: "a", lastRunAt: startedAt, updatedAt: job.updatedAt },
  };
}

test("only an automation's own rejected request proves that execution never started", () => {
  const { job, run, events } = fixture();
  assert.equal(rejection(job, run, events), "path_not_found");
  for (const field of [{ requestId: "other" }, { originPluginId: "other" }, { input: [] }]) {
    const copy = structuredClone(events);
    Object.assign(copy[1].data, field);
    assert.equal(rejection(job, run, copy), undefined);
  }
  assert.equal(rejection(job, run, [events[0]]), undefined);
  assert.equal(rejection(job, run, [...events, events[1]]), undefined);
});
test("hourly wait persists across reload, one catch-up, stable idempotency key", async () => {
  const f = fixture();
  const first = f.make();
  f.bb.sdk.files.list = () => {
    throw Error("offline");
  };
  await first.sweep();
  const due = f.values.get("retry:a").due;
  assert.ok(due > Date.now() + 3590000);
  f.bb.sdk.files.list = () => [];
  await f.make().sweep();
  assert.equal(f.calls.length, 0);
  f.values.get("retry:a").due = Date.now() - 1;
  const reloaded = f.make();
  await Promise.all([reloaded.sweep(), reloaded.sweep()]);
  assert.deepEqual(f.calls, [
    {
      method: "automations_run",
      input: { projectId: "p", automationId: "a", idempotencyKey: "board:a:" + f.job.lastRunAt },
    },
  ]);
  assert.equal(f.values.get("retry:a").id, "r2");
});
test("no replay on installation, change, pause, unrelated manual run or ambiguous failure", async () => {
  for (const edit of [
    (f) => f.values.clear(),
    (f) => f.job.updatedAt++,
    (f) => (f.job.enabled = true),
    (f) => (f.job.trigger.triggerType = "schedule"),
    (f) => (f.run.trigger = "manual"),
    (f) => (f.job.lastRunStatus = "succeeded"),
    (f) => (f.events[0].data.reason = "unknown"),
    (f) => (f.run.runMode = "script"),
    (f) => f.values.set("retry-off:a", true),
    (f) => (f.bb.sdk.threads.get = () => ({ projectId: "p", environmentId: "e", status: "active" })),
  ]) {
    const f = fixture();
    edit(f);
    await f.make().sweep();
    assert.equal(f.calls.length, 0, String(edit));
  }
});
test("stale dialog and past date cannot mutate a job, reschedule updates then resumes", async () => {
  const f = fixture(),
    h = f.make();
  assert.equal((await h.recover({ ...f.target, action: "retry", updatedAt: 0 })).ok, false);
  assert.equal((await h.recover({ ...f.target, action: "move", runAt: 1 })).ok, false);
  await h.recover({ ...f.target, action: "move", runAt: Date.now() + 60000 });
  assert.deepEqual(
    f.calls.map((c) => c.method),
    ["automations_update", "automations_resume"],
  );
});

test("the issue list and combined schedule filters include a failed one-shot", async () => {
  const { needsAttention } = await import("../lib/attention.ts");
  const { matchesAutomationStatusFilters } = await import("../lib/format-schedule.ts");
  const { job } = fixture();
  assert.ok(needsAttention(job, Date.now()));
  assert.ok(matchesAutomationStatusFilters({ ...job, runCount: 1 }, ["active", "paused"]));
  assert.ok(!needsAttention({ ...job, runCount: 1, lastRunStatus: "succeeded" }, Date.now()));
});
test("notifications are opt-in, contain no prompt and deduplicate consecutive observations", async () => {
  const f = fixture(),
    sends = [];
  f.bb.sdk.plugins = { callRpc: async (a) => sends.push(a.input) };
  await f.make().sweep();
  assert.equal(sends.length, 0);
  f.values.set("notice:a", "failed");
  f.job.name = "Example";
  await f.make().sweep();
  await f.make().sweep();
  assert.deepEqual(sends, [{ title: "Ошибка запуска", body: "Example", threadId: "t" }]);
});
test("repair can be armed for an older failure and turned off again", async () => {
  const f = fixture();
  f.values.clear();
  const h = f.make();
  await h.recover({ ...f.target, action: "policy", enabled: true, hours: 4 });
  await h.diagnose(f.job);
  assert.ok(f.job.diagnostic.nextRetryAt > Date.now());
  f.values.get("retry:a").start = Date.now() - 5 * 3600000;
  f.values.get("retry:a").due = Date.now() - 1000;
  await h.sweep();
  assert.equal(f.calls.length, 0);
  await h.recover({ ...f.target, action: "policy", enabled: false });
  await h.diagnose(f.job);
  assert.equal(f.job.diagnostic.nextRetryAt, null);
});

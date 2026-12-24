import test from "node:test";
import assert from "node:assert/strict";
import { createHandlers, resolveSchedule } from "../lib/create.ts";
import { createContract } from "../lib/create-contract.ts";

const draft = {
  projectId: "p",
  name: " Отчёт ",
  prompt: "Что изменилось?",
  timezone: "Europe/Moscow",
  schedule: { kind: "daily", time: "09:00" },
  providerId: "provider",
  model: "model",
  reasoningLevel: "low",
  permissionMode: "accept-edits",
  retry: true,
};
const thread = {
  id: "thread",
  title: "Тред",
  visibility: "visible",
  projectId: "p",
  deletedAt: null,
  archivedAt: null,
  status: "idle",
  providerId: "provider",
  environmentId: "env",
};
function setup() {
  const calls = [],
    folders = [],
    saved = [];
  const source = { projectId: "p", hostId: "host", path: "/project", isDefault: true };
  const sdk = {
    projects: {
      get: async () => ({ id: "p", kind: "standard", sources: [source] }),
      list: async () => [{ id: "p", name: "Проект", sources: [source] }],
      defaultExecutionOptions: async () => null,
    },
    threads: {
      list: async () => [thread, { ...thread, id: "hidden", visibility: "hidden" }],
      get: async () => thread,
      defaultExecutionOptions: async () => ({
        model: "fixed",
        reasoningLevel: "high",
        permissionMode: "accept-edits",
      }),
    },
    providers: {
      models: async () => ({
        providers: [
          {
            id: "provider",
            displayName: "Provider",
            available: true,
            capabilities: { permissionModes: ["full", "accept-edits", "auto"] },
          },
        ],
        models: [
          {
            model: "model",
            displayName: "Model",
            defaultReasoningEffort: "low",
            supportedReasoningEfforts: [{ reasoningEffort: "high" }],
          },
        ],
        permissionCeiling: "auto",
      }),
    },
    environments: { get: async () => ({ ...source, path: "/worktree" }) },
    files: {
      list: async (args) => {
        folders.push(args);
        return [];
      },
    },
    plugins: {
      callRpc: async ({ pluginId, method, input, outputSchema }) => {
        calls.push({ pluginId, method, input });
        return outputSchema.parse({ id: "created" });
      },
    },
  };
  const kv = {
    set: async (...args) => {
      saved.push(args);
    },
  };
  return { api: createHandlers({ sdk, storage: { kv } }), calls, folders, saved, sdk, kv };
}
const existing = { ...draft, threadId: "thread", model: "fixed", reasoningLevel: "high", retry: false };

test("new agent form checks settings without creating or running an automation", async () => {
  const { api, calls, folders } = setup();
  assert.deepEqual(await api.createProjects(), [{ id: "p", name: "Проект" }]);
  assert.deepEqual(await api.createThreads({ projectId: "p", offset: 0 }), {
    threads: [{ id: "thread", name: "Тред" }],
    next: null,
  });
  const options = await api.createOptions({ projectId: "p" });
  assert.deepEqual(options.permissions, ["accept-edits", "auto"]);
  assert.deepEqual(options.models[0].levels, ["low", "high"]);
  assert.ok((await api.checkCreate(draft)).next > Date.now());
  assert.deepEqual(folders, [{ hostId: "host", path: "/project", limit: 1 }]);
  assert.deepEqual(calls, []);
});
test("only automations_create receives a validated agent in its project", async () => {
  const { api, calls, saved } = setup();
  assert.deepEqual(await api.create(draft), { retrySaved: true });
  assert.deepEqual(calls, [
    {
      pluginId: "automations",
      method: "automations_create",
      input: {
        projectId: "p",
        name: "Отчёт",
        enabled: true,
        origin: "human",
        trigger: { triggerType: "schedule", cron: "0 9 * * *", timezone: "Europe/Moscow" },
        execution: {
          mode: "agent",
          prompt: draft.prompt,
          model: "model",
          providerId: "provider",
          reasoningLevel: "low",
          permissionMode: "accept-edits",
          environment: { type: "project-default" },
        },
      },
    },
  ]);
  assert.deepEqual(saved, []);
});
test("existing thread uses its own model, permissions and worktree, retry opt-out persists", async () => {
  const { api, calls, folders, saved } = setup();
  await api.create(existing);
  assert.equal(calls[0].input.execution.targetThreadId, "thread");
  assert.deepEqual(folders, [{ hostId: "host", path: "/worktree", limit: 1 }]);
  assert.deepEqual(saved, [["retry-off:created", true]]);
});
test("failure to save retry policy reports successful creation separately", async () => {
  const { api, calls, kv } = setup();
  kv.set = async () => {
    throw new Error("failed");
  };
  assert.deepEqual(await api.create(existing), { retrySaved: false });
  assert.equal(calls.length, 1);
});
test("server refuses forged execution, model, levels, permissions and invalid schedules", async () => {
  const { api, calls } = setup();
  for (const patch of [
    { execution: { mode: "script" } },
    { permissionMode: "full" },
    { providerId: "foreign" },
    { model: "foreign" },
    { reasoningLevel: "invalid" },
    { prompt: " " },
    { timezone: "bad" },
    { schedule: { kind: "weekly", day: 7, time: "09:00" } },
    { schedule: { kind: "cron", cron: "0 0 0 * * *" } },
    { schedule: { kind: "cron", cron: "0 0 30 2 *" } },
    { schedule: { kind: "once", date: "2020-01-01", time: "09:00" } },
  ]) {
    await assert.rejects(api.create({ ...draft, ...patch }));
  }
  await assert.rejects(api.create({ ...existing, permissionMode: "auto" }));
  await assert.rejects(api.create({ ...existing, model: "model" }));
  assert.deepEqual(calls, []);
});
test("foreign, inaccessible or retired targets cannot be used", async () => {
  const { api, calls, sdk } = setup();
  for (const patch of [
    { projectId: "other" },
    { archivedAt: 1 },
    { deletedAt: 1 },
    { visibility: "hidden" },
    { status: "stopping" },
  ]) {
    sdk.threads.get = async () => ({ ...thread, ...patch });
    await assert.rejects(api.create(existing));
  }
  sdk.threads.get = async () => thread;
  sdk.environments.get = async () => ({ projectId: "foreign", path: "/other", hostId: "h" });
  await assert.rejects(api.create(existing));
  sdk.files.list = async () => {
    throw new Error("path_not_found");
  };
  await assert.rejects(api.checkCreate(draft), /Папка проекта/);
  await assert.rejects(api.create(draft), /Папка проекта/);
  assert.deepEqual(calls, []);
});
test("five form schedules respect the timezone and DST gap", () => {
  const now = Date.UTC(2030, 0, 4, 7); // Friday
  function at(schedule, timezone = draft.timezone) {
    return resolveSchedule(createContract.checkCreate.input.parse({ ...draft, schedule, timezone }), now)
      .next;
  }
  assert.equal(at({ kind: "daily", time: "09:00" }), Date.UTC(2030, 0, 5, 6));
  assert.equal(at({ kind: "weekdays", time: "09:00" }), Date.UTC(2030, 0, 7, 6));
  assert.equal(at({ kind: "weekly", day: 0, time: "09:00" }), Date.UTC(2030, 0, 6, 6));
  assert.equal(at({ kind: "once", date: "2030-01-06", time: "09:00" }), Date.UTC(2030, 0, 6, 6));
  assert.equal(at({ kind: "cron", cron: "0 9 * * 0" }), Date.UTC(2030, 0, 6, 6));
  assert.throws(
    () => at({ kind: "once", date: "2030-03-10", time: "02:30" }, "America/New_York"),
    /местного времени/,
  );
});

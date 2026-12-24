import { notify, type Notice } from "./notices.ts";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { overviewSchema, type Automation, type rpcContract } from "../contract.ts";
import { explain, latestRun, rejection } from "./diagnosis.ts";

const hour = 3600000;
const ref = (job: Automation) => ({ projectId: job.projectId, automationId: job.id });
type Target = ReturnType<typeof ref>;
type Retry = { id: string; due: number; start: number };
type Call = <T>(
  method: string,
  input: Record<string, string | number | { triggerType: string; runAt: number }> | null,
  schema: z.ZodType<T>,
) => Promise<T>;

export function recovery(bb: BbPluginApi, call: Call) {
  const busy = new Set<string>();
  const loaded = Date.now();
  const overview = async () => (await call("automations_overview", null, overviewSchema)).automations;
  const kv = bb.storage.kv;
  async function exclusive<T>(id: string, work: () => Promise<T>) {
    if (busy.has(id)) throw new Error("Действие уже выполняется");
    busy.add(id);
    try {
      return await work();
    } finally {
      busy.delete(id);
    }
  }
  async function fresh(target: Target) {
    const job = (await overview()).find(
      ({ automation: a }) => a.id === target.automationId && a.projectId === target.projectId,
    )?.automation;
    if (!job || "problem" in job) throw new Error("Проверьте настройки задания");
    return job;
  }
  async function diagnose(job: Automation) {
    job.notice = (await kv.get<Notice>("notice:" + job.id)) ?? "off";
    job.hours = (await kv.get<0 | 4 | 24>("hours:" + job.id)) ?? 0;
    job.retryOff = !!(await kv.get("retry-off:" + job.id));
    if (job.lastRunStatus !== "failed") return;
    const {
      runs: [run],
    } = await call("automations_runs", { ...ref(job), limit: 1 }, z.object({ runs: z.array(latestRun) }));
    if (!run || run.startedAt !== job.lastRunAt || run.status !== "failed") return;
    let reason: string | undefined;
    if (run.threadId && job.execution.targetThreadId === run.threadId) {
      const events = await bb.sdk.threads.events.list({
        threadId: run.threadId,
        order: "desc",
        types: ["client/turn/requested", "client/turn/rejected"],
        limit: 50,
      });
      reason = rejection(job, run, events);
    }
    const eligible =
      (reason === "path_not_found" || reason === "host_offline") &&
      job.updatedAt === run.finishedAt &&
      (job.trigger.triggerType === "once" ? !job.enabled : job.enabled);
    const saved = await kv.get<Retry>("retry:" + job.id);
    const since = (await kv.get<number>("since")) ?? loaded;
    // Do not replay old failures on install or start a retry chain for an unrelated manual run.
    const due =
      saved?.id === run.id
        ? saved.due
        : run.trigger === "schedule" && run.startedAt >= since
          ? run.finishedAt! + hour
          : null;
    const expires = job.hours
      ? (saved?.id === run.id ? saved.start : run.finishedAt!) + job.hours * hour
      : Infinity;
    job.diagnostic = {
      message: explain(job.lastError, reason),
      code: reason && /^[a-z_]{1,60}$/.test(reason) ? reason : "unknown",
      eligible,
      scheduledFor: run.scheduledFor,
      nextRetryAt:
        eligible &&
        !job.retryOff &&
        due &&
        due <= expires &&
        Date.now() <= expires + 60000 &&
        (!job.nextRunAt || job.nextRunAt > due)
          ? due
          : null,
    };
    return run;
  }

  async function ready(job: Automation) {
    const threadId = job.execution.targetThreadId;
    if (!threadId) return false;
    const t = await bb.sdk.threads.get({ threadId });
    if (
      t.projectId !== job.projectId ||
      t.archivedAt ||
      t.deletedAt ||
      t.queuedMessageCount ||
      !["idle", "error"].includes(t.status) ||
      !t.environmentId
    )
      return false;
    const env = await bb.sdk.environments.get({ environmentId: t.environmentId });
    if (env.projectId !== job.projectId || !env.path || !env.hostId) return false;
    await bb.sdk.files.list({ hostId: env.hostId, path: env.path, limit: 1 });
    return true;
  }
  async function repeat(job: Automation, start = Date.now()) {
    const result = await call(
      "automations_run",
      { ...ref(job), idempotencyKey: `board:${job.id}:${job.lastRunAt}` },
      z.object({ run: latestRun }),
    );
    await kv.set("retry:" + job.id, { id: result.run.id, start, due: result.run.startedAt + hour });
  }
  async function sweep() {
    if ((await kv.get("since")) === undefined) await kv.set("since", loaded);
    for (const { automation: job } of await overview()) {
      if ("problem" in job) continue;
      const notice = await kv.get<Notice>("notice:" + job.id);
      if (notice)
        await notify(bb, job, notice).catch(() => bb.log.warn("Не удалось отправить уведомление BB."));
      if (
        job.lastRunStatus !== "failed" ||
        !job.execution.targetThreadId ||
        busy.has(job.id) ||
        !job.lastRunAt ||
        job.lastRunAt + hour > Date.now()
      )
        continue;
      try {
        await exclusive(job.id, async () => {
          const saved = await kv.get<Retry>("retry:" + job.id);
          if (saved && saved.due > Date.now()) return;
          const run = await diagnose(job);
          const due = job.diagnostic?.nextRetryAt;
          if (!run || !due || due > Date.now()) return;
          const start = saved?.id === run.id ? saved.start : run.finishedAt!;
          if (!(await ready(job).catch(() => false))) {
            await kv.set("retry:" + job.id, { id: run.id, start, due: Date.now() + hour });
            return;
          }
          const current = await fresh(ref(job));
          if (
            current.updatedAt !== job.updatedAt ||
            current.lastRunAt !== job.lastRunAt ||
            current.lastRunStatus !== "failed" ||
            (current.nextRunAt && current.nextRunAt <= Date.now()) ||
            (await kv.get("retry-off:" + job.id))
          )
            return;
          await repeat(current, start);
        });
      } catch {
        bb.log.warn("Не удалось проверить повтор. Повторная проверка в следующем цикле.");
      }
    }
  }

  async function recover(input: z.infer<typeof rpcContract.recover.input>) {
    return exclusive(input.automationId, async () => {
      const job = await fresh(input);
      const fail = (message: string) => ({ ok: false, message });
      if (
        job.updatedAt !== input.updatedAt ||
        job.lastRunAt !== input.lastRunAt ||
        job.lastRunStatus === "running"
      )
        return fail("Состояние изменилось. Откройте задание заново.");
      const target = ref(job);
      if (input.action === "move") {
        if (
          job.trigger.triggerType !== "once" ||
          input.runAt <= Date.now() ||
          !Number.isFinite(new Date(input.runAt).getTime())
        )
          return fail("Выберите будущее время разового запуска.");
        await call(
          "automations_update",
          { ...target, trigger: { triggerType: "once", runAt: input.runAt } },
          z.unknown(),
        );
        if (!job.enabled) {
          try {
            await call("automations_resume", target, z.unknown());
          } catch {
            return fail("Время сохранено, но задание на паузе. Включите его в BB.");
          }
        }
        return { ok: true, message: "Запуск перенесён" };
      }
      if (input.action === "notice") {
        await kv.set("seen:" + job.id, { at: job.lastRunAt ?? 0, status: job.lastRunStatus });
        await kv.set("notice:" + job.id, input.notice);
        return { ok: true, message: "Уведомления обновлены" };
      }
      if (input.action === "policy") {
        if (!job.execution.targetThreadId) return fail("Нужен существующий тред.");
        if (input.hours !== undefined) await kv.set("hours:" + job.id, input.hours);
        if (input.enabled) {
          const run = await diagnose(job);
          if (run && job.diagnostic?.eligible)
            await kv.set("retry:" + job.id, { id: run.id, start: Date.now(), due: Date.now() + hour });
          await kv.delete("retry-off:" + job.id);
        } else await kv.set("retry-off:" + job.id, true);
        return { ok: true, message: input.enabled ? "Ежечасная проверка включена" : "Автоповтор выключен" };
      }
      if (job.execution.targetThreadId && !(await ready(job).catch(() => false)))
        return fail("Проверьте подключение диска и компьютера. Тред должен быть свободен.");
      if (input.action === "check")
        return job.execution.targetThreadId
          ? { ok: true, message: "Папка доступна, тред свободен" }
          : fail("Проверьте окружение в настройках BB.");
      if (job.lastRunStatus !== "failed" && job.lastRunStatus !== "skipped")
        return fail("Проверьте последний запуск.");
      const current = await fresh(target);
      if (
        current.updatedAt !== job.updatedAt ||
        current.lastRunAt !== job.lastRunAt ||
        current.lastRunStatus !== job.lastRunStatus
      )
        return fail("Запуск уже изменился.");
      await repeat(current);
      return { ok: true, message: "Запрос на повтор отправлен" };
    });
  }
  return { sweep, diagnose, recover, exclusive };
}

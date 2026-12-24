import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { Automation } from "../contract.ts";
import { z } from "zod";

export const noticeSchema = z.enum(["off", "failed", "changed", "all"]);
export type Notice = z.infer<typeof noticeSchema>;
export const hoursSchema = z.union([z.literal(0), z.literal(4), z.literal(24)]);

export async function notify(bb: BbPluginApi, job: Automation, mode: Notice) {
  const { lastRunAt: at, lastRunStatus: status } = job;
  if (mode === "off" || !at || !status || status === "running") return;
  const key = "seen:" + job.id;
  const last = await bb.storage.kv.get<{ at: number; status: string | null }>(key);
  if (last && at <= last.at) return;
  await bb.storage.kv.set(key, { at, status });
  if ((mode === "changed" && last?.status === status) || (mode === "failed" && status !== "failed")) return;
  const label = { succeeded: "Задание выполнено", failed: "Ошибка запуска", skipped: "Запуск пропущен" }[
    status
  ];
  await bb.sdk.plugins.callRpc({
    pluginId: "push-notifications",
    method: "notifications.send",
    input: {
      title: label,
      body: job.name,
      ...(job.lastRunThreadId ? { threadId: job.lastRunThreadId } : {}),
    },
    outputSchema: z.object({ ok: z.literal(true) }),
  });
}

import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { Automation } from "../contract.ts";
import { z } from "zod";

export const latestRun = z.object({
  id: z.string(),
  automationId: z.string(),
  trigger: z.string(),
  runMode: z.string(),
  status: z.string(),
  startedAt: z.number(),
  scheduledFor: z.number(),
  finishedAt: z.number().nullable(),
  threadId: z.string().nullable(),
});
export type Attempt = z.infer<typeof latestRun>;
type Events = Awaited<ReturnType<BbPluginApi["sdk"]["threads"]["events"]["list"]>>;

export function rejection(job: Automation, run: Attempt, events: Events) {
  if (
    !run.finishedAt ||
    !run.threadId ||
    run.threadId !== job.execution.targetThreadId ||
    run.threadId !== job.lastRunThreadId ||
    run.automationId !== job.id ||
    run.startedAt !== job.lastRunAt ||
    run.status !== "failed" ||
    run.runMode !== "agent"
  )
    return;
  const within = events.filter(
    (e) => e.threadId === run.threadId && e.createdAt >= run.startedAt && e.createdAt <= run.finishedAt!,
  );
  const requests = within.filter(
    (e) =>
      e.type === "client/turn/requested" &&
      e.data.originPluginId === "automations" &&
      e.data.input.some(
        (item) => item.type === "text" && item.text.startsWith(`[bb automation due:${job.id}]\n`),
      ),
  );
  const request = requests[0];
  if (requests.length !== 1 || request?.type !== "client/turn/requested") return;
  for (const e of within) {
    if (
      e.type === "client/turn/rejected" &&
      e.seq > request.seq &&
      e.data.requestId === request.data.requestId
    )
      return e.data.reason;
  }
}

export function explain(error: string | null, reason?: string) {
  if (reason === "path_not_found") return "Папка проекта была недоступна. Проверьте подключение диска.";
  if (reason === "host_offline") return "Компьютер был недоступен. Проверьте подключение к BB.";
  if (/archived|deleted/i.test(error ?? "")) return "Тред удалён или в архиве. Выберите другой тред.";
  if (/rate.limit|quota/i.test(error ?? "")) return "Достигнут лимит провайдера. Проверьте квоту.";
  if (/unauthorized|authentication|sign.in/i.test(error ?? "")) return "Проверьте вход в аккаунт провайдера.";
  if (reason) return "BB отклонил запрос до запуска агента.";
  return "Не удалось завершить задание. Проверьте историю перед повтором.";
}

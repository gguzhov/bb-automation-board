import { CronDate, CronExpressionParser } from "cron-parser";
import type { AutomationTrigger } from "../contract.ts";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { createContract, modes, type Draft, type Options } from "./create-contract.ts";

export function resolveSchedule(
  { schedule, timezone }: Pick<Draft, "schedule" | "timezone">,
  now = Date.now(),
): { trigger: AutomationTrigger; next: number } {
  try {
    new Intl.DateTimeFormat("ru", { timeZone: timezone });
  } catch {
    throw new Error("Проверьте часовой пояс.");
  }
  if (schedule.kind === "once") {
    const date = new CronDate(schedule.date + "T" + schedule.time, timezone);
    const runAt = date.getTime();
    if (runAt <= now) throw new Error("Укажите дату и время в будущем.");
    if (
      date.getHours() !== Number(schedule.time.slice(0, 2)) ||
      date.getMinutes() !== Number(schedule.time.slice(3)) ||
      date.getDate() !== Number(schedule.date.slice(-2))
    ) {
      throw new Error("Такого местного времени нет. Выберите другое время.");
    }
    return { trigger: { triggerType: "once", runAt }, next: runAt };
  }
  let cron;
  if (schedule.kind === "cron") {
    cron = schedule.cron;
    if (cron.split(/\s+/).length !== 5) throw new Error("В cron должно быть пять полей.");
  } else {
    const [hour, minute] = schedule.time.split(":").map(Number);
    const days = schedule.kind === "weekly" ? schedule.day : schedule.kind === "weekdays" ? "1-5" : "*";
    cron = `${minute} ${hour} * * ${days}`;
  }
  try {
    const next = CronExpressionParser.parse(cron, { currentDate: now, tz: timezone }).next().getTime();
    return { trigger: { triggerType: "schedule", cron, timezone }, next };
  } catch {
    throw new Error("Проверьте cron. Не удалось определить первый запуск.");
  }
}

function usable(
  thread: Pick<
    Awaited<ReturnType<BbPluginApi["sdk"]["threads"]["get"]>>,
    "projectId" | "visibility" | "deletedAt" | "archivedAt" | "status"
  >,
  projectId: string,
) {
  return (
    thread.projectId === projectId &&
    thread.visibility === "visible" &&
    thread.deletedAt === null &&
    thread.archivedAt === null &&
    ["idle", "active", "error"].includes(thread.status)
  );
}

export function createHandlers(bb: BbPluginApi) {
  type Selection = z.infer<typeof createContract.createOptions.input>;
  async function loadOptions(
    { projectId, providerId, threadId }: Selection,
    checkFolder: boolean,
  ): Promise<Options> {
    const project = await bb.sdk.projects.get({ projectId });
    const target = threadId ? await bb.sdk.threads.get({ threadId }) : null;
    if (target && !usable(target, projectId)) throw new Error("Тред недоступен. Выберите другой.");
    const source = project.sources.find((s) => s.isDefault) ?? project.sources[0];
    if (checkFolder && (target?.environmentId || project.kind !== "personal")) {
      const folder = target?.environmentId
        ? await bb.sdk.environments.get({ environmentId: target.environmentId })
        : source;
      if (!folder?.path || !folder.hostId || folder.projectId !== projectId) {
        throw new Error("Папка проекта не задана или недоступна.");
      }
      try {
        await bb.sdk.files.list({ hostId: folder.hostId, path: folder.path, limit: 1 });
      } catch {
        throw new Error("Папка проекта недоступна. Проверьте подключение к компьютеру и диску.");
      }
    }
    const defaults = target ? await bb.sdk.threads.defaultExecutionOptions({ threadId: target.id }) : null;
    if (target && !defaults) throw new Error("Не удалось определить настройки треда.");
    const preferred =
      target || providerId ? null : await bb.sdk.projects.defaultExecutionOptions({ projectId });
    const selected = target?.providerId ?? providerId ?? preferred?.providerId;
    const catalog = await bb.sdk.providers.models({
      ...(target?.environmentId
        ? { environmentId: target.environmentId }
        : { projectId, hostId: source?.hostId }),
      providerId: selected,
    });
    const available = catalog.providers.filter((p) => p.available);
    const provider = selected ? available.find((p) => p.id === selected) : catalog.providers[0];
    if (!target && !providerId && (!provider?.available || !catalog.models.length)) {
      const fallback = available.find((p) => p.id !== selected && p.id !== provider?.id);
      if (fallback) return loadOptions({ projectId, providerId: fallback.id }, checkFolder);
    }
    if (!provider?.available) throw new Error("Провайдер недоступен. Проверьте подключения в BB.");
    const permissions = modes.filter(
      (mode, rank) =>
        provider.capabilities.permissionModes.includes(mode) &&
        rank <= modes.indexOf(catalog.permissionCeiling) &&
        (!defaults || rank <= modes.indexOf(defaults.permissionMode)),
    );
    if (!permissions.length) throw new Error("Нет доступных режимов доступа.");
    // Existing threads keep their model and reasoning level when BB sends the message.
    const models = defaults
      ? [
          {
            id: defaults.model,
            name: defaults.model,
            levels: [defaults.reasoningLevel],
            defaultLevel: defaults.reasoningLevel,
          },
        ]
      : catalog.models.map((m) => ({
          id: m.model,
          name: m.displayName || m.model,
          levels: [
            ...new Set(
              [m.defaultReasoningEffort, ...m.supportedReasoningEfforts.map((l) => l.reasoningEffort)].filter(
                Boolean,
              ),
            ),
          ],
          defaultLevel:
            m.defaultReasoningEffort || m.supportedReasoningEfforts[0]?.reasoningEffort || "medium",
        }));
    if (!models.length) throw new Error("Модели недоступны. Проверьте подключение провайдера.");
    const model =
      models.find((m) => m.id === preferred?.model)?.id ??
      catalog.models.find((m) => !defaults && m.isDefault)?.model ??
      models[0].id;
    return {
      providers: available.map(({ id, displayName }) => ({ id, name: displayName })),
      providerId: provider.id,
      models,
      model,
      permissions,
    };
  }
  async function validate(input: Draft) {
    const draft = createContract.create.input.parse(input);
    const options = await loadOptions(draft, true);
    const model = options.models.find((m) => m.id === draft.model);
    if (
      draft.providerId !== options.providerId ||
      !model ||
      ![model.defaultLevel, ...model.levels].includes(draft.reasoningLevel) ||
      !options.permissions.includes(draft.permissionMode)
    ) {
      throw new Error("Настройки изменились. Проверьте модель и режим доступа.");
    }
    return { draft, ...resolveSchedule(draft) };
  }
  return {
    async createProjects() {
      return (await bb.sdk.projects.list()).map(({ id, name }) => ({ id, name }));
    },
    async createThreads({ projectId, offset }: z.infer<typeof createContract.createThreads.input>) {
      await bb.sdk.projects.get({ projectId });
      const limit = 100;
      const page = await bb.sdk.threads.list({ projectId, archived: false, limit, offset });
      return {
        threads: page
          .filter((t) => usable(t, projectId))
          .map((t) => ({ id: t.id, name: t.title || t.titleFallback || t.id })),
        next: page.length === limit ? offset + limit : null,
      };
    },
    createOptions: (selection: Selection) => loadOptions(selection, false),
    async checkCreate(input: Draft) {
      const { next } = await validate(input);
      return { next };
    },
    async create(input: Draft) {
      const { draft, trigger } = await validate(input);
      const { projectId, name, prompt, providerId, model, reasoningLevel, permissionMode, threadId } = draft;
      const { id } = await bb.sdk.plugins.callRpc({
        pluginId: "automations",
        method: "automations_create",
        input: {
          projectId,
          name,
          trigger,
          origin: "human",
          enabled: true,
          execution: {
            mode: "agent",
            prompt,
            providerId,
            model,
            reasoningLevel,
            permissionMode,
            environment: { type: "project-default" },
            ...(threadId ? { targetThreadId: threadId } : {}),
          },
        },
        outputSchema: z.object({ id: z.string() }),
      });
      try {
        if (threadId && !draft.retry) await bb.storage.kv.set(`retry-off:${id}`, true);
        if (threadId && draft.retry && draft.hours) await bb.storage.kv.set("hours:" + id, draft.hours);
        if (draft.notice && draft.notice !== "off") await bb.storage.kv.set("notice:" + id, draft.notice);
      } catch {
        return { retrySaved: false };
      }
      return { retrySaved: true };
    },
  };
}

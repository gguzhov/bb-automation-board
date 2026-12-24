import { notices, windows, type Notice } from "../lib/templates";
import { useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Icon } from "@/components/ui/icon";
import type { rpcContract } from "../contract";
import type { Draft, Options } from "../lib/create-contract";

type Props = {
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onClose: () => void;
  onCreated: () => void;
  onChat: (prompt: string) => void;
  projectId?: string;
};
type Item = { id: string; name: string };
import { templates, AUTOMATION_CREATE_TEMPLATES } from "../lib/templates";
const frequencies = {
  once: "Один раз",
  daily: "Каждый день",
  weekdays: "По будням",
  weekly: "Раз в неделю",
  cron: "Cron",
};
const access = { "accept-edits": "Принимать правки", auto: "Автоматический", full: "Полный доступ" };
const field = "grid min-w-0 content-start gap-1 text-xs font-medium";
const control =
  "min-w-0 w-full h-11 sm:h-9 rounded-md border border-input bg-background px-2 text-sm font-normal focus-visible:outline-ring";
const tap = "min-h-11 sm:min-h-9";
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [...new Set([localZone, "UTC", ...Intl.supportedValuesOf("timeZone")])];

export function CreateDialog({ rpc, onClose, onCreated, onChat, projectId: initial }: Props) {
  const [projects, setProjects] = useState<Item[]>();
  const [projectId, setProject] = useState(initial ?? "");
  const [threads, setThreads] = useState<Item[]>([]);
  const [threadId, setThread] = useState("");
  const [providerId, setProvider] = useState("");
  const [options, setOptions] = useState<Options>();
  const [model, setModel] = useState("");
  const [reasoningLevel, setLevel] = useState("");
  const [permissionMode, setMode] = useState<Draft["permissionMode"]>();
  const [hours, setHours] = useState<0 | 4 | 24>(0);
  const [notice, setNotice] = useState<Notice>("off");
  const [retry, setRetry] = useState(true);
  const [template, setTemplate] = useState("Своё");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [kind, setKind] = useState<keyof typeof frequencies>("daily");
  const [time, setTime] = useState("09:00");
  const [date, setDate] = useState("");
  const [day, setDay] = useState(1);
  const [cron, setCron] = useState("0 9 * * 1-5");
  const [timezone, setZone] = useState(localZone);
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState<number>();
  const [error, setError] = useState("");
  const [reload, refresh] = useState(0);

  useEffect(() => {
    let stale = false;
    rpc
      .call("createProjects", {})
      .then((rows) => {
        if (stale) return;
        setProjects(rows);
        setProject((id) => (rows.some((p) => p.id === id) ? id : rows.length === 1 ? rows[0].id : ""));
      })
      .catch(() => {
        if (!stale) setError("Не удалось загрузить проекты.");
      });
    return () => {
      stale = true;
    };
  }, [rpc, reload]);

  useEffect(() => {
    if (!projectId) return;
    let stale = false;
    async function loadThreads() {
      let offset: number | null = 0;
      const rows: Item[] = [];
      while (!stale && offset !== null) {
        const page: { threads: Item[]; next: number | null } = await rpc.call("createThreads", {
          projectId,
          offset,
        });
        rows.push(...page.threads);
        offset = page.next;
      }
      if (!stale) setThreads(rows);
    }
    loadThreads().catch(() => {
      if (!stale) setError("Не удалось загрузить треды.");
    });
    return () => {
      stale = true;
    };
  }, [rpc, projectId, reload]);

  useEffect(() => {
    if (!projectId) return;
    let stale = false;
    rpc
      .call("createOptions", {
        projectId,
        ...(providerId ? { providerId } : {}),
        ...(threadId ? { threadId } : {}),
      })
      .then((result) => {
        if (stale) return;
        setOptions(result);
        setModel(result.model);
        setLevel(result.models.find((m) => m.id === result.model)!.defaultLevel);
        setMode(
          result.permissions.length === 1 && result.permissions[0] === "full"
            ? undefined
            : result.permissions[0],
        );
      })
      .catch(() => {
        if (!stale) setError("Проверьте доступность провайдера и настроек треда в BB.");
      });
    return () => {
      stale = true;
    };
  }, [rpc, projectId, providerId, threadId, reload]);

  const selectedModel = options?.models.find((m) => m.id === model);
  const thread = threads.find((t) => t.id === threadId);
  const schedule: Draft["schedule"] =
    kind === "once"
      ? { kind, date, time }
      : kind === "weekly"
        ? { kind, day, time }
        : kind === "cron"
          ? { kind, cron }
          : { kind, time };
  function resetCheck() {
    setNext(undefined);
    setError("");
  }
  function changeThread(id: string) {
    setThread(id);
    setOptions(undefined);
    setProvider("");
    setMode(undefined);
  }
  async function submit() {
    if (!options || !permissionMode || busy) return;
    const input = {
      projectId,
      name,
      prompt,
      schedule,
      timezone,
      ...(threadId ? { threadId } : {}),
      retry,
      hours,
      notice,
      providerId: options.providerId,
      model,
      reasoningLevel,
      permissionMode,
    };
    setBusy(true);
    setError("");
    try {
      if (!next) {
        setNext((await rpc.call("checkCreate", input)).next);
      } else {
        const result = await rpc.call("create", input);
        if (!result.retrySaved) toast.warning("Задание создано. Проверьте повторы и уведомления в карточке.");
        onCreated();
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      const safe = message.match(
        /(?:Папка проекта|Проверьте cron|В cron должно|Укажите дату|Такого местного|Настройки изменились|Тред недоступен)[^\n]*/,
      )?.[0];
      setError(
        safe ||
          (next
            ? "Проверьте список заданий перед повторным созданием."
            : "Проверьте расписание, модель и доступ к проекту."),
      );
      setNext(undefined);
    } finally {
      setBusy(false);
    }
  }
  const enabled = !!(
    projectId &&
    name.trim() &&
    prompt.trim() &&
    options &&
    permissionMode &&
    (!threadId || thread)
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent hideCloseButton className="max-h-[90dvh] max-w-2xl gap-3 overflow-y-auto p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <DialogTitle>Новое задание</DialogTitle>
          <div className="flex items-center">
            <Button
              className={tap + " px-2"}
              variant="ghost"
              disabled={busy}
              onClick={() =>
                onChat(
                  "Помоги создать автоматизацию в BB. " +
                    [
                      projects?.find((p) => p.id === projectId)?.name,
                      name,
                      prompt,
                      frequencies[kind],
                      kind === "cron"
                        ? cron
                        : [
                            kind === "once" ? date : "",
                            kind === "weekly" ? "день недели (0 — вс) " + day : "",
                            time,
                          ]
                            .filter(Boolean)
                            .join(" "),
                      timezone,
                      thread?.name,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                )
              }
            >
              В чате
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 sm:size-9"
              aria-label="Закрыть"
              disabled={busy}
              onClick={onClose}
            >
              <Icon name="X" aria-hidden />
            </Button>
          </div>
        </div>
        <DialogDescription className="sr-only">
          Выберите шаблон и проверьте первый запуск перед созданием.
        </DialogDescription>
        <form
          className="grid min-w-0 gap-3"
          onChange={resetCheck}
          onSubmit={(event) => {
            event.preventDefault();
            if (enabled) void submit();
          }}
        >
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-recessed p-1 sm:grid-cols-3">
              {templates.map(([title, icon, n, p, k]) => (
                <Button
                  key={title}
                  type="button"
                  variant="ghost"
                  aria-pressed={title === template}
                  className={
                    tap +
                    " justify-start whitespace-normal px-2 text-left text-xs aria-pressed:bg-background aria-pressed:shadow-sm"
                  }
                  onClick={() => {
                    resetCheck();
                    setTemplate(title);
                    setName(n);
                    setPrompt(p);
                    setKind(k);
                  }}
                >
                  <Icon name={icon} aria-hidden />
                  {title}
                </Button>
              ))}
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className={field}>
                Проект
                <select
                  className={control}
                  required
                  value={projectId}
                  onChange={(e) => {
                    setProject(e.target.value);
                    setThreads([]);
                    changeThread("");
                  }}
                >
                  <option value="" disabled>
                    {!projects ? "Загрузка…" : projects.length ? "Выберите проект" : "Нет доступных проектов"}
                  </option>
                  {projects?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={field}>
                Название
                <Input
                  className={control}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={200}
                  placeholder="Утренний отчёт"
                />
              </label>
            </div>
            <label className={field}>
              Что сделать
              <textarea
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className={control + " min-h-20 resize-y py-2"}
                placeholder="Что проверить и какой результат оставить в треде?"
              />
            </label>
            <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
              <label className={field + " col-span-2 sm:col-span-1"}>
                Повтор
                <select
                  className={control}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                >
                  {Object.entries(frequencies).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {kind === "once" && (
                <label className={field}>
                  Дата
                  <Input
                    required
                    type="date"
                    className={control}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              )}
              {kind === "weekly" && (
                <label className={field}>
                  День недели
                  <select className={control} value={day} onChange={(e) => setDay(+e.target.value)}>
                    {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d, i) => (
                      <option key={d} value={(i + 1) % 7}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "cron" ? (
                <label className={field + " col-span-2 sm:col-span-1"}>
                  Cron
                  <Input
                    required
                    className={control}
                    value={cron}
                    maxLength={100}
                    onChange={(e) => setCron(e.target.value)}
                  />
                </label>
              ) : (
                <label
                  className={
                    field + (kind === "daily" || kind === "weekdays" ? " col-span-2 sm:col-span-1" : "")
                  }
                >
                  Время
                  <Input
                    required
                    type="time"
                    className={control}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </label>
              )}
              <label
                className={
                  field + (kind === "once" || kind === "weekly" ? " col-span-2 sm:col-span-1" : " col-span-2")
                }
              >
                Часовой пояс
                <select className={control} value={timezone} onChange={(e) => setZone(e.target.value)}>
                  {zones.map((zone) => (
                    <option key={zone}>{zone}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className={field}>
              Куда отправить результат
              <select
                className={control}
                disabled={!projectId}
                value={threadId}
                onChange={(e) => changeThread(e.target.value)}
              >
                <option value="">Новый тред при каждом запуске</option>
                {threads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {threadId && (
              <label className={field}>
                При недоступности папки
                <select
                  className={control}
                  value={String(retry)}
                  onChange={(e) => setRetry(e.target.value === "true")}
                >
                  <option value="true">Повторять каждый час</option>
                  <option value="false">Не повторять</option>
                </select>
              </label>
            )}
            {!name && !prompt && (
              <details className="text-sm">
                <summary className="cursor-pointer py-2">Другие шаблоны для чата</summary>
                <div className="flex flex-wrap gap-1">
                  {AUTOMATION_CREATE_TEMPLATES.map((t, i) => (
                    <Button
                      type="button"
                      className={tap}
                      variant="outline"
                      key={t.label}
                      onClick={() => onChat(t.prompt)}
                    >
                      {["Ошибки CI", "Зависимости", "Готовность релиза", "Старые рабочие копии"][i]}
                    </Button>
                  ))}
                </div>
              </details>
            )}
            {projectId && (
              <details className="min-w-0 border-t" open={options && !permissionMode ? true : undefined}>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium [overflow-wrap:anywhere]">
                  Настройки исполнения
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {options
                      ? [
                          selectedModel?.name,
                          permissionMode ? access[permissionMode] : "Выберите доступ",
                        ].join(" · ")
                      : error
                        ? "Недоступны"
                        : "Загрузка…"}
                  </span>
                </summary>
                {options && (
                  <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                    <label className={field}>
                      Уведомления BB
                      <select
                        className={control}
                        value={notice}
                        onChange={(e) => setNotice(e.target.value as Notice)}
                      >
                        {Object.entries(notices).map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {threadId && retry && (
                      <label className={field}>
                        Сколько ждать папку
                        <select
                          className={control}
                          value={hours}
                          onChange={(e) => setHours(Number(e.target.value) as 0 | 4 | 24)}
                        >
                          {Object.entries(windows).map(([v, label]) => (
                            <option key={v} value={v}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className={field}>
                      Провайдер
                      <select
                        className={control}
                        disabled={!!threadId}
                        value={options.providerId}
                        onChange={(e) => {
                          setOptions(undefined);
                          setProvider(e.target.value);
                        }}
                      >
                        {options.providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={field}>
                      {threadId ? "Модель треда" : "Модель"}
                      <select
                        className={control}
                        disabled={!!threadId}
                        value={model}
                        onChange={(e) => {
                          setModel(e.target.value);
                          setLevel(options.models.find((m) => m.id === e.target.value)!.defaultLevel);
                        }}
                      >
                        {options.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={field}>
                      Рассуждение
                      <select
                        className={control}
                        disabled={!!threadId}
                        value={reasoningLevel}
                        onChange={(e) => setLevel(e.target.value)}
                      >
                        {(selectedModel?.levels.length ? selectedModel.levels : [reasoningLevel]).map((l) => (
                          <option key={l}>{l}</option>
                        ))}
                      </select>
                    </label>
                    <label className={field}>
                      Доступ
                      <select
                        className={control}
                        required
                        value={permissionMode || ""}
                        onChange={(e) => setMode(e.target.value as Draft["permissionMode"])}
                      >
                        <option value="" disabled>
                          Выберите доступ
                        </option>
                        {options.permissions.map((m) => (
                          <option key={m} value={m}>
                            {access[m]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </details>
            )}
          </fieldset>
          {next && (
            <output className="grid gap-1 rounded-md bg-surface-recessed p-3 text-sm [overflow-wrap:anywhere]">
              <strong className="font-medium tabular-nums">
                Первый запуск ·{" "}
                {new Date(next).toLocaleString("ru", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: timezone,
                })}{" "}
                · {timezone}
              </strong>
              <span>
                {[
                  projects?.find((p) => p.id === projectId)?.name,
                  thread?.name || "Новый тред",
                  selectedModel?.name,
                  permissionMode && access[permissionMode],
                ].join(" · ")}
              </span>
            </output>
          )}
          {error && (
            <div role="alert" className="text-sm text-destructive">
              {error}
              {!options && (
                <Button
                  variant="ghost"
                  type="button"
                  className={tap}
                  onClick={() => {
                    resetCheck();
                    setProvider("");
                    refresh((r) => r + 1);
                  }}
                >
                  Повторить
                </Button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button className={tap} type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Отмена
            </Button>
            <Button type="submit" className={tap} disabled={!enabled || busy}>
              {busy ? (next ? "Создаём…" : "Проверяем…") : next ? "Создать задание" : "Проверить настройки"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

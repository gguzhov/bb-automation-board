import { notices, windows, type Notice } from "../lib/templates";
import { useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Automation, rpcContract } from "../contract";
import { formatScheduleRunTime as time } from "../lib/format-schedule";
import { targetOf, type Actions } from "./shared";

export function RecoveryDialog({
  job,
  actions,
  rpc,
  close,
  refresh,
}: {
  job: Automation;
  actions: Actions;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  close: () => void;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [move, setMove] = useState(false);
  const [date, setDate] = useState("");
  const diag = job.diagnostic;
  const target = job.execution.targetThreadId;
  const thread = job.lastRunThreadId ?? target;
  const failed = job.lastRunStatus === "failed" || job.lastRunStatus === "skipped";
  const single = job.trigger.triggerType === "once";
  const due = diag?.nextRetryAt;
  const planned = diag?.scheduledFor ?? (job.trigger.triggerType === "once" ? job.trigger.runAt : null);
  const current = job.updatedAt !== undefined && job.lastRunStatus !== "running";
  async function send(
    command:
      | { action: "retry" | "check" }
      | { action: "notice"; notice: Notice }
      | { action: "policy"; enabled: boolean; hours?: 0 | 4 | 24 }
      | { action: "move"; runAt: number },
  ) {
    if (busy || job.updatedAt === undefined) return;
    setBusy(true);
    try {
      const res = await rpc.call("recover", {
        ...targetOf(job),
        lastRunAt: job.lastRunAt,
        updatedAt: job.updatedAt,
        ...command,
      });
      if (!res.ok || command.action === "check") setMessage(res.message);
      else {
        toast.success(res.message);
        close();
      }
    } catch {
      setMessage("BB не подтвердил действие. Сверьте историю запуска.");
    } finally {
      refresh();
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11">
        <DialogHeader>
          <DialogTitle className="pr-5 [overflow-wrap:anywhere]">{job.name}</DialogTitle>
          <DialogDescription>
            {diag?.message ?? (failed ? "Проверьте историю перед повтором." : "Параметры запуска")}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 border-y py-3 text-sm tabular-nums [&_dt]:text-muted-foreground [&_dd]:text-right">
          {planned && (
            <>
              <dt>По плану</dt>
              <dd>{time(planned)}</dd>
            </>
          )}
          {job.lastRunAt && (
            <>
              <dt>Попытка</dt>
              <dd>{time(job.lastRunAt)}</dd>
            </>
          )}
          {failed && (
            <>
              <dt>Повтор</dt>
              <dd>{due ? time(due) : "Не назначен"}</dd>
            </>
          )}
          {job.nextRunAt && (
            <>
              <dt>Следующий запуск</dt>
              <dd>{time(job.nextRunAt)}</dd>
            </>
          )}
        </dl>
        {current && target && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>Если папка недоступна</span>
            <select
              aria-label="Если папка недоступна"
              className="rounded-md border bg-background px-2 py-1.5 max-md:min-h-11"
              disabled={busy}
              value={job.retryOff || (diag?.eligible && !due) ? "off" : "hour"}
              onChange={(e) => void send({ action: "policy", enabled: e.target.value === "hour" })}
            >
              <option value="off">Не повторять</option>
              <option value="hour">Проверять каждый час</option>
            </select>
          </div>
        )}
        {current && (
          <details className="text-sm">
            <summary className="cursor-pointer py-2">Уведомления и ожидание</summary>
            <div className="grid gap-2 sm:grid-cols-2">
              <label>
                Уведомления BB
                <select
                  disabled={busy}
                  className="mt-1 w-full rounded-md border bg-background p-2 max-md:min-h-11"
                  value={job.notice ?? "off"}
                  onChange={(e) => void send({ action: "notice", notice: e.target.value as Notice })}
                >
                  {Object.entries(notices).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {target && !job.retryOff && (!diag?.eligible || due) && (
                <label>
                  Сколько ждать папку
                  <select
                    disabled={busy}
                    className="mt-1 w-full rounded-md border bg-background p-2 max-md:min-h-11"
                    value={job.hours ?? 0}
                    onChange={(e) =>
                      void send({
                        action: "policy",
                        enabled: true,
                        hours: Number(e.target.value) as 0 | 4 | 24,
                      })
                    }
                  >
                    {Object.entries(windows).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          {thread && (
            <Button variant="outline" disabled={busy} onClick={() => actions.openThread(thread)}>
              Открыть тред
            </Button>
          )}
          {current && target && (
            <Button variant="outline" disabled={busy} onClick={() => void send({ action: "check" })}>
              Проверить папку
            </Button>
          )}
          {current && single && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setMove(!move);
                setConfirm(false);
                setMessage("");
              }}
            >
              Перенести
            </Button>
          )}
        </div>
        {move && (
          <label className="text-sm">
            Новое время · {Intl.DateTimeFormat().resolvedOptions().timeZone}
            <Input
              type="datetime-local"
              value={date}
              className="mt-1 max-md:min-h-11"
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        )}
        {job.lastError && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Технические детали</summary>
            <div className="mt-2 [overflow-wrap:anywhere]">
              {diag?.code} · {job.lastError}
            </div>
          </details>
        )}
        {message && (
          <div role="status" className="text-sm">
            {message}
          </div>
        )}
        {confirm && (
          <div role="alert" className="text-sm">
            Часть работы могла выполниться. Повторить задание целиком?
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={close}>
            Закрыть
          </Button>
          {current &&
            (move ? (
              <Button
                disabled={busy || !(Date.parse(date) > Date.now())}
                onClick={() => void send({ action: "move", runAt: Date.parse(date) })}
              >
                Сохранить и включить
              </Button>
            ) : (
              failed && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    diag?.eligible || confirm ? void send({ action: "retry" }) : setConfirm(true)
                  }
                >
                  {confirm ? "Да, повторить" : "Повторить сейчас"}
                </Button>
              )
            ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

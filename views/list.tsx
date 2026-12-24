import { useState } from "react";
import type { Entry } from "../contract";
import { Icon } from "@/components/ui/icon";
import { ResourceListPanel, ResourceRow } from "@/components/ui/resource-list";
import { Switch } from "@/components/ui/switch";
import { formatAutomationTrigger, formatScheduleRunTime, getOneShotLifecycle } from "../lib/format-schedule";
import { AutomationMetadataItem, FailureDetails, RetryTime } from "./metadata";
import { AutomationMenu, canToggle, isProblem, StatusLabel, targetOf, type Actions } from "./shared";

function Schedule({ automation }: Pick<Entry, "automation">) {
  if (isProblem(automation)) return <StatusLabel status="failed" label="Проверьте настройки" />;
  const lifecycle = getOneShotLifecycle(automation);
  if (lifecycle === "expired") return <StatusLabel status="skipped" label="Время прошло" />;
  if (lifecycle === "failed" || lifecycle === "skipped") return <RetryTime job={automation} />;
  if (!automation.enabled)
    return lifecycle === null || lifecycle === "paused" ? <StatusLabel status="paused" /> : <>Разовый запуск</>;
  if (automation.nextRunAt === null) return <>Время не назначено</>;
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
      <Icon name="Clock" className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <time dateTime={new Date(automation.nextRunAt).toISOString()}>
        {formatScheduleRunTime(automation.nextRunAt)}
      </time>
    </span>
  );
}

function Row({ entry, actions }: { entry: Entry; actions: Actions }) {
  const { automation, project } = entry;
  const [pending, setPending] = useState(false);
  const job = isProblem(automation) ? null : automation;
  const toggleable = job !== null && canToggle(job);
  const result = job?.lastRunStatus ? (
    <>
      <StatusLabel status={job.lastRunStatus} />
      {job.lastRunAt !== null && (
        <time dateTime={new Date(job.lastRunAt).toISOString()}>{formatScheduleRunTime(job.lastRunAt)}</time>
      )}
    </>
  ) : null;
  return (
    <ResourceRow
      className="gap-2 px-3 py-3.5 hover:bg-accent/40 @[49rem]:gap-3 @[49rem]:px-4"
      title={<span className="[overflow-wrap:anywhere]">{automation.name}</span>}
      description={
        <span className="mt-1 flex flex-col gap-1.5 whitespace-normal text-xs tabular-nums [overflow-wrap:anywhere]">
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <AutomationMetadataItem icon="Folder" iconLabel="Проект" title={project.name}>
              {project.name}
            </AutomationMetadataItem>
            {job && (
              <AutomationMetadataItem
                icon={job.trigger.triggerType === "once" ? "Calendar" : "Repeat"}
                iconLabel="Расписание"
              >
                {job.trigger.triggerType === "once" && job.nextRunAt === job.trigger.runAt && job.enabled
                  ? "Разовый запуск"
                  : formatAutomationTrigger(job.trigger)}
              </AutomationMetadataItem>
            )}
          </span>
          {job && <FailureDetails job={job} actions={actions} />}
          <span className="flex flex-col items-start gap-1 @[49rem]:hidden">
            <Schedule automation={automation} />
            {result && <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">{result}</span>}
          </span>
        </span>
      }
      trailingMeta={
        <span className="hidden grid-cols-[11rem_10rem] items-center gap-3 text-xs tabular-nums text-muted-foreground @[49rem]:grid">
          <Schedule automation={automation} />
          <span className="flex flex-col gap-0.5">{result ?? "Запусков ещё не было"}</span>
        </span>
      }
      onOpen={() => actions.open(targetOf(automation))}
      actions={<AutomationMenu automation={automation} actions={actions} toggle={false} />}
      actionsVisibility="always"
      persistentActions={
        job && toggleable ? (
          <Switch
            checked={job.enabled}
            disabled={pending}
            aria-label={`${job.enabled ? "Приостановить" : "Возобновить"} ${job.name}`}
            onCheckedChange={(enabled) => {
              setPending(true);
              void actions.act(enabled ? "resume" : "pause", targetOf(job)).finally(() => setPending(false));
            }}
          />
        ) : (
          <span className="hidden w-7 @[49rem]:inline-block" />
        )
      }
    />
  );
}
export function ListView({ entries, actions }: { entries: readonly Entry[]; actions: Actions }) {
  return (
    <div className="@container">
      <ResourceListPanel className="rounded-xl px-0 py-0">
        <div className="hidden items-center bg-surface-recessed px-4 py-2.5 text-xs font-medium text-muted-foreground @[49rem]:flex">
          <span className="flex-1">Автоматизация</span>
          <span className="grid grid-cols-[11rem_10rem] gap-3">
            <span>Следующий запуск</span>
            <span>Последний запуск</span>
          </span>
          <span className="w-16" />
        </div>
        {entries.map((entry) => (
          <Row key={entry.automation.id} entry={entry} actions={actions} />
        ))}
      </ResourceListPanel>
    </div>
  );
}

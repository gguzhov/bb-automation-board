import { useState } from "react";
import type { Entry } from "../contract";
import { Icon } from "@/components/ui/icon";
import { ResourceListPanel, ResourceRow } from "@/components/ui/resource-list";
import { Switch } from "@/components/ui/switch";
import { formatAutomationTrigger, formatScheduleRunTime, getOneShotLifecycle } from "../lib/format-schedule";
import { AutomationMetadataItem, automationErrorMessage } from "./metadata";
import { AutomationMenu, canToggle, isProblem, StatusLabel, targetOf, type Actions } from "./shared";

function Schedule({ automation }: Pick<Entry, "automation">) {
  if (isProblem(automation)) return <StatusLabel status="failed" label="Check configuration" />;
  const lifecycle = getOneShotLifecycle(automation);
  if (lifecycle === "expired") return <StatusLabel status="skipped" label="Missed" />;
  if (!automation.enabled)
    return lifecycle === null || lifecycle === "paused" ? (
      <StatusLabel status="paused" />
    ) : (
      <span aria-label="No next run">—</span>
    );
  if (automation.nextRunAt === null) return <>Not scheduled</>;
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
  const error = job ? automationErrorMessage(job) : "The stored configuration needs attention.";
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
      className="gap-2 px-3 py-3.5 hover:bg-accent/40 @3xl:gap-3 @3xl:px-4"
      title={automation.name}
      description={
        <span className="mt-1 flex flex-col gap-1.5 whitespace-normal text-xs tabular-nums [overflow-wrap:anywhere]">
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <AutomationMetadataItem icon="Folder" iconLabel="Project" title={project.name}>
              {project.name}
            </AutomationMetadataItem>
            {job && (
              <AutomationMetadataItem
                icon={job.trigger.triggerType === "once" ? "Calendar" : "Repeat"}
                iconLabel="Schedule"
              >
                {formatAutomationTrigger(job.trigger)}
              </AutomationMetadataItem>
            )}
          </span>
          {error && <span className="text-destructive">{error}</span>}
          <span className="flex flex-col items-start gap-1 @3xl:hidden">
            {(!job || toggleable || getOneShotLifecycle(job) === "expired") && (
              <Schedule automation={automation} />
            )}
            {result && <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">{result}</span>}
          </span>
        </span>
      }
      trailingMeta={
        <span className="hidden grid-cols-[11rem_10rem] items-center gap-3 text-xs tabular-nums text-muted-foreground @3xl:grid">
          <Schedule automation={automation} />
          <span className="flex flex-col gap-0.5">{result ?? "No runs yet"}</span>
        </span>
      }
      onOpen={() => actions.open(targetOf(automation))}
      actions={<AutomationMenu automation={automation} actions={actions} toggle={false} />}
      actionsVisibility="always"
      persistentActions={
        job ? (
          <Switch
            checked={job.enabled && toggleable}
            disabled={!toggleable || pending}
            title={toggleable ? undefined : "Already ran or missed its time. Edit it to reschedule."}
            aria-label={`${job.enabled ? "Disable" : "Enable"} ${job.name}`}
            onCheckedChange={(enabled) => {
              setPending(true);
              void actions.act(enabled ? "resume" : "pause", targetOf(job)).finally(() => setPending(false));
            }}
          />
        ) : (
          <span className="w-7 max-md:w-11" />
        )
      }
    />
  );
}
export function ListView({ entries, actions }: { entries: readonly Entry[]; actions: Actions }) {
  return (
    <div className="@container">
      <ResourceListPanel className="rounded-2xl px-0 py-0">
        <div className="hidden items-center bg-surface-recessed px-4 py-2.5 text-xs font-medium text-muted-foreground @3xl:flex">
          <span className="flex-1">Automation</span>
          <span className="grid grid-cols-[11rem_10rem] gap-3">
            <span>Next run</span>
            <span>Last run</span>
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

import { useState } from "react";
import type { Automation, Entry } from "../contract";
import { Icon } from "@/components/ui/icon";
import {
  ResourceListPanel,
  ResourceMeta,
  ResourceRow,
  ResourceRowDetailChevron,
} from "@/components/ui/resource-list";
import { Switch } from "@/components/ui/switch";
import {
  formatAutomationTrigger,
  formatOverviewScheduleMetadata,
  getOneShotLifecycle,
} from "../lib/format-schedule";
import { AutomationMetadataItem, automationErrorMessage } from "./metadata";
import { AutomationMenu, canToggle, isProblem, StatusIcon, targetOf, type Actions } from "./shared";

function Meta({ automation, project }: { automation: Automation; project: Entry["project"] }) {
  const schedule = formatOverviewScheduleMetadata(automation);
  const error = automationErrorMessage(automation);
  return (
    <ResourceMeta
      items={[
        <AutomationMetadataItem icon="Folder" iconLabel="Project" title={project.name}>
          {project.name}
        </AutomationMetadataItem>,
        <AutomationMetadataItem icon="DateTime" iconLabel="Schedule">
          {formatAutomationTrigger(automation.trigger)}
        </AutomationMetadataItem>,
        schedule === null ? null : (
          <AutomationMetadataItem
            icon={schedule.isNextRun ? "CalendarCheckOut02" : undefined}
            iconLabel={schedule.isNextRun ? "Next run" : undefined}
          >
            {schedule.text}
          </AutomationMetadataItem>
        ),
        error === null ? null : (
          <span className="text-destructive" title={error}>
            {error}
          </span>
        ),
      ]}
    />
  );
}

function Leading({ automation }: { automation: Automation }) {
  if (automationErrorMessage(automation) !== null) return <StatusIcon status="failed" />;
  if (automation.lastRunStatus === "running") return <StatusIcon status="running" />;
  if (getOneShotLifecycle(automation) === "completed") return <StatusIcon status="succeeded" />;
  return (
    <Icon
      name={automation.execution.mode === "script" ? "ComputerTerminal01" : "Calendar"}
      className="text-muted-foreground"
      aria-hidden
    />
  );
}

function Row({ entry, actions }: { entry: Entry; actions: Actions }) {
  const { automation, project } = entry;
  const [pending, setPending] = useState(false);
  const menu = <AutomationMenu automation={automation} actions={actions} toggle={false} />;
  const open = () => actions.open(targetOf(automation));
  if (isProblem(automation)) {
    return (
      <ResourceRow
        leading={<StatusIcon status="failed" />}
        title={automation.name}
        description={<ResourceMeta items={[project.name, "The stored configuration needs attention."]} />}
        onOpen={open}
        actions={menu}
        actionsVisibility="always"
        trailingVisual={<ResourceRowDetailChevron />}
      />
    );
  }
  const toggleable = canToggle(automation);
  return (
    <ResourceRow
      leading={<Leading automation={automation} />}
      title={automation.name}
      description={<Meta automation={automation} project={project} />}
      muted={!toggleable}
      onOpen={open}
      actions={menu}
      actionsVisibility="always"
      persistentActions={
        <Switch
          checked={automation.enabled && toggleable}
          disabled={!toggleable || pending}
          title={toggleable ? undefined : "Already ran or missed its time. Edit it to reschedule."}
          aria-label={`${automation.enabled ? "Disable" : "Enable"} ${automation.name}`}
          onCheckedChange={(enabled) => {
            setPending(true);
            void actions
              .act(enabled ? "resume" : "pause", targetOf(automation))
              .finally(() => setPending(false));
          }}
        />
      }
      trailingVisual={<ResourceRowDetailChevron />}
    />
  );
}

export function ListView({ entries, actions }: { entries: readonly Entry[]; actions: Actions }) {
  return (
    <ResourceListPanel>
      {entries.map((entry) => (
        <Row key={entry.automation.id} entry={entry} actions={actions} />
      ))}
    </ResourceListPanel>
  );
}

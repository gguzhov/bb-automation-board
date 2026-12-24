import type { ReactNode } from "react";
import type { Automation } from "../contract";
import { Icon, type IconName } from "@/components/ui/icon";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatScheduleRunTime } from "../lib/format-schedule";
import type { Actions } from "./shared";

export function RetryTime({ job }: { job: Automation }) {
  const at = job.diagnostic?.nextRetryAt;
  return at == null ? <>Повтор не назначен</> : (
    <time dateTime={new Date(at).toISOString()}>Повтор {formatScheduleRunTime(at)}</time>
  );
}

export function FailureDetails({
  job,
  actions,
  showRetry = false,
}: {
  job: Automation;
  actions: Actions;
  showRetry?: boolean;
}) {
  const skipped = job.lastRunStatus === "skipped";
  if (!skipped && job.lastRunStatus !== "failed") return null;
  return (
    <span className="mt-1 flex flex-col items-start gap-1 text-xs leading-4">
      <span className="text-destructive">
        {job.diagnostic?.message || (skipped ? "Запуск пропущен" : "Задача завершилась с ошибкой")}
      </span>
      {showRetry && job.trigger.triggerType === "once" && (
        <span className="text-muted-foreground tabular-nums"><RetryTime job={job} /></span>
      )}
      <button
        type="button"
        className="relative cursor-pointer rounded-sm font-medium text-foreground underline underline-offset-2 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => actions.inspect(job)}
      >
        Подробности
      </button>
    </span>
  );
}

export function AutomationMetadataItem({
  children,
  icon,
  iconLabel,
  title,
}: {
  children: ReactNode;
  icon?: IconName;
  iconLabel?: string;
  title?: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-start gap-1.5 leading-4">
      {icon && iconLabel ? (
        <TooltipProvider delayDuration={250}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                role="img"
                aria-label={iconLabel}
                tabIndex={0}
                className="mt-px inline-flex shrink-0 items-center rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <Icon name={icon} className="size-3.5" aria-hidden />
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom">{iconLabel}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
      <span className="min-w-0 [overflow-wrap:anywhere]" title={title}>
        {children}
      </span>
    </span>
  );
}

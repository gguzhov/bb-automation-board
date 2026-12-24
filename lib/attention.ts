import type { Entry } from "../contract";
export function needsAttention(job: Entry["automation"], now: number) {
  return (
    "problem" in job ||
    job.lastRunStatus === "failed" ||
    job.lastRunStatus === "skipped" ||
    (job.trigger.triggerType === "once" && !job.runCount && job.trigger.runAt < now)
  );
}

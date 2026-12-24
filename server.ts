import { createHandlers } from "./lib/create.ts";
import { recovery } from "./lib/recovery.ts";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { overviewSchema, rpcContract, runPageSchema, type Automation, type Run } from "./contract.ts";
import { plannedItems, runItems } from "./lib/calendar.ts";

const PLUGIN_ID = "automations";
const RUN_PAGE = 200;
// shortcut: 800 runs per automation, a month of hourly ones; read more pages if someone needs older runs
const MAX_RUN_PAGES = 4;

/**
 * Built-in Automations owns jobs and execution. Only recovery preferences,
 * retry receipts and notification cursors live in the board.
 */
export default function plugin(bb: BbPluginApi) {
  const call = <T>(
    method: string,
    input: Record<string, string | number | { triggerType: string; runAt: number }> | null,
    outputSchema: z.ZodType<T>,
  ) => bb.sdk.plugins.callRpc({ pluginId: PLUGIN_ID, method, input, outputSchema });

  async function runsSince(
    automation: Automation,
    since: number,
  ): Promise<{ runs: Run[]; partial: boolean }> {
    const runs: Run[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < MAX_RUN_PAGES; page++) {
      const result: z.output<typeof runPageSchema> = await call(
        "automations_runs",
        {
          projectId: automation.projectId,
          automationId: automation.id,
          limit: RUN_PAGE,
          ...(cursor === null ? {} : { cursor }),
        },
        runPageSchema,
      );
      runs.push(...result.runs);
      cursor = result.nextCursor;
      const oldest = result.runs[result.runs.length - 1];
      if (cursor === null || oldest === undefined || oldest.startedAt < since)
        return { runs, partial: false };
    }
    return { runs, partial: true };
  }

  const retries = recovery(bb, call);
  bb.background.schedule("hourly-recovery", "* * * * *", retries.sweep);
  bb.rpc.register(rpcContract, {
    ...createHandlers(bb),
    recover: retries.recover,
    async snapshot({ days }) {
      const { automations: entries } = await call("automations_overview", null, overviewSchema);
      await Promise.all(
        entries.map(async ({ automation }) => {
          if (!("problem" in automation)) await retries.diagnose(automation).catch(() => {});
        }),
      );
      const now = Date.now();
      const first = days[0];
      if (first === undefined) return { entries, items: [], partial: false };
      const readable = entries.flatMap(({ automation }) => ("problem" in automation ? [] : [automation]));
      const history = await Promise.all(
        readable.map(async (automation) => {
          if (automation.runCount === 0 || first > now) return { items: [], partial: false };
          const { runs, partial } = await runsSince(automation, first);
          return { items: runItems(automation.id, runs, days), partial };
        }),
      );
      return {
        entries,
        items: [
          ...history.flatMap((result) => result.items),
          ...readable.flatMap((automation) => plannedItems(automation, days, now)),
        ].sort((a, b) => a.day - b.day || a.at - b.at),
        partial: history.some((result) => result.partial),
      };
    },
    async act({ action, projectId, automationId }) {
      await retries.exclusive(automationId, () =>
        call(`automations_${action}`, { projectId, automationId }, z.unknown()),
      );
      return { ok: true as const };
    },
  });
}

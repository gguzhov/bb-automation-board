import { noticeSchema, hoursSchema } from "./lib/notices.ts";
import { createContract } from "./lib/create-contract.ts";
import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

/** The parts of the built-in Automations replies this plugin uses; zod drops the rest (prompts, scripts). */
const runStatusSchema = z.enum(["running", "succeeded", "failed", "skipped"]);
export type RunStatus = z.infer<typeof runStatusSchema>;

const triggerSchema = z.discriminatedUnion("triggerType", [
  z.object({ triggerType: z.literal("schedule"), cron: z.string(), timezone: z.string() }),
  z.object({ triggerType: z.literal("once"), runAt: z.number() }),
]);
export type AutomationTrigger = z.infer<typeof triggerSchema>;

const problemSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  problem: z.string(),
});
export type AutomationProblem = z.infer<typeof problemSchema>;

export const diagnosticSchema = z.object({
  message: z.string(),
  code: z.string(),
  nextRetryAt: z.number().nullable(),
  eligible: z.boolean(),
  scheduledFor: z.number().nullable(),
});
const automationSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  trigger: triggerSchema,
  execution: z.object({ mode: z.string(), targetThreadId: z.string().nullable().optional() }),
  updatedAt: z.number().optional(),
  diagnostic: diagnosticSchema.optional(),
  notice: noticeSchema.optional(),
  hours: hoursSchema.optional(),
  retryOff: z.boolean().optional(),
  nextRunAt: z.number().nullable(),
  lastRunAt: z.number().nullable(),
  runCount: z.number(),
  lastRunStatus: runStatusSchema.nullable(),
  lastRunThreadId: z.string().nullable(),
  lastError: z.string().nullable(),
});
export type Automation = z.infer<typeof automationSchema>;

const entrySchema = z.object({
  project: z.object({ id: z.string(), name: z.string() }),
  automation: z.union([problemSchema, automationSchema]),
});
export type Entry = z.infer<typeof entrySchema>;

export const overviewSchema = z.object({ automations: z.array(entrySchema) });

const runSchema = z.object({
  status: runStatusSchema,
  scheduledFor: z.number(),
  startedAt: z.number(),
});
export type Run = z.infer<typeof runSchema>;
export const runPageSchema = z.object({ runs: z.array(runSchema), nextCursor: z.string().nullable() });

const dayItemSchema = z.object({
  automationId: z.string(),
  /** Index into the requested days. */
  day: z.number(),
  status: z.enum(["planned", "running", "succeeded", "failed", "skipped"]),
  /** First time that day. */
  at: z.number(),
  count: z.number(),
  /** There are more than `count`; counting stopped. */
  more: z.boolean(),
});
export type DayItem = z.infer<typeof dayItemSchema>;

export const ACTIONS = ["pause", "resume", "run", "delete"] as const;
export type AutomationAction = (typeof ACTIONS)[number];

const target = z
  .object({
    projectId: z.string().min(1),
    automationId: z.string().min(1),
    lastRunAt: z.number().nullable(),
    updatedAt: z.number(),
  })
  .strict();
export const rpcContract = defineRpcContract({
  ...createContract,
  recover: {
    input: z.discriminatedUnion("action", [
      target.extend({ action: z.literal("retry") }),
      target.extend({ action: z.literal("check") }),
      target.extend({ action: z.literal("policy"), enabled: z.boolean(), hours: hoursSchema.optional() }),
      target.extend({ action: z.literal("notice"), notice: noticeSchema }),
      target.extend({ action: z.literal("move"), runAt: z.number().int() }),
    ]),
    output: z.object({ message: z.string(), ok: z.boolean() }),
  },
  snapshot: {
    /** Day boundaries in ms, the end of the last day included. Empty when the calendar is not shown. */
    input: z.object({
      days: z
        .array(z.int().min(-8640000000000000).max(8640000000000000))
        .max(43)
        .refine(
          (days) =>
            days.length !== 1 &&
            days.every((at, i) => i === 0 || (at > days[i - 1]! && at - days[i - 1]! <= 26 * 3600000)),
          "Expected consecutive day boundaries",
        ),
    }),
    output: z.object({
      entries: z.array(entrySchema),
      items: z.array(dayItemSchema),
      /** Some older runs were not read. */
      partial: z.boolean(),
    }),
  },
  act: {
    input: z.object({
      action: z.enum(ACTIONS),
      projectId: z.string().min(1),
      automationId: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
});

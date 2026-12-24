import { noticeSchema, hoursSchema } from "./notices.ts";
import { z } from "zod";

const id = z.string().trim().min(1);
const project = z.strictObject({ projectId: id });
const item = z.object({ id, name: z.string() });
export const modes = ["accept-edits", "auto", "full"] as const;
const mode = z.enum(modes);
const selection = project.extend({ threadId: id.optional(), providerId: id.optional() });
const options = z.object({
  providers: z.array(item),
  providerId: id,
  models: z.array(item.extend({ levels: z.array(id), defaultLevel: id })),
  model: id,
  permissions: z.array(mode),
});
const schedule = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("once"), date: z.iso.date(), time: z.iso.time({ precision: -1 }) }),
  z.strictObject({ kind: z.enum(["daily", "weekdays"]), time: z.iso.time({ precision: -1 }) }),
  z.strictObject({
    kind: z.literal("weekly"),
    time: z.iso.time({ precision: -1 }),
    day: z.int().min(0).max(6),
  }),
  z.strictObject({ kind: z.literal("cron"), cron: id.max(100) }),
]);
const draft = selection.extend({
  name: id.max(200),
  prompt: id,
  timezone: id.max(100),
  schedule,
  providerId: id,
  model: id,
  reasoningLevel: id,
  permissionMode: mode,
  retry: z.boolean(),
  notice: noticeSchema.optional(),
  hours: hoursSchema.optional(),
});
export type Draft = z.infer<typeof draft>;
export type Options = z.infer<typeof options>;
export const createContract = {
  createProjects: { input: z.strictObject({}), output: z.array(item) },
  createThreads: {
    input: project.extend({ offset: z.int().nonnegative() }),
    output: z.object({ threads: z.array(item), next: z.number().nullable() }),
  },
  createOptions: { input: selection, output: options },
  checkCreate: { input: draft, output: z.object({ next: z.number() }) },
  create: { input: draft, output: z.object({ retrySaved: z.boolean() }) },
};

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth";
import { audit } from "@/server/audit";
import { notifyTaskAssigned } from "@/server/notifications/task-notify";
import { parseDueDate } from "@/server/tasks/logic";
import { stageIndex } from "@/lib/funnel";
import { METHOD_LABEL, OUTCOME_LABEL, SAMPLE_METHODS, SAMPLE_OUTCOMES } from "@/lib/samples";

export type SampleResult = { ok: true; id: string } | { ok: false; error: string };

function firstError(e: z.ZodError): string {
  const f = e.errors[0];
  return f ? f.message : "Invalid input";
}

function revalidateSamples(prospectId: string) {
  revalidatePath("/samples");
  revalidatePath("/prospects");
  revalidatePath("/prospects/funnel");
  revalidatePath(`/prospects/${prospectId}`);
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
}

const LogSchema = z.object({
  prospectId: z.string().min(1),
  sentDate: z.string().min(1, "Pick the date the samples went out"), // yyyy-mm-dd
  method: z.enum(SAMPLE_METHODS).default("IN_PERSON"),
  cigarCount: z.number({ invalid_type_error: "Enter how many cigars" }).int().min(1, "Enter how many cigars").max(1000),
  contents: z.string().max(1000).optional().nullable(),
  costUsd: z.number().min(0).max(100000).optional().nullable(),
  followUpDate: z.string().optional().nullable(), // yyyy-mm-dd; empty = no follow-up task
});

/**
 * Record a sample drop. In one transaction this also writes a SAMPLE
 * activity, creates the follow-up task (when a follow-up date is given),
 * and moves the prospect to "Samples delivered" if it was earlier in the
 * pipeline. It never moves a prospect backwards or out of LOST.
 */
export async function logProspectSample(input: unknown): Promise<SampleResult> {
  const user = await requireUser();
  const parsed = LogSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;

  const sentAt = parseDueDate(d.sentDate);
  if (!sentAt) return { ok: false, error: "Pick a valid sample date." };
  const followUpAt = d.followUpDate ? parseDueDate(d.followUpDate) : null;
  if (d.followUpDate && !followUpAt) return { ok: false, error: "Pick a valid follow-up date." };
  if (followUpAt && followUpAt < sentAt) return { ok: false, error: "The follow-up can't be before the samples went out." };

  const prospect = await prisma.prospect.findUnique({
    where: { id: d.prospectId },
    select: { id: true, businessName: true, stage: true, assignedToId: true },
  });
  if (!prospect) return { ok: false, error: "Prospect not found." };

  const contents = d.contents?.trim() || null;
  const what = `${d.cigarCount} cigar${d.cigarCount === 1 ? "" : "s"}${contents ? ` — ${contents}` : ""}`;
  const advance = stageIndex(prospect.stage) >= 0 && stageIndex(prospect.stage) < stageIndex("SAMPLES_DELIVERED");

  const { sample, taskId } = await prisma.$transaction(async (tx) => {
    const task = followUpAt
      ? await tx.task.create({
          data: {
            title: `Follow up on samples — ${prospect.businessName}`,
            description: `${METHOD_LABEL[d.method]} ${what}. Ask what they thought and whether they want an opening order, then record the outcome on the sample.`,
            dueAt: followUpAt,
            priority: "NORMAL",
            assigneeId: prospect.assignedToId ?? user.id,
            createdById: user.id,
            prospectId: prospect.id,
            tags: ["samples"],
          },
        })
      : null;
    const sample = await tx.prospectSample.create({
      data: {
        prospectId: prospect.id,
        sentAt,
        method: d.method,
        cigarCount: d.cigarCount,
        contents,
        costUsd: d.costUsd ?? null,
        followUpAt,
        followUpTaskId: task?.id ?? null,
        createdById: user.id,
      },
    });
    await tx.prospectActivity.create({
      data: {
        prospectId: prospect.id,
        kind: "SAMPLE",
        summary: `Samples ${d.method === "SHIPPED" ? "shipped" : "dropped off"}: ${what}`.slice(0, 300),
        createdById: user.id,
      },
    });
    await tx.prospect.update({
      where: { id: prospect.id },
      data: {
        lastContactDate: new Date(),
        nextFollowupDate: followUpAt ?? undefined,
        stage: advance ? "SAMPLES_DELIVERED" : undefined,
      },
    });
    return { sample, taskId: task?.id ?? null };
  });

  await audit("samples.logged", {
    actorId: user.id,
    entityType: "ProspectSample",
    entityId: sample.id,
    diff: { prospectId: prospect.id, cigarCount: d.cigarCount, followUpAt, stageAdvanced: advance },
  });
  if (taskId) await notifyTaskAssigned(taskId, user.id).catch(() => undefined);
  revalidateSamples(prospect.id);
  return { ok: true, id: sample.id };
}

const OutcomeSchema = z.object({
  sampleId: z.string().min(1),
  outcome: z.enum(SAMPLE_OUTCOMES),
  notes: z.string().max(2000).optional().nullable(),
});

/**
 * Record what came of a sample. A decided outcome closes the follow-up
 * task; ORDERED also moves the prospect to "First order" if it was earlier
 * in the pipeline. Setting it back to PENDING reopens nothing — it only
 * clears the outcome.
 */
export async function setSampleOutcome(input: unknown): Promise<SampleResult> {
  const user = await requireUser();
  const parsed = OutcomeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;

  const sample = await prisma.prospectSample.findUnique({
    where: { id: d.sampleId },
    select: { id: true, outcome: true, followUpTaskId: true, prospect: { select: { id: true, stage: true } } },
  });
  if (!sample) return { ok: false, error: "Sample not found." };

  const decided = d.outcome !== "PENDING";
  const notes = d.notes?.trim() || null;
  const i = stageIndex(sample.prospect.stage);
  const advance = d.outcome === "ORDERED" && i >= 0 && i < stageIndex("FIRST_ORDER");

  await prisma.$transaction(async (tx) => {
    await tx.prospectSample.update({
      where: { id: sample.id },
      data: { outcome: d.outcome, outcomeAt: decided ? new Date() : null, outcomeNotes: decided ? notes : null },
    });
    if (decided && sample.followUpTaskId) {
      await tx.task.updateMany({
        where: { id: sample.followUpTaskId, status: "OPEN" },
        data: { status: "DONE", completedAt: new Date() },
      });
    }
    if (decided && d.outcome !== sample.outcome) {
      await tx.prospectActivity.create({
        data: {
          prospectId: sample.prospect.id,
          kind: "NOTE",
          summary: `Sample outcome: ${OUTCOME_LABEL[d.outcome]}`,
          detail: notes,
          createdById: user.id,
        },
      });
    }
    if (advance) {
      await tx.prospect.update({ where: { id: sample.prospect.id }, data: { stage: "FIRST_ORDER" } });
    }
  });

  await audit("samples.outcome", {
    actorId: user.id,
    entityType: "ProspectSample",
    entityId: sample.id,
    diff: { outcome: d.outcome, stageAdvanced: advance },
  });
  revalidateSamples(sample.prospect.id);
  return { ok: true, id: sample.id };
}

/** Remove a sample logged by mistake. Its follow-up task goes too if still open. */
export async function deleteProspectSample(sampleId: string): Promise<SampleResult> {
  const user = await requireUser();
  const sample = await prisma.prospectSample.findUnique({
    where: { id: sampleId },
    select: { id: true, prospectId: true, createdById: true, followUpTaskId: true },
  });
  if (!sample) return { ok: false, error: "Sample not found." };
  if (sample.createdById !== user.id && user.role !== "ADMIN") {
    return { ok: false, error: "Only the person who logged it or an admin can delete this." };
  }
  await prisma.$transaction(async (tx) => {
    await tx.prospectSample.delete({ where: { id: sample.id } });
    if (sample.followUpTaskId) {
      await tx.task.deleteMany({ where: { id: sample.followUpTaskId, status: "OPEN" } });
    }
  });
  await audit("samples.deleted", {
    actorId: user.id,
    entityType: "ProspectSample",
    entityId: sample.id,
    diff: { prospectId: sample.prospectId },
  });
  revalidateSamples(sample.prospectId);
  return { ok: true, id: sample.id };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth";
import { readIgStats } from "@/lib/prospect-instagram";
import {
  DO_NOT_CONTACT_TAG,
  INSTAGRAM_DM_LIMIT,
  OUTREACH_CHANNELS,
  OUTREACH_LANGUAGES,
  assembleMessage,
  emailIsCompliant,
  hasHealthClaim,
  instagramHandle,
  isDoNotContact,
  recipientEmail,
} from "@/lib/outreach/draft";
import { draftOutreachAI } from "@/server/ai/outreach";

type Fail = { ok: false; error: string };

const DraftInput = z.object({
  prospectId: z.string().min(1),
  channel: z.enum(OUTREACH_CHANNELS),
  language: z.enum(OUTREACH_LANGUAGES).default("en"),
  pricing: z.boolean().default(false),
  note: z.string().max(400).optional().nullable(),
});

const BLOCKED = "This prospect is marked Do not contact, so no message can be drafted or logged.";

/** Write a draft for the rep to read, edit and send themselves. Saves nothing. */
export async function draftOutreach(
  input: unknown,
): Promise<{ ok: true; subject: string; message: string } | Fail> {
  await requireUser();
  const parsed = DraftInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That request wasn't valid." };
  const d = parsed.data;

  const p = await prisma.prospect.findUnique({ where: { id: d.prospectId } });
  if (!p) return { ok: false, error: "Prospect not found." };
  if (isDoNotContact(p.tags)) return { ok: false, error: BLOCKED };
  if (d.channel === "email" && !recipientEmail(p)) {
    return { ok: false, error: "There's no email address on file for this prospect. Add one first." };
  }
  if (d.channel === "instagram" && !instagramHandle(p.instagram)) {
    return { ok: false, error: "There's no Instagram account on file for this prospect. Add one first." };
  }

  const r = await draftOutreachAI({
    channel: d.channel,
    language: d.language,
    pricing: d.pricing,
    note: d.note,
    prospect: {
      businessName: p.businessName,
      businessType: p.businessType,
      city: p.city,
      state: p.state,
      description: p.description,
      website: p.website,
      instagram: p.instagram,
      ownerName: p.ownerName,
      buyerName: p.buyerName,
      managerName: p.managerName,
      decisionMakerName: p.decisionMakerName,
      decisionMakerRole: p.decisionMakerRole,
      currentBrands: p.currentBrands,
      loungeSeats: p.loungeSeats,
      humidorSize: p.humidorSize,
      aiDna: p.aiDna,
      igFollowers: readIgStats(p.aiEnrichment)?.followers ?? null,
    },
  });
  if (!r.ok) return r;
  return {
    ok: true,
    subject: r.draft.subject,
    message: assembleMessage(r.draft.body, d.channel, d.language),
  };
}

const SentInput = z.object({
  prospectId: z.string().min(1),
  channel: z.enum(OUTREACH_CHANNELS),
  language: z.enum(OUTREACH_LANGUAGES).default("en"),
  subject: z.string().max(200).optional().nullable(),
  message: z.string().min(1).max(5000),
});

/**
 * Record that the rep sent the message themselves. EmberOS never sends it.
 * Keeps the exact text, stamps last contact, and moves a new lead to Contacted.
 */
export async function logOutreachSent(input: unknown): Promise<{ ok: true; id: string } | Fail> {
  const user = await requireUser();
  const parsed = SentInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That message couldn't be logged." };
  const d = parsed.data;

  const p = await prisma.prospect.findUnique({
    where: { id: d.prospectId },
    select: { id: true, stage: true, tags: true },
  });
  if (!p) return { ok: false, error: "Prospect not found." };
  if (isDoNotContact(p.tags)) return { ok: false, error: BLOCKED };
  if (hasHealthClaim(d.message)) {
    return { ok: false, error: "This message has wording that reads like a health claim about cigars. Take it out first." };
  }
  if (d.channel === "email" && !emailIsCompliant(d.message, d.language)) {
    return { ok: false, error: "The mailing address or the opt-out line was removed. Both have to stay in every email." };
  }
  if (d.channel === "instagram" && d.message.length > INSTAGRAM_DM_LIMIT) {
    return { ok: false, error: `Instagram messages can be at most ${INSTAGRAM_DM_LIMIT} characters.` };
  }

  const email = d.channel === "email";
  const a = await prisma.prospectActivity.create({
    data: {
      prospectId: p.id,
      kind: email ? "EMAIL" : "NOTE",
      summary: email
        ? `Intro email sent: ${(d.subject ?? "").trim().slice(0, 200) || "(no subject)"}`
        : "Intro Instagram DM sent",
      detail: d.message,
      createdById: user.id,
    },
  });
  await prisma.prospect.update({
    where: { id: p.id },
    data: {
      lastContactDate: new Date(),
      ...(p.stage === "LEAD" || p.stage === "QUALIFIED" ? { stage: "CONTACTED" as const } : {}),
    },
  });
  revalidatePath("/prospects");
  revalidatePath("/prospects/funnel");
  revalidatePath(`/prospects/${p.id}`);
  return { ok: true, id: a.id };
}

/** Opt-out switch. On: no drafts and no logging for this prospect, on any channel. */
export async function setDoNotContact(
  prospectId: string,
  on: boolean,
): Promise<{ ok: true; id: string } | Fail> {
  const user = await requireUser();
  const p = await prisma.prospect.findUnique({ where: { id: prospectId }, select: { id: true, tags: true } });
  if (!p) return { ok: false, error: "Prospect not found." };
  const rest = p.tags.filter((t) => t.trim().toLowerCase() !== DO_NOT_CONTACT_TAG);
  await prisma.$transaction([
    prisma.prospect.update({
      where: { id: p.id },
      data: { tags: on ? [...rest, DO_NOT_CONTACT_TAG] : rest },
    }),
    prisma.prospectActivity.create({
      data: {
        prospectId: p.id,
        kind: "NOTE",
        summary: on ? "Marked Do not contact (asked not to hear from us)" : "Do not contact removed",
        createdById: user.id,
      },
    }),
  ]);
  revalidatePath("/prospects");
  revalidatePath(`/prospects/${p.id}`);
  return { ok: true, id: p.id };
}

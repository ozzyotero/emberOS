"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAdmin, requireUser } from "@/server/auth";
import { isDoNotContact } from "@/lib/outreach/draft";
import { newOrderCode, orderFormPath } from "@/lib/order-form";

type Fail = { ok: false; error: string };
const NOT_SET_UP = "The order form tables aren't set up on this database yet.";

/** The prospect's own order form link. Made the first time it's asked for, then always the same. */
export async function getOrderFormLink(prospectId: string): Promise<{ ok: true; id: string; path: string } | Fail> {
  const user = await requireUser();
  const p = await prisma.prospect.findUnique({ where: { id: prospectId }, select: { id: true, tags: true } });
  if (!p) return { ok: false, error: "Prospect not found." };
  if (isDoNotContact(p.tags)) return { ok: false, error: "This prospect is marked Do not contact." };
  try {
    const existing = await prisma.orderFormLink.findUnique({ where: { prospectId } });
    if (existing) return { ok: true, id: existing.code, path: orderFormPath(existing.code) };
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const made = await prisma.orderFormLink.create({
          data: { code: newOrderCode(), prospectId, createdById: user.id },
        });
        return { ok: true, id: made.code, path: orderFormPath(made.code) };
      } catch {
        // Either the code is taken (try another) or someone made this prospect's link a moment ago.
        const raced = await prisma.orderFormLink.findUnique({ where: { prospectId } });
        if (raced) return { ok: true, id: raced.code, path: orderFormPath(raced.code) };
      }
    }
    return { ok: false, error: "Couldn't make the link. Please try again." };
  } catch {
    return { ok: false, error: NOT_SET_UP };
  }
}

export async function setOrderRequestHandled(
  id: string,
  handled: boolean,
): Promise<{ ok: true; id: string } | Fail> {
  const user = await requireUser();
  try {
    await prisma.orderRequest.update({
      where: { id },
      data: handled ? { handledAt: new Date(), handledById: user.id } : { handledAt: null, handledById: null },
    });
  } catch {
    return { ok: false, error: "That order request couldn't be updated." };
  }
  revalidatePath("/order-requests");
  return { ok: true, id };
}

/** Take someone off the newsletter list. The row stays so they aren't added back by an import. */
export async function unsubscribeNewsletter(id: string): Promise<{ ok: true; id: string } | Fail> {
  const user = await requireUser();
  if (!isAdmin(user)) return { ok: false, error: "Only an admin can change the newsletter list." };
  try {
    await prisma.newsletterSubscriber.update({ where: { id }, data: { unsubscribedAt: new Date() } });
  } catch {
    return { ok: false, error: "That subscriber couldn't be updated." };
  }
  revalidatePath("/order-requests");
  return { ok: true, id };
}

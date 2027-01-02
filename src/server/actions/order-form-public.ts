"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { checkRate } from "@/lib/rate-limit";
import { money } from "@/lib/outreach/price-list";
import {
  OrderSubmissionSchema,
  bestTimeLabel,
  isOrderCode,
  lineText,
  orderProblem,
  paymentLabel,
  priceOrder,
} from "@/lib/order-form";
import { loadPriceList } from "@/server/price-list";
import { sendPushToUser } from "@/server/notifications/push";
import { ensureDeviceHash } from "@/server/retailer-documents";

/**
 * PUBLIC: called from /order by people who are not signed in. It only ever
 * adds an order request (and a newsletter sign-up), never reads anything
 * back, and works prices out itself from the saved price list.
 */
export async function submitOrderRequest(
  input: unknown,
): Promise<{ ok: true; total: number; lines: string[] } | { ok: false; error: string }> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const rate = await checkRate("order-form", ip, 8, "1 h");
  if (!rate.success) {
    return { ok: false, error: "Too many orders from this connection. Please try again in a little while, or call us." };
  }

  const parsed = OrderSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const named: Record<string, string> = {
      businessName: "Add the name of your business.",
      contactName: "Add your name.",
      phone: "Add a phone number with the area code.",
      email: "That email address doesn't look right.",
      street: "Add the shipping street address.",
      city: "Add the city.",
      state: "Pick the state.",
      zipCode: "Add a 5-digit ZIP code.",
      paymentMethod: "Pick how you'd like to pay.",
      bestTime: "Pick the best time to reach you.",
    };
    return { ok: false, error: named[field] ?? "Something on the form isn't right. Please check it and try again." };
  }
  const d = parsed.data;

  const priceList = await loadPriceList();
  const { lines, total } = priceOrder(priceList, d.items);
  const summary = lines.map((l) => lineText(l, priceList.boxSize));

  // A filled-in hidden field means a bot. Answer as if it worked and save nothing.
  if (d.company2) return { ok: true, total, lines: summary };

  const problem = orderProblem(d, priceList);
  if (problem) return { ok: false, error: problem };

  try {
    const link =
      d.code && isOrderCode(d.code)
        ? await prisma.orderFormLink.findUnique({ where: { code: d.code }, select: { prospectId: true } })
        : null;
    const prospectId = link?.prospectId ?? null;
    // Remembers this browser, so documents uploaded from it count as on file next time.
    const deviceHash = await ensureDeviceHash().catch(() => null);

    const order = await prisma.orderRequest.create({
      data: {
        prospectId,
        businessName: d.businessName,
        contactName: d.contactName,
        email: d.email || null,
        phone: d.phone,
        street: d.street,
        street2: d.street2 || null,
        city: d.city,
        state: d.state,
        zipCode: d.zipCode,
        paymentMethod: d.paymentMethod,
        bestTime: d.bestTime,
        notes: d.notes || null,
        items: lines,
        total,
        newsletter: d.newsletter && Boolean(d.email),
        deviceHash,
      },
    });

    // Documents this browser uploaded before it used the account's own link now belong to the account.
    if (prospectId && deviceHash) {
      await prisma.retailerDocument
        .updateMany({ where: { deviceHash, prospectId: null }, data: { prospectId } })
        .catch(() => undefined);
    }

    if (d.newsletter && d.email) {
      await prisma.newsletterSubscriber.upsert({
        where: { email: d.email },
        create: {
          email: d.email,
          name: d.contactName,
          businessName: d.businessName,
          state: d.state,
          source: "order-form",
          prospectId,
        },
        // Ticking the box again is fresh consent, so a past unsubscribe is cleared.
        update: { name: d.contactName, businessName: d.businessName, state: d.state, unsubscribedAt: null, consentAt: new Date() },
      });
    }

    if (prospectId) {
      await prisma.prospectActivity
        .create({
          data: {
            prospectId,
            kind: "NOTE",
            summary: `Order request from the order form: ${money(total)}`,
            detail: [
              ...summary,
              `Pay by: ${paymentLabel(d.paymentMethod)}`,
              `Best time to reach ${d.contactName}: ${bestTimeLabel(d.bestTime)} (${d.phone})`,
              d.notes ? `Note: ${d.notes}` : "",
            ]
              .filter(Boolean)
              .join("\n"),
          },
        })
        .catch(() => undefined);
    }

    // Tell the admins. A failed notification never fails the order.
    try {
      const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
      await Promise.all(
        admins.map((a) =>
          sendPushToUser(a.id, {
            title: `New order request: ${money(total)}`,
            body: `${d.businessName} (${d.city}, ${d.state})`,
            url: "/order-requests",
            tag: `order-${order.id}`,
          }),
        ),
      );
    } catch {
      /* ignore */
    }

    revalidatePath("/order-requests");
    if (prospectId) revalidatePath(`/prospects/${prospectId}`);
    return { ok: true, total, lines: summary };
  } catch {
    return {
      ok: false,
      error: "We couldn't save your order just now. Please try again, or call us and we'll take it by phone.",
    };
  }
}

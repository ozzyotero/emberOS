"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAdmin, requireUser } from "@/server/auth";
import { PRICE_LIST_KEY, PriceListSchema } from "@/lib/outreach/price-list";

export async function savePriceList(
  input: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!isAdmin(user)) return { ok: false, error: "Only an admin can change the price list." };
  const parsed = PriceListSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Check the price list: every cigar needs a name and prices above zero." };
  }
  const p = parsed.data;
  if (p.retailHigh < p.retailLow) {
    return { ok: false, error: "The higher suggested retail price can't be below the lower one." };
  }
  if (p.items.some((i) => i.single >= p.retailLow)) {
    return { ok: false, error: "A wholesale price is at or above the suggested retail price. Check the numbers." };
  }
  try {
    await prisma.appSetting.upsert({
      where: { key: PRICE_LIST_KEY },
      create: { key: PRICE_LIST_KEY, value: p, updatedById: user.id },
      update: { value: p, updatedById: user.id },
    });
  } catch {
    return { ok: false, error: "The price list couldn't be saved. The settings table may not be set up yet." };
  }
  revalidatePath("/settings");
  revalidatePath("/prospects", "layout");
  return { ok: true, id: PRICE_LIST_KEY };
}

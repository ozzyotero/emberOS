import "server-only";
import { prisma } from "@/lib/prisma";
import { DEFAULT_PRICE_LIST, PRICE_LIST_KEY, parsePriceList, type PriceList } from "@/lib/outreach/price-list";

/**
 * The saved price list, or the built-in one when nothing is saved yet (or the
 * settings table doesn't exist yet on this database).
 */
export async function loadPriceList(): Promise<PriceList> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: PRICE_LIST_KEY } });
    return row ? parsePriceList(row.value) : DEFAULT_PRICE_LIST;
  } catch {
    return DEFAULT_PRICE_LIST;
  }
}

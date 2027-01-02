import { prisma } from "@/lib/prisma";
import { BRAND } from "@/lib/outreach/brand";
import { isOrderCode, stateCode } from "@/lib/order-form";
import { loadPriceList } from "@/server/price-list";
import { OrderFormClient, type OrderPrefill } from "@/components/orders/order-form-client";
import { documentsOnFile, readDeviceHash } from "@/server/retailer-documents";

/**
 * The public order page. No sign-in. With a prospect's code, the business
 * name and address we already have are filled in to save typing.
 */
export async function OrderFormPage({ code }: { code: string | null }) {
  const priceList = await loadPriceList();
  let prefill: OrderPrefill | null = null;
  let validCode: string | null = null;
  let prospectId: string | null = null;

  if (code && isOrderCode(code)) {
    try {
      const link = await prisma.orderFormLink.findUnique({
        where: { code },
        select: { prospectId: true, prospect: { select: { businessName: true, street: true, city: true, state: true, zipCode: true } } },
      });
      if (link) {
        validCode = code;
        prospectId = link.prospectId;
        const p = link.prospect;
        prefill = {
          businessName: p.businessName,
          street: p.street ?? "",
          city: p.city ?? "",
          state: stateCode(p.state),
          zipCode: /^\d{5}(-\d{4})?$/.test(p.zipCode ?? "") ? (p.zipCode as string) : "",
        };
      }
    } catch {
      // Tables not there yet: fall back to the blank form.
    }
  }

  // Only "on file since" dates reach the page, never the documents themselves.
  const onFile = await documentsOnFile(prospectId, await readDeviceHash().catch(() => null));

  return (
    <main className="min-h-screen px-4 py-6">
      <div className="mx-auto max-w-xl space-y-5">
        <header className="text-center space-y-1">
          <div className="text-[10px] uppercase tracking-[0.3em] text-ember-300/80">Wholesale order form</div>
          <h1 className="font-display text-3xl text-gold tracking-tight">Heaven&apos;s Leaf Cigars</h1>
          <p className="text-sm text-muted-foreground">
            The {BRAND.line.name} collection, {BRAND.line.size}. Takes about a minute.
          </p>
        </header>
        <OrderFormClient priceList={priceList} code={validCode} prefill={prefill} phone={BRAND.sender.phone} onFile={onFile} />
        <footer className="text-center text-[11px] text-muted-foreground space-y-1 pb-28">
          <p>{priceList.shippingNote}</p>
          <p>{BRAND.postalAddress.join(" · ")}</p>
        </footer>
      </div>
    </main>
  );
}

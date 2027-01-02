import Link from "next/link";
import { ClipboardList, Newspaper } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shell/page-header";
import { prisma } from "@/lib/prisma";
import { isAdmin, requireUser } from "@/server/auth";
import { money } from "@/lib/outreach/price-list";
import { bestTimeLabel, lineText, paymentLabel, readOrderLines } from "@/lib/order-form";
import {
  CopyGeneralLinkButton,
  HandledButton,
  SubscriberActions,
  UnsubscribeButton,
  type SubscriberRow,
} from "@/components/orders/order-requests-client";
import { RetailerDocuments, type DocumentRow } from "@/components/orders/retailer-documents";
import { staffDocuments } from "@/server/retailer-documents";

export const metadata = { title: "Order requests" };
export const dynamic = "force-dynamic";

const when = (d: Date) =>
  d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function OrderRequestsPage() {
  const user = await requireUser();

  let ready = true;
  let orders: Awaited<ReturnType<typeof loadOrders>> = [];
  let subscribers: SubscriberRow[] = [];
  try {
    const [o, s] = await Promise.all([
      loadOrders(),
      prisma.newsletterSubscriber.findMany({
        where: { unsubscribedAt: null },
        orderBy: { consentAt: "desc" },
        take: 2000,
      }),
    ]);
    orders = o;
    subscribers = s.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      businessName: r.businessName,
      state: r.state,
      consentAt: r.consentAt.toISOString(),
    }));
  } catch {
    ready = false;
  }
  const open = orders.filter((o) => !o.handledAt);
  // Documents for the orders still waiting; handled ones are on the prospect page.
  const docsByOrder = new Map<string, DocumentRow[]>(
    await Promise.all(
      open.slice(0, 40).map(async (o) => [o.id, await staffDocuments(o.prospectId, o.deviceHash)] as [string, DocumentRow[]]),
    ),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title="Order requests"
        description="Orders sent in through the public order form, and everyone who asked for the monthly newsletter. To send an account its own pre-filled form, open the prospect and use the Order form card."
      >
        <CopyGeneralLinkButton />
      </PageHeader>

      {!ready && (
        <p className="text-sm text-amber-300">
          The order form tables aren&apos;t set up on this database yet, so nothing can be shown.
        </p>
      )}

      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4 text-ember-300" />
              Orders
              <span className="text-xs font-normal text-muted-foreground">
                {open.length} new, {orders.length - open.length} handled
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <ClipboardList className="h-7 w-7 mx-auto text-muted-foreground opacity-40" />
                <p className="text-sm text-muted-foreground">
                  No orders yet. Copy the order form link and send it to a retailer.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {orders.map((o) => {
                  const lines = readOrderLines(o.items);
                  return (
                    <li key={o.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {o.prospectId ? (
                              <Link href={`/prospects/${o.prospectId}`} className="text-sm font-medium text-ivory hover:text-ember-200">
                                {o.businessName}
                              </Link>
                            ) : (
                              <span className="text-sm font-medium text-ivory">{o.businessName}</span>
                            )}
                            <Badge variant={o.handledAt ? "outline" : "gold"} className="text-[10px]">
                              {o.handledAt ? "handled" : "new"}
                            </Badge>
                            {o.newsletter && (
                              <Badge variant="outline" className="text-[10px]">
                                newsletter
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">{when(o.createdAt)}</div>
                        </div>
                        <div className="font-display text-xl text-ember-200 tabular-nums">{money(Number(o.total))}</div>
                      </div>
                      <ul className="text-sm text-ivory/90">
                        {lines.map((l) => (
                          <li key={`${l.name}|${l.unit}`} className="flex justify-between gap-3">
                            <span>{lineText(l)}</span>
                            <span className="tabular-nums text-muted-foreground">{money(l.lineTotal)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="text-xs text-ivory/80 space-y-0.5">
                        <div>
                          {o.contactName} ·{" "}
                          <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} className="text-ember-200 hover:underline">
                            {o.phone}
                          </a>
                          {o.email && (
                            <>
                              {" · "}
                              <a href={`mailto:${o.email}`} className="text-ember-200 hover:underline break-all">
                                {o.email}
                              </a>
                            </>
                          )}
                        </div>
                        <div>
                          Ship to: {[o.street, o.street2, o.city, `${o.state} ${o.zipCode}`].filter(Boolean).join(", ")}
                        </div>
                        <div>
                          Pay by {paymentLabel(o.paymentMethod).toLowerCase()} · Best time: {bestTimeLabel(o.bestTime).toLowerCase()}
                        </div>
                        {o.notes && <div className="whitespace-pre-wrap border-l-2 border-ember-500/30 pl-3 mt-1">{o.notes}</div>}
                      </div>
                      {docsByOrder.has(o.id) && (
                        <RetailerDocuments docs={docsByOrder.get(o.id) ?? []} canRemove={isAdmin(user)} />
                      )}
                      <HandledButton id={o.id} handled={Boolean(o.handledAt)} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card id="newsletter" className="scroll-mt-24 h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Newspaper className="h-4 w-4 text-ember-300" />
              Newsletter list
              <span className="text-xs font-normal text-muted-foreground">{subscribers.length}</span>
            </CardTitle>
            <p className="text-xs text-muted-foreground pt-1">
              People who ticked the newsletter box on the order form.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <SubscriberActions rows={subscribers} />
            {subscribers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody has signed up yet.</p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {subscribers.map((s) => (
                  <li key={s.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm text-ivory break-all">{s.email}</div>
                      <div className="text-xs text-muted-foreground">
                        {[s.name, s.businessName, s.state].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    {isAdmin(user) && <UnsubscribeButton id={s.id} email={s.email} />}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function loadOrders() {
  return prisma.orderRequest.findMany({
    orderBy: [{ handledAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
    take: 200,
  });
}

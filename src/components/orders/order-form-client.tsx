"use client";

import { useMemo, useState, useTransition } from "react";
import { Check, FileCheck2, Loader2, Minus, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { money, type PriceList } from "@/lib/outreach/price-list";
import {
  BEST_TIMES,
  MAX_QTY,
  US_STATES,
  orderSkus,
  PAYMENT_METHODS,
  priceOrder,
  skuKey,
  type OrderUnit,
  type PaymentKey,
} from "@/lib/order-form";
import { submitOrderRequest } from "@/server/actions/order-form-public";
import { uploadRetailerDocument } from "@/server/actions/retailer-documents-public";
import { compressImage } from "@/lib/compress-image";
import { DOCUMENT_ACCEPT, DOCUMENT_KINDS, DOCUMENT_MAX_BYTES, type DocumentKind, type OnFile } from "@/lib/retailer-documents";

export type OrderPrefill = {
  businessName: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
};

// 16px text stops iPhones zooming in when a field is tapped; 44px is a comfortable thumb target.
const FIELD = "h-11 text-base";

export function OrderFormClient({
  priceList,
  code,
  prefill,
  phone,
  onFile,
}: {
  priceList: PriceList;
  code: string | null;
  prefill: OrderPrefill | null;
  phone: string;
  onFile: OnFile;
}) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<{ total: number; lines: string[] } | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [f, setF] = useState({
    businessName: prefill?.businessName ?? "",
    contactName: "",
    phone: "",
    email: "",
    street: prefill?.street ?? "",
    street2: "",
    city: prefill?.city ?? "",
    state: prefill?.state ?? "",
    zipCode: prefill?.zipCode ?? "",
    notes: "",
    company2: "",
  });
  const [payment, setPayment] = useState<PaymentKey | "">("");
  const [bestTime, setBestTime] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  const [docs, setDocs] = useState<OnFile>(onFile);
  const [uploading, setUploading] = useState<DocumentKind | null>(null);

  async function uploadDoc(kind: DocumentKind, picked: File | undefined) {
    if (!picked) return;
    setUploading(kind);
    try {
      // Phone photos are shrunk first; PDFs go as they are.
      const file = picked.type.startsWith("image/") ? await compressImage(picked, 2000, 0.85) : picked;
      if (file.size > DOCUMENT_MAX_BYTES) {
        toast.error("That file is too big. Use a PDF or a photo under 6 MB.");
        return;
      }
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("file", file);
      if (code) fd.append("code", code);
      const r = await uploadRetailerDocument(fd);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setDocs((prev) => ({ ...prev, [kind]: r.uploadedAt }));
      toast.success("Got it. It's on file.");
    } catch {
      toast.error("The upload didn't go through. Check your connection and try again.");
    } finally {
      setUploading(null);
    }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((prev) => ({ ...prev, [k]: e.target.value }));

  const skus = useMemo(() => orderSkus(priceList), [priceList]);
  const items = useMemo(
    () => skus.map((s) => ({ name: s.name, unit: s.unit, qty: qty[skuKey(s.name, s.unit)] ?? 0 })),
    [skus, qty],
  );
  const { total, lines } = useMemo(() => priceOrder(priceList, items), [priceList, items]);
  const paymentOk = payment !== "";

  function bump(name: string, unit: OrderUnit, by: number) {
    const k = skuKey(name, unit);
    setQty((prev) => ({ ...prev, [k]: Math.max(0, Math.min(MAX_QTY, (prev[k] ?? 0) + by)) }));
  }
  function typeQty(name: string, unit: OrderUnit, raw: string) {
    const v = Number.parseInt(raw.replace(/\D/g, ""), 10);
    setQty((prev) => ({ ...prev, [skuKey(name, unit)]: Number.isFinite(v) ? Math.min(MAX_QTY, v) : 0 }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) return void toast.error("Pick at least one cigar to order.");
    if (!paymentOk) return void toast.error("Pick how you'd like to pay.");
    if (!bestTime) return void toast.error("Pick the best time to reach you.");
    if (newsletter && !f.email.trim()) return void toast.error("Add your email so we can send you the newsletter.");
    startTransition(async () => {
      const r = await submitOrderRequest({
        ...f,
        code,
        paymentMethod: payment,
        bestTime,
        newsletter,
        items: items.filter((i) => i.qty > 0),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setDone({ total: r.total, lines: r.lines });
      window.scrollTo({ top: 0 });
    });
  }

  if (done) {
    return (
      <div className="surface p-6 space-y-4 text-center" role="status">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/30">
          <Check className="h-6 w-6 text-emerald-400" />
        </div>
        <h2 className="font-display text-2xl text-ivory">Thank you. We got your order.</h2>
        <ul className="text-sm text-ivory/90 space-y-1">
          {done.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="text-sm text-ivory">
          Total before shipping: <span className="tabular-nums font-medium">{money(done.total)}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          Nothing has been charged. We&apos;ll reach out at the time you picked to confirm the order, shipping and
          payment. Questions? Call or text {phone}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Section title="1. What would you like?" note={`Box of ${priceList.boxSize} or single cigars. Mix any way you like.`}>
        <div className="space-y-4">
          {priceList.items.map((item) => (
            <div key={item.name} className="rounded-lg border border-white/10 p-3 space-y-2">
              <div className="font-display text-lg text-ivory">{item.name}</div>
              {skus
                .filter((s) => s.name === item.name)
                .map((s) => {
                  const n = qty[skuKey(s.name, s.unit)] ?? 0;
                  return (
                    <div key={s.unit} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm text-ivory">{s.label}</div>
                        <div className="text-xs text-muted-foreground tabular-nums">{money(s.price)} each</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => bump(s.name, s.unit, -1)}
                          disabled={n === 0}
                          aria-label={`One less ${s.label.toLowerCase()}, ${s.name}`}
                          className="h-11 w-11 inline-flex items-center justify-center rounded-md border border-white/10 text-ivory disabled:opacity-30"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={n === 0 ? "" : String(n)}
                          placeholder="0"
                          onChange={(e) => typeQty(s.name, s.unit, e.target.value)}
                          aria-label={`How many: ${s.label.toLowerCase()}, ${s.name}`}
                          className="h-11 w-14 rounded-md border border-white/10 bg-ink-900 text-center text-base text-ivory tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-500/40"
                        />
                        <button
                          type="button"
                          onClick={() => bump(s.name, s.unit, 1)}
                          aria-label={`One more ${s.label.toLowerCase()}, ${s.name}`}
                          className="h-11 w-11 inline-flex items-center justify-center rounded-md border border-ember-500/40 bg-ember-500/10 text-ember-200"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
        {priceList.minimumOrder != null && (
          <p className="text-xs text-muted-foreground">Minimum order: {money(priceList.minimumOrder)}.</p>
        )}
      </Section>

      <Section title="2. Who is ordering?">
        <Field label="Business name" htmlFor="of-business">
          <Input id="of-business" className={FIELD} required maxLength={120} autoComplete="organization" value={f.businessName} onChange={set("businessName")} />
        </Field>
        <Field label="Your name" htmlFor="of-name">
          <Input id="of-name" className={FIELD} required maxLength={80} autoComplete="name" value={f.contactName} onChange={set("contactName")} />
        </Field>
        <Field label="Phone number" htmlFor="of-phone">
          <Input id="of-phone" className={FIELD} required type="tel" inputMode="tel" maxLength={30} autoComplete="tel" value={f.phone} onChange={set("phone")} />
        </Field>
        <Field label={newsletter ? "Email" : "Email (optional)"} htmlFor="of-email">
          <Input id="of-email" className={FIELD} type="email" inputMode="email" maxLength={160} autoComplete="email" autoCapitalize="none" required={newsletter} value={f.email} onChange={set("email")} />
        </Field>
        {/* Bots fill this in; people never see it. */}
        <div className="hidden" aria-hidden="true">
          <label>
            Leave this empty
            <input tabIndex={-1} autoComplete="off" value={f.company2} onChange={set("company2")} />
          </label>
        </div>
      </Section>

      <Section title="3. Where do we ship?">
        <Field label="Street address" htmlFor="of-street">
          <Input id="of-street" className={FIELD} required maxLength={160} autoComplete="address-line1" value={f.street} onChange={set("street")} />
        </Field>
        <Field label="Suite or unit (optional)" htmlFor="of-street2">
          <Input id="of-street2" className={FIELD} maxLength={80} autoComplete="address-line2" value={f.street2} onChange={set("street2")} />
        </Field>
        <Field label="City" htmlFor="of-city">
          <Input id="of-city" className={FIELD} required maxLength={80} autoComplete="address-level2" value={f.city} onChange={set("city")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="State" htmlFor="of-state">
            <select
              id="of-state"
              required
              autoComplete="address-level1"
              value={f.state}
              onChange={set("state")}
              className="h-11 w-full rounded-md border border-white/10 bg-ink-900 px-3 text-base text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-500/40"
            >
              <option value="">Choose</option>
              {US_STATES.map(([c, name]) => (
                <option key={c} value={c}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="ZIP code" htmlFor="of-zip">
            <Input id="of-zip" className={FIELD} required inputMode="numeric" maxLength={10} pattern="\d{5}(-\d{4})?" autoComplete="postal-code" value={f.zipCode} onChange={set("zipCode")} />
          </Field>
        </div>
      </Section>

      <Section
        title="4. Payment and contact"
        note="No payment is taken on this form. We confirm the order with you first."
      >
        <Choice
          legend="Preferred payment method"
          options={PAYMENT_METHODS.map((m) => ({ key: m.key, label: m.label }))}
          value={payment}
          onPick={(k) => setPayment(k as PaymentKey)}
        />
        <Choice
          legend="Best time to contact you"
          options={BEST_TIMES.map((t) => ({ key: t.key, label: t.label, hint: t.hint }))}
          value={bestTime}
          onPick={setBestTime}
        />
        <Field label="Anything we should know? (optional)" htmlFor="of-notes">
          <Textarea id="of-notes" className="text-base" rows={3} maxLength={600} value={f.notes} onChange={set("notes")} />
        </Field>
        <label className="flex items-start gap-3 rounded-lg border border-white/10 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={newsletter}
            onChange={(e) => setNewsletter(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#c69437]"
          />
          <span className="text-sm text-ivory">
            Send me the monthly Heaven&apos;s Leaf newsletter.
            <span className="block text-xs text-muted-foreground">One email a month. You can stop it any time.</span>
          </span>
        </label>
      </Section>

      <Section
        title="5. Tobacco license and resale certificate"
        note="We keep these on file for tax purposes. You only do this once: next time this section will already be done."
      >
        {DOCUMENT_KINDS.map((k) => {
          const have = docs[k.key];
          const busy = uploading === k.key;
          return (
            <div key={k.key} className="rounded-lg border border-white/10 p-3 space-y-2">
              <div className="flex items-start gap-2">
                {have ? (
                  <FileCheck2 className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
                ) : (
                  <Upload className="h-5 w-5 shrink-0 text-muted-foreground mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-sm text-ivory">{k.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {have
                      ? `On file since ${new Date(have).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}. Nothing to do.`
                      : k.hint}
                  </div>
                </div>
              </div>
              <label
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-4 text-sm",
                  have ? "border-white/10 text-muted-foreground" : "border-ember-500/40 bg-ember-500/10 text-ember-200",
                  (busy || uploading !== null) && "pointer-events-none opacity-60",
                )}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {busy ? "Uploading" : have ? "Replace with a newer one" : "Upload a PDF or photo"}
                <input
                  type="file"
                  accept={DOCUMENT_ACCEPT}
                  className="sr-only"
                  disabled={uploading !== null}
                  aria-label={`Upload ${k.label.toLowerCase()}`}
                  onChange={(e) => {
                    void uploadDoc(k.key, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">
          PDF, JPG or PNG, up to 6 MB each. Only the Heaven&apos;s Leaf team can see them. Don&apos;t have them handy? Send
          your order now and add them later from this same link.
        </p>
      </Section>

      {/* Always in reach of the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-ink-950/95 backdrop-blur px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total before shipping</div>
            <div className="font-display text-2xl text-ivory tabular-nums" aria-live="polite">
              {money(total)}
            </div>
          </div>
          <Button type="submit" variant="gold" className="h-12 px-6 text-base" disabled={pending || uploading !== null}>
            {pending ? <Loader2 className="animate-spin" /> : <Check />}
            Send order
          </Button>
        </div>
      </div>
    </form>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="surface p-4 space-y-3">
      <div>
        <h2 className="font-display text-xl text-ivory">{title}</h2>
        {note && <p className="text-xs text-muted-foreground mt-0.5">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-sm text-ivory/90">
        {label}
      </Label>
      {children}
    </div>
  );
}

function Choice({
  legend,
  options,
  value,
  onPick,
}: {
  legend: string;
  options: { key: string; label: string; hint?: string }[];
  value: string;
  onPick: (key: string) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm text-ivory/90 mb-1.5">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((o) => {
          const on = value === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(o.key)}
              className={cn(
                "min-h-11 rounded-md border px-3 py-2 text-left text-sm transition-colors",
                on ? "border-ember-500/60 bg-ember-500/15 text-ivory" : "border-white/10 text-ivory/80",
              )}
            >
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "h-4 w-4 shrink-0 rounded-full border",
                    on ? "border-ember-400 bg-ember-400" : "border-white/30",
                  )}
                />
                <span>
                  {o.label}
                  {o.hint && <span className="block text-xs text-muted-foreground">{o.hint}</span>}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

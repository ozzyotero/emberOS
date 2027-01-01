"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Camera, Check, Link2, Loader2, ScanSearch, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractProspectFromUrl, previewProspectLink } from "@/server/actions/prospect-url";
import {
  createProspect,
  extractProspectFromScreenshots,
  type ExtractedProspect,
} from "@/server/actions/prospects";

/** Downscale to keep uploads fast on cell connections — text stays readable. */
async function compress(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1_500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, "image/jpeg", 0.85),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function ProspectScanClient() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<{ file: File; url: string }[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [link, setLink] = useState("");
  const [reading, setReading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<{
    fields: ExtractedProspect & { yelp?: string | null };
    existing: { id: string; businessName: string } | null;
    /** Set when the record came from a pasted link. "searching": the web search is still filling it in. */
    from?: { source: string; confidence: "high" | "medium" | "low" | null; searching: boolean };
  } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  /** Bumped on every new lookup or discard, so a slow answer can't overwrite a newer screen. */
  const runRef = useRef(0);

  // Count the seconds while a link is being read, so the wait is visible.
  useEffect(() => {
    if (!reading) return;
    setElapsed(0);
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [reading]);

  const showResult = () =>
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));

  async function readLink(e: React.FormEvent) {
    e.preventDefault();
    if (!link.trim() || reading) return;
    const run = ++runRef.current;
    const current = () => runRef.current === run;
    setReading(true);
    setResult(null);
    try {
      // Two requests at once: what the link itself says comes back in about a
      // second; the web search for address and phone takes several more.
      const full = extractProspectFromUrl(link);
      full.catch(() => undefined); // awaited below; this only covers the early returns
      const pv = await previewProspectLink(link);
      if (!current()) return;
      if (!pv.ok) {
        toast.error(pv.error);
        return;
      }
      let shownEarly = false;
      if (pv.known.businessName) {
        shownEarly = true;
        setResult({
          fields: {
            businessName: pv.known.businessName,
            dba: null,
            businessType: null,
            street: null,
            city: null,
            state: null,
            zipCode: null,
            phone: null,
            email: null,
            website: pv.known.website,
            instagram: pv.known.instagram,
            facebook: null,
            yelp: null,
            googleRating: null,
            reviewCount: null,
            businessHours: null,
            description: pv.known.description,
            ownerName: null,
            notes: pv.known.notes,
          },
          existing: null,
          from: { source: pv.source, confidence: null, searching: true },
        });
        showResult();
      }
      const r = await full;
      if (!current()) return;
      if (!r.ok) {
        if (shownEarly) {
          setResult((prev) => (prev?.from ? { ...prev, from: { ...prev.from, searching: false } } : prev));
          toast.error("Couldn't find the address or phone. You can still create the prospect with what's here.");
        } else {
          toast.error(r.error);
        }
        return;
      }
      setResult({
        fields: r.fields,
        existing: r.existing,
        from: { source: r.source, confidence: r.confidence, searching: false },
      });
      toast.success(`Found ${r.fields.businessName}. Review it below the link.`);
      showResult();
    } finally {
      if (current()) setReading(false);
    }
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, 3);
    setResult(null);
    setPreviews((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url));
      return files.map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    });
    e.target.value = "";
  }

  async function extract() {
    if (previews.length === 0) return;
    setExtracting(true);
    setResult(null);
    try {
      const fd = new FormData();
      for (const p of previews) fd.append("images", await compress(p.file));
      const r = await extractProspectFromScreenshots(fd);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setResult({ fields: r.fields, existing: r.existing });
    } finally {
      setExtracting(false);
    }
  }

  async function create() {
    if (!result) return;
    setCreating(true);
    try {
      const f = result.fields;
      const r = await createProspect({
        businessName: f.businessName,
        dba: f.dba,
        businessType: f.businessType,
        street: f.street,
        city: f.city,
        state: f.state,
        zipCode: f.zipCode,
        phone: f.phone,
        email: f.email,
        website: f.website,
        instagram: f.instagram,
        facebook: f.facebook,
        yelp: f.yelp ?? null,
        googleRating: f.googleRating,
        reviewCount: f.reviewCount,
        businessHours: f.businessHours,
        description: f.description,
        ownerName: f.ownerName,
        notes: result.from ? f.notes : f.notes ? `From screenshot: ${f.notes}` : null,
        tags: [result.from ? "link" : "screenshot"],
        // The duplicate banner was already shown — creating again is deliberate
        allowDuplicate: Boolean(result.existing),
      });
      if (!r.ok) {
        if (r.duplicate) {
          const dup = r.duplicate;
          setResult((prev) => (prev ? { ...prev, existing: dup } : prev));
        }
        toast.error(r.error);
        return;
      }
      toast.success("Prospect created — run the AI analysis from its profile.");
      router.push(`/prospects/${r.id}`);
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  const rows: { label: string; value: string | null }[] = result
    ? [
        { label: "Business", value: result.fields.businessName },
        { label: "Type", value: result.fields.businessType },
        {
          label: "Address",
          value:
            [result.fields.street, result.fields.city, result.fields.state, result.fields.zipCode]
              .filter(Boolean)
              .join(", ") || null,
        },
        { label: "Phone", value: result.fields.phone },
        { label: "Email", value: result.fields.email },
        { label: "Website", value: result.fields.website },
        { label: "Instagram", value: result.fields.instagram },
        { label: "Facebook", value: result.fields.facebook },
        { label: "Yelp", value: result.fields.yelp ?? null },
        {
          label: "Google rating",
          value:
            result.fields.googleRating != null
              ? `★ ${result.fields.googleRating}${result.fields.reviewCount != null ? ` (${result.fields.reviewCount})` : ""}`
              : null,
        },
        { label: "Hours", value: result.fields.businessHours },
        { label: "Owner", value: result.fields.ownerName },
        { label: "About", value: result.fields.description },
        { label: "Notes", value: result.fields.notes },
      ]
    : [];

  const resultCard = result && (
        <Card ref={resultRef} className="border-ember-500/25 scroll-mt-24">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-ember-300" />
              {result.fields.businessName}
            </CardTitle>
            <CardDescription>
              {result.from
                ? result.from.searching
                  ? `From the ${result.from.source.toLowerCase()} you pasted. Still looking for the address, phone and other accounts.`
                  : result.from.confidence
                    ? `Looked up from the ${result.from.source.toLowerCase()} you pasted (${result.from.confidence} confidence). Check it before creating. Everything stays editable on the prospect profile.`
                    : `From the ${result.from.source.toLowerCase()} you pasted. The address and phone weren't found; add them on the prospect profile.`
                : "Review what was found — everything stays editable on the prospect profile."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.existing && (
              <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.06] p-3 text-xs text-ivory">
                Heads up —{" "}
                <Link
                  href={`/prospects/${result.existing.id}`}
                  className="text-ember-200 underline underline-offset-2"
                >
                  {result.existing.businessName}
                </Link>{" "}
                already exists in the pipeline. Creating again will make a duplicate.
              </div>
            )}
            <div className="space-y-1.5">
              {rows
                .filter((r) => r.value)
                .map((r) => (
                  <div key={r.label} className="flex gap-3 text-sm">
                    <span className="text-muted-foreground w-28 shrink-0 text-xs pt-0.5">
                      {r.label}
                    </span>
                    <span className="text-ivory/90 min-w-0 break-words text-xs">{r.value}</span>
                  </div>
                ))}
            </div>
            {result.from?.searching && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums" role="status">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Looking for the address, phone and other accounts… {elapsed}s
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="gold" onClick={create} disabled={creating}>
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Create prospect
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  runRef.current++;
                  setReading(false);
                  setResult(null);
                }}
                disabled={creating}
                className="text-muted-foreground"
              >
                Discard
              </Button>
            </div>
          </CardContent>
        </Card>
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-ember-300" />
            Paste a link
          </CardTitle>
          <CardDescription>
            Their website, Instagram profile, Google Maps place, Facebook page or Yelp listing. EmberOS
            looks the business up and fills in the address, phone, website and social accounts it can find.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={readLink} className="flex flex-col sm:flex-row gap-2">
            <Input
              type="url"
              inputMode="url"
              autoComplete="off"
              aria-label="Link to the business"
              placeholder="https://"
              value={link}
              maxLength={2000}
              onChange={(e) => setLink(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={reading || !link.trim()} className="shrink-0">
              {reading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Looking it up… {elapsed}s
                </>
              ) : (
                <>
                  <ScanSearch className="h-4 w-4" /> Read this link
                </>
              )}
            </Button>
          </form>
          {reading && (
            <p className="text-xs text-muted-foreground pt-2 tabular-nums" role="status">
              {result?.from?.searching
                ? `Found the profile. Still looking for the address and phone… ${elapsed}s`
                : `Looking it up… ${elapsed}s. This usually takes about 10 seconds.`}
            </p>
          )}
        </CardContent>
      </Card>

      {result?.from && resultCard}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-ember-300" />
            Screenshots
          </CardTitle>
          <CardDescription>
            Up to 3 images — an Instagram profile, a Google Maps listing, a
            website… anything that shows who they are.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={pick}
            className="hidden"
          />
          {previews.length === 0 ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-white/[0.15] py-12 text-center hover:border-ember-500/40 transition"
            >
              <Camera className="h-7 w-7 mx-auto text-muted-foreground mb-2" />
              <div className="text-sm text-ivory">Choose screenshots</div>
              <div className="text-[11px] text-muted-foreground">
                from your photo library
              </div>
            </button>
          ) : (
            <div className="flex gap-3 flex-wrap">
              {previews.map((p, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.url}
                    alt={`Screenshot ${i + 1}`}
                    className="h-40 rounded-lg border border-white/10 object-contain bg-ink-900"
                  />
                  <button
                    type="button"
                    aria-label="Remove screenshot"
                    onClick={() =>
                      setPreviews((prev) => {
                        URL.revokeObjectURL(prev[i]!.url);
                        return prev.filter((_, x) => x !== i);
                      })
                    }
                    className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-ink-850 border border-white/20 flex items-center justify-center text-muted-foreground hover:text-red-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {previews.length < 3 && (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="h-40 w-24 rounded-lg border border-dashed border-white/[0.15] flex items-center justify-center text-muted-foreground hover:border-ember-500/40"
                  aria-label="Add another screenshot"
                >
                  <Camera className="h-5 w-5" />
                </button>
              )}
            </div>
          )}

          {previews.length > 0 && !result && (
            <Button variant="gold" onClick={extract} disabled={extracting} className="w-full">
              {extracting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Reading the screenshot…
                </>
              ) : (
                <>
                  <ScanSearch className="h-4 w-4" /> Extract prospect info
                </>
              )}
            </Button>
          )}
        </CardContent>
      </Card>

      {!result?.from && resultCard}
    </div>
  );
}

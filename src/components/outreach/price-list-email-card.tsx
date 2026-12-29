"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, ReceiptText, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mailtoUrl } from "@/lib/outreach/draft";
import { priceListEmail, type PriceList } from "@/lib/outreach/price-list";
import { logOutreachSent } from "@/server/actions/outreach";

/**
 * The after-visit email with the price list. Fixed wording, prices from
 * Settings. The rep copies it or opens it in their own mail app and sends it.
 */
export function PriceListEmailCard({
  prospectId,
  email,
  defaultGreeting,
  priceList,
  doNotContact,
}: {
  prospectId: string;
  email: string | null;
  defaultGreeting: string;
  priceList: PriceList;
  doNotContact: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [greeting, setGreeting] = useState(defaultGreeting);
  const mail = useMemo(() => priceListEmail({ greetingName: greeting, priceList }), [greeting, priceList]);

  async function copyFormatted() {
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([mail.html], { type: "text/html" }),
            "text/plain": new Blob([mail.text], { type: "text/plain" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(mail.text);
      }
      toast.success("Copied. Paste it into a new email.");
    } catch {
      toast.error("Couldn't copy. Use Open in my email instead.");
    }
  }

  function markSent() {
    startTransition(async () => {
      const r = await logOutreachSent({
        prospectId,
        channel: "email",
        language: "en",
        subject: mail.subject,
        message: mail.text,
        kind: "price-list",
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Logged as sent.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-4 w-4 text-ember-300" />
            Price list email
          </CardTitle>
          {!doNotContact && (
            <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
              {open ? "Hide" : "Show the email"}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground pt-1">
          The thank-you email for after a visit, with the wholesale price list. Prices come from{" "}
          <Link href="/settings#price-list" className="text-ember-200 hover:underline">
            Settings
          </Link>
          , so every email shows the same numbers.
        </p>
      </CardHeader>
      {doNotContact ? (
        <CardContent>
          <p className="text-sm text-amber-300">This prospect asked not to hear from us.</p>
        </CardContent>
      ) : (
        open && (
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="pl-greeting" className="text-xs text-muted-foreground">
                  Greet them as
                </Label>
                <Input
                  id="pl-greeting"
                  value={greeting}
                  maxLength={80}
                  onChange={(e) => setGreeting(e.target.value)}
                  placeholder="First name"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs text-muted-foreground">To</div>
                <div className="text-sm text-ivory/90 break-all pt-1.5">
                  {email ?? "No email on file. Copy the email and add the address yourself."}
                </div>
              </div>
            </div>

            <div className="text-xs text-muted-foreground">Subject: {mail.subject}</div>
            <div
              className="rounded-md border border-white/10 bg-ink-900/40 p-4 text-ivory/90 overflow-x-auto"
              // Built by priceListEmail from escaped values only.
              dangerouslySetInnerHTML={{ __html: mail.html }}
            />

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={copyFormatted}>
                <Copy className="h-3.5 w-3.5" /> Copy with table
              </Button>
              {email && (
                <Button variant="outline" size="sm" asChild>
                  <a href={mailtoUrl(email, mail.subject, mail.text)}>
                    <Send className="h-3.5 w-3.5" /> Open in my email
                  </a>
                </Button>
              )}
              <Button variant="gold" size="sm" disabled={pending} onClick={markSent}>
                {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                I sent it
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              &quot;Copy with table&quot; keeps the bold text and the pricing table when you paste into Gmail or Outlook.
              &quot;Open in my email&quot; is plain text, so the table becomes a list.
            </p>
          </CardContent>
        )
      )}
    </Card>
  );
}

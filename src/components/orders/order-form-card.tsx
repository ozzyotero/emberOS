"use client";

import { useState, useTransition } from "react";
import { ClipboardList, Copy, ExternalLink, Loader2, Mail, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mailtoUrl } from "@/lib/outreach/draft";
import { orderFormEmail, orderFormText } from "@/lib/order-form";
import { getOrderFormLink } from "@/server/actions/order-form";

/**
 * Send this account its order form. EmberOS sends nothing itself: the rep
 * copies the link, text or email, or opens it in their own texting or mail app.
 */
export function OrderFormCard({
  prospectId,
  email,
  phone,
  defaultGreeting,
  doNotContact,
}: {
  prospectId: string;
  email: string | null;
  phone: string | null;
  defaultGreeting: string;
  doNotContact: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [greeting, setGreeting] = useState(defaultGreeting);

  function show() {
    startTransition(async () => {
      const r = await getOrderFormLink(prospectId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setUrl(`${window.location.origin}${r.path}`);
    });
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied.`);
    } catch {
      toast.error("Couldn't copy. Press and hold the link to copy it instead.");
    }
  }

  const sms = url ? orderFormText({ greetingName: greeting, url }) : "";
  const mail = url ? orderFormEmail({ greetingName: greeting, url }) : null;
  const smsNumber = (phone ?? "").replace(/[^\d+]/g, "");

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="h-4 w-4 text-ember-300" />
            Order form
          </CardTitle>
          {!doNotContact && !url && (
            <Button variant="outline" size="sm" onClick={show} disabled={pending}>
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Get the link
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground pt-1">
          A short link to this account&apos;s own order form. They don&apos;t sign in, and their business name and
          address are already filled in. What they send shows up in Order requests and in the activity below.
        </p>
      </CardHeader>
      {doNotContact ? (
        <CardContent>
          <p className="text-sm text-amber-300">This prospect asked not to hear from us.</p>
        </CardContent>
      ) : (
        url &&
        mail && (
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Order form link" className="font-mono text-xs" />
              <Button variant="outline" size="sm" onClick={() => copy(url, "Link")}>
                <Copy className="h-3.5 w-3.5" /> Copy link
              </Button>
            </div>

            <div className="space-y-1.5 max-w-xs">
              <Label htmlFor="of-greeting" className="text-xs text-muted-foreground">
                Greet them as
              </Label>
              <Input id="of-greeting" value={greeting} maxLength={80} onChange={(e) => setGreeting(e.target.value)} placeholder="First name" />
            </div>

            <div className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Text message</div>
              <p className="rounded-md border border-white/10 bg-ink-900/40 p-3 text-sm text-ivory/90 break-words">{sms}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => copy(sms, "Text message")}>
                  <Copy className="h-3.5 w-3.5" /> Copy text
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={`sms:${smsNumber}?&body=${encodeURIComponent(sms)}`}>
                    <MessageSquare className="h-3.5 w-3.5" /> Open in my texts
                  </a>
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Email</div>
              <div className="text-xs text-muted-foreground">Subject: {mail.subject}</div>
              <p className="rounded-md border border-white/10 bg-ink-900/40 p-3 text-sm text-ivory/90 whitespace-pre-wrap break-words">
                {mail.text}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => copy(mail.text, "Email")}>
                  <Copy className="h-3.5 w-3.5" /> Copy email
                </Button>
                {email && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={mailtoUrl(email, mail.subject, mail.text)}>
                      <Mail className="h-3.5 w-3.5" /> Open in my email
                    </a>
                  </Button>
                )}
                <Button variant="ghost" size="sm" asChild>
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" /> See the form
                  </a>
                </Button>
              </div>
            </div>
          </CardContent>
        )
      )}
    </Card>
  );
}

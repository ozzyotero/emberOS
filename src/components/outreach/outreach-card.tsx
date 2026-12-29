"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, Copy, Instagram, Loader2, Mail, PenLine, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  INSTAGRAM_DM_LIMIT,
  mailtoUrl,
  type OutreachChannel,
  type OutreachLanguage,
} from "@/lib/outreach/draft";
import {
  draftInfluencerOutreach,
  draftOutreach,
  logInfluencerOutreachSent,
  logOutreachSent,
  setDoNotContact,
  setInfluencerDoNotContact,
} from "@/server/actions/outreach";

type OutreachTarget = "prospect" | "influencer";

/**
 * Draft a first message to a prospect. EmberOS writes it; the rep reads it,
 * edits it, and sends it from their own email or Instagram. Nothing is sent
 * from here, and there is no way to send to more than one prospect at a time.
 */
export function OutreachCard({
  prospectId,
  target = "prospect",
  dmLabel = "Instagram",
  email,
  instagramUrl,
  doNotContact,
}: {
  /** Id of the prospect, or of the influencer when target is "influencer". */
  prospectId: string;
  target?: OutreachTarget;
  /** Where the direct message goes: "Instagram", "TikTok"… */
  dmLabel?: string;
  email: string | null;
  instagramUrl: string | null;
  doNotContact: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [channel, setChannel] = useState<OutreachChannel>(email ? "email" : "instagram");
  const [language, setLanguage] = useState<OutreachLanguage>("en");
  const [pricing, setPricing] = useState(false);
  const [note, setNote] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [drafted, setDrafted] = useState(false);

  const creator = target === "influencer";
  const who = creator ? "influencer" : "prospect";
  const available = channel === "email" ? Boolean(email) : Boolean(instagramUrl);
  const tooLong = channel === "instagram" && message.length > INSTAGRAM_DM_LIMIT;

  function pick(c: OutreachChannel) {
    setChannel(c);
    setDrafted(false);
    setSubject("");
    setMessage("");
  }

  function write() {
    startTransition(async () => {
      const r = creator
        ? await draftInfluencerOutreach({ influencerId: prospectId, channel, language, note })
        : await draftOutreach({ prospectId, channel, language, pricing, note });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setSubject(r.subject);
      setMessage(r.message);
      setDrafted(true);
    });
  }

  async function copy(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(message);
      return true;
    } catch {
      toast.error("Couldn't copy. Select the text and copy it by hand.");
      return false;
    }
  }

  async function copyOnly() {
    if (await copy()) toast.success("Copied.");
  }

  async function copyAndOpenInstagram() {
    if (!instagramUrl) return;
    // Open first, inside the tap, so mobile browsers don't block the new tab.
    window.open(instagramUrl, "_blank", "noopener,noreferrer");
    if (await copy()) toast.success("Copied. Paste it into a message on their profile.");
  }

  function markSent() {
    startTransition(async () => {
      const r = creator
        ? await logInfluencerOutreachSent({ influencerId: prospectId, channel, language, subject, message })
        : await logOutreachSent({ prospectId, channel, language, subject, message });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Logged as sent.");
      setDrafted(false);
      setSubject("");
      setMessage("");
      setNote("");
      router.refresh();
    });
  }

  function toggleDoNotContact() {
    const on = !doNotContact;
    if (
      on &&
      !confirm(`Mark this ${who} Do not contact? No email or direct message can be drafted for them until you undo it.`)
    ) {
      return;
    }
    startTransition(async () => {
      const r = creator ? await setInfluencerDoNotContact(prospectId, on) : await setDoNotContact(prospectId, on);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(on ? "Marked Do not contact." : "Do not contact removed.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="flex items-center gap-2 text-base">
            <PenLine className="h-4 w-4 text-ember-300" />
            Reach out
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={toggleDoNotContact}
            className={doNotContact ? "" : "border-red-500/30 text-red-300 hover:border-red-500/50"}
          >
            <Ban className="h-3.5 w-3.5" />
            {doNotContact ? "Allow contact again" : "Do not contact"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground pt-1">
          {creator
            ? "EmberOS writes an offer to send samples: no post asked for, just their honest opinion. You read it, change what you want, and send it yourself. Adults 21 and over only."
            : "EmberOS writes the first message from what is on this page. You read it, change what you want, and send it yourself."}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {doNotContact ? (
          <p className="text-sm text-amber-300">
            This {who} asked not to hear from us. Drafting is turned off on every channel.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={channel === "email" ? "secondary" : "outline"}
                size="sm"
                aria-pressed={channel === "email"}
                onClick={() => pick("email")}
              >
                <Mail className="h-3.5 w-3.5" /> Email
              </Button>
              <Button
                variant={channel === "instagram" ? "secondary" : "outline"}
                size="sm"
                aria-pressed={channel === "instagram"}
                onClick={() => pick("instagram")}
              >
                <Instagram className="h-3.5 w-3.5" /> {dmLabel} DM
              </Button>
            </div>

            {!available ? (
              <p className="text-sm text-muted-foreground">
                {channel === "email"
                  ? `No email address on file. Add one with Edit${creator ? "." : ", or run AI enrich."}`
                  : `No ${dmLabel} account on file. Add one with Edit${creator ? "." : ", or run AI enrich."}`}
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="outreach-note" className="text-xs text-muted-foreground">
                    Your note for this message (optional)
                  </Label>
                  <Textarea
                    id="outreach-note"
                    value={note}
                    maxLength={600}
                    rows={3}
                    className="min-h-0"
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      creator
                        ? "e.g. We talked at the Miami herf in November. Ask which of the three he'd want to try first."
                        : "e.g. I stopped by last month and met the owner but didn't have samples on me. Ask when is a good day to drop them off."
                    }
                  />
                  <p className="text-[10px] text-muted-foreground">
                    The message is built around this: how you know them, what happened, what you want to ask.
                  </p>
                </div>

                <div className="flex items-center gap-x-5 gap-y-2 flex-wrap text-xs text-ivory/90">
                  {!creator && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[#c69437]"
                        checked={pricing}
                        onChange={(e) => setPricing(e.target.checked)}
                      />
                      Include wholesale pricing
                    </label>
                  )}
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#c69437]"
                      checked={language === "es"}
                      onChange={(e) => setLanguage(e.target.checked ? "es" : "en")}
                    />
                    Write in Spanish
                  </label>
                </div>

                <Button variant={drafted ? "outline" : "gold"} size="sm" disabled={pending} onClick={write}>
                  {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5" />}
                  {drafted ? "Write another version" : "Write a draft"}
                </Button>

                {drafted && (
                  <div className="space-y-3 border-t border-white/[0.06] pt-4">
                    {channel === "email" && (
                      <>
                        <div className="text-xs text-muted-foreground break-all">To: {email}</div>
                        <div className="space-y-1.5">
                          <Label htmlFor="outreach-subject" className="text-xs text-muted-foreground">
                            Subject
                          </Label>
                          <Input
                            id="outreach-subject"
                            value={subject}
                            maxLength={200}
                            onChange={(e) => setSubject(e.target.value)}
                          />
                        </div>
                      </>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor="outreach-message" className="text-xs text-muted-foreground">
                        Message
                      </Label>
                      <Textarea
                        id="outreach-message"
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        rows={channel === "email" ? 16 : 9}
                        className="leading-relaxed"
                      />
                      <div className={`text-[10px] tabular-nums ${tooLong ? "text-red-300" : "text-muted-foreground"}`}>
                        {channel === "instagram"
                          ? `${message.length} / ${INSTAGRAM_DM_LIMIT} characters`
                          : "The mailing address and the opt-out line at the bottom have to stay in."}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={copyOnly} disabled={!message.trim()}>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </Button>
                      {channel === "email" && email ? (
                        <Button variant="outline" size="sm" asChild>
                          <a href={mailtoUrl(email, subject, message)}>
                            <Send className="h-3.5 w-3.5" /> Open in my email
                          </a>
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={copyAndOpenInstagram}
                          disabled={!message.trim() || tooLong}
                        >
                          <Instagram className="h-3.5 w-3.5" /> Copy and open their {dmLabel}
                        </Button>
                      )}
                      <Button
                        variant="gold"
                        size="sm"
                        disabled={pending || !message.trim() || tooLong}
                        onClick={markSent}
                      >
                        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        I sent it
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

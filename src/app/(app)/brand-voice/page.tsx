import { PageHeader } from "@/components/shell/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Flame, Heart, MessageSquare, Quote, ShieldAlert, Sparkles } from "lucide-react";
import { HEAVENS_LEAF_VOICE } from "@/server/ai/brand-voice";

export const metadata = { title: "Brand Voice" };

export default function BrandVoicePage() {
  const v = HEAVENS_LEAF_VOICE;
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Brand Voice Memory"
        title="The soul behind every word."
        description="Identity, tone, vocabulary, and rules. Loaded into every AI generation across EmberOS."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Heart className="h-4 w-4 text-ember-300" /> Identity
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="font-display italic text-lg text-ivory leading-relaxed">
            {v.identity}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-ember-300" /> The Cigars
          </CardTitle>
          <CardDescription>
            {v.cigars.line.name}. {v.cigars.line.madeBy} All three in a {v.cigars.line.size}. {v.cigars.line.blend}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid md:grid-cols-3 gap-4">
            {v.cigars.line.cigars.map((c) => (
              <div key={c.name} className="rounded-md border border-white/[0.06] bg-ink-900/40 p-4 space-y-1.5">
                <div className="font-display text-base text-ivory">{c.name}</div>
                <p className="font-display italic text-sm text-ember-200">"{c.tagline}"</p>
                <p className="text-sm text-ivory/90">{c.character}</p>
                <p className="text-xs text-muted-foreground">
                  {c.wrapper} wrapper · {c.strength}
                </p>
                <p className="text-xs text-muted-foreground">Notes: {c.notes}</p>
                <p className="text-xs text-ivory/80">{c.whoFor}</p>
              </div>
            ))}
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
              Why a lounge would carry it
            </div>
            <ul className="space-y-2">
              {v.cigars.line.whyItWorks.map((w) => (
                <li key={w} className="text-sm text-ivory/90 flex gap-2 items-start">
                  <span className="text-ember-300/70 mt-0.5">·</span>
                  {w}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-ivory/90 border-l-2 border-ember-500/40 pl-3">
            {v.cigars.line.reception}
          </p>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
              How we talk about them
            </div>
            <ul className="space-y-2">
              {v.cigars.howToTalk.map((r) => (
                <li key={r} className="text-sm text-ivory/90 flex gap-2 items-start">
                  <span className="text-ember-300/70 mt-0.5">·</span>
                  {r}
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-ember-300" /> Tone Descriptors
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {v.tone.map((t) => (
              <Badge key={t} variant="gold">
                {t}
              </Badge>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recurring Themes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {v.themes.map((t) => (
                <li
                  key={t}
                  className="text-sm text-ivory/90 border-l-2 border-ember-500/40 pl-3"
                >
                  {t}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-ember-300" /> Writing Style
          </CardTitle>
          <CardDescription>
            How sentences should feel before they reach a reader.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {v.writingStyle.map((s) => (
              <li
                key={s}
                className="text-sm text-ivory/90 border-l-2 border-ember-500/40 pl-3"
              >
                {s}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Preferred Language Palette</CardTitle>
          <CardDescription>Words and rhythms that feel like home.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {v.preferredLanguage.map((p) => (
            <Badge key={p} variant="outline" className="font-display italic">
              {p}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-400" /> Hard Rules
          </CardTitle>
          <CardDescription>
            Non-negotiable guardrails enforced on every generation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {v.hardRules.map((r) => (
              <li
                key={r}
                className="text-sm text-ivory/90 flex gap-2 items-start"
              >
                <span className="text-amber-400 mt-1">·</span>
                {r}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Forbidden Words & Phrases</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {v.forbiddenWords.map((w) => (
            <Badge key={w} variant="destructive">
              {w}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cadence</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-ivory/90 leading-relaxed italic whitespace-pre-line">
            {v.cadence}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Quote className="h-4 w-4 text-ember-300" /> Examples in Practice
          </CardTitle>
          <CardDescription>
            Lines the voice has actually produced — reference for the bar to clear.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {v.examples.map((e) => (
              <li
                key={e}
                className="font-display italic text-base text-ivory border-l-2 border-ember-500/40 pl-3"
              >
                "{e}"
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

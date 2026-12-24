import { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { instagramConfigured } from "@/server/integrations/meta";
import { syncTaggedMedia } from "@/server/social/sync";
import { audit } from "@/server/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Hourly: poll the posts the connected Instagram account is tagged in.
 *
 * This is the no-webhook path. Webhooks need the Meta app in Live mode;
 * polling works in Development mode because it only reads our own account.
 * One Graph call per run, and already-seen posts are updated, not duplicated.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (env.CRON_SECRET && auth !== `Bearer ${env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!instagramConfigured()) {
    return Response.json({ ok: true, skipped: "instagram not configured" });
  }
  const sync = await syncTaggedMedia();
  // Only leave an audit trail when something new arrived or the poll failed.
  if (!sync.ok || sync.created > 0) await audit("cron.mentions_sync", { diff: sync });
  return Response.json(sync, { status: sync.ok ? 200 : 502 });
}

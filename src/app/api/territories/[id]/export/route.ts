import { NextRequest } from "next/server";
import Papa from "papaparse";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/server/auth";
import { RELEVANCE_LABEL, type Relevance } from "@/lib/lounge-finder/relevance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** CSV of everything found in a territory. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const territory = await prisma.territory.findUnique({ where: { id }, select: { name: true } });
  if (!territory) return new Response("Not found", { status: 404 });
  const rows = await prisma.territoryCandidate.findMany({
    where: { territoryId: id },
    orderBy: [{ state: "asc" }, { city: "asc" }, { name: "asc" }],
  });
  const csv = Papa.unparse(
    rows.map((r) => ({
      Name: r.name,
      Type: RELEVANCE_LABEL[r.relevance as Relevance] ?? r.relevance,
      Street: r.street ?? "",
      City: r.city ?? "",
      State: r.state ?? "",
      ZIP: r.postcode ?? "",
      Phone: r.phone ?? "",
      Email: r.email ?? "",
      Website: r.website ?? "",
      Instagram: r.instagram ?? "",
      Facebook: r.facebook ?? "",
      "Found by": r.source === "agent" ? "AI search" : "Base list",
      "Source page": r.sourceUrl ?? "",
      "Already in EmberOS": r.match === "CUSTOMER" ? "Customer" : r.match === "PROSPECT" ? "Prospect" : r.match === "REVIEW" ? "Needs review" : "",
      Status: r.decision === "ADDED" ? "Added to prospects" : r.decision === "DISMISSED" ? "Dismissed" : "",
      Note: r.note ?? "",
    })),
  );
  const slug = territory.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "territory";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lounge-finder-${slug}.csv"`,
    },
  });
}

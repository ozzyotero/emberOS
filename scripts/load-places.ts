/**
 * Load the file written by scripts/import-overture-places.py into the
 * PlaceListing table. Replaces the whole base list in one transaction-sized
 * sweep: upsert every row, then delete rows from older releases.
 *
 *   npm run places:load -- overture-places.ndjson
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

type Row = {
  id: string; name: string; category: string | null; street: string | null; city: string | null;
  state: string | null; postcode: string | null; lat: number; lng: number; phone: string | null;
  website: string | null; email: string | null; instagram: string | null; facebook: string | null;
  confidence: number | null; datasets: string[] | null; release: string;
};

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npm run places:load -- <file.ndjson>");
  const rows = readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Row)
    .filter((r) => r.id && r.name && Number.isFinite(r.lat) && Number.isFinite(r.lng));
  if (rows.length === 0) throw new Error("No usable rows in the file — nothing changed.");
  const release = rows[0]!.release;

  const prisma = new PrismaClient();
  try {
    const before = await prisma.placeListing.count();
    // Same-release rows are replaced; createMany in chunks keeps each statement small.
    await prisma.placeListing.deleteMany({ where: { release } });
    for (let i = 0; i < rows.length; i += 1000) {
      await prisma.placeListing.createMany({
        data: rows.slice(i, i + 1000).map((r) => ({ ...r, datasets: r.datasets ?? [] })),
        skipDuplicates: true,
      });
      process.stdout.write(`\r${Math.min(i + 1000, rows.length)}/${rows.length}`);
    }
    const stale = await prisma.placeListing.deleteMany({ where: { release: { not: release } } });
    const after = await prisma.placeListing.count();
    console.log(`\nRelease ${release}: ${after} listings (was ${before}; removed ${stale.count} from older releases).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

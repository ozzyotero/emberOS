"""
Lounge Finder base list: pull US cigar / tobacco businesses out of the
Overture Maps places dataset into a newline-delimited JSON file.

    uv run --with duckdb python3 scripts/import-overture-places.py [out.ndjson] [release]

Then load it:  npm run places:load -- out.ndjson

Overture places are open data (CDLA Permissive 2.0 / Apache 2.0 by source),
so unlike Google Places content they may be stored. The filter here is
deliberately loose — the app's classifier (src/lib/lounge-finder/relevance.ts)
decides what is a lounge and what is noise at search time.

The country is read in tiles: one whole-US scan over the public internet
tends to stall, while a tile finishes in well under a minute and can be
retried on its own.
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import duckdb

out = sys.argv[1] if len(sys.argv) > 1 else "overture-places.ndjson"

def connect():
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    con.execute("SET http_timeout=120000; SET http_retries=5; SET http_retry_wait_ms=2000;")
    return con

release = sys.argv[2] if len(sys.argv) > 2 else connect().execute(
    "SELECT latest FROM 'https://stac.overturemaps.org/catalog.json'"
).fetchone()[0]
src = f"s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*"

# (west, south, east, north): the lower 48 in 6° x 5° tiles, then Alaska, Hawaii, Puerto Rico.
tiles = [(w, s, w + 6, s + 5) for w in range(-126, -66, 6) for s in range(24, 50, 5)]
tiles += [(-179.2, 51, -129, 71.6), (-161, 18.5, -154, 22.5), (-67.5, 17.5, -65, 18.7)]

COLS = ["id", "name", "category", "street", "city", "state", "postcode", "lat", "lng", "phone", "website",
        "email", "socials", "confidence", "datasets"]

def fetch(tile):
    w, s, e, n = tile
    sql = f"""
        SELECT id, names.primary, taxonomy.primary, addresses[1].freeform, addresses[1].locality,
               addresses[1].region, addresses[1].postcode, bbox.ymin, bbox.xmin, phones[1], websites[1],
               emails[1], socials, confidence,
               list_distinct(list_transform(sources, lambda x: x.dataset))
        FROM read_parquet('{src}', hive_partitioning=1)
        WHERE bbox.xmin >= {w} AND bbox.xmin < {e} AND bbox.ymin >= {s} AND bbox.ymin < {n}
          AND addresses[1].country = 'US'
          AND names.primary IS NOT NULL
          AND coalesce(confidence, 0) >= 0.5
          AND coalesce(operating_status, 'open') = 'open'
          AND (regexp_matches(lower(names.primary), 'cigar|humidor|tobacconist|puros|tabacalera')
               OR taxonomy.primary IN ('cigar_bar', 'tobacco_shop'))
    """
    last = None
    for attempt in range(4):
        try:
            return tile, connect().execute(sql).fetchall()
        except Exception as ex:  # network stalls and timeouts: wait and retry this tile only
            last = ex
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"Tile {tile} failed after 4 attempts: {last}")

def social(urls, host):
    for u in urls or []:
        if host in u.lower():
            return u
    return None

print(f"Overture release {release} -> {out} ({len(tiles)} tiles)", flush=True)
t0 = time.time()
seen = set()
written = 0
with open(out, "w") as f, ThreadPoolExecutor(max_workers=4) as pool:
    for i, (tile, rows) in enumerate(pool.map(fetch, tiles), 1):
        for r in rows:
            d = dict(zip(COLS, r))
            if d["id"] in seen:
                continue
            seen.add(d["id"])
            socials = d.pop("socials")
            d["instagram"] = social(socials, "instagram.com")
            d["facebook"] = social(socials, "facebook.com")
            # US region comes as "US-FL" or "FL" depending on the source.
            if d["state"]:
                d["state"] = d["state"].split("-")[-1].upper()
            d["release"] = release
            f.write(json.dumps(d) + "\n")
            written += 1
        print(f"tile {i}/{len(tiles)} {tile}: {len(rows)} rows, {written} total, {round(time.time() - t0)}s", flush=True)
print(f"done: {written} listings", flush=True)

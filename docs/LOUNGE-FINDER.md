# Lounge Finder

Name a region, get its cigar lounges and premium tobacconists, checked
against the customers and prospects already in EmberOS. Lives at
`/territories`. This is Phase 1 ("Find") of the Lounge Finder spec; research,
drafting and sending are later phases.

## How a search works

1. **Area.** The user types a region in plain words.
   - A state ("Georgia", "GA"), "City, ST" or a ZIP code is read straight
     from the base list — no AI call.
   - Anything fuzzier ("South Florida", "20 miles around Savannah") goes to
     the primary AI model, which returns a bounding box, the states and the
     main cities.
   - Either way the area is shown back for confirmation before searching.
2. **Base list.** Every stored listing inside the box and states is
   classified (`src/lib/lounge-finder/relevance.ts`): cigar lounge, cigar
   shop, or unconfirmed tobacco shop. Vape, hookah, smoke shops, CBD,
   convenience stores and gas stations are dropped.
3. **Duplicates** (`src/lib/lounge-finder/dedupe.ts`). Phone, then website
   domain at the same location, then a similar name within 100 m. Existing
   customers are checked before prospects. A certain match is labelled; an
   uncertain one goes to **Needs review** and is never merged silently.
4. **AI city searches.** For the region's main cities, a queued web-research
   job looks for places the base list is missing. A cron
   (`/api/cron/lounge-finder`, every minute) works the queue three at a time,
   so the search continues after the tab is closed.
5. **Add to prospects.** Finds that are new become prospects tagged
   `lounge-finder` with the territory name. Customers, existing prospects and
   unreviewed matches cannot be added.

## The base list (Overture Maps)

The stored list is US cigar and tobacco businesses from the
[Overture Maps](https://overturemaps.org) places dataset. It is open data
(CDLA Permissive 2.0 / Apache 2.0 depending on source) and may be stored,
which Google Places content may not. No account or key is needed.

Load or refresh it (monthly is plenty) from a laptop:

```
npm run places:extract -- /tmp/overture-places.ndjson   # downloads; needs `uv`; can take a while
npm run places:load -- /tmp/overture-places.ndjson      # replaces the PlaceListing table
```

`places:load` uses `DATABASE_URL` from `.env.local`. The direct database host
is IPv6-only; if it is unreachable, point `DATABASE_URL` at the session
pooler (port 5432) for the run.

Credit shown in the app: "Overture Maps Foundation, overturemaps.org", and
"© OpenStreetMap contributors" on the map tiles.

## Limits

| Setting | Default | What it does |
|---|---|---|
| `LOUNGE_FINDER_CITIES_PER_TERRITORY` | 8 | AI city searches queued per territory |
| `LOUNGE_FINDER_MONTHLY_AGENT_CAP` | 150 | AI city searches per calendar month, all territories |

Each AI city search is one paid web-research call (roughly a minute). When
the monthly cap is reached, territories still fill from the base list; the
AI step is skipped. Usage is shown on `/territories`.

## Rules this module follows

- No Google Places data is used or stored.
- Nothing is scraped from Google Maps, Instagram, Facebook or Yelp pages. The
  AI search uses the model's web-search tool and reports only what results
  show; guessed emails, handles and addresses are forbidden in the prompt.
- Business contact details only.
- Text found on the web is treated as data. Listing names are rendered as
  text, never as markup.
- Nothing is sent to anyone in this phase.

## What Phase 1 does not do

- No drawing an area on the map; the area comes from what is typed.
- No pins for AI-found places (they have an address but no coordinates).
- No reading of lounge websites, scoring or drafting — that is Phase 2. The
  existing ICP pre-score works on any find once it is a prospect.

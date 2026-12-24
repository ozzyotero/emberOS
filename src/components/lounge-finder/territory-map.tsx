"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Bbox } from "@/lib/lounge-finder/region";
import type { MapPoint } from "@/server/lounge-finder/load";

// Marks are styled with theme classes (SVG fill/stroke), not hex values.
function markClass(p: MapPoint): string {
  if (p.match === "CUSTOMER" || p.match === "PROSPECT" || p.decision === "ADDED") return "fill-emerald-400 stroke-emerald-200";
  if (p.match === "REVIEW") return "fill-amber-400 stroke-amber-200";
  if (p.relevance === "tobacco_shop") return "fill-white/40 stroke-white/60";
  return "fill-ember-400 stroke-ember-200";
}

/** Found places on a free OpenStreetMap map, with the searched area outlined. */
export function TerritoryMap({ points, bbox }: { points: MapPoint[]; bbox: Bbox }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | null = null;
    void import("leaflet").then((L) => {
      if (cancelled || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const bounds = L.latLngBounds([bbox.minLat, bbox.minLng], [bbox.maxLat, bbox.maxLng]);
      L.rectangle(bounds, { className: "fill-transparent stroke-ember-400", weight: 1, dashArray: "4 4" }).addTo(map);
      for (const p of points) {
        const m = L.circleMarker([p.lat, p.lng], { radius: 5, weight: 1, fillOpacity: 0.85, className: markClass(p) }).addTo(map);
        // Build the popup from text nodes so a listing's name can never inject markup.
        const el = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = p.name;
        el.append(name);
        if (p.city) el.append(document.createElement("br"), p.city);
        m.bindPopup(el);
      }
      map.fitBounds(points.length ? L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])).pad(0.05) : bounds);
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [points, bbox]);

  return (
    <div className="space-y-2">
      {/* isolate: keep Leaflet's z-indexes under the app's sticky header and drawers */}
      <div ref={ref} className="h-72 md:h-96 w-full rounded-lg overflow-hidden border border-white/[0.06] isolate" />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <Legend className="bg-ember-400" label="New lounge or cigar shop" />
        <Legend className="bg-white/40" label="Unconfirmed tobacco shop" />
        <Legend className="bg-amber-400" label="Needs review" />
        <Legend className="bg-emerald-400" label="Already in EmberOS" />
      </div>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${className}`} />
      {label}
    </span>
  );
}

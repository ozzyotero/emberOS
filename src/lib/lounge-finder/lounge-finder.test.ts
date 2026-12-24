import { describe, expect, it } from "vitest";
import { classifyPlace } from "./relevance";
import { compare, dedupeKey, domainOf, findMatch, haversineMeters, nameSimilarity, normalizePhone, type Matchable } from "./dedupe";
import { agentBudget, bboxOf, inBbox, padBbox, parseSimpleRegion, validateBbox } from "./region";

describe("classifyPlace", () => {
  it("recognizes lounges and cigar shops", () => {
    expect(classifyPlace("Little Havana Cigar Factory", "cigar_bar")).toBe("lounge");
    expect(classifyPlace("Buckhead Cigar Club", "lounge")).toBe("lounge");
    expect(classifyPlace("Paradise Cigar Lounge, Bar & Bistro", "lounge")).toBe("lounge");
    expect(classifyPlace("Sticks Cigar Shop", "tobacco_shop")).toBe("cigar_shop");
    expect(classifyPlace("Don Cruz Cigars", "tobacco_shop")).toBe("cigar_shop");
  });

  it("keeps a cigar name even when the source filed it under a noisy category", () => {
    expect(classifyPlace("Havana Group Cigar Club", "hookah_bar")).toBe("lounge");
  });

  it("drops vape, e-cigarette, hookah, smoke shops and convenience stores", () => {
    expect(classifyPlace("America's Choice E-Cigarettes", "smoke_and_vape_store")).toBeNull();
    expect(classifyPlace("FogItUp Vape and Cigars", "smoke_and_vape_store")).toBeNull();
    expect(classifyPlace("Cloud 9 Smoke Shop", "tobacco_shop")).toBeNull();
    expect(classifyPlace("Aladdin Hookah Lounge", "hookah_bar")).toBeNull();
    expect(classifyPlace("Sunoco Gas & Cigars", "gas_station")).toBeNull();
    expect(classifyPlace("Quick Stop", "convenience_store")).toBeNull();
    expect(classifyPlace("Joe's Pizza", "pizza_restaurant")).toBeNull();
    expect(classifyPlace("VaporWave", "tobacco_shop")).toBeNull();
    expect(classifyPlace("Avalanche Skate Shop", "tobacco_shop")).toBeNull();
    expect(classifyPlace("Wayne's Tobacco Outlet", "tobacco_shop")).toBeNull();
    expect(classifyPlace("El cheapo discount cigarettes and beverage", "shopping")).toBeNull();
    expect(classifyPlace("Pharaoh Hookah & Cigar Lounge", "hookah_bar")).toBeNull();
  });

  it("keeps a plain tobacco shop as unconfirmed", () => {
    expect(classifyPlace("Burn Cigar Lounge & Smoke Shop", "tobacco_shop")).toBe("tobacco_shop");
    expect(classifyPlace("Smoke Inn", "tobacco_shop")).toBe("tobacco_shop");
    expect(classifyPlace("Casa de Montecristo", "tobacco_shop")).toBe("tobacco_shop");
  });
});

describe("normalizers", () => {
  it("normalizes US phones", () => {
    expect(normalizePhone("+1 (305) 555-0100")).toBe("3055550100");
    expect(normalizePhone("305.555.0100")).toBe("3055550100");
    expect(normalizePhone("555-0100")).toBeNull();
  });
  it("reads domains and ignores shared hosts", () => {
    expect(domainOf("https://www.CigarsofWellington.com/contact")).toBe("cigarsofwellington.com");
    expect(domainOf("stickscigarshop.com")).toBe("stickscigarshop.com");
    expect(domainOf("https://www.facebook.com/12345")).toBeNull();
    expect(domainOf("https://linktr.ee/lounge")).toBeNull();
    expect(domainOf("not a url")).toBeNull();
  });
  it("scores name similarity ignoring filler words", () => {
    expect(nameSimilarity("The Cigar Merchant", "Cigar Merchant LLC")).toBe(1);
    expect(nameSimilarity("Sandy Springs Cigars", "Buckhead Cigar")).toBe(0);
    expect(nameSimilarity("", "x")).toBe(0);
  });
  it("measures distance", () => {
    expect(Math.round(haversineMeters(25.7617, -80.1918, 25.7626, -80.1918))).toBe(100);
  });
});

const known: Matchable = {
  id: "k1", name: "Cigars of Wellington", phone: "(561) 555-0101", website: "http://www.cigarsofwellington.com/",
  city: "Wellington", state: "FL", lat: 26.6618, lng: -80.2684,
};

describe("compare", () => {
  it("phone match is a duplicate", () => {
    expect(compare({ id: "f", name: "Totally Different", phone: "561-555-0101" }, known)).toMatchObject({ kind: "duplicate", id: "k1" });
  });

  it("same website at the same spot is a duplicate; another location of a chain is not", () => {
    expect(compare({ id: "f", name: "C.O.W.", website: "cigarsofwellington.com", lat: 26.6619, lng: -80.2684 }, known).kind).toBe("duplicate");
    expect(compare({ id: "f", name: "Cigars of Wellington West", website: "cigarsofwellington.com", city: "Boca Raton", state: "FL", lat: 26.36, lng: -80.08 }, known).kind).toBe("none");
  });

  it("same name within 100 m is a duplicate; same name in the same city without coordinates needs review", () => {
    expect(compare({ id: "f", name: "Cigars Of Wellington Inc", lat: 26.6620, lng: -80.2685 }, known).kind).toBe("duplicate");
    expect(compare({ id: "f", name: "Cigars of Wellington", city: "wellington", state: "FL" }, known)).toMatchObject({ kind: "review", reason: "Same name in the same city" });
  });

  it("same name far away is a different business", () => {
    expect(compare({ id: "f", name: "Cigars of Wellington", lat: 33.749, lng: -84.388 }, known).kind).toBe("none");
  });

  it("a merely similar name next door is flagged, never merged", () => {
    expect(compare({ id: "f", name: "Wellington Cigars & Wine Bar", lat: 26.6618, lng: -80.2685 }, known).kind).toBe("review");
  });
});

describe("findMatch", () => {
  it("prefers a certain duplicate over an earlier review", () => {
    const maybe: Matchable = { id: "m", name: "Cigars of Wellington", city: "Wellington", state: "FL" };
    const r = findMatch({ id: "f", name: "Cigars of Wellington", phone: "5615550101", city: "Wellington", state: "FL" }, [maybe, known]);
    expect(r).toMatchObject({ kind: "duplicate", id: "k1" });
  });
  it("returns none when nothing is close", () => {
    expect(findMatch({ id: "f", name: "Brand New Lounge", city: "Miami" }, [known]).kind).toBe("none");
  });
});

describe("dedupeKey", () => {
  it("is stable across formatting", () => {
    expect(dedupeKey({ name: "A", phone: "(305) 555-0100" })).toBe(dedupeKey({ name: "B", phone: "305-555-0100" }));
    expect(dedupeKey({ name: "The Cigar Merchant", city: "Roswell" })).toBe(dedupeKey({ name: "Cigar Merchant LLC", city: "roswell " }));
    expect(dedupeKey({ name: "X", website: "https://www.xcigars.com/a", city: "Miami" })).toBe("d:xcigars.com|miami");
  });
});

describe("region", () => {
  const sfl = { minLat: 25.1, maxLat: 27.0, minLng: -80.9, maxLng: -80.0 };
  it("validates boxes", () => {
    expect(validateBbox(sfl)).toBeNull();
    expect(validateBbox({ ...sfl, minLat: 28 })).toMatch(/wrong way/);
    expect(validateBbox({ minLat: 48, maxLat: 49, minLng: 2, maxLng: 3 })).toMatch(/outside/);
    expect(validateBbox({ minLat: 25, maxLat: 49, minLng: -125, maxLng: -66 })).toMatch(/too large/);
    expect(validateBbox({ ...sfl, minLat: NaN })).toMatch(/no usable/);
  });
  it("tests membership and pads tiny boxes", () => {
    expect(inBbox(25.76, -80.19, sfl)).toBe(true);
    expect(inBbox(33.7, -84.4, sfl)).toBe(false);
    const p = padBbox({ minLat: 25.76, maxLat: 25.77, minLng: -80.2, maxLng: -80.19 });
    expect(p.maxLat - p.minLat).toBeCloseTo(0.15);
    expect(padBbox(sfl)).toEqual(sfl);
  });
  it("stops AI searches at the caps", () => {
    expect(agentBudget({ wanted: 20, perTerritory: 8, monthlyCap: 150, usedThisMonth: 0 })).toBe(8);
    expect(agentBudget({ wanted: 20, perTerritory: 8, monthlyCap: 150, usedThisMonth: 147 })).toBe(3);
    expect(agentBudget({ wanted: 20, perTerritory: 8, monthlyCap: 150, usedThisMonth: 150 })).toBe(0);
    expect(agentBudget({ wanted: 2, perTerritory: 8, monthlyCap: 150, usedThisMonth: 200 })).toBe(0);
  });
});

describe("parseSimpleRegion", () => {
  it("reads states by name or upper-case code", () => {
    expect(parseSimpleRegion("Georgia")).toEqual({ kind: "state", state: "GA" });
    expect(parseSimpleRegion(" north carolina ")).toEqual({ kind: "state", state: "NC" });
    expect(parseSimpleRegion("FL")).toEqual({ kind: "state", state: "FL" });
    expect(parseSimpleRegion("State of Texas")).toEqual({ kind: "state", state: "TX" });
  });
  it("does not mistake small words for states", () => {
    expect(parseSimpleRegion("in")).toBeNull();
    expect(parseSimpleRegion("or")).toBeNull();
    expect(parseSimpleRegion("Tampa or Orlando")).toBeNull();
  });
  it("reads a city with its state", () => {
    expect(parseSimpleRegion("Savannah, GA")).toEqual({ kind: "city", city: "Savannah", state: "GA" });
    expect(parseSimpleRegion("Savannah Georgia")).toEqual({ kind: "city", city: "Savannah", state: "GA" });
    expect(parseSimpleRegion("St. Petersburg, Florida")).toEqual({ kind: "city", city: "St. Petersburg", state: "FL" });
    expect(parseSimpleRegion("Fort Lauderdale FL")).toEqual({ kind: "city", city: "Fort Lauderdale", state: "FL" });
    expect(parseSimpleRegion("Charlotte North Carolina")).toEqual({ kind: "city", city: "Charlotte", state: "NC" });
  });
  it("reads ZIP codes", () => {
    expect(parseSimpleRegion("33139")).toEqual({ kind: "zip", zip: "33139" });
    expect(parseSimpleRegion("33139-1234")).toEqual({ kind: "zip", zip: "33139" });
  });
  it("leaves fuzzy regions to the AI", () => {
    expect(parseSimpleRegion("South Florida")).toBeNull();
    expect(parseSimpleRegion("Coastal Georgia")).toBeNull();
    expect(parseSimpleRegion("Northern GA")).toBeNull();
    // ...but real state names that start with a direction still work.
    expect(parseSimpleRegion("West Virginia")).toEqual({ kind: "state", state: "WV" });
    expect(parseSimpleRegion("South Carolina")).toEqual({ kind: "state", state: "SC" });
    expect(parseSimpleRegion("20 miles around Savannah")).toBeNull();
    expect(parseSimpleRegion("Tampa Bay")).toBeNull();
    expect(parseSimpleRegion("")).toBeNull();
  });
});

describe("bboxOf", () => {
  it("boxes points and handles none", () => {
    expect(bboxOf([])).toBeNull();
    expect(bboxOf([{ lat: 25, lng: -80 }, { lat: 27, lng: -82 }])).toEqual({ minLat: 25, maxLat: 27, minLng: -82, maxLng: -80 });
  });
});

import { describe, expect, it } from "vitest";
import { cleanEmail, cleanInstagramUrl, cleanPublicUrl, cleanUrlOn, parseProspectUrl } from "./prospect-url";

const link = (s: string) => {
  const r = parseProspectUrl(s);
  if (!r.ok) throw new Error(r.error);
  return r.link;
};
const fails = (s: string) => parseProspectUrl(s).ok === false;

describe("parseProspectUrl", () => {
  it("reads an Instagram profile in any of its forms", () => {
    expect(link("https://www.instagram.com/smoke.ring/?hl=en")).toMatchObject({
      kind: "instagram",
      instagramHandle: "smoke.ring",
      url: "https://www.instagram.com/smoke.ring/",
    });
    expect(link("instagram.com/smoke_ring").instagramHandle).toBe("smoke_ring");
    expect(link("https://instagram.com/stories/smokering/123").instagramHandle).toBe("smokering");
  });
  it("turns away Instagram links that aren't a profile", () => {
    expect(fails("https://www.instagram.com/p/Cabc123/")).toBe(true);
    expect(fails("https://www.instagram.com/reel/Cabc123/")).toBe(true);
    expect(fails("https://www.instagram.com/explore/tags/cigars/")).toBe(true);
  });
  it("reads the name and the place's own pin from a Google Maps link", () => {
    const l = link(
      "https://www.google.com/maps/place/Smoke+Ring+Cigar+Lounge/@32.0801,-81.0952,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d32.0809!4d-81.0912",
    );
    expect(l).toMatchObject({ kind: "google_maps", placeName: "Smoke Ring Cigar Lounge", lat: 32.0809, lng: -81.0912 });
  });
  it("decodes accents and falls back to the map center when there is no pin", () => {
    const l = link("https://www.google.com/maps/place/Caf%C3%A9+Cubano/@25.7617,-80.1918,15z");
    expect(l.placeName).toBe("Café Cubano");
    expect(l.lat).toBe(25.7617);
  });
  it("flags short Google links, which say nothing until followed", () => {
    expect(link("https://maps.app.goo.gl/AbCdEf123")).toMatchObject({ kind: "google_maps", short: true });
    expect(link("https://g.co/kgs/abc").short).toBe(true);
  });
  it("asks for the Maps link when given a Google search link", () => {
    expect(fails("https://www.google.com/search?q=smoke+ring")).toBe(true);
  });
  it("recognizes Facebook, Yelp and ordinary websites", () => {
    expect(link("https://m.facebook.com/smokering").kind).toBe("facebook");
    expect(link("https://www.yelp.com/biz/smoke-ring-savannah").kind).toBe("yelp");
    expect(link("smokeringlounge.com/contact")).toMatchObject({
      kind: "website",
      url: "https://smokeringlounge.com/contact",
      host: "smokeringlounge.com",
    });
  });
  it("refuses anything that isn't a public web address", () => {
    for (const bad of [
      "",
      "not a link",
      "ftp://example.org/file",
      "javascript:alert(1)",
      "http://localhost:3000",
      "http://192.168.1.10/admin",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "http://intranet/",
      "http://db.internal/",
      "https://user:pass@shop.com/",
    ]) {
      expect(fails(bad), bad).toBe(true);
    }
  });
});

describe("cleaning what the AI returns", () => {
  it("keeps public links and drops the rest", () => {
    expect(cleanPublicUrl("smokeringlounge.com.")).toBe("https://smokeringlounge.com/");
    expect(cleanPublicUrl("http://localhost/x")).toBeNull();
    expect(cleanPublicUrl(null)).toBeNull();
    expect(cleanPublicUrl("n/a")).toBeNull();
  });
  it("keeps a social link only when it is on that network", () => {
    expect(cleanUrlOn("https://www.facebook.com/smokering", "facebook.com")).toBe("https://www.facebook.com/smokering");
    expect(cleanUrlOn("https://evil.example.org/facebook.com", "facebook.com")).toBeNull();
    expect(cleanUrlOn("https://www.yelp.com/biz/x", "facebook.com")).toBeNull();
  });
  it("normalizes Instagram handles and links, and rejects posts", () => {
    expect(cleanInstagramUrl("@smoke.ring")).toBe("https://www.instagram.com/smoke.ring/");
    expect(cleanInstagramUrl("https://instagram.com/smoke.ring?x=1")).toBe("https://www.instagram.com/smoke.ring/");
    expect(cleanInstagramUrl("https://instagram.com/p/abc/")).toBeNull();
    expect(cleanInstagramUrl("")).toBeNull();
  });
  it("accepts only real-looking email addresses", () => {
    expect(cleanEmail(" Info@SmokeRing.com ")).toBe("info@smokering.com");
    expect(cleanEmail("not available")).toBeNull();
    expect(cleanEmail("a@b")).toBeNull();
  });
});

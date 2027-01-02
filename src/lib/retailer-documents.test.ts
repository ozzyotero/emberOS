import { describe, expect, it } from "vitest";
import { cleanFileName, isDocumentKind, onFileFrom, sizeText, sniffDocument } from "./retailer-documents";

const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0]);

describe("sniffDocument", () => {
  it("knows a PDF, a JPEG and a PNG by their first bytes", () => {
    expect(sniffDocument(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))?.ext).toBe("pdf");
    expect(sniffDocument(bytes(0xff, 0xd8, 0xff, 0xe0))?.contentType).toBe("image/jpeg");
    expect(sniffDocument(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.ext).toBe("png");
  });

  it("refuses everything else, whatever it is called", () => {
    expect(sniffDocument(new TextEncoder().encode("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(sniffDocument(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffDocument(bytes(0x4d, 0x5a))).toBeNull(); // Windows program
    expect(sniffDocument(bytes(0x50, 0x4b, 0x03, 0x04))).toBeNull(); // zip / Word file
    expect(sniffDocument(new Uint8Array([0x25, 0x50]))).toBeNull();
  });
});

describe("cleanFileName", () => {
  it("drops paths and odd characters and uses the real extension", () => {
    expect(cleanFileName("../../etc/passwd.exe", "pdf")).toBe("passwd.pdf");
    expect(cleanFileName("C:\\Users\\me\\Licencia de Tabaco 2027.PDF", "pdf")).toBe("Licencia de Tabaco 2027.pdf");
    expect(cleanFileName('<img src=x onerror="1">.png', "png")).toBe("img src x onerror 1.png");
    expect(cleanFileName("", "jpg")).toBe("document.jpg");
    expect(cleanFileName("a".repeat(300) + ".jpg", "jpg")).toHaveLength(84);
  });
});

describe("onFileFrom", () => {
  it("keeps the newest of each kind and ignores unknown kinds", () => {
    const r = onFileFrom([
      { kind: "tobacco-license", createdAt: new Date("2027-01-01T10:00:00Z") },
      { kind: "tobacco-license", createdAt: new Date("2027-03-01T10:00:00Z") },
      { kind: "passport", createdAt: new Date("2027-02-01T10:00:00Z") },
    ]);
    expect(r).toEqual({ "tobacco-license": "2027-03-01T10:00:00.000Z" });
    expect(onFileFrom([])).toEqual({});
  });
});

describe("small helpers", () => {
  it("checks kinds and words sizes", () => {
    expect(isDocumentKind("resale-certificate")).toBe(true);
    expect(isDocumentKind("passport")).toBe(false);
    expect(sizeText(400)).toBe("1 KB");
    expect(sizeText(250_000)).toBe("244 KB");
    expect(sizeText(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});

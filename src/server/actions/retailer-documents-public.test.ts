import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Map([["x-forwarded-for", "203.0.113.9"]]) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRate: vi.fn(async () => ({ success: true })) }));
const m = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  db: {
    retailerDocument: { count: vi.fn(), create: vi.fn() },
    prospectActivity: { create: vi.fn() },
  },
  server: {
    DOCUMENTS_BUCKET: "retailer-documents",
    documentStorageReady: vi.fn(() => true),
    ensureDeviceHash: vi.fn(async () => "devhash"),
    ensureDocumentsBucket: vi.fn(async () => true),
    prospectIdForCode: vi.fn(async (c: string | null) => (c === "abc2345" ? "p1" : null)),
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: m.db }));
vi.mock("@/server/retailer-documents", () => m.server);
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({ storage: { from: () => ({ upload: m.upload, remove: m.remove }) } }),
}));

import { uploadRetailerDocument } from "./retailer-documents-public";

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x0a]);
const form = (over: { kind?: string; file?: File | null; code?: string } = {}) => {
  const fd = new FormData();
  fd.append("kind", over.kind ?? "tobacco-license");
  const file = over.file === undefined ? new File([PDF], "../My License.pdf", { type: "application/pdf" }) : over.file;
  if (file) fd.append("file", file);
  if (over.code) fd.append("code", over.code);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  m.server.documentStorageReady.mockReturnValue(true);
  m.server.ensureDocumentsBucket.mockResolvedValue(true);
  m.upload.mockResolvedValue({ error: null });
  m.remove.mockResolvedValue({ error: null });
  m.db.retailerDocument.count.mockResolvedValue(0);
  m.db.retailerDocument.create.mockResolvedValue({ createdAt: new Date("2027-01-02T12:00:00Z") });
  m.db.prospectActivity.create.mockResolvedValue({});
});

describe("uploadRetailerDocument", () => {
  it("stores a PDF privately under a random name and ties it to the account and the browser", async () => {
    const r = await uploadRetailerDocument(form({ code: "abc2345" }));
    expect(r).toEqual({ ok: true, kind: "tobacco-license", uploadedAt: "2027-01-02T12:00:00.000Z" });
    const [path, , opts] = m.upload.mock.calls[0];
    expect(path).toMatch(/^tobacco-license\/\d{4}\/[a-f0-9]{32}\.pdf$/);
    expect(opts).toEqual({ contentType: "application/pdf", upsert: false });
    expect(m.db.retailerDocument.create.mock.calls[0][0].data).toMatchObject({
      kind: "tobacco-license",
      prospectId: "p1",
      deviceHash: "devhash",
      fileName: "My License.pdf",
      contentType: "application/pdf",
      byteSize: PDF.length,
    });
    expect(m.db.prospectActivity.create).toHaveBeenCalledOnce();
    expect(JSON.stringify(r)).not.toContain(path);
  });

  it("takes an upload with no account link", async () => {
    const r = await uploadRetailerDocument(form({ kind: "resale-certificate" }));
    expect(r.ok).toBe(true);
    expect(m.db.retailerDocument.create.mock.calls[0][0].data.prospectId).toBeNull();
    expect(m.db.prospectActivity.create).not.toHaveBeenCalled();
  });

  it("refuses a wrong kind, no file, a file that isn't a PDF or photo, and one that is too big", async () => {
    expect((await uploadRetailerDocument(form({ kind: "passport" }))).ok).toBe(false);
    expect((await uploadRetailerDocument(form({ file: null }))).ok).toBe(false);
    const html = new File(["<html><script>1</script></html>"], "license.pdf", { type: "application/pdf" });
    expect(await uploadRetailerDocument(form({ file: html }))).toEqual({
      ok: false,
      error: "Use a PDF, or a JPG or PNG photo of the document.",
    });
    const big = new File([new Uint8Array(6 * 1024 * 1024 + 1)], "big.pdf");
    expect((await uploadRetailerDocument(form({ file: big }))).ok).toBe(false);
    expect(m.upload).not.toHaveBeenCalled();
    expect(m.db.retailerDocument.create).not.toHaveBeenCalled();
  });

  it("stops at the daily caps", async () => {
    m.db.retailerDocument.count.mockResolvedValueOnce(8).mockResolvedValueOnce(8);
    expect((await uploadRetailerDocument(form())).ok).toBe(false);
    m.db.retailerDocument.count.mockResolvedValueOnce(0).mockResolvedValueOnce(150);
    expect((await uploadRetailerDocument(form())).ok).toBe(false);
    expect(m.upload).not.toHaveBeenCalled();
  });

  it("won't store anything if the private bucket isn't available", async () => {
    m.server.ensureDocumentsBucket.mockResolvedValue(false);
    expect((await uploadRetailerDocument(form())).ok).toBe(false);
    expect(m.upload).not.toHaveBeenCalled();
  });

  it("deletes the file again if the record can't be saved", async () => {
    m.db.retailerDocument.create.mockRejectedValueOnce(new Error("db down"));
    const r = await uploadRetailerDocument(form());
    expect(r.ok).toBe(false);
    expect(m.remove).toHaveBeenCalledWith([m.upload.mock.calls[0][0]]);
    expect(!r.ok && r.error).not.toContain("db down");
  });
});

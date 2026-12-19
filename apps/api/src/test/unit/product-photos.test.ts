import { describe, it, expect } from "@jest/globals";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  detectPhotoType,
  isPhotoRejectReason,
  movedOrder,
  photoLimitRefusal,
  sanitizePhoto,
  PHOTO_MAX_BYTES,
  PHOTOS_PER_PRODUCT,
} from "@ride/db/photos";
import { GcsPhotoStore, isPhotoKey, LocalDiskPhotoStore, newPhotoKey, photoStoreFromEnv } from "@ride/db/photo-store";

/**
 * Product photo uploads (backlog R3; threat model UP-1 to UP-3): the type comes from the
 * bytes, the size is capped, metadata is removed, and the stores refuse what they should.
 * Files are built by hand so the exact bytes under test are visible.
 */

function jpeg(...segments: Buffer[]): Buffer {
  const seg = (marker: number, payload: Buffer) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([head, payload]);
  };
  const sos = seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0]));
  const exif = seg(0xe1, Buffer.from("Exif\0\0GPSLatitude -26.2041 the cook's home"));
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, exif, sos, Buffer.from("IMAGEDATA"), Buffer.from([0xff, 0xd9])]);
}

function riffChunk(fourcc: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(fourcc, 0, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

function webp(...chunks: Buffer[]): Buffer {
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  head.write("WEBP", 8, "latin1");
  return Buffer.concat([head, body]);
}

/** An extended WebP header with the EXIF and XMP flags set (and alpha, which must survive). */
function vp8x(flags = 0x08 | 0x04 | 0x10): Buffer {
  const data = Buffer.alloc(10);
  data[0] = flags;
  return riffChunk("VP8X", data);
}

const vp8 = riffChunk("VP8 ", Buffer.from("COMPRESSEDIMAGE"));
const exifChunk = riffChunk("EXIF", Buffer.from("GPSLatitude -26.2041"));
const xmpChunk = riffChunk("XMP ", Buffer.from("<x:creator>Jane Cook</x:creator>"));

describe("the photo's type", () => {
  it("is read from the bytes: JPEG, PNG and WebP", () => {
    expect(detectPhotoType(jpeg())).toBe("image/jpeg");
    expect(detectPhotoType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(detectPhotoType(webp(vp8))).toBe("image/webp");
  });

  it.each([
    ["an HTML page named pap.jpg", Buffer.from("<html><script>alert(1)</script></html>")],
    ["an SVG, which can carry script", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
    ["a GIF", Buffer.from("GIF89a\x01\x00\x01\x00")],
    ["a PDF", Buffer.from("%PDF-1.7\n")],
    ["a RIFF file that is not WebP (a WAV)", Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ")],
  ])("refuses %s, whatever its name says", (_label, bytes) => {
    expect(detectPhotoType(bytes)).toBeNull();
    const result = sanitizePhoto(bytes);
    expect(result).toEqual({ ok: false, reason: "The photo must be a JPEG, PNG or WebP image" });
  });
});

describe("the photo's size", () => {
  it("is at most 2 MB", () => {
    expect(PHOTO_MAX_BYTES).toBe(2 * 1024 * 1024);
    const tooBig = Buffer.concat([jpeg(), Buffer.alloc(PHOTO_MAX_BYTES)]);
    expect(sanitizePhoto(tooBig)).toEqual({ ok: false, reason: "Each photo must be 2 MB or smaller" });
  });

  it("refuses an empty file", () => {
    expect(sanitizePhoto(Buffer.alloc(0))).toEqual({ ok: false, reason: "The photo file is empty" });
  });
});

describe("a photo's metadata", () => {
  it("is removed from a JPEG", () => {
    const result = sanitizePhoto(jpeg());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bytes.toString("latin1")).not.toContain("GPSLatitude");
    expect(result.bytes.toString("latin1")).toContain("IMAGEDATA");
    expect(result.removed).toEqual(["APP1"]);
  });

  it("is removed from a WebP, with its flags cleared and the RIFF size rewritten", () => {
    const result = sanitizePhoto(webp(vp8x(), vp8, exifChunk, xmpChunk));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const text = result.bytes.toString("latin1");
    for (const leak of ["GPSLatitude", "-26.2041", "Jane Cook", "EXIF", "XMP "]) expect(text).not.toContain(leak);
    expect(text).toContain("COMPRESSEDIMAGE");
    expect(result.bytes.readUInt32LE(4)).toBe(result.bytes.length - 8);
    expect(result.bytes[20]).toBe(0x10); // only the alpha flag is left
    expect(result.removed).toEqual(["EXIF", "XMP"]);
    expect(result.type).toBe("image/webp");
  });

  it("leaves a plain WebP as it was", () => {
    const plain = webp(vp8);
    const result = sanitizePhoto(plain);
    expect(result.ok && result.bytes.equals(plain)).toBe(true);
  });

  it.each([
    ["an animated WebP", webp(vp8x(0x02), vp8)],
    ["a WebP with no image in it", webp(vp8x(0))],
    ["a WebP with a chunk this does not know", webp(vp8, riffChunk("ZZZZ", Buffer.from("??")))],
    ["a WebP whose RIFF size lies", Buffer.concat([webp(vp8), Buffer.from("TRAILING")])],
    ["a truncated JPEG", jpeg().subarray(0, 12)],
  ])("refuses %s", (_label, bytes) => {
    const result = sanitizePhoto(bytes);
    expect(result.ok).toBe(false);
  });
});

describe("the number of photos", () => {
  it("is up to five per product", () => {
    expect(PHOTOS_PER_PRODUCT).toBe(5);
    expect(photoLimitRefusal(4)).toBeNull();
    expect(photoLimitRefusal(5)).toMatch(/up to 5 photos/);
  });
});

describe("ordering photos", () => {
  const ids = ["a", "b", "c"];
  it("moves one up or down", () => {
    expect(movedOrder(ids, "b", "up")).toEqual(["b", "a", "c"]);
    expect(movedOrder(ids, "b", "down")).toEqual(["a", "c", "b"]);
  });
  it("refuses to move past either end, or a photo that is not there", () => {
    expect(movedOrder(ids, "a", "up")).toBeNull();
    expect(movedOrder(ids, "c", "down")).toBeNull();
    expect(movedOrder(ids, "z", "up")).toBeNull();
  });
});

describe("reject reasons", () => {
  it("are a fixed list", () => {
    expect(isPhotoRejectReason("PERSON")).toBe(true);
    expect(isPhotoRejectReason("toString")).toBe(false);
    expect(isPhotoRejectReason("anything the admin typed")).toBe(false);
  });
});

describe("storage keys", () => {
  it("are made by us, never from the upload's name", () => {
    const key = newPhotoKey("prod-pap-vleis", "image/webp");
    expect(key).toMatch(/^products\/prod-pap-vleis\/[a-f0-9]{32}\.webp$/);
    expect(isPhotoKey(key)).toBe(true);
  });

  it.each(["products/../../etc/passwd", "products/p/../x.jpg", "products/p/abc.jpg", "/abs/path.jpg", "products/p/" + "a".repeat(32) + ".svg"])(
    "refuses %s",
    (key) => expect(isPhotoKey(key)).toBe(false),
  );

  it("cannot be formed from a product id with a path in it", () => {
    expect(() => newPhotoKey("../etc", "image/jpeg")).toThrow();
  });
});

describe("the local-disk photo store", () => {
  it("refuses to start in production", () => {
    expect(() => new LocalDiskPhotoStore("/tmp/x", { NODE_ENV: "production" })).toThrow(/development only/);
    expect(() => photoStoreFromEnv({ NODE_ENV: "production", PHOTO_STORE: "local" })).toThrow(/development only/);
  });

  it("is off in production when nothing is configured", () => {
    expect(photoStoreFromEnv({ NODE_ENV: "production" })).toBeNull();
  });

  it("writes, reads and deletes, and never overwrites", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "photos-"));
    const store = new LocalDiskPhotoStore(root, { NODE_ENV: "test" });
    const key = newPhotoKey("prod-1", "image/jpeg");
    await store.put(key, Buffer.from("one"));
    expect(readFileSync(path.join(root, ...key.split("/"))).toString()).toBe("one");
    await expect(store.put(key, Buffer.from("two"))).rejects.toThrow();
    expect((await store.get(key))?.toString()).toBe("one");
    await store.remove(key);
    expect(await store.get(key)).toBeNull();
    await expect(store.get("products/../../secret.jpg")).rejects.toThrow("Not a photo key");
  });
});

describe("the Cloud Storage photo store (CONFIGURED, never run against a bucket)", () => {
  it("uploads without overwriting, with a bearer token, to the private bucket's JSON API", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fake = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(null, { status: 200 });
    };
    const store = new GcsPhotoStore("ride-photos-demo", fake, async () => "token-1");
    const key = newPhotoKey("prod-1", "image/png");
    await store.put(key, Buffer.from("png"), "image/png");
    expect(calls[0]!.url).toContain("/upload/storage/v1/b/ride-photos-demo/o?uploadType=media");
    expect(calls[0]!.url).toContain("ifGenerationMatch=0");
    expect(calls[0]!.url).toContain(encodeURIComponent(key));
    expect((calls[0]!.init!.headers as Record<string, string>).Authorization).toBe("Bearer token-1");
  });

  it("answers null for a missing object and treats deleting one as done", async () => {
    const store = new GcsPhotoStore("ride-photos-demo", async () => new Response("no", { status: 404 }), async () => "t");
    const key = newPhotoKey("prod-1", "image/jpeg");
    expect(await store.get(key)).toBeNull();
    await expect(store.remove(key)).resolves.toBeUndefined();
  });

  it("needs a bucket when chosen", () => {
    expect(() => photoStoreFromEnv({ PHOTO_STORE: "gcs" })).toThrow(/PHOTO_BUCKET/);
    expect(() => photoStoreFromEnv({ PHOTO_STORE: "s3" })).toThrow(/Unknown PHOTO_STORE/);
  });
});

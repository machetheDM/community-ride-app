import { createHash } from "node:crypto";
import { stripJpeg, stripPng } from "./poster";

/**
 * Checks and cleans a product photo before it is stored (backlog R3; threat model UP-1 to
 * UP-3). The rules a store's upload must meet:
 *
 * - **Type from the bytes.** JPEG, PNG or WebP, read from the file's own first bytes. The
 *   file name and the browser's `Content-Type` are never trusted: a script renamed
 *   `pap.jpg` is refused here.
 * - **Size.** At most 2 MB, checked before anything is parsed.
 * - **Metadata removed.** A phone photo carries EXIF: often where it was taken, which for a
 *   home kitchen is someone's home address. JPEG and PNG go through the poster's stripping
 *   (`poster.ts`); WebP drops its EXIF and XMP chunks here. Nothing is decoded or
 *   re-encoded, and a file whose structure does not parse is refused rather than passed on.
 *
 * Pure: no database, no storage. The portal calls it before writing a byte anywhere.
 */

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTOS_PER_PRODUCT = 5;

export type PhotoType = "image/jpeg" | "image/png" | "image/webp";
export const PHOTO_TYPES: readonly PhotoType[] = ["image/jpeg", "image/png", "image/webp"];

export type PhotoResult =
  | { ok: true; bytes: Buffer; type: PhotoType; sha256: string; removed: string[] }
  | { ok: false; reason: string };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The type from the file's own first bytes; null for anything else. */
export function detectPhotoType(bytes: Buffer): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** The file extension a stored photo gets, from its checked type, never from the upload's name. */
export function photoExtension(type: PhotoType): string {
  return type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
}

const WEBP_DROP = new Set(["EXIF", "XMP "]);
const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"]);
const VP8X_EXIF = 0x08;
const VP8X_XMP = 0x04;
const VP8X_ANIMATION = 0x02;

/**
 * WebP: a RIFF container of chunks. Keeps the image data (VP8, VP8L), alpha, the colour
 * profile and the extended header; drops EXIF and XMP and clears their flags in the header.
 * An animation is refused (a product photo is one picture), and so is any chunk this does
 * not know, rather than passing on something it cannot vouch for.
 */
export function stripWebp(bytes: Buffer): { bytes: Buffer; removed: string[] } | null {
  if (bytes.length < 20) return null;
  const riffSize = bytes.readUInt32LE(4);
  if (riffSize + 8 !== bytes.length) return null;

  const kept: Buffer[] = [];
  const removed: string[] = [];
  let sawImage = false;
  let i = 12;
  while (i < bytes.length) {
    if (i + 8 > bytes.length) return null;
    const fourcc = bytes.subarray(i, i + 4).toString("latin1");
    const size = bytes.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2); // chunks are padded to an even length
    if (end > bytes.length) return null;
    if (WEBP_DROP.has(fourcc)) {
      removed.push(fourcc.trim());
    } else if (WEBP_KEEP.has(fourcc)) {
      if (fourcc === "VP8 " || fourcc === "VP8L") sawImage = true;
      if (fourcc === "VP8X") {
        if (size < 10) return null;
        const chunk = Buffer.from(bytes.subarray(i, end));
        if (chunk[8]! & VP8X_ANIMATION) return null;
        chunk[8] = chunk[8]! & ~(VP8X_EXIF | VP8X_XMP);
        kept.push(chunk);
      } else {
        kept.push(bytes.subarray(i, end));
      }
    } else {
      return null;
    }
    i = end;
  }
  if (!sawImage) return null;

  const body = Buffer.concat(kept);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(body.length + 4, 4);
  header.write("WEBP", 8, "latin1");
  return { bytes: Buffer.concat([header, body]), removed };
}

export function sanitizePhoto(input: Buffer): PhotoResult {
  if (input.length === 0) return { ok: false, reason: "The photo file is empty" };
  if (input.length > PHOTO_MAX_BYTES) return { ok: false, reason: "Each photo must be 2 MB or smaller" };
  const type = detectPhotoType(input);
  if (!type) return { ok: false, reason: "The photo must be a JPEG, PNG or WebP image" };

  const stripped = type === "image/jpeg" ? stripJpeg(input) : type === "image/png" ? stripPng(input) : stripWebp(input);
  if (!stripped) return { ok: false, reason: "The photo file is damaged, animated or not a real image" };

  return {
    ok: true,
    bytes: stripped.bytes,
    type,
    sha256: createHash("sha256").update(stripped.bytes).digest("hex"),
    removed: stripped.removed,
  };
}

/**
 * Whether a product may take another photo: PENDING and APPROVED photos count, rejected
 * and removed ones do not. The portal checks it under the product's lock, so two uploads at
 * once cannot both take the fifth place.
 */
export function photoLimitRefusal(activeCount: number): string | null {
  return activeCount >= PHOTOS_PER_PRODUCT
    ? `A product can have up to ${PHOTOS_PER_PRODUCT} photos. Remove one first.`
    : null;
}

/** Why an admin turned a photo down. A fixed list, so the store sees a reason it can act on. */
export const PHOTO_REJECT_REASONS = {
  PERSON: "Shows a person. Photos of people are personal information; show only the food.",
  NOT_PRODUCT: "Does not show this product.",
  QUALITY: "Too dark, blurred or cut off.",
  TEXT_OR_LOGO: "Carries another business's name, logo or contact details.",
} as const;
export type PhotoRejectReason = keyof typeof PHOTO_REJECT_REASONS;

export function isPhotoRejectReason(value: unknown): value is PhotoRejectReason {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PHOTO_REJECT_REASONS, value);
}

/**
 * The new order of a product's photos after moving one up or down: a list of ids, the
 * first shown on the menu. Returns null when the photo is not in the list or cannot move
 * that way.
 */
export function movedOrder(ids: readonly string[], photoId: string, direction: "up" | "down"): string[] | null {
  const index = ids.indexOf(photoId);
  if (index < 0) return null;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= ids.length) return null;
  const next = [...ids];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/**
 * Why an admin will not show a person's own photo to the people on their jobs (threat model PP-6).
 * The person reads it as the end of "We cannot show this photo:", so it says what to do instead.
 */
export const PROFILE_PHOTO_REFUSALS = {
  NOT_CLEAR: "your face is not clear in it. Take one from the front, in good light.",
  NOT_THEM: "it does not look like a photo of you alone.",
  CHILD: "a child is in it.",
  OFFENSIVE: "it could offend or frighten the people on your jobs.",
  TEXT: "it carries a phone number, an advert or other words.",
} as const;
export type ProfilePhotoRefusal = keyof typeof PROFILE_PHOTO_REFUSALS;

export function isProfilePhotoRefusal(value: unknown): value is ProfilePhotoRefusal {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PROFILE_PHOTO_REFUSALS, value);
}

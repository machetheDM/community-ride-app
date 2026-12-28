import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { photoExtension, type PhotoType } from "./photos";

/**
 * Where photos' bytes live: products (backlog R3), errands and people's own profile photos. Two implementations behind one interface:
 *
 * - **GcsPhotoStore**, Google Cloud Storage. CONFIGURED only: the bucket exists but no
 *   service runs, so it has never written to it. It signs with Application Default Credentials, never
 *   a key file (as FCM does, threat model PU-2), and the bucket it expects is private, with
 *   public access prevention enforced (`infra/gcp/photos.tf`).
 * - **LocalDiskPhotoStore**, a folder on the developer's laptop. It refuses to start when
 *   NODE_ENV is `production`: a Cloud Run instance's disk is gone at the next restart.
 *
 * Neither ever hands out a public address. Customers get approved photos through the API
 * (`/api/product-photos/[id]`), which checks the photo's state on every request; the portal
 * serves pending ones to the store that owns them and to admins only.
 */
export interface PhotoStore {
  readonly kind: "local" | "gcs";
  put(key: string, bytes: Buffer, contentType: PhotoType): Promise<void>;
  /** The bytes, or null when there is no such object. */
  get(key: string): Promise<Buffer | null>;
  /** Deletes the object; deleting one that is already gone is not an error. */
  remove(key: string): Promise<void>;
}

/**
 * products/<product id>/<32 hex>.<ext>, or errands/<errand id>/<32 hex>.<ext> for till slips
 * and scripts (ADR 0017), or people/<user id>/<32 hex>.<ext> for a person's own profile photo:
 * nothing from the upload's name ever reaches a key.
 */
const KEY_PATTERN = /^(products|errands|people)\/[A-Za-z0-9_-]{1,64}\/[a-f0-9]{32}\.(jpg|png|webp)$/;

export function isPhotoKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export function newPhotoKey(productId: string, type: PhotoType): string {
  const key = `products/${productId}/${randomBytes(16).toString("hex")}.${photoExtension(type)}`;
  if (!isPhotoKey(key)) throw new Error("Product id cannot form a photo key");
  return key;
}

/** A key for an errand's till slip or script photo. */
export function newErrandPhotoKey(errandId: string, type: PhotoType): string {
  const key = `errands/${errandId}/${randomBytes(16).toString("hex")}.${photoExtension(type)}`;
  if (!isPhotoKey(key)) throw new Error("Errand id cannot form a photo key");
  return key;
}

/** A key for a person's own profile photo. */
export function newProfilePhotoKey(userId: string, type: PhotoType): string {
  const key = `people/${userId}/${randomBytes(16).toString("hex")}.${photoExtension(type)}`;
  if (!isPhotoKey(key)) throw new Error("User id cannot form a photo key");
  return key;
}

function checkKey(key: string): void {
  if (!isPhotoKey(key)) throw new Error("Not a photo key");
}

export class LocalDiskPhotoStore implements PhotoStore {
  readonly kind = "local" as const;

  constructor(
    private readonly root: string,
    env: Record<string, string | undefined> = process.env,
  ) {
    if (env.NODE_ENV === "production") {
      throw new Error("The local-disk photo store is for development only; set PHOTO_STORE=gcs in production");
    }
  }

  private file(key: string): string {
    checkKey(key);
    return path.join(this.root, ...key.split("/"));
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: "wx" }); // never overwrites: keys are new each time
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.file(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await rm(this.file(key), { force: true });
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
type TokenSource = () => Promise<string>;

const GCS_SCOPE = "https://www.googleapis.com/auth/devstorage.read_write";

async function adcToken(): Promise<string> {
  const { GoogleAuth } = await import("google-auth-library");
  const auth = new GoogleAuth({ scopes: [GCS_SCOPE] });
  const token = await auth.getAccessToken();
  if (!token) throw new Error("No access token from Application Default Credentials");
  return token;
}

/** Cloud Storage over its JSON API. CONFIGURED: never run against a real bucket. */
export class GcsPhotoStore implements PhotoStore {
  readonly kind = "gcs" as const;

  constructor(
    private readonly bucket: string,
    private readonly fetchFn: Fetch = (input, init) => fetch(input, init),
    private readonly token: TokenSource = adcToken,
  ) {
    if (!/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error("Not a Cloud Storage bucket name");
  }

  private object(key: string): string {
    checkKey(key);
    return `https://storage.googleapis.com/storage/v1/b/${this.bucket}/o/${encodeURIComponent(key)}`;
  }

  async put(key: string, bytes: Buffer, contentType: PhotoType): Promise<void> {
    checkKey(key);
    const url =
      `https://storage.googleapis.com/upload/storage/v1/b/${this.bucket}/o` +
      `?uploadType=media&name=${encodeURIComponent(key)}&ifGenerationMatch=0`;
    const res = await this.fetchFn(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": contentType },
      body: new Uint8Array(bytes),
    });
    if (!res.ok) throw new Error(`Cloud Storage refused the upload (${res.status})`);
  }

  async get(key: string): Promise<Buffer | null> {
    const res = await this.fetchFn(`${this.object(key)}?alt=media`, {
      headers: { Authorization: `Bearer ${await this.token()}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Cloud Storage refused the read (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    const res = await this.fetchFn(this.object(key), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${await this.token()}` },
    });
    if (!res.ok && res.status !== 404) throw new Error(`Cloud Storage refused the delete (${res.status})`);
  }
}

/**
 * The photo store this process uses, from its environment:
 *
 * - `PHOTO_STORE=gcs` with `PHOTO_BUCKET`: Cloud Storage.
 * - Otherwise, outside production: the local folder `PHOTO_STORE_DIR`, by default
 *   `.photo-store` at the repository root (each app and the seed run two folders below it).
 * - Otherwise null: photos are off, uploads say so and the API serves none. Asking for the
 *   local store in production throws.
 */
export function photoStoreFromEnv(env: Record<string, string | undefined> = process.env): PhotoStore | null {
  const kind = env.PHOTO_STORE?.trim();
  if (kind === "gcs") {
    const bucket = env.PHOTO_BUCKET?.trim();
    if (!bucket) throw new Error("PHOTO_STORE=gcs needs PHOTO_BUCKET");
    return new GcsPhotoStore(bucket);
  }
  if (kind && kind !== "local") throw new Error(`Unknown PHOTO_STORE: ${kind}`);
  if (!kind && env.NODE_ENV === "production") return null;
  const root = env.PHOTO_STORE_DIR?.trim() || path.resolve(process.cwd(), "../../.photo-store");
  return new LocalDiskPhotoStore(root, env);
}

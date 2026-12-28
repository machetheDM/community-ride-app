import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";
import { isPhotoKey, newProfilePhotoKey } from "@ride/db/photo-store";
import { photoVersion } from "@/lib/profile-photo";

const root = path.resolve(__dirname, "../../../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");

describe("a profile photo's key", () => {
  it("is in the person's own folder and random", () => {
    const key = newProfilePhotoKey("user1", "image/png");
    expect(key).toMatch(/^people\/user1\/[a-f0-9]{32}\.png$/);
    expect(isPhotoKey(key)).toBe(true);
    expect(newProfilePhotoKey("user1", "image/png")).not.toBe(key);
  });

  it("cannot be formed from an id that is a path", () => {
    expect(() => newProfilePhotoKey("../errands/x", "image/png")).toThrow();
  });

  it("leaves the API only as a version, which opens nothing", () => {
    const key = newProfilePhotoKey("user1", "image/jpeg");
    const version = photoVersion(key)!;
    expect(key).toContain(version);
    expect(version).not.toContain("user1");
    expect(isPhotoKey(version)).toBe(false);
    for (const other of [null, "", "https://example.test/x.jpg", "errands/a/0123456789abcdef0123456789abcdef.jpg"]) expect(photoVersion(other)).toBeNull();
  });
});

describe("the answers about a job", () => {
  it("never read the photo's key, so they cannot send it", () => {
    expect(read("apps/api/src/lib/views.ts")).not.toContain("avatar");
  });
});

describe("the photo in the apps", () => {
  it("can be changed on both profiles, and by an Errand Agent, who has no profile tab", () => {
    for (const screen of ["customer-app/app/(tabs)/profile.tsx", "driver-app/app/(tabs)/profile.tsx", "driver-app/app/shopper/index.tsx"]) {
      expect(read(`apps/${screen}`)).toContain("<ProfilePhoto />");
    }
  });

  it("asks the camera for no location, and is kept out of the phone's storage", () => {
    const lib = read("apps/customer-app/lib/profile-photo.ts");
    expect(lib).toContain("exif: false");
    expect(lib).not.toMatch(/SecureStore|AsyncStorage/);
  });
});

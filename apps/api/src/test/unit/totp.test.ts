import { describe, expect, it } from "@jest/globals";
import { base32Decode, base32Encode, matchTotp, newTotpSecret, otpauthUri, totpAt, totpStep } from "@ride/db/totp";

/** The RFCs' own secret, "12345678901234567890", in base32. */
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("authenticator app codes", () => {
  it("match RFC 6238's SHA-1 test vectors, in their last six digits", () => {
    const vectors: [number, string][] = [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
      [20000000000, "353130"],
    ];
    for (const [seconds, code] of vectors) expect(totpAt(RFC_SECRET, totpStep(seconds * 1000))).toBe(code);
  });

  it("match RFC 4226's test vectors for the first ten counters", () => {
    const codes = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expect(codes.map((_, counter) => totpAt(RFC_SECRET, counter))).toEqual(codes);
  });

  it("are taken 30 seconds early or late, and no more", () => {
    const now = 1_800_000_000_000;
    const step = totpStep(now);
    for (const d of [-1, 0, 1]) expect(matchTotp(RFC_SECRET, totpAt(RFC_SECRET, step + d), now)).toBe(step + d);
    for (const d of [-2, 2]) expect(matchTotp(RFC_SECRET, totpAt(RFC_SECRET, step + d), now)).toBeNull();
  });

  it("are exactly six digits", () => {
    for (const code of ["", "12345", "1234567", "12345a", "१२३४५६"]) expect(matchTotp(RFC_SECRET, code, 0)).toBeNull();
  });
});

describe("a new secret", () => {
  it("is 160 random bits in the base32 the apps read, different each time", () => {
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(newTotpSecret()).not.toBe(secret);
  });

  it("survives base32 both ways at every length", () => {
    // RFC 4648 section 10, without the padding the apps do not want.
    expect(["f", "fo", "foo", "foob", "fooba", "foobar"].map((t) => base32Encode(Buffer.from(t)))).toEqual([
      "MY", "MZXQ", "MZXW6", "MZXW6YQ", "MZXW6YTB", "MZXW6YTBOI",
    ]);
    for (let n = 0; n < 24; n++) {
      const bytes = Buffer.from(Array.from({ length: n }, (_, i) => (i * 37 + 255) & 255));
      expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    }
    expect(() => base32Decode("0")).toThrow();
  });

  it("goes into the QR code with its issuer and account escaped", () => {
    const uri = new URL(otpauthUri({ secret: RFC_SECRET, issuer: "Kasi Move", account: "admin ending 0000" }));
    expect(uri.href).toMatch(/^otpauth:\/\/totp\/Kasi%20Move:admin%20ending%200000\?/);
    expect(uri.searchParams.get("secret")).toBe(RFC_SECRET);
    expect(uri.searchParams.get("issuer")).toBe("Kasi Move");
  });
});

import { describe, it, expect } from "vitest";
import { redact } from "./redacted-json";
describe("reporter expurgation", () => {
  it("expurge les emails", () => {
    const out = redact("contact: jean.dupont@cabinet-avocat.fr");
    expect(out).not.toContain("jean.dupont");
    expect(out).toMatch(/user-[a-f0-9]{8}@example\.test/);
  });
  it("expurge les URLs d'invitation", () => {
    const out = redact("lien https://app.memolib.fr/invitation/abc123XYZ");
    expect(out).not.toContain("abc123XYZ");
    expect(out).toContain("[redacted]");
  });
  it("expurge les tokens en query", () => {
    const out = redact("GET /api/invite?token=super-secret-token");
    expect(out).not.toContain("super-secret-token");
  });
  it("expurge Clerk/Stripe", () => {
    const out = redact("user_2abcdefGHIJKLmnop cus_ABCdef123456");
    expect(out).toContain("user_[redacted]");
    expect(out).toContain("cus_[redacted]");
  });
  it("ne casse pas example.test", () => {
    expect(redact("user-abc12345@example.test")).toBe("user-abc12345@example.test");
  });
});
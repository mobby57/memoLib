import { test, expect } from "@playwright/test";
test.describe("Smoke E2E", () => {
  test("reporter expurge", async () => {
    const { redact } = await import("../reporters/redacted-json");
    const out = redact("user_2abcdefGHIJKLMnop jean@x.fr https://app/invitation/secret");
    expect(out).not.toMatch(/user_[A-Za-z0-9]{6,}/);
    expect(out).not.toContain("jean@x.fr");
    expect(out).not.toContain("/invitation/secret");
  });
});
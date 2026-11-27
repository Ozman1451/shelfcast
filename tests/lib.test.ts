import { describe, expect, it } from "vitest";
import { encrypt, decrypt, sign, verifySig } from "../src/lib/crypto";
import { buildDescription, buildTitle } from "../src/lib/templates";
import { nextOccurrence } from "../src/lib/insights";

describe("token encryption", () => {
  it("round-trips and uses a fresh IV", () => {
    const a = encrypt("1//refresh-token"), b = encrypt("1//refresh-token");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("1//refresh-token");
  });
  it("detects tampering", () => {
    const [iv, tag, ct] = encrypt("secret").split(".");
    expect(() => decrypt([iv, tag, ct.slice(0, -2) + "AA"].join("."))).toThrow();
  });
  it("signs and verifies", () => {
    expect(verifySig("x", sign("x"))).toBe(true);
    expect(verifySig("y", sign("x"))).toBe(false);
  });
});

describe("description template", () => {
  const user = { shopName: "Noor & Co.", shopUrl: "https://shop.pk", whatsapp: "+92 300", defaultCta: "Order now" };
  const product = { name: "Tote", description: "Leather", price: "Rs 100", shopLink: null, tags: ["leather bag", "gift"] };
  it("includes product, CTA, links and hashtags", () => {
    const d = buildDescription(product, user);
    expect(d).toContain("Tote (Rs 100)");
    expect(d).toContain("Order now");
    expect(d).toContain("https://shop.pk");
    expect(d).toContain("#leatherbag #gift");
  });
  it("title fits YouTube's 100-char limit", () => {
    expect(buildTitle({ name: "x".repeat(150), price: null }, "v").length).toBeLessThanOrEqual(100);
  });
});

describe("best-slot scheduling", () => {
  it("finds the next Saturday 20:00 in Karachi time", () => {
    const from = new Date("2026-11-26T10:00:00Z"); // Thu 15:00 PKT
    expect(nextOccurrence(6, 20, "Asia/Karachi", from).toISOString()).toBe("2026-11-28T15:00:00.000Z");
  });
  it("rolls over a week if the slot has passed today", () => {
    const from = new Date("2026-11-28T16:00:00Z"); // Sat 21:00 PKT
    expect(nextOccurrence(6, 20, "Asia/Karachi", from).toISOString()).toBe("2026-12-05T15:00:00.000Z");
  });
});

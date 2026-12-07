import { describe, expect, it } from "vitest";
import { emailDomain, isFreeMailDomain, normalizeDomain, normalizeEmail, splitFullName } from "./normalize";

describe("CRM normalization (§13.1)", () => {
  it("normalizes emails", () => {
    expect(normalizeEmail("  Jane@Example.COM ")).toBe("jane@example.com");
    expect(normalizeEmail("   ")).toBeNull();
  });

  it("normalizes domains from URLs and hosts", () => {
    expect(normalizeDomain("https://www.Acme.com/about?x=1")).toBe("acme.com");
    expect(normalizeDomain("WWW.acme.co.uk:8080")).toBe("acme.co.uk");
    expect(normalizeDomain("acme.com.")).toBe("acme.com");
    expect(normalizeDomain("münchen.de")).toBe("xn--mnchen-3ya.de");
    expect(normalizeDomain("not a domain")).toBeNull();
    expect(normalizeDomain("")).toBeNull();
  });

  it("derives company domains from email, ignoring free mail", () => {
    expect(emailDomain("sam@Sub.Acme.com")).toBe("sub.acme.com");
    expect(isFreeMailDomain(emailDomain("sam@gmail.com"))).toBe(true);
    expect(emailDomain("broken")).toBeNull();
  });

  it("splits full names", () => {
    expect(splitFullName("Jane van Dyke")).toEqual({ firstName: "Jane", lastName: "van Dyke" });
    expect(splitFullName("Cher")).toEqual({ firstName: "Cher", lastName: null });
  });
});

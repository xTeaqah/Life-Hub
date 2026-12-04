import { describe, expect, it } from "vitest";
import { normalizeVapidSubject } from "./push";

describe("normalizeVapidSubject", () => {
  it("turns a bare email address into a mailto link", () => {
    expect(normalizeVapidSubject("jack@example.com")).toBe("mailto:jack@example.com");
    expect(normalizeVapidSubject("  jack@example.com \n")).toBe("mailto:jack@example.com");
  });

  it("keeps mailto and web addresses", () => {
    expect(normalizeVapidSubject("mailto:jack@example.com")).toBe("mailto:jack@example.com");
    expect(normalizeVapidSubject("https://life-hub.example.com")).toBe("https://life-hub.example.com");
  });

  it("falls back to a default when empty or unusable", () => {
    expect(normalizeVapidSubject(undefined)).toBe("mailto:life-hub@example.com");
    expect(normalizeVapidSubject("   ")).toBe("mailto:life-hub@example.com");
    expect(normalizeVapidSubject("not an address")).toBe("mailto:life-hub@example.com");
  });
});

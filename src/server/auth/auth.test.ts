import { describe, expect, it } from "bun:test";

import { isForeign } from "~/server/foreign";
import { begin, clearFailures, limited, recordFailure } from "./limit";
import { digest, seal, unseal } from "./seal";

describe("seal", () => {
  it("only opens with the same token", () => {
    const sealed = seal("geheim, mit Ümlaut", "token-a");
    expect(sealed).not.toContain("geheim");
    expect(unseal(sealed, "token-a")).toBe("geheim, mit Ümlaut");
    expect(() => unseal(sealed, "token-b")).toThrow();
  });
  it("never looks the same twice", () => {
    expect(seal("a", "t")).not.toBe(seal("a", "t"));
  });
  it("notices changes", () => {
    const raw = Buffer.from(seal("geheim", "t"), "base64");
    raw[raw.length - 1]! ^= 1;
    expect(() => unseal(raw.toString("base64"), "t")).toThrow();
  });
  it("does not reveal the key through the stored ID", () => {
    expect(() => unseal(seal("geheim", "t"), digest("t"))).toThrow();
  });
});

describe("limit", () => {
  it("counts per mailbox and forgets after a success", () => {
    for (let i = 0; i < 5; i++) {
      expect(limited("a@x.example", 5)).toBe(false);
      recordFailure("a@x.example");
    }
    expect(limited("a@x.example", 5)).toBe(true);
    expect(limited("b@x.example", 5)).toBe(false);
    clearFailures("a@x.example");
    expect(limited("a@x.example", 5)).toBe(false);
  });
  it("counts attempts that are still being checked", () => {
    const ends = Array.from({ length: 5 }, () => {
      expect(limited("c@x.example", 5)).toBe(false);
      return begin("c@x.example");
    });
    expect(limited("c@x.example", 5)).toBe(true);
    ends[0]!();
    ends[0]!();
    expect(limited("c@x.example", 5)).toBe(false);
    recordFailure("c@x.example");
    expect(limited("c@x.example", 5)).toBe(true);
    ends.slice(1).forEach((end) => end());
    expect(limited("c@x.example", 5)).toBe(false);
  });
});

describe("isForeign", () => {
  const from = (headers: Record<string, string>) =>
    isForeign(new Request("http://mail.example/api", { headers }));
  it("trusts what the browser says about the origin", () => {
    expect(from({ "sec-fetch-site": "same-origin" })).toBe(false);
    expect(from({ "sec-fetch-site": "cross-site" })).toBe(true);
    expect(from({ "sec-fetch-site": "same-site" })).toBe(true);
  });
  it("compares the addresses in older browsers", () => {
    const host = "mail.example";
    expect(from({ host, origin: "https://mail.example" })).toBe(false);
    expect(from({ host, origin: "https://evil.example" })).toBe(true);
    expect(from({ host, origin: "null" })).toBe(true);
    expect(
      from({
        host: "webmail:3000",
        "x-forwarded-host": host,
        origin: "https://mail.example",
      }),
    ).toBe(false);
  });
});

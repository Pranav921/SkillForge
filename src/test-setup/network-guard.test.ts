import net from "node:net";
import { describe, expect, it } from "vitest";
import { isLocalHost, NetworkBlockedError } from "./network-guard";

describe("network guard (installed by the shared test setup)", () => {
  it("recognises local hosts", () => {
    for (const h of ["localhost", "127.0.0.1", "127.1.2.3", "::1", "[::1]", "app.localhost"]) {
      expect(isLocalHost(h), h).toBe(true);
    }
    for (const h of ["api.anthropic.com", "generativelanguage.googleapis.com", "8.8.8.8"]) {
      expect(isLocalHost(h), h).toBe(false);
    }
  });

  it("fails fetch to a non-local host", async () => {
    await expect(fetch("https://api.anthropic.com/v1/messages")).rejects.toBeInstanceOf(
      NetworkBlockedError,
    );
    await expect(
      fetch(new Request("https://generativelanguage.googleapis.com/")),
    ).rejects.toBeInstanceOf(NetworkBlockedError);
  });

  it("fails raw socket connections to a non-local host", () => {
    expect(() => net.connect({ host: "api.anthropic.com", port: 443 })).toThrow(
      NetworkBlockedError,
    );
    expect(() => net.connect(443, "example.com")).toThrow(NetworkBlockedError);
  });

  it("does not block localhost", async () => {
    const error = await fetch("http://127.0.0.1:9/").catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(NetworkBlockedError);
  });

  it("strips inherited AI configuration from the environment", () => {
    expect(
      Object.keys(process.env).filter((n) => /^SKILLFORGE_(AI_|GEMINI_|ANTHROPIC_)/.test(n)),
    ).toEqual([]);
  });
});

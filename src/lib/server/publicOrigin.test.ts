import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeOrigin, resolvePublicOrigin as resolve } from "./publicOrigin";

function req(headers: Record<string, string>, origin = "https://0.0.0.0:3000") {
  return {
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    nextUrl: { origin },
  };
}

describe("normalizeOrigin", () => {
  it("accepts https and local http, strips paths and trailing slashes", () => {
    assert.equal(normalizeOrigin("https://studylamp.juktisol.com/"), "https://studylamp.juktisol.com");
    assert.equal(normalizeOrigin("https://studylamp.juktisol.com/some/path"), "https://studylamp.juktisol.com");
    assert.equal(normalizeOrigin("http://localhost:3000"), "http://localhost:3000");
  });

  it("rejects bind addresses, plain http on public hosts, junk and other schemes", () => {
    assert.equal(normalizeOrigin("https://0.0.0.0:3000"), null);
    assert.equal(normalizeOrigin("http://example.com"), null);
    assert.equal(normalizeOrigin("javascript:alert(1)"), null);
    assert.equal(normalizeOrigin("not a url"), null);
    assert.equal(normalizeOrigin(""), null);
    assert.equal(normalizeOrigin(undefined), null);
  });
});

function resolvePublicOrigin(r: ReturnType<typeof req>, env: NodeJS.ProcessEnv, hint?: string | null) {
  return resolve(r, { env, hint });
}

describe("resolvePublicOrigin", () => {
  it("prefers the remembered hint (cookie from the start of the flow)", () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "test", NEXT_PUBLIC_APP_URL: "https://other.example.com" };
    assert.equal(resolvePublicOrigin(req({ host: "0.0.0.0:3000" }), env, "https://mysite.example.org"), "https://mysite.example.org");
  });

  it("ignores a bad hint", () => {
    assert.equal(
      resolvePublicOrigin(req({ host: "studylamp.vercel.app" }), {} as NodeJS.ProcessEnv, "https://0.0.0.0:3000"),
      "https://studylamp.vercel.app",
    );
  });

  it("uses the browser Origin header when the proxy hides the real host", () => {
    assert.equal(
      resolvePublicOrigin(req({ host: "localhost:3000", origin: "https://studylamp.juktisol.com" }), {} as NodeJS.ProcessEnv),
      "https://studylamp.juktisol.com",
    );
  });

  it("falls back to the Referer origin", () => {
    assert.equal(
      resolvePublicOrigin(req({ host: "0.0.0.0:3000", referer: "https://studylamp.juktisol.com/settings/google" }), {} as NodeJS.ProcessEnv),
      "https://studylamp.juktisol.com",
    );
  });

  it("uses forwarded headers, first value only", () => {
    assert.equal(
      resolvePublicOrigin(
        req({ "x-forwarded-host": "studylamp.juktisol.com, internal:3000", "x-forwarded-proto": "https, http" }),
        {} as NodeJS.ProcessEnv,
      ),
      "https://studylamp.juktisol.com",
    );
  });

  it("uses the Host header when there are no forwarded headers", () => {
    assert.equal(resolvePublicOrigin(req({ host: "studylamp.vercel.app" }), {} as NodeJS.ProcessEnv), "https://studylamp.vercel.app");
  });

  it("uses NEXT_PUBLIC_APP_URL only when the request has no usable address", () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "test", NEXT_PUBLIC_APP_URL: "https://studylamp.juktisol.com/" };
    assert.equal(resolvePublicOrigin(req({ host: "0.0.0.0:3000" }), env), "https://studylamp.juktisol.com");
    assert.equal(resolvePublicOrigin(req({ host: "studylamp.vercel.app" }), env), "https://studylamp.vercel.app");
  });

  it("keeps http for localhost", () => {
    assert.equal(
      resolvePublicOrigin(req({ host: "localhost:3000" }, "http://localhost:3000"), {} as NodeJS.ProcessEnv),
      "http://localhost:3000",
    );
  });

  it("skips a 0.0.0.0 Host and falls back to the request origin", () => {
    assert.equal(
      resolvePublicOrigin(req({ host: "0.0.0.0:3000" }, "https://0.0.0.0:3000"), {} as NodeJS.ProcessEnv),
      "https://0.0.0.0:3000",
    );
  });
});

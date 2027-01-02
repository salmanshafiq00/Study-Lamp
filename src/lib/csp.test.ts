import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const CONFIG_PATH = path.resolve(process.cwd(), "next.config.js");

async function loadHeadersForEnv(env: { nodeEnv: string; cspMode?: string; authDomain?: string }) {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const prevNodeEnv = mutableEnv.NODE_ENV;
  const prevCspMode = mutableEnv.CSP_MODE;
  const prevAuthDomain = mutableEnv.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;

  mutableEnv.NODE_ENV = env.nodeEnv;
  if (env.cspMode === undefined) delete mutableEnv.CSP_MODE;
  else mutableEnv.CSP_MODE = env.cspMode;
  if (env.authDomain === undefined) delete mutableEnv.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  else mutableEnv.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = env.authDomain;

  delete require.cache[CONFIG_PATH];
  try {
    const config = require(CONFIG_PATH) as {
      headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>>;
    };
    return await config.headers();
  } finally {
    if (prevNodeEnv === undefined) delete mutableEnv.NODE_ENV;
    else mutableEnv.NODE_ENV = prevNodeEnv;
    if (prevCspMode === undefined) delete mutableEnv.CSP_MODE;
    else mutableEnv.CSP_MODE = prevCspMode;
    if (prevAuthDomain === undefined) delete mutableEnv.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
    else mutableEnv.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = prevAuthDomain;
    delete require.cache[CONFIG_PATH];
  }
}

function parseDirectives(policy: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of policy.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const space = trimmed.indexOf(" ");
    if (space === -1) map.set(trimmed, "");
    else map.set(trimmed.slice(0, space), trimmed.slice(space + 1));
  }
  return map;
}

describe("next.config.js Content-Security-Policy", () => {
  it("defaults to Content-Security-Policy-Report-Only and switches to enforce only when CSP_MODE=enforce", async () => {
    const reportRules = await loadHeadersForEnv({ nodeEnv: "production" });
    const appReport = reportRules.find((rule) => rule.source === "/((?!__/).*)");
    assert.ok(appReport);
    assert.ok(appReport.headers.some((h) => h.key === "Content-Security-Policy-Report-Only"));
    assert.equal(appReport.headers.some((h) => h.key === "Content-Security-Policy"), false);

    const enforceRules = await loadHeadersForEnv({ nodeEnv: "production", cspMode: "enforce" });
    const appEnforce = enforceRules.find((rule) => rule.source === "/((?!__/).*)");
    assert.ok(appEnforce);
    const enforcedHeader = appEnforce.headers.find((h) => h.key === "Content-Security-Policy");
    assert.ok(enforcedHeader);
    assert.match(enforcedHeader.value, /frame-ancestors 'self'/);
  });

  it("allows required Google, YouTube, Facebook, Firebase, and worker origins", async () => {
    const rules = await loadHeadersForEnv({
      nodeEnv: "production",
      authDomain: "study-lamp.firebaseapp.com",
    });
    const appRule = rules.find((rule) => rule.source === "/((?!__/).*)");
    const cspHeader = appRule?.headers.find((h) => h.key === "Content-Security-Policy-Report-Only");
    assert.ok(cspHeader);

    const directives = parseDirectives(cspHeader.value);
    const scriptSrc = directives.get("script-src") ?? "";
    const styleSrc = directives.get("style-src") ?? "";
    const connectSrc = directives.get("connect-src") ?? "";
    const frameSrc = directives.get("frame-src") ?? "";
    const workerSrc = directives.get("worker-src") ?? "";
    const childSrc = directives.get("child-src") ?? "";

    // Google
    assert.match(scriptSrc, /https:\/\/apis\.google\.com/);
    assert.match(scriptSrc, /https:\/\/www\.gstatic\.com/);
    assert.match(scriptSrc, /https:\/\/accounts\.google\.com/);
    assert.match(styleSrc, /https:\/\/accounts\.google\.com/);
    assert.match(styleSrc, /https:\/\/www\.gstatic\.com/);
    assert.match(connectSrc, /https:\/\/\*\.googleapis\.com/);
    assert.match(connectSrc, /https:\/\/apis\.google\.com/);
    assert.match(connectSrc, /https:\/\/accounts\.google\.com/);
    assert.match(frameSrc, /https:\/\/docs\.google\.com/);
    assert.match(frameSrc, /https:\/\/drive\.google\.com/);

    // YouTube & Vimeo
    assert.match(scriptSrc, /https:\/\/www\.youtube\.com/);
    assert.match(scriptSrc, /https:\/\/s\.ytimg\.com/);
    assert.match(connectSrc, /https:\/\/www\.youtube\.com/);
    assert.match(connectSrc, /https:\/\/vimeo\.com/);
    assert.match(frameSrc, /https:\/\/www\.youtube-nocookie\.com/);

    // Facebook
    assert.match(scriptSrc, /https:\/\/connect\.facebook\.net/);
    assert.match(connectSrc, /https:\/\/\*\.facebook\.com/);
    assert.match(connectSrc, /https:\/\/connect\.facebook\.net/);
    assert.match(connectSrc, /https:\/\/\*\.fbcdn\.net/);
    assert.match(frameSrc, /https:\/\/\*\.facebook\.com/);

    // Firebase
    assert.match(scriptSrc, /https:\/\/\*\.firebaseapp\.com/);
    assert.match(scriptSrc, /https:\/\/study-lamp\.firebaseapp\.com/);
    assert.match(connectSrc, /https:\/\/\*\.firebaseapp\.com/);
    assert.match(connectSrc, /https:\/\/study-lamp\.firebaseapp\.com/);
    assert.match(frameSrc, /https:\/\/\*\.firebaseapp\.com/);

    // Workers & WASM
    assert.match(scriptSrc, /'wasm-unsafe-eval'/);
    assert.match(scriptSrc, /\bblob:/);
    assert.match(connectSrc, /\bblob:/);
    assert.match(workerSrc, /'self'/);
    assert.match(workerSrc, /\bblob:/);
    assert.match(childSrc, /\bblob:/);
  });
});

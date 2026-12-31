import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { loadFacebookSdk } from "./facebookSdk";

interface FakeElement {
  id: string;
  src?: string;
  async?: boolean;
  defer?: boolean;
  parentNode: FakeNodeList | null;
  onerror: ((event?: unknown) => void) | null;
  listeners: Record<string, Array<() => void>>;
  addEventListener: (event: string, fn: () => void) => void;
  remove: () => void;
}

interface FakeNodeList {
  children: FakeElement[];
  removeChild: (el: FakeElement) => void;
}

function setupFakeDom() {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  const elements: FakeElement[] = [];
  const body: FakeNodeList & {
    prepend: (el: FakeElement) => void;
    appendChild: (el: FakeElement) => void;
  } = {
    children: elements,
    prepend(el) {
      el.parentNode = body;
      elements.unshift(el);
    },
    appendChild(el) {
      el.parentNode = body;
      elements.push(el);
    },
    removeChild(el) {
      const idx = elements.indexOf(el);
      if (idx >= 0) elements.splice(idx, 1);
      el.parentNode = null;
    },
  };

  const fakeWindow: Record<string, unknown> = {};
  const fakeDocument = {
    body,
    getElementById(id: string) {
      return elements.find((el) => el.id === id) ?? null;
    },
    createElement(): FakeElement {
      const el: FakeElement = {
        id: "",
        parentNode: null,
        onerror: null,
        listeners: {},
        addEventListener(event, fn) {
          this.listeners[event] ??= [];
          this.listeners[event].push(fn);
        },
        remove() {
          el.parentNode?.removeChild(el);
        },
      };
      return el;
    },
  };

  (globalThis as unknown as { window: unknown }).window = fakeWindow;
  (globalThis as unknown as { document: unknown }).document = fakeDocument;

  return {
    fakeWindow,
    fakeDocument,
    elements,
    restore() {
      (globalThis as unknown as { window: unknown }).window = originalWindow;
      (globalThis as unknown as { document: unknown }).document = originalDocument;
    },
  };
}

describe("loadFacebookSdk", () => {
  let cleanup: (() => void) | null = null;

  afterEach(() => {
    cleanup?.();
    cleanup = null;
  });

  it("injects only one script for concurrent calls and initializes with xfbml: false", async () => {
    const env = setupFakeDom();
    cleanup = env.restore;

    const initCalls: Array<Record<string, unknown>> = [];
    const p1 = loadFacebookSdk({ timeoutMs: 1000 });
    const p2 = loadFacebookSdk({ timeoutMs: 1000 });

    const scripts = env.elements.filter((el) => el.id === "facebook-jssdk");
    assert.equal(scripts.length, 1);

    env.fakeWindow.FB = {
      init: (params: Record<string, unknown>) => initCalls.push(params),
      XFBML: { parse: () => {} },
      Event: { subscribe: () => {}, unsubscribe: () => {} },
    };
    (env.fakeWindow.fbAsyncInit as () => void)();

    await Promise.all([p1, p2]);
    assert.equal(initCalls.length, 1);
    assert.equal(initCalls[0].xfbml, false);
  });

  it("removes script tag, restores fbAsyncInit, clears promise, and allows retry after error", async () => {
    const env = setupFakeDom();
    cleanup = env.restore;

    const priorInit = () => {};
    env.fakeWindow.fbAsyncInit = priorInit;

    const first = loadFacebookSdk({ timeoutMs: 1000 });
    const firstScript = env.fakeDocument.getElementById("facebook-jssdk");
    assert.ok(firstScript);
    firstScript.onerror?.(new Error("network blocked"));

    await assert.rejects(first, /failed to load/i);
    assert.equal(env.fakeDocument.getElementById("facebook-jssdk"), null);
    assert.equal(env.fakeWindow.fbAsyncInit, priorInit);

    // Retry injects a fresh script tag and succeeds.
    const second = loadFacebookSdk({ timeoutMs: 1000 });
    const retryScript = env.fakeDocument.getElementById("facebook-jssdk");
    assert.ok(retryScript);

    let initCalled = false;
    env.fakeWindow.FB = {
      init: () => {
        initCalled = true;
      },
      XFBML: { parse: () => {} },
      Event: { subscribe: () => {}, unsubscribe: () => {} },
    };
    (env.fakeWindow.fbAsyncInit as () => void)();

    await second;
    assert.equal(initCalled, true);
  });

  it("removes script tag, restores fbAsyncInit, clears promise, and allows retry after timeout", async () => {
    const env = setupFakeDom();
    cleanup = env.restore;

    const priorInit = () => {};
    env.fakeWindow.fbAsyncInit = priorInit;

    const first = loadFacebookSdk({ timeoutMs: 20 });
    assert.ok(env.fakeDocument.getElementById("facebook-jssdk"));

    await assert.rejects(first, /timed out/i);
    assert.equal(env.fakeDocument.getElementById("facebook-jssdk"), null);
    assert.equal(env.fakeWindow.fbAsyncInit, priorInit);

    const second = loadFacebookSdk({ timeoutMs: 1000 });
    assert.ok(env.fakeDocument.getElementById("facebook-jssdk"));
    env.fakeWindow.FB = {
      init: () => {},
      XFBML: { parse: () => {} },
      Event: { subscribe: () => {}, unsubscribe: () => {} },
    };
    (env.fakeWindow.fbAsyncInit as () => void)();
    await second;
  });
});

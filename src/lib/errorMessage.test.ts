import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { errorCode, errorMessage, isAbortError } from "./errorMessage";

describe("errorMessage", () => {
  it("returns the message from an Error instance", () => {
    assert.equal(errorMessage(new Error("Something broke"), "Fallback"), "Something broke");
  });

  it("returns the fallback when an Error has an empty or whitespace-only message", () => {
    assert.equal(errorMessage(new Error(""), "Fallback"), "Fallback");
    assert.equal(errorMessage(new Error("   "), "Fallback"), "Fallback");
  });

  it("reads a non-empty string message from plain error-like objects", () => {
    assert.equal(errorMessage({ message: "Permission denied" }, "Fallback"), "Permission denied");
    assert.equal(errorMessage({ message: "  " }, "Fallback"), "Fallback");
    assert.equal(errorMessage({ message: 42 }, "Fallback"), "Fallback");
  });

  it("returns the fallback for primitives, null, and undefined", () => {
    assert.equal(errorMessage("raw string", "Fallback"), "Fallback");
    assert.equal(errorMessage(500, "Fallback"), "Fallback");
    assert.equal(errorMessage(null, "Fallback"), "Fallback");
    assert.equal(errorMessage(undefined, "Fallback"), "Fallback");
  });
});

describe("errorCode", () => {
  it("extracts a string code from Error instances and plain objects", () => {
    const authErr = Object.assign(new Error("Invalid"), { code: "auth/wrong-password" });
    assert.equal(errorCode(authErr), "auth/wrong-password");
    assert.equal(errorCode({ code: "auth/popup-closed-by-user" }), "auth/popup-closed-by-user");
  });

  it("returns undefined when code is absent, empty, or not a string", () => {
    assert.equal(errorCode(new Error("plain")), undefined);
    assert.equal(errorCode({ code: "" }), undefined);
    assert.equal(errorCode({ code: 404 }), undefined);
    assert.equal(errorCode(null), undefined);
    assert.equal(errorCode("auth/fail"), undefined);
  });
});

describe("isAbortError", () => {
  it("detects AbortError instances and abort-shaped objects", () => {
    const err = new Error("Aborted");
    err.name = "AbortError";
    assert.equal(isAbortError(err), true);
    assert.equal(isAbortError({ name: "AbortError" }), true);
  });

  it("returns false for other errors and non-objects", () => {
    assert.equal(isAbortError(new Error("Network error")), false);
    assert.equal(isAbortError({ name: "TypeError" }), false);
    assert.equal(isAbortError("AbortError"), false);
    assert.equal(isAbortError(null), false);
  });
});

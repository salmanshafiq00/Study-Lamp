import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encryptString, decryptString, encodeBody, decodeBody, buildAAD, NoteCryptoError } from "@/lib/notes/crypto";

describe("notes crypto", () => {
  // Generate a test key
  async function getTestKey(): Promise<CryptoKey> {
    const key = crypto.getRandomValues(new Uint8Array(32));
    return crypto.subtle.importKey("raw", key, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }

  it("encrypts and decrypts strings correctly", async () => {
    const key = await getTestKey();
    const plaintext = "Hello, world! 🎉";
    const aad = "user123|page456|m";
    
    const encrypted = await encryptString(key, plaintext, aad);
    const decrypted = await decryptString(key, encrypted, aad);
    
    assert.equal(decrypted, plaintext);
  });

  it("encrypts and decrypts empty strings", async () => {
    const key = await getTestKey();
    const plaintext = "";
    const aad = "user123|page456|m";
    
    const encrypted = await encryptString(key, plaintext, aad);
    const decrypted = await decryptString(key, encrypted, aad);
    
    assert.equal(decrypted, plaintext);
  });

  it("encrypts and decrypts Unicode strings", async () => {
    const key = await getTestKey();
    const plaintext = "你好世界 🌍 Здравствуй мир";
    const aad = "user123|page456|m";
    
    const encrypted = await encryptString(key, plaintext, aad);
    const decrypted = await decryptString(key, encrypted, aad);
    
    assert.equal(decrypted, plaintext);
  });

  it("different AAD produces different ciphertext", async () => {
    const key = await getTestKey();
    const plaintext = "Same content";
    const aad1 = "user123|page456|m";
    const aad2 = "user123|page789|m";
    
    const encrypted1 = await encryptString(key, plaintext, aad1);
    const encrypted2 = await encryptString(key, plaintext, aad2);
    
    assert.notEqual(encrypted1, encrypted2);
  });

  it("wrong AAD fails to decrypt", async () => {
    const key = await getTestKey();
    const plaintext = "Secret";
    const aad1 = "user123|page456|m";
    const aad2 = "user123|page789|m";
    
    const encrypted = await encryptString(key, plaintext, aad1);
    
    await assert.rejects(
      decryptString(key, encrypted, aad2),
      (err: Error) => err instanceof NoteCryptoError && err.message === "Decryption failed"
    );
  });

  it("tampered ciphertext fails to decrypt", async () => {
    const key = await getTestKey();
    const plaintext = "Secret";
    const aad = "user123|page456|m";
    
    const encrypted = await encryptString(key, plaintext, aad);
    // Tamper with the ciphertext (flip a bit in the middle)
    const parts = encrypted.split(".");
    const ctPart = parts[3];
    const tamperedCt = ctPart.slice(0, -2) + (ctPart.slice(-2) === "AA" ? "BB" : "AA");
    const tampered = parts.slice(0, 3).concat(tamperedCt).join(".");
    
    await assert.rejects(
      decryptString(key, tampered, aad),
      (err: Error) => err instanceof NoteCryptoError && err.message === "Decryption failed"
    );
  });

  it("encodeBody and decodeBody work with plain objects", async () => {
    const obj = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] };
    const encoded = await encodeBody(obj);
    const decoded = await decodeBody(encoded);
    
    assert.deepEqual(decoded, obj);
  });

  it("encodeBody and decodeBody work with large objects (gzip)", async () => {
    const largeContent = "x".repeat(10000);
    const obj = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: largeContent }] }] };
    const encoded = await encodeBody(obj);
    const decoded = await decodeBody(encoded);
    
    assert.deepEqual(decoded, obj);
    assert.equal(encoded.comp, "gz");
    assert(encoded.bytes < largeContent.length); // Should be compressed
  });

  it("buildAAD creates correct format", () => {
    assert.equal(buildAAD("user123", "page456", "m"), "user123|page456|m");
    assert.equal(buildAAD("user123", "page456", "b"), "user123|page456|b");
    assert.equal(buildAAD("user123", "page456", "tpl"), "user123|page456|tpl");
  });

  it("envelope format is n1.keyId.iv.ciphertext", async () => {
    const key = await getTestKey();
    const encrypted = await encryptString(key, "test", "aad");
    const parts = encrypted.split(".");
    
    assert.equal(parts.length, 4);
    assert.equal(parts[0], "n1");
    assert.equal(parts[1], "k1");
    // IV and ciphertext should be base64url
    assert.match(parts[2], /^[A-Za-z0-9_-]+$/);
    assert.match(parts[3], /^[A-Za-z0-9_-]+$/);
  });
});
/**
 * Client-side data layer for the Notes feature.
 * Everything textual is encrypted in the browser before it reaches Firestore.
 *   - metadata (title/tags/excerpt) -> notePages/{pageId}
 *   - body (Tiptap JSON) under 20 KB -> notePageBodies/{pageId}
 *   - larger bodies -> encrypted Drive blob, pointer kept on the page doc
 */
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  runTransaction,
  collection,
  query,
  orderBy,
  getDocs,
  Timestamp,
} from "@/lib/firestore/instrumented";
import { db } from "@/lib/firebase";
import { getNoteKey } from "./keyCache";
import { encryptString, decryptString, encodeBody, decodeBody } from "./crypto";
import type { NotePageMeta, NotePageBody, NoteTemplate, NoteSearchHit } from "@/types";
import { INLINE_LIMIT_BYTES } from "@/lib/firestore/inlineLimit";
import { getBlobClient } from "@/lib/blobClientBrowser";

const PAGES_COLLECTION = "notePages";
const BODIES_COLLECTION = "notePageBodies";
const TEMPLATES_COLLECTION = "noteTemplates";

function aadForPage(uid: string, pageId: string, field: "m" | "b" | "tpl"): string {
  return `${uid}|${pageId}|${field}`;
}

async function getKey(uid: string): Promise<CryptoKey> {
  const base64 = await getNoteKey(uid);
  const raw = Uint8Array.from(atob(base64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  return globalThis.crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function decryptMetaFields(
  uid: string,
  pageId: string,
  meta: Pick<NotePageMeta, "titleCiphertext" | "tagsCiphertext" | "excerptCiphertext">
) {
  const key = await getKey(uid);
  const aad = aadForPage(uid, pageId, "m");
  const [title, tags, excerpt] = await Promise.all([
    decryptString(key, meta.titleCiphertext, aad),
    decryptString(key, meta.tagsCiphertext, aad).then(JSON.parse),
    decryptString(key, meta.excerptCiphertext, aad),
  ]);
  return { title, tags, excerpt };
}

async function encryptMetaFields(uid: string, pageId: string, title: string, tags: string[], excerpt: string) {
  const key = await getKey(uid);
  const aad = aadForPage(uid, pageId, "m");
  const [titleCiphertext, tagsCiphertext, excerptCiphertext] = await Promise.all([
    encryptString(key, title, aad),
    encryptString(key, JSON.stringify(tags), aad),
    encryptString(key, excerpt, aad),
  ]);
  return { titleCiphertext, tagsCiphertext, excerptCiphertext };
}

export async function listPages(uid: string): Promise<NotePageMeta[]> {
  const ref = collection(db, "users", uid, PAGES_COLLECTION);
  const q = query(ref, orderBy("order"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as NotePageMeta));
}

export async function getPage(uid: string, pageId: string): Promise<NotePageMeta | null> {
  const snap = await getDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as NotePageMeta;
}

export async function createPage(
  uid: string,
  parentId: string | null,
  order: number,
  depth: number,
  title: string = "Untitled"
): Promise<string> {
  const key = await getKey(uid);
  const pageId = crypto.randomUUID();
  const aad = aadForPage(uid, pageId, "m");

  const [titleCiphertext, tagsCiphertext, excerptCiphertext] = await Promise.all([
    encryptString(key, title, aad),
    encryptString(key, "[]", aad),
    encryptString(key, "", aad),
  ]);

  const meta: Omit<NotePageMeta, "id"> = {
    parentId,
    order,
    depth,
    titleCiphertext,
    tagsCiphertext,
    excerptCiphertext,
    status: "active",
    isFavorite: false,
    isTemplate: false,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  };

  await setDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId), meta);
  return pageId;
}

export async function updatePageMeta(
  uid: string,
  pageId: string,
  updates: Partial<
    Pick<
      NotePageMeta,
      "parentId" | "order" | "titleCiphertext" | "tagsCiphertext" | "excerptCiphertext" | "status" | "isFavorite" | "isTemplate" | "templateId"
    >
  >
): Promise<void> {
  await updateDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId), {
    ...updates,
    updatedAt: Timestamp.now(),
  });
}

/** Encrypts + re-encrypts the metadata fields for a page. Returns the ciphertext patch. */
export async function updatePageText(
  uid: string,
  pageId: string,
  fields: { title?: string; tags?: string[]; excerpt?: string }
): Promise<{ titleCiphertext?: string; tagsCiphertext?: string; excerptCiphertext?: string }> {
  const key = await getKey(uid);
  const aad = aadForPage(uid, pageId, "m");
  const patch: Record<string, string> = {};
  if (fields.title !== undefined) patch.titleCiphertext = await encryptString(key, fields.title, aad);
  if (fields.tags !== undefined) patch.tagsCiphertext = await encryptString(key, JSON.stringify(fields.tags), aad);
  if (fields.excerpt !== undefined) patch.excerptCiphertext = await encryptString(key, fields.excerpt, aad);
  await updateDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId), { ...patch, updatedAt: Timestamp.now() });
  return patch;
}

export async function deletePage(uid: string, pageId: string, hard = false): Promise<void> {
  if (hard) {
    await deleteDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId));
    await deleteDoc(doc(db, "users", uid, BODIES_COLLECTION, pageId)).catch(() => {});
    // Trash the encrypted Drive copy too; ignore failures (it is already unreachable without the pointer).
    await getBlobClient(uid).deleteRemote("page", pageId).catch(() => {});
    return;
  }
  await updateDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId), {
    status: "trashed",
    deletedAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
}

export async function restorePage(uid: string, pageId: string): Promise<void> {
  await updateDoc(doc(db, "users", uid, PAGES_COLLECTION, pageId), {
    status: "active",
    deletedAt: null,
    updatedAt: Timestamp.now(),
  });
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

export async function saveBody(
  uid: string,
  pageId: string,
  content: unknown,
  prefs: { notesLargeBodies: boolean; allowInlineOverflow?: boolean } = { notesLargeBodies: false }
): Promise<{ kind: "inline" | "drive"; key: string; bytes: number; version?: string }> {
  const key = await getKey(uid);
  const aad = aadForPage(uid, pageId, "b");
  const { b, comp, bytes } = await encodeBody(content);
  const envelope = await encryptString(key, b, aad);
  const envelopeBytes = utf8Bytes(envelope);
  const plainBytes = utf8Bytes(JSON.stringify(content));

  // A page is "large" by its plain text: over 20 KB it belongs in Drive. An explicit inline overflow
  // is allowed up to 60,000 characters, but only when the encrypted envelope still fits the 50 KB rules cap.
  const fitsInline =
    plainBytes <= INLINE_LIMIT_BYTES ||
    (prefs.allowInlineOverflow === true && plainBytes <= 60_000 && envelopeBytes <= 50_000);

  if (fitsInline) {
    const bodyRef = doc(db, "users", uid, BODIES_COLLECTION, pageId);
    const metaRef = doc(db, "users", uid, PAGES_COLLECTION, pageId);
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(bodyRef);
      const oldRev = existing.exists() ? (existing.data().rev as number | undefined) ?? 0 : 0;
      const bodyDoc: NotePageBody = {
        kind: "inline",
        content: envelope,
        comp,
        bytes,
        rev: oldRev + 1,
      };
      transaction.set(bodyRef, bodyDoc);
      transaction.update(metaRef, {
        bodyRef: { kind: "inline", key: pageId, bytes: envelopeBytes, version: "1" },
        updatedAt: Timestamp.now(),
      });
    });
    return { kind: "inline", key: pageId, bytes: envelopeBytes };
  }

  if (!prefs.notesLargeBodies) {
    throw new Error("Page is larger than 20 KB. Enable Google Drive storage for large pages first.");
  }

  await getBlobClient(uid).write("page", pageId, { v: envelope });
  await getBlobClient(uid).flush("page", pageId);
  const bodyRef = doc(db, "users", uid, BODIES_COLLECTION, pageId);
  const metaRef = doc(db, "users", uid, PAGES_COLLECTION, pageId);
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(bodyRef);
    const oldRev = existing.exists() ? (existing.data().rev as number | undefined) ?? 0 : 0;
    const bodyDoc: NotePageBody = {
      kind: "drive",
      key: pageId,
      version: "1",
      bytes: envelopeBytes,
      rev: oldRev + 1,
    };
    transaction.set(bodyRef, bodyDoc);
    transaction.update(metaRef, {
      bodyRef: { kind: "drive", key: pageId, bytes: envelopeBytes, version: "1" },
      updatedAt: Timestamp.now(),
    });
  });
  return { kind: "drive", key: pageId, bytes: envelopeBytes, version: "1" };
}

export async function loadBody(uid: string, pageId: string): Promise<unknown | null> {
  const snap = await getDoc(doc(db, "users", uid, BODIES_COLLECTION, pageId));
  if (!snap.exists()) return null;

  const body = snap.data() as NotePageBody;
  const key = await getKey(uid);
  const aad = aadForPage(uid, pageId, "b");

  if (body.kind === "inline") {
    if (typeof body.content !== "string") return null;
    const decrypted = await decryptString(key, body.content, aad);
    return decodeBody({ b: decrypted, comp: body.comp });
  }

  const result = await getBlobClient(uid).readThrough("page", body.key);
  if (result.source === "none" || result.source === "error" || !result.json) return null;
  const envelope = (result.json as { v?: unknown }).v;
  if (typeof envelope !== "string") return null;
  const decrypted = await decryptString(key, envelope, aad);
  return decodeBody({ b: decrypted, comp: "gz" });
}

export async function listTemplates(uid: string): Promise<NoteTemplate[]> {
  const ref = collection(db, "users", uid, TEMPLATES_COLLECTION);
  const q = query(ref, orderBy("updatedAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as NoteTemplate));
}

export async function createTemplate(uid: string, name: string, content: unknown): Promise<string> {
  const key = await getKey(uid);
  const templateId = crypto.randomUUID();
  const aad = aadForPage(uid, templateId, "tpl");
  const { b } = await encodeBody(content);
  const encrypted = await encryptString(key, b, aad);

  const template: Omit<NoteTemplate, "id"> = {
    name,
    content: encrypted,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  };

  await setDoc(doc(db, "users", uid, TEMPLATES_COLLECTION, templateId), template);
  return templateId;
}

export async function updateTemplate(uid: string, templateId: string, updates: Partial<NoteTemplate>): Promise<void> {
  const patch: Record<string, unknown> = { ...updates, updatedAt: Timestamp.now() };
  if (updates.content !== undefined) {
    const key = await getKey(uid);
    const aad = aadForPage(uid, templateId, "tpl");
    const { b } = await encodeBody(updates.content);
    patch.content = await encryptString(key, b, aad);
  }
  await updateDoc(doc(db, "users", uid, TEMPLATES_COLLECTION, templateId), patch);
}

export async function deleteTemplate(uid: string, templateId: string): Promise<void> {
  await deleteDoc(doc(db, "users", uid, TEMPLATES_COLLECTION, templateId));
}

/** Decrypt a stored template body back to Tiptap JSON. */
export async function loadTemplateBody(uid: string, template: NoteTemplate): Promise<unknown | null> {
  if (typeof template.content !== "string") return template.content ?? null;
  const key = await getKey(uid);
  const aad = aadForPage(uid, template.id, "tpl");
  const decrypted = await decryptString(key, template.content, aad);
  return decodeBody({ b: decrypted, comp: "gz" });
}

export async function searchPages(uid: string, queryText: string): Promise<NoteSearchHit[]> {
  // Client-side search: titles/tags/excerpt only, everything stays encrypted at rest.
  const pages = await listPages(uid);
  const hits: NoteSearchHit[] = [];
  const needle = queryText.toLowerCase();

  for (const page of pages) {
    if (page.status !== "active") continue;
    const { title, tags, excerpt } = await decryptMetaFields(uid, page.id, page);
    const haystack = `${title} ${excerpt} ${tags.join(" ")}`.toLowerCase();
    if (haystack.includes(needle)) {
      hits.push({ pageId: page.id, title, excerpt, tags, updatedAt: page.updatedAt.toMillis() });
    }
  }

  return hits.sort((a, b) => b.updatedAt - a.updatedAt);
}

export { encryptMetaFields };

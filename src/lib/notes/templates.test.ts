import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NOTE_TEMPLATES, findTemplate } from "./templates";

describe("note templates", () => {
  it("exposes the seven documented templates with unique ids", () => {
    assert.equal(NOTE_TEMPLATES.length, 7);
    const ids = new Set(NOTE_TEMPLATES.map((template) => template.id));
    assert.equal(ids.size, NOTE_TEMPLATES.length);
    for (const name of [
      "General Study Notes",
      "Lecture Notes",
      "Meeting Notes",
      "Daily Journal",
      "Weekly Planner",
      "To-do List",
      "Project Planner",
    ]) {
      assert.ok(NOTE_TEMPLATES.some((template) => template.name === name), `missing ${name}`);
    }
  });

  it("builds valid, serializable Tiptap documents", () => {
    for (const template of NOTE_TEMPLATES) {
      const doc = template.build(new Date("2026-05-04T10:00:00Z")) as {
        type: string;
        content: Array<{ type?: string }>;
      };
      assert.equal(doc.type, "doc");
      assert.ok(Array.isArray(doc.content) && doc.content.length > 0, `${template.id} is empty`);
      for (const node of doc.content) assert.equal(typeof node.type, "string", `${template.id} has a node without a type`);
      assert.doesNotThrow(() => JSON.parse(JSON.stringify(doc)));
    }
  });

  it("finds a template by id and rejects unknown ids", () => {
    assert.equal(findTemplate("daily-journal")?.name, "Daily Journal");
    assert.equal(findTemplate("nope"), undefined);
  });
});

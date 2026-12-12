import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildForest, flattenForest, getOrderBetween, validateDepth, countDescendants, getSubtreeIds, wouldExceedMaxPages, MAX_DEPTH, MAX_PAGES, type TreePage } from "@/lib/notes/tree";

describe("notes tree logic", () => {
  const samplePages: TreePage[] = [
    { id: "1", parentId: null, order: 0, depth: 1, title: "Root 1", isFavorite: false, status: "active" },
    { id: "2", parentId: "1", order: 0, depth: 2, title: "Child 1.1", isFavorite: false, status: "active" },
    { id: "3", parentId: "1", order: 1000, depth: 2, title: "Child 1.2", isFavorite: false, status: "active" },
    { id: "4", parentId: "2", order: 0, depth: 3, title: "Grandchild 1.1.1", isFavorite: false, status: "active" },
    { id: "5", parentId: null, order: 1000, depth: 1, title: "Root 2", isFavorite: false, status: "active" },
  ];

  it("buildForest groups children by parent", () => {
    const forest = buildForest(samplePages);
    const rootChildren = forest.get("root") ?? [];
    const child1Children = forest.get("1") ?? [];
    
    assert.equal(rootChildren.length, 2);
    assert.equal(rootChildren[0].id, "1");
    assert.equal(rootChildren[1].id, "5");
    assert.equal(child1Children.length, 2);
    assert.equal(child1Children[0].id, "2");
    assert.equal(child1Children[1].id, "3");
  });

  it("flattenForest produces depth-first order", () => {
    const forest = buildForest(samplePages);
    const flat = flattenForest(forest);
    
    assert.equal(flat.length, 5);
    assert.equal(flat[0].id, "1");
    assert.equal(flat[1].id, "2");
    assert.equal(flat[2].id, "4");
    assert.equal(flat[3].id, "3");
    assert.equal(flat[4].id, "5");
  });

  it("getOrderBetween calculates midpoints correctly", () => {
    assert.equal(getOrderBetween(null, null), 0);
    assert.equal(getOrderBetween(null, 1000), 500);
    assert.equal(getOrderBetween(0, 1000), 500);
    assert.equal(getOrderBetween(1000, null), 2000);
    assert.equal(getOrderBetween(0, 500), 250);
  });

  it("validateDepth calculates correct depth", () => {
    assert.equal(validateDepth(samplePages, null), 1);
    assert.equal(validateDepth(samplePages, "1"), 2);
    assert.equal(validateDepth(samplePages, "2"), 3);
    assert.equal(validateDepth(samplePages, "4"), 4);
  });

  it("countDescendants counts all descendants", () => {
    assert.equal(countDescendants(samplePages, "1"), 3); // 2, 3, 4
    assert.equal(countDescendants(samplePages, "2"), 1); // 4
    assert.equal(countDescendants(samplePages, "3"), 0);
    assert.equal(countDescendants(samplePages, "5"), 0);
  });

  it("getSubtreeIds returns all IDs in subtree including root", () => {
    const subtree = getSubtreeIds(samplePages, "1");
    assert.deepEqual(subtree.sort(), ["1", "2", "3", "4"].sort());
    
    const leafSubtree = getSubtreeIds(samplePages, "3");
    assert.deepEqual(leafSubtree, ["3"]);
  });

  it("wouldExceedMaxPages detects limit", () => {
    const manyPages: TreePage[] = Array.from({ length: MAX_PAGES }, (_, i) => ({
      id: String(i), parentId: null, order: i * 1000, depth: 1, title: `Page ${i}`, isFavorite: false, status: "active"
    }));
    assert.equal(wouldExceedMaxPages(manyPages, 0), false);
    assert.equal(wouldExceedMaxPages(manyPages, 1), true);
  });
});
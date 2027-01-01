import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canStartSheetDrag, clampSheetDragOffset, shouldCloseSheetOnDrag } from "./bottomSheetDrag";

describe("bottomSheetDrag helpers", () => {
  it("clamps upward drags and non-finite deltas to zero", () => {
    assert.equal(clampSheetDragOffset(-40), 0);
    assert.equal(clampSheetDragOffset(0), 0);
    assert.equal(clampSheetDragOffset(75), 75);
    assert.equal(clampSheetDragOffset(Number.NaN), 0);
  });

  it("blocks sheet drag from scrolled inner content unless started on the handle", () => {
    assert.equal(canStartSheetDrag({ startedInHandle: true, hasScrolledContainer: true }), true);
    assert.equal(canStartSheetDrag({ startedInHandle: false, hasScrolledContainer: true }), false);
    assert.equal(canStartSheetDrag({ startedInHandle: false, hasScrolledContainer: false }), true);
  });

  it("closes on distance >= min(140, 30% height) or fast downward flick", () => {
    assert.equal(shouldCloseSheetOnDrag({ offsetPx: 140, heightPx: 600, velocityPxPerMs: 0.1 }), true);
    assert.equal(shouldCloseSheetOnDrag({ offsetPx: 90, heightPx: 300, velocityPxPerMs: 0.1 }), true);
    assert.equal(shouldCloseSheetOnDrag({ offsetPx: 30, heightPx: 500, velocityPxPerMs: 0.55 }), true);
    assert.equal(shouldCloseSheetOnDrag({ offsetPx: 40, heightPx: 500, velocityPxPerMs: 0.1 }), false);
  });
});

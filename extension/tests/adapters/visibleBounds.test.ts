import { describe, expect, it } from 'vitest';
import { intersectVisibleBounds } from '../../src/adapters/visibleBounds';

describe('intersectVisibleBounds', () => {
  it('clips editor bounds to viewport and independently clipped ancestor axes', () => {
    const visible = intersectVisibleBounds(
      { left: -20, top: 10, right: 320, bottom: 240 },
      { left: 0, top: 0, right: 500, bottom: 400 },
      [
        { bounds: { left: 40, top: 25, right: 280, bottom: 180 }, clipX: false, clipY: true },
        { bounds: { left: 30, top: 0, right: 260, bottom: 400 }, clipX: true, clipY: false },
      ],
    );
    expect(visible).toEqual({ left: 30, top: 25, right: 260, bottom: 180 });
  });

  it('returns an empty intersection when the editor is outside an ancestor clip', () => {
    const visible = intersectVisibleBounds(
      { left: 10, top: 220, right: 310, bottom: 280 },
      { left: 0, top: 0, right: 500, bottom: 400 },
      [{ bounds: { left: 0, top: 0, right: 400, bottom: 200 }, clipX: true, clipY: true }],
    );
    expect(visible.right).toBeGreaterThan(visible.left);
    expect(visible.bottom).toBeLessThanOrEqual(visible.top);
  });
});

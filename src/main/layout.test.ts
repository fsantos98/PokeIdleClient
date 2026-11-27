import { describe, expect, it } from 'vitest';
import { ACCOUNT_PAIRS, layoutBounds, withToolbar } from './layout';

describe('layoutBounds', () => {
  it('focus shows one account full size and hides the rest', () => {
    expect(layoutBounds({ kind: 'focus', account: 2 }, 1280, 800)).toEqual([
      null,
      null,
      { x: 0, y: 0, width: 1280, height: 800 },
      null,
    ]);
  });

  it('pair puts two accounts side by side with no gap on odd widths', () => {
    expect(layoutBounds({ kind: 'pair', accounts: [3, 1] }, 1281, 800)).toEqual([
      null,
      { x: 640, y: 0, width: 641, height: 800 },
      null,
      { x: 0, y: 0, width: 640, height: 800 },
    ]);
  });

  it('grid shows all four in a 2×2 grid', () => {
    expect(layoutBounds({ kind: 'grid' }, 1280, 800)).toEqual([
      { x: 0, y: 0, width: 640, height: 400 },
      { x: 640, y: 0, width: 640, height: 400 },
      { x: 0, y: 400, width: 640, height: 400 },
      { x: 640, y: 400, width: 640, height: 400 },
    ]);
  });

  it('stats hides every game view', () => {
    expect(layoutBounds({ kind: 'stats' }, 1280, 800)).toEqual([null, null, null, null]);
  });

  it('offers every pair of accounts once', () => {
    expect(ACCOUNT_PAIRS).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ]);
  });
});

describe('withToolbar', () => {
  it('puts the toolbar on top and gives the rest to the game view', () => {
    expect(withToolbar({ x: 640, y: 400, width: 640, height: 400 }, 32)).toEqual({
      toolbar: { x: 640, y: 400, width: 640, height: 32 },
      view: { x: 640, y: 432, width: 640, height: 368 },
    });
  });
});

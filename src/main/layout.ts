/**
 * Account indexes are zero-based internally and shown to the user as 1–4 (four accounts per
 * instance is an owner requirement).
 */
export type AccountIndex = 0 | 1 | 2 | 3;

export type Layout =
  | { kind: 'focus'; account: AccountIndex }
  | { kind: 'pair'; accounts: readonly [AccountIndex, AccountIndex] }
  | { kind: 'grid' }
  /** The stats overview (stats-view.ts) instead of the games; every game view is hidden. */
  | { kind: 'stats' };

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const ACCOUNTS: readonly AccountIndex[] = [0, 1, 2, 3];

/** Layout shown at start-up. */
export const DEFAULT_LAYOUT: Layout = { kind: 'grid' };

/** Every unordered pair of accounts, for the side-by-side layout. */
export const ACCOUNT_PAIRS: readonly (readonly [AccountIndex, AccountIndex])[] = ACCOUNTS.flatMap(
  (a) => ACCOUNTS.filter((b) => b > a).map((b) => [a, b] as const),
);

/** Splits `total` into `parts` integer lengths with no gap; the last part takes the remainder. */
function split(total: number, parts: number): { start: number; length: number }[] {
  const size = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => ({
    start: i * size,
    length: i === parts - 1 ? total - i * size : size,
  }));
}

/**
 * Bounds for each account's view in a content area of the given size, indexed by account.
 * `null` means the view is hidden (it stays alive, so the game is not reloaded).
 */
export function layoutBounds(layout: Layout, width: number, height: number): (Rect | null)[] {
  const bounds: (Rect | null)[] = ACCOUNTS.map(() => null);
  const full = { start: 0, length: height };

  switch (layout.kind) {
    case 'focus':
      bounds[layout.account] = { x: 0, y: 0, width, height };
      break;
    case 'pair':
      split(width, 2).forEach((col, i) => {
        bounds[layout.accounts[i] as AccountIndex] = rect(col, full);
      });
      break;
    case 'grid': {
      const cols = split(width, 2);
      const rows = split(height, 2);
      ACCOUNTS.forEach((account) => {
        bounds[account] = rect(cols[account % 2]!, rows[Math.floor(account / 2)]!);
      });
      break;
    }
    case 'stats':
      break;
  }
  return bounds;
}

function rect(
  col: { start: number; length: number },
  row: { start: number; length: number },
): Rect {
  return { x: col.start, y: row.start, width: col.length, height: row.length };
}

/** Width in pixels of the account sidebar down the left of the window. */
export const SIDEBAR_WIDTH = 240;

/** Height in pixels of the toolbar above each account's view. */
export const TOOLBAR_HEIGHT = 32;

/** Splits one account's area into its toolbar (top) and its game view (the rest). */
export function withToolbar(area: Rect, toolbarHeight: number): { toolbar: Rect; view: Rect } {
  const height = Math.min(toolbarHeight, area.height);
  return {
    toolbar: { ...area, height },
    view: { ...area, y: area.y + height, height: area.height - height },
  };
}

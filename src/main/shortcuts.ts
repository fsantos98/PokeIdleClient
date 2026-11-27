import type { Input } from 'electron';
import type { AccountIndex, Layout } from './layout';

/**
 * Layout shortcuts (Ctrl+1–4 focus an account, Ctrl+G the grid, Ctrl+S the stats overview). Menu accelerators alone are
 * unreliable: they only fire when the focused page leaves the key unhandled, and the game
 * handles keys itself. Every view therefore checks its input with this before the page sees it.
 * Digits use the physical key so they work on any keyboard layout and on the numpad.
 */
export function layoutForShortcut(
  input: Pick<Input, 'type' | 'control' | 'alt' | 'shift' | 'meta' | 'key' | 'code'>,
): Layout | null {
  if (input.type !== 'keyDown' || !input.control || input.alt || input.shift || input.meta) {
    return null;
  }
  const digit = /^(?:Digit|Numpad)([1-4])$/.exec(input.code)?.[1];
  if (digit) return { kind: 'focus', account: (Number(digit) - 1) as AccountIndex };
  const key = input.key.toLowerCase();
  if (key === 'g') return { kind: 'grid' };
  if (key === 's') return { kind: 'stats' };
  return null;
}

import type { Input } from 'electron';

/** Zoom of an account's game view: Chrome's steps, from 50% to 200%. */
export const ZOOM_FACTORS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

export type ZoomCommand = 'zoom-in' | 'zoom-out' | 'zoom-reset';

/** The zoom factor after a command; a factor between steps moves to the nearest step that way. */
export function nextZoom(current: number, command: ZoomCommand): number {
  const epsilon = 0.001;
  switch (command) {
    case 'zoom-reset':
      return 1;
    case 'zoom-in':
      return ZOOM_FACTORS.find((f) => f > current + epsilon) ?? ZOOM_FACTORS.at(-1)!;
    case 'zoom-out':
      return ZOOM_FACTORS.findLast((f) => f < current - epsilon) ?? ZOOM_FACTORS[0];
  }
}

/**
 * Ctrl + `+` / `=`, Ctrl + `-` and Ctrl+0, top row or numpad. Matches the US physical key or the
 * typed character, so `+` and `-` work on other layouts (e.g. Portuguese). Shift is allowed:
 * `+` needs it on some layouts.
 */
export function zoomForShortcut(
  input: Pick<Input, 'type' | 'control' | 'alt' | 'meta' | 'key' | 'code'>,
): ZoomCommand | null {
  if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return null;
  if (input.code === 'Equal' || input.code === 'NumpadAdd' || input.key === '+') return 'zoom-in';
  if (input.code === 'Minus' || input.code === 'NumpadSubtract' || input.key === '-') {
    return 'zoom-out';
  }
  if (input.code === 'Digit0' || input.code === 'Numpad0') return 'zoom-reset';
  return null;
}

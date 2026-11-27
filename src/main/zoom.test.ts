import { describe, expect, it } from 'vitest';
import { nextZoom, zoomForShortcut } from './zoom';

describe('nextZoom', () => {
  it('steps through the zoom levels and stops at either end', () => {
    expect(nextZoom(1, 'zoom-in')).toBe(1.1);
    expect(nextZoom(1, 'zoom-out')).toBe(0.9);
    expect(nextZoom(2, 'zoom-in')).toBe(2);
    expect(nextZoom(0.5, 'zoom-out')).toBe(0.5);
    expect(nextZoom(1.3, 'zoom-out')).toBe(1.25);
    expect(nextZoom(1.75, 'zoom-reset')).toBe(1);
  });
});

describe('zoomForShortcut', () => {
  const key = (code: string, key: string, control = true) => ({
    type: 'keyDown',
    control,
    alt: false,
    meta: false,
    key,
    code,
  });

  it('maps Ctrl + +/=, Ctrl + - and Ctrl+0, top row or numpad', () => {
    expect(zoomForShortcut(key('Equal', '='))).toBe('zoom-in');
    expect(zoomForShortcut(key('NumpadAdd', '+'))).toBe('zoom-in');
    expect(zoomForShortcut(key('BracketRight', '+'))).toBe('zoom-in'); // Portuguese layout
    expect(zoomForShortcut(key('Slash', '-'))).toBe('zoom-out'); // Portuguese layout
    expect(zoomForShortcut(key('NumpadSubtract', '-'))).toBe('zoom-out');
    expect(zoomForShortcut(key('Digit0', '0'))).toBe('zoom-reset');
    expect(zoomForShortcut(key('Digit0', '0', false))).toBeNull();
  });
});

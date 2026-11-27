import { describe, expect, it } from 'vitest';
import { layoutForShortcut } from './shortcuts';

const key = (code: string, key: string, mods: { control?: boolean; shift?: boolean } = {}) => ({
  type: 'keyDown',
  control: mods.control ?? true,
  alt: false,
  shift: mods.shift ?? false,
  meta: false,
  key,
  code,
});

describe('layoutForShortcut', () => {
  it('maps Ctrl+1–4 (top row or numpad), Ctrl+G and Ctrl+S to layouts', () => {
    expect(layoutForShortcut(key('Digit1', '1'))).toEqual({ kind: 'focus', account: 0 });
    expect(layoutForShortcut(key('Numpad4', '4'))).toEqual({ kind: 'focus', account: 3 });
    expect(layoutForShortcut(key('KeyG', 'g'))).toEqual({ kind: 'grid' });
    expect(layoutForShortcut(key('KeyS', 's'))).toEqual({ kind: 'stats' });
  });

  it('leaves every other key to the page', () => {
    expect(layoutForShortcut(key('Digit1', '1', { control: false }))).toBeNull();
    expect(layoutForShortcut(key('Digit2', '"', { shift: true }))).toBeNull();
    expect(layoutForShortcut(key('Digit5', '5'))).toBeNull();
    expect(layoutForShortcut({ ...key('Digit1', '1'), type: 'keyUp' })).toBeNull();
  });
});

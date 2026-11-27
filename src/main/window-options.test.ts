import { describe, expect, it } from 'vitest';
import { ACCOUNTS } from './layout';
import { accountViewOptions, mainWindowOptions, uiViewOptions } from './window-options';

const secure = { contextIsolation: true, sandbox: true, nodeIntegration: false };

describe('mainWindowOptions', () => {
  it('keeps the renderer isolated and sandboxed', () => {
    expect(mainWindowOptions().webPreferences).toMatchObject(secure);
  });
});

describe('accountViewOptions', () => {
  it('gives every account its own persistent, sandboxed session', () => {
    const prefs = ACCOUNTS.map((account) => accountViewOptions(account).webPreferences);
    prefs.forEach((p) => expect(p).toMatchObject(secure));

    const partitions = prefs.map((p) => p?.partition);
    expect(partitions).toEqual([
      'persist:account-1',
      'persist:account-2',
      'persist:account-3',
      'persist:account-4',
    ]);
  });
});

describe('uiViewOptions', () => {
  it('is sandboxed and kept off every account session', () => {
    const prefs = uiViewOptions('preload.js').webPreferences;
    expect(prefs).toMatchObject({ ...secure, partition: 'ui', preload: 'preload.js' });
  });
});

import type { BrowserWindowConstructorOptions, WebContentsViewConstructorOptions } from 'electron';
import type { AccountIndex } from './layout';

/** The game every account view loads. */
export const GAME_URL = 'https://pokeidle.io/';

/** Renderer security defaults (ADR 0001), shared by the window and every account view. */
const secureWebPreferences = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
} as const;

/**
 * Options for the main window. Security defaults live here so every window and view shares
 * them and they stay covered by a test.
 */
export function mainWindowOptions(): BrowserWindowConstructorOptions {
  return {
    width: 1280,
    height: 800,
    title: 'PokeIdle Client',
    backgroundColor: '#1e1e1e',
    webPreferences: { ...secureWebPreferences },
  };
}

/**
 * The persistent session partition of one account (ADR 0001). `persist:` keeps cookies and
 * storage on disk across restarts; each account has its own, so nothing is shared.
 */
export function accountPartition(account: AccountIndex): string {
  return `persist:account-${account + 1}`;
}

/** Options for one account's game view. */
export function accountViewOptions(account: AccountIndex): WebContentsViewConstructorOptions {
  return {
    webPreferences: {
      ...secureWebPreferences,
      partition: accountPartition(account),
      // Hidden accounts (focus and side-by-side layouts) must keep playing at full speed.
      backgroundThrottling: false,
    },
  };
}

/**
 * Options for the app's own bars (view selector, account toolbars; see ui-page.ts). They get
 * their own in-memory partition, so they never touch an account's session.
 */
export function uiViewOptions(preloadPath: string): WebContentsViewConstructorOptions {
  return {
    webPreferences: { ...secureWebPreferences, partition: 'ui', preload: preloadPath },
  };
}

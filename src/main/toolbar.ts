import type { AccountIndex } from './layout';
import { uiPageUrl } from './ui-page';
import type { ZoomCommand } from './zoom';

/**
 * The toolbar above each account's view (P3): account label, back / forward / reload,
 * and cookie actions. It runs in its own sandboxed view; the main process works out which
 * account a message is for from the sending view, never from the message itself.
 */

/** IPC channels between a toolbar and the main process. src/preload/toolbar.ts mirrors these. */
export const TOOLBAR_CHANNELS = {
  /** toolbar → main (send): a {@link NavCommand}. */
  navigate: 'toolbar:navigate',
  /** toolbar → main (invoke): a pasted Cookie string; resolves to a {@link CookieResult}. */
  setCookies: 'toolbar:set-cookies',
  /** toolbar → main (invoke): copy the account's cookies to the clipboard; a {@link CookieResult}. */
  copyCookies: 'toolbar:copy-cookies',
  /** toolbar → main (invoke): clear the account's cookies; resolves to a {@link CookieResult}. */
  clearCookies: 'toolbar:clear-cookies',
  /** main → toolbar: a {@link NavState}. */
  navState: 'toolbar:nav-state',
} as const;

export type NavCommand = 'back' | 'forward' | 'reload' | ZoomCommand;

export interface NavState {
  canGoBack: boolean;
  canGoForward: boolean;
  /** The game view's zoom, e.g. 110. */
  zoomPercent: number;
}

export interface CookieResult {
  ok: boolean;
  /** Shown in the toolbar; never contains a cookie value. */
  message: string;
}

export function isNavCommand(value: unknown): value is NavCommand {
  return (
    value === 'back' ||
    value === 'forward' ||
    value === 'reload' ||
    value === 'zoom-in' ||
    value === 'zoom-out' ||
    value === 'zoom-reset'
  );
}

const TOOLBAR_CSS = `
  .label { font-weight: 600; margin-right: 6px; }
  form { display: flex; flex: 1; gap: 4px; min-width: 0; }
  form[hidden] { display: none; }
  input {
    flex: 1; min-width: 0; height: 24px; padding: 0 6px; border: 1px solid #555;
    border-radius: 4px; background: #1e1e1e; color: inherit; font: inherit;
  }
  .status { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #9ad; }
  .status.error { color: #f88; }
  #zoom-reset { min-width: 48px; font-variant-numeric: tabular-nums; }
`;

/** The toolbar page for one account (no scripts; src/preload/toolbar.ts wires it). */
export function toolbarUrl(account: AccountIndex): string {
  const label = `Account ${account + 1}`;
  return uiPageUrl(
    label,
    TOOLBAR_CSS,
    `<span class="label">${label}</span>
  <button id="back" title="Back" disabled>&#9664;</button>
  <button id="forward" title="Forward" disabled>&#9654;</button>
  <button id="reload" title="Reload">&#10227;</button>
  <button id="zoom-out" title="Zoom out (Ctrl+-)">&minus;</button>
  <button id="zoom-reset" title="Reset zoom (Ctrl+0)">100%</button>
  <button id="zoom-in" title="Zoom in (Ctrl++)">+</button>
  <span id="status" class="status" role="status"></span>
  <form id="cookie-form" hidden>
    <input id="cookie-input" type="password" autocomplete="off" spellcheck="false"
      placeholder="Paste a Cookie string: name=value; name2=value2" aria-label="Cookie string">
    <button type="submit">Set</button>
    <button type="button" id="cookie-cancel">Cancel</button>
  </form>
  <button id="cookies" title="Set cookies for ${label}">Cookies&hellip;</button>
  <button id="copy-cookies" title="Copy ${label}'s cookies to the clipboard">Copy cookies</button>
  <button id="clear-cookies" title="Clear all cookies of ${label} (logs it out)">Clear cookies</button>`,
  );
}

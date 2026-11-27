/**
 * Preload for an account toolbar (see src/main/toolbar.ts). The toolbar page has no scripts of
 * its own, so this wires its buttons directly. Sandboxed preloads cannot require local files:
 * only types are imported, and the channel names are repeated (type-checked to match).
 */
import { ipcRenderer } from 'electron';
import type { CookieResult, NavCommand, NavState, TOOLBAR_CHANNELS } from '../main/toolbar';

const CHANNELS: typeof TOOLBAR_CHANNELS = {
  navigate: 'toolbar:navigate',
  setCookies: 'toolbar:set-cookies',
  copyCookies: 'toolbar:copy-cookies',
  clearCookies: 'toolbar:clear-cookies',
  navState: 'toolbar:nav-state',
};

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Toolbar element #${id} is missing`);
  return found as T;
}

window.addEventListener('DOMContentLoaded', () => {
  const back = element<HTMLButtonElement>('back');
  const forward = element<HTMLButtonElement>('forward');
  const status = element<HTMLSpanElement>('status');
  const form = element<HTMLFormElement>('cookie-form');
  const input = element<HTMLInputElement>('cookie-input');
  const cookiesButton = element<HTMLButtonElement>('cookies');
  const copyButton = element<HTMLButtonElement>('copy-cookies');
  const clearButton = element<HTMLButtonElement>('clear-cookies');

  const navigate = (command: NavCommand): void => ipcRenderer.send(CHANNELS.navigate, command);
  back.addEventListener('click', () => navigate('back'));
  forward.addEventListener('click', () => navigate('forward'));
  element('reload').addEventListener('click', () => navigate('reload'));
  element('zoom-in').addEventListener('click', () => navigate('zoom-in'));
  element('zoom-out').addEventListener('click', () => navigate('zoom-out'));
  const zoomReset = element<HTMLButtonElement>('zoom-reset');
  zoomReset.addEventListener('click', () => navigate('zoom-reset'));

  ipcRenderer.on(CHANNELS.navState, (_event, state: NavState) => {
    back.disabled = !state.canGoBack;
    forward.disabled = !state.canGoForward;
    zoomReset.textContent = `${state.zoomPercent}%`;
  });

  const showResult = (result: CookieResult): void => {
    status.textContent = result.message;
    status.classList.toggle('error', !result.ok);
  };
  const showForm = (shown: boolean): void => {
    form.hidden = !shown;
    if (shown) status.textContent = '';
    cookiesButton.hidden = shown;
    copyButton.hidden = shown;
    clearButton.hidden = shown;
    input.value = '';
    if (shown) input.focus();
  };

  cookiesButton.addEventListener('click', () => showForm(true));
  element('cookie-cancel').addEventListener('click', () => showForm(false));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void (ipcRenderer.invoke(CHANNELS.setCookies, input.value) as Promise<CookieResult>).then(
      (result) => {
        if (result.ok) showForm(false);
        showResult(result);
      },
    );
  });

  copyButton.addEventListener('click', () => {
    void (ipcRenderer.invoke(CHANNELS.copyCookies) as Promise<CookieResult>).then(showResult);
  });

  clearButton.addEventListener('click', () => {
    if (!window.confirm(`${document.title}: clear all cookies? This logs the account out.`)) return;
    void (ipcRenderer.invoke(CHANNELS.clearCookies) as Promise<CookieResult>).then(showResult);
  });
});

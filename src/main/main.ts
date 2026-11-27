import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  shell,
  WebContentsView,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron';
import path from 'node:path';
import { clearCookies, getCookieString, setCookieString } from './account-cookies';
import {
  ACCOUNTS,
  DEFAULT_LAYOUT,
  layoutBounds,
  SIDEBAR_WIDTH,
  TOOLBAR_HEIGHT,
  withToolbar,
  type Layout,
} from './layout';
import { appMenuTemplate } from './menu';
import { layoutForShortcut } from './shortcuts';
import { startSocketCapture } from './socket-capture';
import { loadSpeciesTypes } from './species-catalogue';
import { nextZoom, zoomForShortcut } from './zoom';
import { applyMessage, initialGameState, summarise } from './game-state';
import {
  isSidebarChoice,
  layoutForChoice,
  SIDEBAR_CHANNELS,
  sidebarUrl,
  visibleAccounts,
  type SidebarState,
} from './sidebar';
import { initialTally } from './session-stats';
import { loadTally, saveTally, statsFile } from './stats-store';
import { STATS_CHANNELS, statsCard, statsUrl, type StatsState } from './stats-view';
import {
  isNavCommand,
  TOOLBAR_CHANNELS,
  toolbarUrl,
  type CookieResult,
  type NavCommand,
  type NavState,
} from './toolbar';
import { accountViewOptions, GAME_URL, mainWindowOptions, uiViewOptions } from './window-options';

const PRELOADS = path.join(__dirname, '..', 'preload');

/** Per-instance folder for the socket logs (userData is never shared between instances). */
const socketLogDir = (): string => path.join(app.getPath('userData'), 'socket-logs');
/** Per-instance folder for the saved statistics (stats-store.ts). */
const statsDir = (): string => path.join(app.getPath('userData'), 'stats');

/** How often statistics and localStorage are saved (and once more when the window closes). */
const SAVE_STATS_EVERY_MS = 30_000;

/** Runs a cookie action for the toolbar, turning failures into a message (never a value). */
async function cookieAction(action: () => Promise<string>): Promise<CookieResult> {
  try {
    return { ok: true, message: await action() };
  } catch (error: unknown) {
    // Messages from account-cookies.ts and Electron never contain a cookie value.
    return { ok: false, message: error instanceof Error ? error.message : 'Failed' };
  }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function createMainWindow(): void {
  const win = new BrowserWindow(mainWindowOptions());

  const sidebar = new WebContentsView(uiViewOptions(path.join(PRELOADS, 'sidebar.js')));
  win.contentView.addChildView(sidebar);
  // The stats overview covers the game area in the stats layout (stats-view.ts).
  const statsView = new WebContentsView(uiViewOptions(path.join(PRELOADS, 'stats.js')));
  win.contentView.addChildView(statsView);

  // One game view per account, each on its own persistent partition (ADR 0001), with a toolbar
  // above it. Views are created once and only moved or hidden afterwards, so changing layout
  // never reloads a game.
  const accounts = ACCOUNTS.map((account) => {
    const view = new WebContentsView(accountViewOptions(account));
    const toolbar = new WebContentsView(uiViewOptions(path.join(PRELOADS, 'toolbar.js')));
    win.contentView.addChildView(view);
    win.contentView.addChildView(toolbar);

    const history = view.webContents.navigationHistory;
    const sendNavState = (): void => {
      const state: NavState = {
        canGoBack: history.canGoBack(),
        canGoForward: history.canGoForward(),
        zoomPercent: Math.round(view.webContents.getZoomFactor() * 100),
      };
      toolbar.webContents.send(TOOLBAR_CHANNELS.navState, state);
    };
    view.webContents.on('did-navigate', sendNavState);
    view.webContents.on('did-navigate-in-page', sendNavState);
    // Live game info for the sidebar, read from the account's own WebSocket traffic.
    const game = initialGameState();
    // Statistics carry over from the last run (stats-store.ts).
    game.tally = loadTally(statsFile(statsDir(), account));
    startSocketCapture(view.webContents, account, socketLogDir(), (event) => {
      if (event.kind === 'frame' && event.direction === 'in' && event.opcode === 1) {
        applyMessage(game, event.payload, Date.now());
      } else if (event.kind === 'close') {
        game.connected = false;
        game.wild = null;
      }
    });
    toolbar.webContents.on('did-finish-load', sendNavState);

    toolbar.webContents.loadURL(toolbarUrl(account)).catch((error: unknown) => {
      console.error(`Account ${account + 1}: failed to load the toolbar:`, error);
    });
    view.webContents.loadURL(GAME_URL).catch((error: unknown) => {
      console.error(`Account ${account + 1}: failed to load the game:`, error);
    });
    return { account, view, toolbar, sendNavState, game };
  });

  let layout: Layout = DEFAULT_LAYOUT;
  const applyLayout = (): void => {
    const [width = 0, height = 0] = win.getContentSize();
    const sidebarWidth = Math.min(SIDEBAR_WIDTH, width);
    sidebar.setBounds({ x: 0, y: 0, width: sidebarWidth, height });
    statsView.setVisible(layout.kind === 'stats');
    statsView.setBounds({ x: sidebarWidth, y: 0, width: width - sidebarWidth, height });
    layoutBounds(layout, width - sidebarWidth, height).forEach((area, index) => {
      const target = accounts[index];
      if (!target) return;
      target.view.setVisible(area !== null);
      target.toolbar.setVisible(area !== null);
      if (!area) return;
      const split = withToolbar({ ...area, x: area.x + sidebarWidth }, TOOLBAR_HEIGHT);
      target.toolbar.setBounds(split.toolbar);
      target.view.setBounds(split.view);
    });
  };
  // Public species data for hunt suggestions; until it loads, types seen in battle are used.
  let speciesTypes = new Map<number, string[]>();
  loadSpeciesTypes()
    .then((types) => {
      speciesTypes = types;
    })
    .catch((error: unknown) => {
      console.error('Failed to load species types:', error);
    });

  /** Sends the sidebar (and, when shown, the stats overview) the latest summaries. */
  const sendSidebarState = (): void => {
    if (sidebar.webContents.isDestroyed()) return;
    const now = Date.now();
    const summaries = accounts.map(({ game }) => summarise(game, now, speciesTypes));
    const state: SidebarState = { ...visibleAccounts(layout), accounts: summaries };
    sidebar.webContents.send(SIDEBAR_CHANNELS.state, state);
    if (layout.kind === 'stats' && !statsView.webContents.isDestroyed()) {
      const stats: StatsState = { cards: summaries.map((summary) => statsCard(summary, now)) };
      statsView.webContents.send(STATS_CHANNELS.state, stats);
    }
  };
  // Twice a second: game state changes many times a second in battle, and the centre
  // countdown and idle status depend on the clock.
  const sidebarTimer = setInterval(sendSidebarState, 500);
  win.on('closed', () => clearInterval(sidebarTimer));
  const setLayout = (next: Layout): void => {
    layout = next;
    applyLayout();
    sendSidebarState();
  };

  sidebar.webContents.on('did-finish-load', sendSidebarState);
  sidebar.webContents.loadURL(sidebarUrl()).catch((error: unknown) => {
    console.error('Failed to load the sidebar:', error);
  });
  statsView.webContents.on('did-finish-load', sendSidebarState);
  statsView.webContents.loadURL(statsUrl()).catch((error: unknown) => {
    console.error('Failed to load the stats view:', error);
  });
  ipcMain.on(STATS_CHANNELS.select, (event, account: unknown) => {
    if (event.sender !== statsView.webContents) return;
    const target = accounts.find((a) => a.account === account);
    if (target) setLayout({ kind: 'focus', account: target.account });
  });
  ipcMain.on(STATS_CHANNELS.reset, (event, account: unknown) => {
    if (event.sender !== statsView.webContents) return;
    const target = accounts.find((a) => a.account === account);
    if (!target) return;
    target.game.tally = initialTally();
    saveTally(statsFile(statsDir(), target.account), target.game.tally);
    sendSidebarState();
  });
  // Also writes each account's pending localStorage to disk: Chromium otherwise commits it
  // lazily, so the game's latest settings could be lost if the app is killed rather than closed.
  const saveStats = (): void => {
    for (const { account, game, view } of accounts) {
      saveTally(statsFile(statsDir(), account), game.tally);
      if (!view.webContents.isDestroyed()) view.webContents.session.flushStorageData();
    }
  };
  const saveTimer = setInterval(saveStats, SAVE_STATS_EVERY_MS);
  // 'close' fires while the game views are still alive, so their storage can be flushed too.
  win.on('close', saveStats);
  win.on('closed', () => clearInterval(saveTimer));
  ipcMain.on(SIDEBAR_CHANNELS.select, (event, choice: unknown) => {
    if (event.sender !== sidebar.webContents || !isSidebarChoice(choice)) return;
    setLayout(layoutForChoice(choice));
  });

  /** Runs a toolbar command on one account's game view. */
  const runCommand = (target: (typeof accounts)[number], command: NavCommand): void => {
    const contents = target.view.webContents;
    switch (command) {
      case 'back':
        if (contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack();
        return;
      case 'forward':
        if (contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward();
        return;
      case 'reload':
        contents.reload();
        return;
      default:
        // Each account has its own session, so its zoom never affects another account.
        contents.setZoomFactor(nextZoom(contents.getZoomFactor(), command));
        target.sendNavState();
    }
  };

  // Shortcuts must work whichever view has focus, even when the game handles the key. Zoom
  // shortcuts act on the account whose game or toolbar has focus.
  const watchShortcuts = (contents: WebContents, target?: (typeof accounts)[number]): void => {
    contents.on('before-input-event', (event, input) => {
      const next = layoutForShortcut(input);
      const zoom = target ? zoomForShortcut(input) : null;
      if (next) setLayout(next);
      else if (zoom && target) runCommand(target, zoom);
      else return;
      event.preventDefault();
    });
  };
  watchShortcuts(sidebar.webContents);
  watchShortcuts(statsView.webContents);
  for (const target of accounts) {
    watchShortcuts(target.view.webContents, target);
    watchShortcuts(target.toolbar.webContents, target);
    // Ctrl + mouse wheel over a game.
    target.view.webContents.on('zoom-changed', (_event, direction) => {
      runCommand(target, direction === 'in' ? 'zoom-in' : 'zoom-out');
    });
  }

  // A toolbar acts only on its own account: the account comes from the sending view.
  const accountOf = (event: IpcMainEvent | IpcMainInvokeEvent) =>
    accounts.find(({ toolbar }) => toolbar.webContents === event.sender);

  ipcMain.on(TOOLBAR_CHANNELS.navigate, (event, command: unknown) => {
    const target = accountOf(event);
    if (target && isNavCommand(command)) runCommand(target, command);
  });

  ipcMain.handle(TOOLBAR_CHANNELS.setCookies, (event, raw: unknown): Promise<CookieResult> => {
    const target = accountOf(event);
    if (!target || typeof raw !== 'string') {
      return Promise.resolve({ ok: false, message: 'Invalid request' });
    }
    return cookieAction(async () => {
      const contents = target.view.webContents;
      const count = await setCookieString(contents.session, GAME_URL, raw, Date.now());
      contents.reload();
      return `Set ${plural(count, 'cookie')}; reloaded`;
    });
  });

  ipcMain.handle(TOOLBAR_CHANNELS.copyCookies, (event): Promise<CookieResult> => {
    const target = accountOf(event);
    if (!target) return Promise.resolve({ ok: false, message: 'Invalid request' });
    return cookieAction(async () => {
      const { count, text } = await getCookieString(target.view.webContents.session, GAME_URL);
      if (count === 0) throw new Error('No cookies to copy');
      await clipboard.writeText(text);
      return `Copied ${plural(count, 'cookie')} to the clipboard`;
    });
  });

  ipcMain.handle(TOOLBAR_CHANNELS.clearCookies, (event): Promise<CookieResult> => {
    const target = accountOf(event);
    if (!target) return Promise.resolve({ ok: false, message: 'Invalid request' });
    return cookieAction(async () => {
      await clearCookies(target.view.webContents.session);
      target.view.webContents.reload();
      return 'Cookies cleared; reloaded';
    });
  });

  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      appMenuTemplate(setLayout, () => {
        shell.openPath(socketLogDir()).then((error) => {
          if (error) console.error('Failed to open the socket logs folder:', error);
        }, console.error);
      }),
    ),
  );

  // 'resize' alone can miss maximise/restore on Windows.
  win.on('resize', applyLayout);
  win.on('maximize', applyLayout);
  win.on('unmaximize', applyLayout);
  win.on('restore', applyLayout);
  applyLayout();
}

app.on('window-all-closed', () => {
  app.quit();
});

app
  .whenReady()
  .then(createMainWindow)
  .catch((error: unknown) => {
    console.error('Failed to start:', error);
    app.quit();
  });

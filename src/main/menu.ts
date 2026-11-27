import type { MenuItemConstructorOptions } from 'electron';
import { ACCOUNT_PAIRS, ACCOUNTS, type Layout } from './layout';

/**
 * Application menu: standard File/Edit menus, a Layout menu and a Logs menu. Switching layout only moves
 * or hides views (see layout.ts), so no game is reloaded.
 */
export function appMenuTemplate(
  setLayout: (layout: Layout) => void,
  openSocketLogs: () => void,
): MenuItemConstructorOptions[] {
  return [
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'Layout',
      submenu: [
        ...ACCOUNTS.map((account): MenuItemConstructorOptions => ({
          label: `Focus account ${account + 1}`,
          accelerator: `CmdOrCtrl+${account + 1}`,
          click: () => setLayout({ kind: 'focus', account }),
        })),
        { type: 'separator' },
        {
          label: 'Side by side',
          submenu: ACCOUNT_PAIRS.map(([a, b]) => ({
            label: `Accounts ${a + 1} and ${b + 1}`,
            click: () => setLayout({ kind: 'pair', accounts: [a, b] }),
          })),
        },
        { type: 'separator' },
        {
          label: 'Grid (all four)',
          accelerator: 'CmdOrCtrl+G',
          click: () => setLayout({ kind: 'grid' }),
        },
        {
          label: 'Stats overview',
          accelerator: 'CmdOrCtrl+S',
          click: () => setLayout({ kind: 'stats' }),
        },
      ],
    },
    {
      label: 'Logs',
      submenu: [{ label: 'Open socket logs folder', click: openSocketLogs }],
    },
  ];
}

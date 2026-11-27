import type { AccountSummary } from './game-state';
import { icon, ICON_CSS, ICON_SPRITE, type IconName } from './icons';
import { ACCOUNTS, type AccountIndex, type Layout } from './layout';
import { uiPageUrl } from './ui-page';

/**
 * The sidebar down the left of the window: one tab per account, filling the full height, with
 * that account's live game info (from its WebSocket traffic, see game-state.ts). Clicking a tab
 * focuses the account; the buttons at the bottom show the grid or the stats overview. Tabs of the visible accounts
 * are highlighted.
 */

/** IPC channels between the sidebar and the main process. src/preload/sidebar.ts mirrors these. */
export const SIDEBAR_CHANNELS = {
  /** sidebar → main (send): a {@link SidebarChoice}. */
  select: 'sidebar:select',
  /** main → sidebar: a {@link SidebarState}. */
  state: 'sidebar:state',
} as const;

/** An account to focus, the grid or the stats overview. */
export type SidebarChoice = AccountIndex | 'grid' | 'stats';

export interface SidebarState {
  /** Accounts on screen (all four in the grid). */
  visible: AccountIndex[];
  grid: boolean;
  stats: boolean;
  /** One per account, indexed by account. */
  accounts: AccountSummary[];
}

export function isSidebarChoice(value: unknown): value is SidebarChoice {
  return value === 'grid' || value === 'stats' || (ACCOUNTS as readonly unknown[]).includes(value);
}

export function layoutForChoice(choice: SidebarChoice): Layout {
  if (choice === 'grid' || choice === 'stats') return { kind: choice };
  return { kind: 'focus', account: choice };
}

export function visibleAccounts(layout: Layout): Pick<SidebarState, 'visible' | 'grid' | 'stats'> {
  switch (layout.kind) {
    case 'focus':
      return { visible: [layout.account], grid: false, stats: false };
    case 'pair':
      return { visible: [...layout.accounts], grid: false, stats: false };
    case 'grid':
      return { visible: [...ACCOUNTS], grid: true, stats: false };
    case 'stats':
      return { visible: [], grid: false, stats: true };
  }
}

const CSS = `
  [hidden] { display: none !important; }
  body {
    flex-direction: column; align-items: stretch; gap: 6px; padding: 6px;
    border-bottom: 0; border-right: 1px solid #111; white-space: normal;
  }
  .tab {
    flex: 1 1 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 5px;
    padding: 8px; border: 1px solid #444; border-radius: 6px; background: #333; cursor: pointer;
  }
  .tab:hover { background: #3a3a3a; }
  .tab[aria-pressed='true'] { background: #2c3a48; border-color: #4a86c0; }
  .tab[data-alert='warn'] { border-color: #d9a43a; box-shadow: inset 4px 0 0 #d9a43a; }
  .tab[data-alert='bad'] {
    border-color: #e05555; box-shadow: inset 4px 0 0 #e05555;
    animation: pulse 1.6s ease-in-out infinite;
  }
  @keyframes pulse { 50% { border-color: #7a2a2a; } }
  .badges { display: flex; flex-wrap: wrap; gap: 4px; }
  .badges:empty { display: none; }
  .badge {
    padding: 1px 6px; border-radius: 9px; font-size: 11px; font-weight: 700;
    background: #5a4818; color: #ffe08a; border: 1px solid #d9a43a;
  }
  .badge[data-level='bad'] { background: #5a1f1f; color: #ffb4b4; border-color: #e05555; }
  .head { display: flex; align-items: baseline; gap: 6px; font-size: 13px; }
  .head .num { color: #8ab4e0; font-weight: 700; }
  .head .nick { flex: 1; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .head .lvl { color: #aaa; }
  .status { padding: 3px 6px; border-radius: 4px; background: #444; font-weight: 600; }
  .status[data-kind='fighting'] { background: #2e5a32; color: #c8f0c8; }
  .status[data-kind='hunting'] { background: #2f4a63; color: #cfe3f7; }
  .status[data-kind='centre'] { background: #6b3434; color: #f6d0d0; }
  .status[data-kind='idle'] { background: #6a5520; color: #f5e6b8; }
  .status[data-kind='offline'] { background: #444; color: #aaa; }
  .stats { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; margin: 0; }
  .stats dt { color: #999; }
  .stats dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  .stats dd[data-alert='warn'] { color: #ffd466; font-weight: 700; }
  .stats dd[data-alert='bad'] { color: #ff8a80; font-weight: 700; }
  .hunt { display: flex; flex-direction: column; gap: 2px; padding-top: 4px; border-top: 1px solid #444; }
  .hunt .title { color: #999; }
  .hunt .row { display: flex; justify-content: space-between; gap: 6px; }
  .hunt .row span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hunt .mult { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .hunt .good { color: #9be39f; }
  .hunt .poor { color: #ff8a80; }
  .bar { display: flex; flex-direction: column; gap: 2px; }
  .bar .label { display: flex; justify-content: space-between; gap: 6px; color: #bbb; }
  .bar .label span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar .track { height: 6px; border-radius: 3px; background: #222; overflow: hidden; }
  .bar .fill { height: 100%; width: 0; background: #4caf50; }
  .bar[data-bar='xp'] .fill { background: #5c9ded; }
  .bar[data-bar='wild'] .fill { background: #e57373; }
  .detail { color: #999; font-size: 11px; }
  .buttons { flex: none; display: flex; gap: 6px; }
  .buttons button { flex: 1; height: 28px; }
`;

const stat = (label: string, field: string, iconName: IconName): string =>
  `<dt>${icon(iconName)}${label}</dt><dd data-f="${field}">–</dd>`;

const bar = (name: string): string => `<div class="bar" data-bar="${name}" hidden>
      <div class="label"><span data-f="label"></span><span data-f="text"></span></div>
      <div class="track"><div class="fill"></div></div>
    </div>`;

/** The sidebar page (no scripts; src/preload/sidebar.ts wires and fills it). */
export function sidebarUrl(): string {
  const tabs = ACCOUNTS.map(
    (
      account,
    ) => `<div class="tab" data-choice="${account}" role="button" title="Show account ${account + 1} (Ctrl+${account + 1})">
    <div class="head"><span class="num">${account + 1}</span><span class="nick" data-f="nick">Account ${account + 1}</span><span class="lvl" data-f="level"></span></div>
    <div class="status" data-f="activity" data-kind="offline">Not connected</div>
    <div class="badges" data-f="badges"></div>
    <dl class="stats">
      ${stat('Gold', 'gold', 'gold')}
      ${stat('Diamonds', 'diamonds', 'diamond')}
      ${stat('Balls', 'balls', 'ball')}
      ${stat('Potions', 'potions', 'potion')}
      ${stat('Revives', 'revives', 'revive')}
    </dl>
    ${bar('active')}
    ${bar('wild')}
    ${bar('xp')}
    <div class="hunt" data-f="huntBox" hidden>
      <div class="title">Hunt <span class="mult">(dmg dealt / taken)</span></div>
      <div class="row" data-f="huntNow"></div>
      <div class="title" data-f="suggestTitle">Try instead</div>
      <div data-f="suggestions"></div>
    </div>
    <div class="detail" data-f="session"></div>
    <div class="detail" data-f="ballsDetail"></div>
  </div>`,
  ).join('\n  ');
  return uiPageUrl(
    'Accounts',
    CSS + ICON_CSS,
    `${ICON_SPRITE}
  ${tabs}
  <div class="buttons">
    <button data-choice="grid" title="Show all four (Ctrl+G)">Grid</button>
    <button data-choice="stats" title="Stats overview of all four (Ctrl+S)">Stats</button>
  </div>`,
  );
}

/**
 * Preload for the sidebar (see src/main/sidebar.ts). Sandboxed preloads cannot require local
 * files: only types are imported, and the channel names are repeated (type-checked). Game data
 * is written with textContent only, never as HTML.
 */
import { ipcRenderer } from 'electron';
import type { AccountSummary, Bar, HuntAdvice, NamedCount } from '../main/game-state';
import type { SidebarState, SIDEBAR_CHANNELS } from '../main/sidebar';

const CHANNELS: typeof SIDEBAR_CHANNELS = {
  select: 'sidebar:select',
  state: 'sidebar:state',
};

const number = (value: number | null): string =>
  value === null ? '–' : value.toLocaleString('en-GB');

const list = (entries: NamedCount[]): string =>
  entries.map((e) => `${e.name} ${e.count.toLocaleString('en-GB')}`).join(' · ');

/** One hunt row: "Name Lv n" on the left, "×2 / ×½" on the right, coloured by matchup. */
function huntRow(row: HTMLElement, hunt: HuntAdvice): void {
  const name = document.createElement('span');
  name.textContent = `${hunt.name} Lv ${hunt.level}`;
  const mult = document.createElement('span');
  mult.className = 'mult';
  const dealt = document.createElement('span');
  dealt.textContent = hunt.offence;
  dealt.className = hunt.offence === '×4' || hunt.offence === '×2' ? 'good' : '';
  const taken = document.createElement('span');
  taken.textContent = hunt.defence;
  taken.className = hunt.defence === '×4' || hunt.defence === '×2' ? 'poor' : '';
  mult.append(dealt, ' / ', taken);
  row.replaceChildren(name, mult);
}

function fill(tab: HTMLElement, summary: AccountSummary, index: number): void {
  const field = (name: string): HTMLElement | null =>
    tab.querySelector<HTMLElement>(`[data-f="${name}"]`);
  const set = (name: string, text: string): void => {
    const el = field(name);
    if (el) el.textContent = text;
  };
  const online = summary.activity !== 'offline';
  set('nick', summary.nick ?? `Account ${index + 1}`);
  set('level', summary.level === null ? '' : `Lv ${summary.level}`);
  set('gold', number(summary.gold));
  set('diamonds', number(summary.diamonds));
  set('balls', online ? number(summary.ballsTotal) : '–');
  set('potions', online ? number(summary.potionsTotal) : '–');
  set('revives', online ? number(summary.revivesTotal) : '–');
  set(
    'session',
    online
      ? `This session: ${summary.kills} kills · ${summary.captures} caught · ${number(summary.goldEarned)} gold`
      : '',
  );
  set('ballsDetail', [list(summary.balls), list(summary.potions)].filter(Boolean).join(' · '));

  const status = field('activity');
  if (status) {
    status.textContent = summary.activityText;
    status.dataset['kind'] = summary.activity;
  }

  // Warnings: badges, the tab outline (worst level) and the stat they are about.
  const worst = summary.warnings[0]?.level ?? '';
  tab.dataset['alert'] = worst;
  field('badges')?.replaceChildren(
    ...summary.warnings.map((warning) => {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.dataset['level'] = warning.level;
      badge.textContent = warning.text;
      return badge;
    }),
  );
  for (const name of ['balls', 'potions'] as const) {
    const el = field(name);
    if (el) el.dataset['alert'] = summary.warnings.find((w) => w.field === name)?.level ?? '';
  }

  const bars: Record<string, Bar | null> = {
    xp: summary.xp,
    active: summary.active,
    wild: summary.wild,
  };
  for (const [name, value] of Object.entries(bars)) {
    const el = tab.querySelector<HTMLElement>(`[data-bar="${name}"]`);
    if (!el) continue;
    el.hidden = value === null;
    if (!value) continue;
    const label = el.querySelector('[data-f="label"]');
    const text = el.querySelector('[data-f="text"]');
    const bar = el.querySelector<HTMLElement>('.fill');
    if (label) label.textContent = value.label;
    if (text) text.textContent = value.text;
    if (bar) bar.style.width = `${value.percent}%`;
  }

  // Hunt matchup for the active Pokémon, and better hunts.
  const box = field('huntBox');
  if (box) box.hidden = !online || (summary.hunt === null && summary.suggestions.length === 0);
  const now = field('huntNow');
  if (now) {
    if (summary.currentHunt) huntRow(now, summary.currentHunt);
    else now.textContent = summary.hunt ?? '–';
  }
  const title = field('suggestTitle');
  if (title) title.hidden = summary.suggestions.length === 0;
  field('suggestions')?.replaceChildren(
    ...summary.suggestions.map((hunt) => {
      const row = document.createElement('div');
      row.className = 'row';
      huntRow(row, hunt);
      return row;
    }),
  );
}

window.addEventListener('DOMContentLoaded', () => {
  const choices = [...document.querySelectorAll<HTMLElement>('[data-choice]')];
  // The choice is an account index, 'grid' or 'stats'; main validates it.
  const choiceOf = (el: HTMLElement): number | string => {
    const raw = el.dataset['choice'] ?? '';
    return raw === 'grid' || raw === 'stats' ? raw : Number(raw);
  };

  for (const el of choices) {
    el.addEventListener('click', () => ipcRenderer.send(CHANNELS.select, choiceOf(el)));
  }

  ipcRenderer.on(CHANNELS.state, (_event, state: SidebarState) => {
    for (const el of choices) {
      const choice = choiceOf(el);
      const pressed =
        choice === 'grid'
          ? state.grid
          : choice === 'stats'
            ? state.stats
            : !state.grid && state.visible.some((account) => account === choice);
      el.setAttribute('aria-pressed', String(pressed));
      const summary = typeof choice === 'number' ? state.accounts[choice] : undefined;
      if (summary && typeof choice === 'number') fill(el, summary, choice);
    }
  });
});

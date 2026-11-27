/**
 * Preload for the stats overview (see src/main/stats-view.ts). Sandboxed preloads cannot
 * require local files: only types are imported, and the channel names are repeated
 * (type-checked). Game data is written with textContent only, never as HTML.
 */
import { ipcRenderer } from 'electron';
import type { IconName } from '../main/icons';
import type { CatchRow, StatsCard, StatsState, STATS_CHANNELS } from '../main/stats-view';

const CHANNELS: typeof STATS_CHANNELS = {
  select: 'stats:select',
  reset: 'stats:reset',
  state: 'stats:state',
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

/** An icon from the page's sprite (src/main/icons.ts). */
function svgIcon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function catchItem(row: CatchRow): HTMLElement {
  const item = element('div', undefined, 'catch');
  item.dataset['shiny'] = String(row.shiny);
  item.dataset['good'] = String(row.good);
  item.title = row.good ? 'Nota above 3.5' : '';
  item.append(
    svgIcon(row.shiny ? 'shiny' : 'catch'),
    element('span', row.name, 'name'),
    element('span', row.when, 'when'),
    element('span', row.detail, 'detail'),
    element('span', row.scores, 'scores'),
  );
  return item;
}

function fill(card: HTMLElement, data: StatsCard, index: number): void {
  const { summary, bars, groups } = data;
  const field = (name: string): HTMLElement | null =>
    card.querySelector<HTMLElement>(`[data-f="${name}"]`);
  const set = (name: string, text: string): void => {
    const el = field(name);
    if (el) el.textContent = text;
  };
  const amount = (value: number | null): string =>
    value === null ? '–' : value.toLocaleString('en-GB');
  set('gold', amount(summary.gold));
  set('diamonds', amount(summary.diamonds));
  set('caughtCount', `(${summary.stats.captures.toLocaleString('en-GB')})`);
  set('caughtSummary', data.caughtSummary);
  const list = field('caught');
  if (list) {
    if (data.caught.length) list.replaceChildren(...data.caught.map(catchItem));
    else list.replaceChildren(element('div', 'Nothing caught yet.', 'empty'));
  }
  const nick = field('nick');
  if (nick) nick.textContent = summary.nick ?? `Account ${index + 1}`;
  const level = field('level');
  if (level) level.textContent = summary.level === null ? '' : `Lv ${summary.level}`;
  const status = field('activity');
  if (status) {
    status.textContent = summary.activityText;
    status.dataset['kind'] = summary.activity;
  }
  card.dataset['alert'] = summary.warnings[0]?.level ?? '';
  field('badges')?.replaceChildren(
    ...summary.warnings.map((warning) => {
      const badge = element('span', warning.text, 'badge');
      badge.dataset['level'] = warning.level;
      return badge;
    }),
  );
  field('bars')?.replaceChildren(
    ...bars.map((bar) => {
      const box = element('div', undefined, 'bar');
      box.dataset['kind'] = bar.kind;
      const label = element('div', undefined, 'label');
      label.append(element('span', bar.label), element('span', bar.text));
      const track = element('div', undefined, 'track');
      const fillEl = element('div', undefined, 'fill');
      fillEl.style.width = `${bar.percent}%`;
      track.append(fillEl);
      box.append(label, track);
      return box;
    }),
  );
  field('groups')?.replaceChildren(
    ...groups.map((group) => {
      const box = element('div', undefined, 'group');
      const list = element('dl');
      for (const row of group.rows) {
        const dt = element('dt', row.label);
        dt.title = row.label;
        if (row.icon) dt.prepend(svgIcon(row.icon));
        const dd = element('dd', row.value);
        dd.dataset['alert'] = row.alert ?? '';
        list.append(dt, dd);
      }
      const title = element('h2', group.title);
      title.prepend(svgIcon(group.icon));
      box.append(title, list);
      return box;
    }),
  );
}

window.addEventListener('DOMContentLoaded', () => {
  for (const button of document.querySelectorAll<HTMLElement>('[data-go]')) {
    // main validates the account index.
    button.addEventListener('click', () =>
      ipcRenderer.send(CHANNELS.select, Number(button.dataset['go'])),
    );
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-reset]')) {
    button.addEventListener('click', () => {
      const account = Number(button.dataset['reset']);
      if (window.confirm(`Reset all statistics of account ${account + 1}?`)) {
        ipcRenderer.send(CHANNELS.reset, account);
      }
    });
  }
  const cards = [...document.querySelectorAll<HTMLElement>('[data-account]')];
  // Each card flips between its statistics and its catches.
  for (const card of cards) {
    const tabs = [...card.querySelectorAll<HTMLElement>('[data-mode]')];
    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        card.dataset['mode'] = tab.dataset['mode'];
        for (const other of tabs) other.setAttribute('aria-pressed', String(other === tab));
      });
    }
  }
  ipcRenderer.on(CHANNELS.state, (_event, state: StatsState) => {
    cards.forEach((card, index) => {
      const data = state.cards[index];
      if (data) fill(card, data, index);
    });
  });
});

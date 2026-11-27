import type { AccountSummary, Bar, HuntAdvice } from './game-state';
import { icon, ICON_CSS, ICON_SPRITE, type IconName } from './icons';
import { ACCOUNTS } from './layout';
import type { Catch } from './session-stats';
import { uiPageUrl } from './ui-page';

/**
 * The stats overview: the content area split into quarters, one card per account with every
 * statistic we have (game-state.ts, session-stats.ts; kept across restarts until reset) instead
 * of the game. Each card flips between its statistics and the Pokémon it caught (Stats / Caught
 * tabs). Each card has a "Go to session" button that focuses that account, and a "Reset"
 * button that clears its statistics; the sidebar's Stats button (or Ctrl+S) comes back here. Values are formatted here; src/preload/stats.ts only renders.
 */

/** IPC channels between the stats view and the main process. src/preload/stats.ts mirrors these. */
export const STATS_CHANNELS = {
  /** stats → main (send): an account index to focus. */
  select: 'stats:select',
  /** stats → main (send): an account index whose statistics to clear (the page confirms). */
  reset: 'stats:reset',
  /** main → stats: a {@link StatsState}. */
  state: 'stats:state',
} as const;

export interface StatRow {
  label: string;
  value: string;
  alert?: 'warn' | 'bad';
  icon?: IconName;
}

export interface StatGroup {
  title: string;
  icon: IconName;
  rows: StatRow[];
}

/** One caught Pokémon, formatted. */
export interface CatchRow {
  name: string;
  /** Ball, chance and types. */
  detail: string;
  /** Power, total IV, quality and nota. */
  scores: string;
  when: string;
  shiny: boolean;
  /** Nota above {@link GOOD_NOTA}. */
  good: boolean;
}

/** Catches with a nota above this are highlighted. */
export const GOOD_NOTA = 3.5;

/** Catches listed per card (the saved list keeps more). */
export const CATCHES_SHOWN = 100;

export interface StatsCard {
  summary: AccountSummary;
  /** Bars, top to bottom; `kind` picks the colour. */
  bars: (Bar & { kind: 'xp' | 'hp' | 'wild' })[];
  groups: StatGroup[];
  /** e.g. "12 caught · 1 shiny · 4.5% of throws". */
  caughtSummary: string;
  caught: CatchRow[];
}

export interface StatsState {
  /** One per account, indexed by account. */
  cards: StatsCard[];
}

const NONE = '–';

/** e.g. 950, 12.3k, 4.56M, 9.56B. */
export function compact(value: number | null): string {
  if (value === null) return NONE;
  const abs = Math.abs(value);
  const units: [number, string][] = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'k'],
  ];
  for (const [size, unit] of units) {
    if (abs >= size) {
      const scaled = value / size;
      const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2;
      return `${scaled.toFixed(digits)}${unit}`;
    }
  }
  return String(Math.round(value));
}

/** e.g. 45s, 12m, 3h 05m, 2d 4h. */
export function duration(ms: number | null): string {
  if (ms === null) return NONE;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return `${Math.max(0, Math.floor(ms / 1000))}s`;
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

const rate = (value: number | null): string => (value === null ? NONE : `${compact(value)}/h`);
const signed = (value: number | null): string =>
  value === null ? NONE : `${value > 0 ? '+' : ''}${compact(value)}`;
const full = (value: number | null): string =>
  value === null ? NONE : value.toLocaleString('en-GB');
const since = (time: number | null): string =>
  time === null
    ? NONE
    : new Date(time).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
/** Today: "14:32"; earlier: "26 Nov 14:32". */
function when(at: number, now: number): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date(now).toDateString()) return time;
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
}

export function catchRow(c: Catch, now: number): CatchRow {
  const percent = c.chance === undefined ? undefined : `${(c.chance * 100).toFixed(1)}%`;
  const types = c.types.map((t) => t.charAt(0) + t.slice(1).toLowerCase()).join('/');
  return {
    name: c.level === undefined ? c.name : `${c.name} Lv ${c.level}`,
    detail: [c.ball, percent, types, c.toDepot ? 'to depot' : ''].filter(Boolean).join(' · '),
    scores: [
      c.power === undefined ? '' : `Power ${c.power}/5`,
      c.ivTotal === undefined ? '' : `IV ${c.ivTotal}/186`,
      c.quality === undefined ? '' : `Quality ${c.quality.toFixed(2)}`,
      c.nota === undefined ? '' : `Nota ${c.nota.toFixed(2)}`,
    ]
      .filter(Boolean)
      .join(' · '),
    when: when(c.at, now),
    shiny: c.shiny,
    good: c.nota !== undefined && c.nota > GOOD_NOTA,
  };
}

const matchup = (hunt: HuntAdvice): string => `${hunt.offence} / ${hunt.defence}`;

/** Supplies running out within this time are flagged. */
export const SUPPLY_WARN_MS = 60 * 60_000;

const lasts = (ms: number | null): Pick<StatRow, 'value' | 'alert'> => ({
  value: duration(ms),
  ...(ms !== null && ms < SUPPLY_WARN_MS ? { alert: 'warn' as const } : {}),
});

/** The statistic groups of one account's card. */
export function statGroups(summary: AccountSummary): StatGroup[] {
  const s = summary.stats;
  const alertOf = (field: 'balls' | 'potions'): Pick<StatRow, 'alert'> => {
    const level = summary.warnings.find((w) => w.field === field)?.level;
    return level ? { alert: level } : {};
  };
  const hunt: StatRow[] = [];
  if (summary.hunt !== null) {
    hunt.push({
      label: `Now: ${summary.hunt}`,
      value: summary.currentHunt ? matchup(summary.currentHunt) : NONE,
    });
  }
  for (const suggestion of summary.suggestions) {
    hunt.push({
      label: `Try: ${suggestion.name} Lv ${suggestion.level}`,
      value: matchup(suggestion),
    });
  }

  const groups: StatGroup[] = [
    {
      title: 'Trainer XP',
      icon: 'xp',
      rows: [
        { label: 'XP / hour', value: rate(s.xpPerHour), icon: 'xp' },
        { label: 'XP / hour (last 15 min)', value: rate(s.xpPerHourRecent) },
        { label: 'XP gained', value: compact(s.xpGained) },
        { label: 'Next level in', value: duration(s.levelInMs) },
        { label: 'Levels gained', value: full(s.trainerLevels), icon: 'level' },
        { label: 'XP per kill', value: compact(s.xpPerKill) },
      ],
    },
    {
      title: 'Active Pokémon',
      icon: 'heart',
      rows: [
        { label: 'XP / hour', value: rate(s.pokemonXpPerHour) },
        { label: 'Next level in', value: duration(s.pokemonLevelInMs) },
        { label: 'Pokémon level-ups', value: full(s.pokemonLevels) },
      ],
    },
    {
      title: 'Gold',
      icon: 'gold',
      rows: [
        { label: 'Gold', value: full(summary.gold), icon: 'gold' },
        { label: 'Diamonds', value: full(summary.diamonds), icon: 'diamond' },
        { label: 'Earned / hour', value: rate(s.goldPerHour) },
        { label: 'Earned (kills, loot, sales)', value: compact(s.goldEarned) },
        { label: 'Net change', value: signed(s.goldNet) },
        { label: 'Pokémon sold', value: `${full(s.sold)} · ${compact(s.soldGold)}` },
      ],
    },
    {
      title: 'Battle',
      icon: 'battle',
      rows: [
        { label: 'Since', value: since(s.since) },
        { label: 'Time tracked', value: duration(s.trackedMs), icon: 'clock' },
        { label: 'Kills', value: full(s.kills), icon: 'battle' },
        { label: 'Kills / hour', value: rate(s.killsPerHour) },
        {
          label: 'Last kill',
          value: s.sinceLastKillMs === null ? NONE : `${duration(s.sinceLastKillMs)} ago`,
        },
        { label: 'Fled', value: full(s.fled) },
        { label: 'Faints', value: full(s.faints) },
        { label: 'Centre visits', value: full(s.centreVisits) },
        { label: 'Time in centre', value: duration(s.centreMs) },
        { label: 'Item drops', value: full(s.drops) },
      ],
    },
    {
      title: 'Catching',
      icon: 'catch',
      rows: [
        { label: 'Caught', value: full(s.captures), icon: 'catch' },
        { label: 'Shinies', value: full(s.shinies), icon: 'shiny' },
        { label: 'Balls thrown', value: full(s.ballsThrown) },
        {
          label: 'Catch rate',
          value: s.catchRate === null ? NONE : `${(s.catchRate * 100).toFixed(1)}%`,
        },
      ],
    },
    {
      title: 'Supplies',
      icon: 'ball',
      rows: [
        { label: 'Balls', value: full(summary.ballsTotal), icon: 'ball', ...alertOf('balls') },
        { label: 'Balls / hour', value: rate(s.ballsPerHour) },
        { label: 'Balls last', ...lasts(s.ballsLastMs) },
        {
          label: 'Potions',
          value: full(summary.potionsTotal),
          icon: 'potion',
          ...alertOf('potions'),
        },
        { label: 'Potions used', value: full(s.potionsUsed) },
        { label: 'Potions / hour', value: rate(s.potionsPerHour) },
        { label: 'Potions last', ...lasts(s.potionsLastMs) },
        { label: 'Revives', value: full(summary.revivesTotal), icon: 'revive' },
        { label: 'Revives used', value: full(s.revivesUsed) },
      ],
    },
  ];
  if (hunt.length) groups.push({ title: 'Hunt (damage dealt / taken)', icon: 'map', rows: hunt });
  return groups;
}

export function statsCard(summary: AccountSummary, now: number): StatsCard {
  const bars: StatsCard['bars'] = [];
  if (summary.xp) bars.push({ ...summary.xp, label: 'Trainer XP', kind: 'xp' });
  if (summary.active) bars.push({ ...summary.active, kind: 'hp' });
  if (summary.activeXp) bars.push({ ...summary.activeXp, label: 'Pokémon XP', kind: 'xp' });
  if (summary.wild) bars.push({ ...summary.wild, kind: 'wild' });
  const s = summary.stats;
  const caughtSummary = [
    `${full(s.captures)} caught`,
    `${full(s.shinies)} shiny`,
    s.catchRate === null ? '' : `${(s.catchRate * 100).toFixed(1)}% of throws`,
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    summary,
    bars,
    groups: statGroups(summary),
    caughtSummary,
    caught: s.catches.slice(0, CATCHES_SHOWN).map((c) => catchRow(c, now)),
  };
}

const CSS = `
  [hidden] { display: none !important; }
  body {
    display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 6px;
    padding: 6px; align-items: stretch; background: #1e1e1e; border: 0; white-space: normal;
  }
  .card {
    min-width: 0; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 6px;
    padding: 10px; border: 1px solid #444; border-radius: 6px; background: #2b2b2b;
  }
  .card[data-alert='warn'] { border-color: #d9a43a; box-shadow: inset 4px 0 0 #d9a43a; }
  .card[data-alert='bad'] { border-color: #e05555; box-shadow: inset 4px 0 0 #e05555; }
  .head { display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .head .num { color: #8ab4e0; font-weight: 700; }
  .head .nick { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .head .lvl { color: #aaa; }
  .head .status { margin-left: auto; padding: 2px 8px; border-radius: 4px; background: #444; font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .status[data-kind='fighting'] { background: #2e5a32; color: #c8f0c8; }
  .status[data-kind='hunting'] { background: #2f4a63; color: #cfe3f7; }
  .status[data-kind='centre'] { background: #6b3434; color: #f6d0d0; }
  .status[data-kind='idle'] { background: #6a5520; color: #f5e6b8; }
  .status[data-kind='offline'] { color: #aaa; }
  .head button { flex: none; }
  .head .reset { min-width: 0; color: #bbb; }
  .badges { display: flex; flex-wrap: wrap; gap: 4px; }
  .badges:empty { display: none; }
  .badge {
    padding: 1px 6px; border-radius: 9px; font-size: 11px; font-weight: 700;
    background: #5a4818; color: #ffe08a; border: 1px solid #d9a43a;
  }
  .badge[data-level='bad'] { background: #5a1f1f; color: #ffb4b4; border-color: #e05555; }
  .bars { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 4px 12px; }
  .bar { display: flex; flex-direction: column; gap: 2px; }
  .bar .label { display: flex; justify-content: space-between; gap: 6px; color: #bbb; }
  .bar .label span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar .track { height: 6px; border-radius: 3px; background: #1a1a1a; overflow: hidden; }
  .bar .fill { height: 100%; background: #4caf50; }
  .bar[data-kind='xp'] .fill { background: #5c9ded; }
  .bar[data-kind='wild'] .fill { background: #e57373; }
  .groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px 14px; }
  .tabs { display: flex; align-items: center; gap: 4px; }
  .tabs .wallet { margin-left: auto; display: flex; align-items: center; gap: 2px; font-variant-numeric: tabular-nums; }
  .tabs .wallet .icon:not(:first-child) { margin-left: 10px; }
  .tabs button[aria-pressed='true'] { background: #2f5f8f; border-color: #4a86c0; color: #fff; }
  .card[data-mode='caught'] .groups, .card:not([data-mode='caught']) .caught { display: none; }
  .caught { display: flex; flex-direction: column; gap: 2px; }
  .caught .summary { color: #bbb; margin-bottom: 4px; }
  .caught .empty { color: #888; }
  .catch { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 0 6px; padding: 3px 4px; border-radius: 4px; background: #333; }
  .catch[data-shiny='true'] { background: #4a4220; box-shadow: inset 3px 0 0 #ffd54f; }
  .catch .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .catch .when { color: #999; font-variant-numeric: tabular-nums; }
  .catch .detail, .catch .scores { grid-column: 2 / 4; color: #999; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .catch .scores { color: #bbb; font-variant-numeric: tabular-nums; }
  .catch .scores:empty { display: none; }
  .catch[data-good='true'] { background: #23452a; box-shadow: inset 3px 0 0 #66bb6a; }
  .catch[data-good='true'] .scores { color: #9be39f; font-weight: 700; }
  .group h2 { display: flex; align-items: center; margin: 0 0 3px; font-size: 11px; font-weight: 700; color: #8ab4e0; text-transform: uppercase; letter-spacing: 0.04em; }
  .group dl { display: grid; grid-template-columns: 1fr auto; gap: 1px 8px; margin: 0; }
  .group dt { color: #999; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .group dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .group dd[data-alert='warn'] { color: #ffd466; font-weight: 700; }
  .group dd[data-alert='bad'] { color: #ff8a80; font-weight: 700; }
`;

/** The stats page (no scripts; src/preload/stats.ts wires and fills it). */
export function statsUrl(): string {
  const cards = ACCOUNTS.map(
    (account) => `<section class="card" data-account="${account}">
    <div class="head">
      <span class="num">${account + 1}</span>
      <span class="nick" data-f="nick">Account ${account + 1}</span>
      <span class="lvl" data-f="level"></span>
      <span class="status" data-f="activity" data-kind="offline">Not connected</span>
      <button data-go="${account}" title="Show this account's game (Ctrl+${account + 1})">Go to session</button>
      <button class="reset" data-reset="${account}" title="Clear this account's statistics">Reset</button>
    </div>
    <div class="badges" data-f="badges"></div>
    <div class="tabs">
      <button data-mode="stats" aria-pressed="true">${icon('battle')}Stats</button>
      <button data-mode="caught" aria-pressed="false">${icon('catch')}Caught <span data-f="caughtCount"></span></button>
      <span class="wallet">${icon('gold')}<span data-f="gold">–</span>${icon('diamond')}<span data-f="diamonds">–</span></span>
    </div>
    <div class="bars" data-f="bars"></div>
    <div class="groups" data-f="groups"></div>
    <div class="caught">
      <div class="summary" data-f="caughtSummary"></div>
      <div data-f="caught"></div>
    </div>
  </section>`,
  ).join('\n  ');
  return uiPageUrl('Stats', CSS + ICON_CSS, `${ICON_SPRITE}\n  ${cards}`);
}

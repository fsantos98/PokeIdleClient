/**
 * Builds one account's game state from the pokeidle.io WebSocket messages (JSON text frames)
 * and turns it into a summary for the sidebar. Pure: no Electron.
 *
 * Protocol (observed, not documented by the game; field names are Portuguese):
 * - `welcome` — full state in `estado` (nick, level, gold, items, balls, pokemons, …) and the
 *   ball catalogue in `catalogoBolas`.
 * - `estado` — partial updates: each key replaces the stored one, except `pkMud` (changed
 *   Pokémon, merged into the team by id).
 * - `batalha` — a list of battle events in `ev` (`spawn`, `ataque`, `morte`, `bola`, …).
 */

import {
  formatMultiplier,
  rateHunt,
  suggestHunts,
  type Hunt,
  type TypeChart,
} from './hunt-advisor';
import {
  initialTally,
  recordBattleEvent,
  recordPokemon,
  recordTick,
  sessionStats,
  type SessionStats,
  type SessionTally,
  type Spawn,
} from './session-stats';

type Counts = Record<string, number>;

interface Pokemon {
  id: number;
  nome: string;
  level: number;
  hp: number;
  maxHp: number;
  tipos: string[];
  xp?: number;
  xpNivel?: number;
  xpProximo?: number;
}

interface Wild {
  nome: string;
  level: number;
  hp: number;
  maxHp: number;
}

interface BallInfo {
  id: number;
  nome?: string;
  name?: string;
}

export interface GameState {
  connected: boolean;
  nick?: string;
  level?: number;
  xp?: number;
  xpNivel?: number;
  xpProximo?: number;
  gold?: number;
  diamonds?: number;
  items: Counts;
  balls: Counts;
  ballNames: Record<string, string>;
  potionIds: number[];
  reviveIds: number[];
  pokemons: Pokemon[];
  activeId?: number;
  wild: Wild | null;
  /** The last wild Pokémon that appeared, to name catches (the ball comes after the kill). */
  lastSpawn?: Spawn;
  inCentre: boolean;
  centreReason?: string | null;
  /** Local time (ms) when the centre releases the team, corrected for the server clock. */
  centreFreeAt?: number;
  hunt?: string;
  /** Hunts on the map (from `welcome`). */
  hunts: Hunt[];
  typeChart: TypeChart;
  /** Species types seen in this account's battles, by species id. */
  seenTypes: Map<number, string[]>;
  /** Local time (ms) of the last battle event. */
  lastBattleAt?: number;
  /** Statistics kept across restarts until reset (session-stats.ts). */
  tally: SessionTally;
}

export function initialGameState(): GameState {
  return {
    connected: false,
    items: {},
    balls: {},
    ballNames: {},
    potionIds: [],
    reviveIds: [],
    pokemons: [],
    hunts: [],
    typeChart: {},
    seenTypes: new Map(),
    wild: null,
    inCentre: false,
    tally: initialTally(),
  };
}

/** Names of the healing items (from pokeidle.io/assets/items.json); others show as `#id`. */
const ITEM_NAMES: Record<string, string> = {
  200: 'Small Potion',
  201: 'Great Potion',
  202: 'Ultra Potion',
  203: 'Hyper Potion',
  204: 'Ultimate Potion',
  205: 'Revive',
  206: 'Max Revive',
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const numbers = (value: unknown): number[] =>
  Array.isArray(value) ? value.filter((v): v is number => typeof v === 'number') : [];
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function hunt(value: unknown): Hunt | undefined {
  if (!isObject(value) || !str(value.slug) || !Array.isArray(value.especies)) return undefined;
  return {
    slug: String(value.slug),
    nome: str(value.nome) ?? String(value.slug),
    nivel: num(value.nivel) ?? 0,
    area: str(value.area),
    especies: value.especies.filter(isObject).map((e) => ({
      pokeId: num(e.pokeId) ?? -1,
      nome: str(e.nome) ?? '?',
      pontos: num(e.pontos) ?? 1,
    })),
  };
}

function typeChart(value: unknown): TypeChart {
  const chart: TypeChart = {};
  if (!isObject(value)) return chart;
  for (const [attack, row] of Object.entries(value)) chart[attack.toUpperCase()] = counts(row);
  return chart;
}

/** Remembers a wild Pokémon's types (spawns and `selvagem` carry `speciesId` and `tipos`). */
function learnTypes(state: GameState, value: unknown): void {
  if (!isObject(value)) return;
  const id = num(value.speciesId);
  const types = strings(value.tipos);
  if (id !== undefined && types.length) state.seenTypes.set(id, types);
}

function counts(value: unknown): Counts {
  const result: Counts = {};
  if (!isObject(value)) return result;
  for (const [key, count] of Object.entries(value)) {
    const n = num(count);
    if (n !== undefined) result[key] = n;
  }
  return result;
}

function pokemon(value: unknown): Pokemon | undefined {
  if (!isObject(value)) return undefined;
  const id = num(value.id);
  if (id === undefined) return undefined;
  return {
    id,
    nome: str(value.nome) ?? '?',
    level: num(value.level) ?? 0,
    hp: num(value.hp) ?? 0,
    maxHp: num(value.maxHp) ?? 0,
    tipos: strings(value.tipos),
    xp: num(value.xp),
    xpNivel: num(value.xpNivel),
    xpProximo: num(value.xpProximo),
  };
}

function wild(value: unknown): Wild | null {
  if (!isObject(value)) return null;
  return {
    nome: str(value.nome) ?? '?',
    level: num(value.level) ?? 0,
    hp: num(value.hp) ?? 0,
    maxHp: num(value.maxHp) ?? 0,
  };
}

/** A wild Pokémon as it appears: a `spawn` event, or `selvagem` in `estado` (accounts differ). */
function spawnOf(value: unknown): Spawn | undefined {
  if (!isObject(value) || !str(value.nome)) return undefined;
  return {
    slot: num(value.slot),
    nome: String(value.nome),
    level: num(value.level) ?? 0,
    tipos: strings(value.tipos),
  };
}

/** Applies a full or partial `estado` object. */
function applyEstado(state: GameState, estado: Json, now: number): void {
  const n = (key: string): number | undefined => num(estado[key]);
  state.nick = str(estado.nick) ?? state.nick;
  state.level = n('level') ?? state.level;
  state.xp = n('xp') ?? state.xp;
  state.xpNivel = n('xpNivel') ?? state.xpNivel;
  state.xpProximo = n('xpProximo') ?? state.xpProximo;
  state.gold = n('gold') ?? state.gold;
  state.diamonds = n('diamonds') ?? state.diamonds;
  state.activeId = n('activeId') ?? state.activeId;
  state.hunt = str(estado.huntSlug) ?? state.hunt;
  if ('items' in estado) state.items = counts(estado.items);
  if ('balls' in estado) state.balls = counts(estado.balls);
  if ('selvagem' in estado) {
    state.wild = wild(estado.selvagem);
    state.lastSpawn = spawnOf(estado.selvagem) ?? state.lastSpawn;
    learnTypes(state, estado.selvagem);
  }
  if ('noCentro' in estado) state.inCentre = estado.noCentro === true;
  if ('centroMotivo' in estado) state.centreReason = str(estado.centroMotivo) ?? null;
  const freeAt = n('centroLivreEm');
  if (freeAt !== undefined) state.centreFreeAt = freeAt - (n('servidorAgora') ?? now) + now;
  if (isObject(estado.automation)) {
    state.potionIds = numbers(estado.automation.potionIds);
    state.reviveIds = numbers(estado.automation.reviveIds);
  }
  if (Array.isArray(estado.pokemons)) {
    state.pokemons = estado.pokemons.map(pokemon).filter((p): p is Pokemon => p !== undefined);
  }
  if (Array.isArray(estado.pkMud)) {
    for (const record of estado.pkMud) recordPokemon(state.tally, record);
    for (const changed of estado.pkMud.map(pokemon)) {
      if (!changed) continue;
      const index = state.pokemons.findIndex((p) => p.id === changed.id);
      if (index >= 0) state.pokemons[index] = changed;
      else state.pokemons.push(changed);
    }
  }
}

function applyBattleEvent(state: GameState, ev: Json): void {
  const active = state.pokemons.find((p) => p.id === state.activeId);
  switch (ev.k) {
    case 'spawn':
      state.wild = wild(ev);
      state.lastSpawn = spawnOf(ev) ?? state.lastSpawn;
      learnTypes(state, ev);
      return;
    case 'ataque': {
      const hp = num(ev.hpAlvo);
      if (hp === undefined) return;
      if (ev.por === 'jogador' && state.wild) state.wild.hp = hp;
      else if (ev.por === 'selvagem' && active) active.hp = hp;
      return;
    }
    case 'cura': {
      const target = state.pokemons.find((p) => p.id === num(ev.id));
      const hp = num(ev.hp);
      if (target && hp !== undefined) target.hp = hp;
      return;
    }
    case 'morte':
      if (ev.quem === 'selvagem') {
        state.wild = null;
      } else if (ev.quem === 'jogador' && active) {
        active.hp = 0;
      }
      return;
    case 'bola':
      if (ev.sucesso === true) state.wild = null;
      return;
    case 'fugiu':
      state.wild = null;
      return;
    case 'troca':
      state.activeId = num(ev.id) ?? state.activeId;
      return;
    case 'centro':
      state.inCentre = true;
      state.centreReason = str(ev.motivo) ?? null;
      state.wild = null;
      return;
    case 'curado':
      state.inCentre = false;
      return;
    case 'hunt':
      state.hunt = str(ev.slug) ?? state.hunt;
      return;
  }
}

/**
 * Updates `state` with one incoming text frame; returns whether anything was recognised.
 * Frames that are not JSON objects are ignored.
 */
export function applyMessage(state: GameState, payload: string, now: number): boolean {
  const recognised = applyParsed(state, payload, now);
  if (recognised) {
    const active = state.pokemons.find((p) => p.id === state.activeId);
    recordTick(
      state.tally,
      { xp: state.xp, gold: state.gold, inCentre: state.inCentre, active },
      now,
    );
  }
  return recognised;
}

function applyParsed(state: GameState, payload: string, now: number): boolean {
  let message: unknown;
  try {
    message = JSON.parse(payload);
  } catch {
    return false;
  }
  if (!isObject(message)) return false;

  if (Array.isArray(message.catalogoBolas)) {
    for (const ball of message.catalogoBolas as BallInfo[]) {
      const name = ball.nome ?? ball.name;
      if (typeof ball.id === 'number' && name) state.ballNames[ball.id] = name;
    }
  }
  switch (message.t) {
    case 'welcome':
      state.connected = true;
      if (Array.isArray(message.hunts)) {
        state.hunts = message.hunts.map(hunt).filter((h): h is Hunt => h !== undefined);
      }
      if ('tabelaTipos' in message) state.typeChart = typeChart(message.tabelaTipos);
      if (isObject(message.estado)) applyEstado(state, message.estado, now);
      return true;
    case 'estado':
      if (isObject(message.estado)) applyEstado(state, message.estado, now);
      return true;
    case 'batalha':
      state.lastBattleAt = now;
      if (Array.isArray(message.ev)) {
        for (const ev of message.ev) {
          if (!isObject(ev)) continue;
          recordBattleEvent(state.tally, ev, now, {
            reviveIds: state.reviveIds,
            lastSpawn: state.lastSpawn,
            ballNames: state.ballNames,
          });
          applyBattleEvent(state, ev);
        }
      }
      return true;
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Summary for the sidebar

export type ActivityKind = 'offline' | 'fighting' | 'centre' | 'hunting' | 'idle';

export interface Bar {
  label: string;
  /** 0–100. */
  percent: number;
  text: string;
}

export interface NamedCount {
  name: string;
  count: number;
}

export type WarningLevel = 'bad' | 'warn';

export interface Warning {
  level: WarningLevel;
  text: string;
  /** The sidebar stat it is about, highlighted too. */
  field?: 'balls' | 'potions';
}

/** A hunt as shown in the sidebar: its type matchup for the active Pokémon. */
export interface HuntAdvice {
  name: string;
  level: number;
  /** e.g. "×2" — damage we deal. */
  offence: string;
  /** e.g. "×½" — damage we take. */
  defence: string;
}

export interface AccountSummary {
  nick: string | null;
  level: number | null;
  activity: ActivityKind;
  activityText: string;
  gold: number | null;
  diamonds: number | null;
  xp: Bar | null;
  active: Bar | null;
  wild: Bar | null;
  balls: NamedCount[];
  ballsTotal: number;
  potions: NamedCount[];
  potionsTotal: number;
  revivesTotal: number;
  hunt: string | null;
  /** Matchup of the current hunt for the active Pokémon. */
  currentHunt: HuntAdvice | null;
  /** Better hunts for the active Pokémon (at least ×2 damage). */
  suggestions: HuntAdvice[];
  /** Things to check, worst first. */
  warnings: Warning[];
  kills: number;
  captures: number;
  goldEarned: number;
  /** Session statistics for the stats view. */
  stats: SessionStats;
  /** XP progress of the active Pokémon through its level. */
  activeXp: Bar | null;
}

/** Below these totals the sidebar warns (owner may tune). */
export const LOW_BALLS = 50;
export const LOW_POTIONS = 20;

/** No battle event for this long while out of the centre means the account is idle. */
export const IDLE_AFTER_MS = 60_000;

const percent = (value: number, max: number): number =>
  max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;

function hpBar(label: string, p: { nome: string; level: number; hp: number; maxHp: number }): Bar {
  return {
    label: `${label}${p.nome} Lv ${p.level}`,
    percent: percent(p.hp, p.maxHp),
    text: `${p.hp} / ${p.maxHp}`,
  };
}

/** Progress through the current level, from cumulative `xp` and the level's bounds. */
function progressBar(
  label: string,
  p: { xp?: number; xpNivel?: number; xpProximo?: number },
): Bar | null {
  if (p.xp === undefined || p.xpNivel === undefined || p.xpProximo === undefined) return null;
  return {
    label,
    percent: percent(p.xp - p.xpNivel, p.xpProximo - p.xpNivel),
    text: `${p.xp - p.xpNivel} / ${p.xpProximo - p.xpNivel}`,
  };
}

function named(ids: string[], counts: Counts, names: Record<string, string>): NamedCount[] {
  return ids
    .map((id) => ({ name: names[id] ?? ITEM_NAMES[id] ?? `#${id}`, count: counts[id] ?? 0 }))
    .filter((entry) => entry.count > 0);
}

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const CENTRE_REASONS: Record<string, string> = { morte: 'team fainted' };

function activity(state: GameState, now: number): { kind: ActivityKind; text: string } {
  if (!state.connected) return { kind: 'offline', text: 'Not connected' };
  if (state.inCentre) {
    const reason = state.centreReason
      ? (CENTRE_REASONS[state.centreReason] ?? state.centreReason)
      : '';
    const left = state.centreFreeAt !== undefined ? state.centreFreeAt - now : 0;
    const parts = [
      'In the Pokémon Centre',
      reason && `(${reason})`,
      left > 0 && `· ${formatDuration(left)}`,
    ];
    return { kind: 'centre', text: parts.filter(Boolean).join(' ') };
  }
  if (state.wild) return { kind: 'fighting', text: `Fighting ${state.wild.nome}` };
  if (state.lastBattleAt === undefined || now - state.lastBattleAt > IDLE_AFTER_MS) {
    return { kind: 'idle', text: 'Idle — no battles' };
  }
  return { kind: 'hunting', text: 'Looking for Pokémon' };
}

function advice(r: { name: string; level: number; offence: number; defence: number }): HuntAdvice {
  return {
    name: r.name,
    level: r.level,
    offence: formatMultiplier(r.offence),
    defence: formatMultiplier(r.defence),
  };
}

function warnings(
  state: GameState,
  kind: ActivityKind,
  totals: { balls: number; potions: number },
  current: { offence: number; defence: number } | null,
): Warning[] {
  if (kind === 'offline') return [{ level: 'warn', text: 'Not connected' }];
  const list: Warning[] = [];
  if (kind === 'centre') list.push({ level: 'bad', text: 'Team in the centre' });
  if (totals.balls < LOW_BALLS) {
    const none = totals.balls === 0;
    list.push({
      level: none ? 'bad' : 'warn',
      text: none ? 'No Poké Balls' : 'Low Poké Balls',
      field: 'balls',
    });
  }
  if (totals.potions < LOW_POTIONS) {
    const none = totals.potions === 0;
    list.push({
      level: none ? 'bad' : 'warn',
      text: none ? 'No potions' : 'Low potions',
      field: 'potions',
    });
  }
  if (current && current.defence > current.offence) {
    list.push({ level: 'warn', text: 'Bad matchup here' });
  }
  if (kind === 'idle') list.push({ level: 'warn', text: 'Idle' });
  return list;
}

/**
 * The sidebar summary. `catalogueTypes` are species types from the game's public species
 * list (see species-catalogue.ts); types seen in battle fill any gaps.
 */
export function summarise(
  state: GameState,
  now: number,
  catalogueTypes: ReadonlyMap<number, readonly string[]> = new Map(),
): AccountSummary {
  const { kind, text } = activity(state, now);
  const active = state.pokemons.find((p) => p.id === state.activeId);
  const speciesTypes = new Map<number, readonly string[]>([...state.seenTypes, ...catalogueTypes]);
  const ourTypes = active?.tipos ?? [];
  const huntNow = state.hunts.find((h) => h.slug === state.hunt);
  const currentRating =
    huntNow && ourTypes.length ? rateHunt(huntNow, ourTypes, speciesTypes, state.typeChart) : null;
  const suggestions = ourTypes.length
    ? suggestHunts(
        state.hunts.filter((h) => h.slug !== state.hunt),
        ourTypes,
        state.level ?? 0,
        speciesTypes,
        state.typeChart,
      )
    : [];
  const xpBar = progressBar('XP', state);
  const ballIds = Object.keys(state.balls).sort((a, b) => Number(a) - Number(b));
  const potions = named(state.potionIds.map(String), state.items, {});
  const sum = (entries: NamedCount[]): number => entries.reduce((t, e) => t + e.count, 0);
  const balls = named(ballIds, state.balls, state.ballNames);
  return {
    nick: state.nick ?? null,
    level: state.level ?? null,
    activity: kind,
    activityText: text,
    gold: state.gold ?? null,
    diamonds: state.diamonds ?? null,
    xp: xpBar,
    active: active ? hpBar('', active) : null,
    wild: state.wild && !state.inCentre ? hpBar('vs ', state.wild) : null,
    balls,
    ballsTotal: sum(balls),
    potions,
    potionsTotal: sum(potions),
    revivesTotal: sum(named(state.reviveIds.map(String), state.items, {})),
    hunt: huntNow?.nome ?? state.hunt ?? null,
    currentHunt: currentRating ? advice(currentRating) : null,
    suggestions: suggestions.map(advice),
    warnings: warnings(
      state,
      kind,
      { balls: sum(balls), potions: sum(potions) },
      currentRating,
    ).sort((a, b) => (a.level === b.level ? 0 : a.level === 'bad' ? -1 : 1)),
    kills: state.tally.kills,
    captures: state.tally.captures,
    goldEarned: state.tally.goldEarned,
    stats: sessionStats(
      state.tally,
      {
        xp: state.xp,
        xpProximo: state.xpProximo,
        active,
        ballsTotal: sum(balls),
        potionsTotal: sum(potions),
      },
      now,
    ),
    activeXp: active ? progressBar('XP', active) : null,
  };
}

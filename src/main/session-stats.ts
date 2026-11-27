/**
 * Statistics for one account, kept across restarts (saved by stats-store.ts) until the owner
 * resets them: counters fed by battle events, and XP, gold and time accumulated between
 * consecutive messages. Pure: no Electron. game-state.ts calls the record functions; the
 * summary calls {@link sessionStats}.
 *
 * Only *tracked* time counts: a gap of more than {@link MAX_GAP_MS} between messages (the app
 * was closed, or the game disconnected) adds neither time nor the XP and gold gained meanwhile,
 * so hourly rates are not diluted by restarts.
 *
 * Battle event fields used (observed): `morte` {quem, xpTreinador, ouro, ouroLoot, drops},
 * `bola` {slot, ballId, sucesso, chance, shiny} — thrown after the wild Pokémon is beaten, so
 * the caught Pokémon comes from the last wild one seen with the same `slot` —, `capturado`
 * {pokemon: {nome, level, shiny, quality, ivs}, paraDepot} (right after a successful ball; the
 * authoritative name and level), `fugiu`, `cura` {itemId}, `levelup` {quem: 'treinador' | …},
 * `venda` {qtd, ganho} (selling Pokémon), `centro`.
 */

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** The state at the last message, the baseline for the next one. */
interface Tick {
  t: number;
  xp?: number;
  gold?: number;
  inCentre: boolean;
  pokemon?: { id: number; xp: number };
}

/** For the recent XP rate: cumulative {@link SessionTally.xpGained} at a tracked time. */
interface Sample {
  tracked: number;
  xp: number;
}

/** One caught Pokémon. */
export interface Catch {
  /** Local time (ms). */
  at: number;
  name: string;
  level?: number;
  types: string[];
  shiny: boolean;
  ball?: string;
  /** Capture chance of the successful throw, 0–1. */
  chance?: number;
  /** The game's Pokémon id, to match the record that follows a `capturado`. */
  id?: number;
  /** Sum of the six IVs (0–186), from `capturado`. */
  ivTotal?: number;
  quality?: number;
  /** The game's "potência", 1–5. */
  power?: number;
  /** The game's overall score ("nota"), from the Pokémon's record in the next `pkMud`. */
  nota?: number;
  /** Sent to the depot rather than the team. */
  toDepot?: boolean;
}

/** A `capturado` this soon after a successful ball completes that catch. */
const CAPTURE_DETAILS_MS = 10_000;

/** Catches kept per account, newest first; older ones drop off (counters keep the totals). */
export const MAX_CATCHES = 500;

/** The last wild Pokémon that appeared, to name a catch. */
export interface Spawn {
  slot?: number;
  nome: string;
  level: number;
  tipos: string[];
}

/** What {@link recordBattleEvent} needs besides the event. */
export interface BattleContext {
  /** Revive item ids, to tell revives from potions in `cura`. */
  reviveIds: readonly number[];
  lastSpawn?: Spawn;
  ballNames: Readonly<Record<string, string>>;
}

/** Plain JSON data, so it can be saved as is. */
export interface SessionTally {
  /** Local time (ms) of the first message with XP since the last reset. */
  startedAt?: number;
  trackedMs: number;
  lastTick?: Tick;
  xpGained: number;
  /** Gold change, after spending. */
  goldNet: number;
  centreMs: number;
  /** XP gained and tracked time while active, by Pokémon id. */
  pokemon: Record<string, { xp: number; ms: number }>;
  kills: number;
  captures: number;
  shinies: number;
  ballsThrown: number;
  fled: number;
  faints: number;
  centreVisits: number;
  potionsUsed: number;
  revivesUsed: number;
  /** Gold from kills, loot and sales. */
  goldEarned: number;
  sold: number;
  soldGold: number;
  /** Trainer XP from kills (`xpTreinador`), for the average per kill. */
  killXp: number;
  drops: number;
  trainerLevels: number;
  pokemonLevels: number;
  lastKillAt?: number;
  /** Oldest first, covering at least {@link RECENT_WINDOW_MS} of tracked time. */
  samples: Sample[];
  /** Newest first, at most {@link MAX_CATCHES}. */
  catches: Catch[];
}

/** The numeric counters, for {@link parseTally}. */
const COUNTERS = [
  'trackedMs',
  'xpGained',
  'goldNet',
  'centreMs',
  'kills',
  'captures',
  'shinies',
  'ballsThrown',
  'fled',
  'faints',
  'centreVisits',
  'potionsUsed',
  'revivesUsed',
  'goldEarned',
  'sold',
  'soldGold',
  'killXp',
  'drops',
  'trainerLevels',
  'pokemonLevels',
] as const satisfies readonly (keyof SessionTally)[];

export function initialTally(): SessionTally {
  const counters = Object.fromEntries(COUNTERS.map((key) => [key, 0])) as Record<
    (typeof COUNTERS)[number],
    number
  >;
  return { ...counters, pokemon: {}, samples: [], catches: [] };
}

/** Longer gaps between messages are not tracked (see the module comment). */
export const MAX_GAP_MS = 5 * 60_000;
/** Window of the "recent" XP rate, in tracked time. */
export const RECENT_WINDOW_MS = 15 * 60_000;
/** At most one sample this often. */
const SAMPLE_EVERY_MS = 10_000;
/** Rates need at least this much tracked time; before that they are unknown. */
export const MIN_RATE_MS = 60_000;

/** Counts one battle event. */
export function recordBattleEvent(
  tally: SessionTally,
  ev: Json,
  now: number,
  context: BattleContext,
): void {
  switch (ev.k) {
    case 'morte':
      if (ev.quem === 'selvagem') {
        tally.kills += 1;
        tally.lastKillAt = now;
        tally.goldEarned += (num(ev.ouro) ?? 0) + (num(ev.ouroLoot) ?? 0);
        tally.killXp += num(ev.xpTreinador) ?? 0;
        if (Array.isArray(ev.drops)) tally.drops += ev.drops.length;
      } else if (ev.quem === 'jogador') {
        tally.faints += 1;
      }
      return;
    case 'bola':
      tally.ballsThrown += 1;
      if (ev.sucesso === true) {
        tally.captures += 1;
        if (ev.shiny === true) tally.shinies += 1;
        tally.catches.unshift(caught(ev, now, context));
        tally.catches.length = Math.min(tally.catches.length, MAX_CATCHES);
      }
      return;
    case 'fugiu':
      tally.fled += 1;
      return;
    case 'cura': {
      const item = num(ev.itemId);
      if (item === undefined) return;
      if (context.reviveIds.includes(item)) tally.revivesUsed += 1;
      else tally.potionsUsed += 1;
      return;
    }
    case 'levelup':
      if (ev.quem === 'treinador') tally.trainerLevels += 1;
      else tally.pokemonLevels += 1;
      return;
    case 'venda': {
      const gold = num(ev.ganho) ?? 0;
      tally.sold += num(ev.qtd) ?? 0;
      tally.soldGold += gold;
      tally.goldEarned += gold;
      return;
    }
    case 'centro':
      tally.centreVisits += 1;
      return;
    case 'capturado':
      completeCatch(tally, ev, now, context);
      return;
  }
}

/** Fills the newest catch in from a `capturado` event (counted already by its `bola`). */
function completeCatch(tally: SessionTally, ev: Json, now: number, context: BattleContext): void {
  const pokemon = isObject(ev.pokemon) ? ev.pokemon : undefined;
  const target = tally.catches[0];
  if (!pokemon || !target || now - target.at > CAPTURE_DETAILS_MS) return;
  if (target.ivTotal !== undefined || target.quality !== undefined) return; // already completed
  if (typeof pokemon.nome === 'string') target.name = pokemon.nome;
  target.level = num(pokemon.level) ?? target.level;
  target.shiny = target.shiny || pokemon.shiny === true;
  if (isObject(pokemon.ivs)) {
    const ivs = Object.values(pokemon.ivs).map(num);
    if (ivs.length && ivs.every((v) => v !== undefined)) {
      target.ivTotal = ivs.reduce<number>((total, v) => total + (v ?? 0), 0);
    }
  }
  target.quality = num(pokemon.quality);
  target.id = num(pokemon.id);
  target.power = num(pokemon.potencia);
  target.nota = num(pokemon.nota);
  target.toDepot = ev.paraDepot === true;
  const spawn = context.lastSpawn;
  if (!target.types.length && spawn?.nome === target.name) target.types = [...spawn.tipos];
}

/** Catches searched for a Pokémon record's id (the record follows its `capturado` closely). */
const RECORD_LOOKBACK = 20;

/**
 * Fills a recent catch's power and nota in from the Pokémon's full record (`estado.pkMud`),
 * which arrives just after `capturado`. Values at the time of the catch are kept.
 */
export function recordPokemon(tally: SessionTally, record: unknown): void {
  if (!isObject(record)) return;
  const id = num(record.id);
  if (id === undefined) return;
  const target = tally.catches.slice(0, RECORD_LOOKBACK).find((c) => c.id === id);
  if (!target) return;
  target.nota ??= num(record.nota);
  target.power ??= num(record.potencia);
}

function caught(ev: Json, now: number, context: BattleContext): Catch {
  const spawn = context.lastSpawn;
  const slot = num(ev.slot);
  const known = spawn && (slot === undefined || spawn.slot === undefined || spawn.slot === slot);
  const ballId = num(ev.ballId);
  return {
    at: now,
    name: known ? spawn.nome : '?',
    level: known ? spawn.level : undefined,
    types: known ? [...spawn.tipos] : [],
    shiny: ev.shiny === true,
    ball: ballId === undefined ? undefined : (context.ballNames[ballId] ?? `Ball #${ballId}`),
    chance: num(ev.chance),
  };
}

export interface TickInput {
  xp?: number;
  gold?: number;
  inCentre: boolean;
  active?: { id: number; xp?: number };
}

/** Called after every message: accumulates tracked time, XP, gold and centre time. */
export function recordTick(tally: SessionTally, input: TickInput, now: number): void {
  const prev = tally.lastTick;
  const dt = prev ? now - prev.t : Infinity;
  const pokemon =
    input.active?.xp !== undefined ? { id: input.active.id, xp: input.active.xp } : undefined;
  if (prev && dt >= 0 && dt <= MAX_GAP_MS) {
    tally.trackedMs += dt;
    if (prev.inCentre) tally.centreMs += dt;
    if (prev.xp !== undefined && input.xp !== undefined) {
      tally.xpGained += Math.max(0, input.xp - prev.xp);
    }
    if (prev.gold !== undefined && input.gold !== undefined)
      tally.goldNet += input.gold - prev.gold;
    if (prev.pokemon && pokemon && prev.pokemon.id === pokemon.id) {
      const entry = (tally.pokemon[pokemon.id] ??= { xp: 0, ms: 0 });
      entry.xp += Math.max(0, pokemon.xp - prev.pokemon.xp);
      entry.ms += dt;
    }
  }
  if (input.xp !== undefined) tally.startedAt ??= now;
  tally.lastTick = {
    t: now,
    xp: input.xp ?? prev?.xp,
    gold: input.gold ?? prev?.gold,
    inCentre: input.inCentre,
    pokemon,
  };

  const last = tally.samples.at(-1);
  if (last && tally.trackedMs - last.tracked < SAMPLE_EVERY_MS) return;
  tally.samples.push({ tracked: tally.trackedMs, xp: tally.xpGained });
  // Keep one sample at or before the window start, so the window is always fully covered.
  while (
    tally.samples.length > 2 &&
    tally.samples[1]!.tracked <= tally.trackedMs - RECENT_WINDOW_MS
  ) {
    tally.samples.shift();
  }
}

// ---------------------------------------------------------------------------------------------
// Saving

const FILE_VERSION = 1;

export function serialiseTally(tally: SessionTally): string {
  return JSON.stringify({ version: FILE_VERSION, ...tally });
}

function tick(value: unknown): Tick | undefined {
  if (!isObject(value)) return undefined;
  const t = num(value.t);
  if (t === undefined) return undefined;
  const p = isObject(value.pokemon) ? value.pokemon : undefined;
  const id = num(p?.id);
  const xp = num(p?.xp);
  return {
    t,
    xp: num(value.xp),
    gold: num(value.gold),
    inCentre: value.inCentre === true,
    pokemon: id !== undefined && xp !== undefined ? { id, xp } : undefined,
  };
}

/** Reads a saved tally; anything missing or invalid falls back to a fresh value. */
export function parseTally(text: string): SessionTally {
  const tally = initialTally();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return tally;
  }
  if (!isObject(data) || data.version !== FILE_VERSION) return tally;
  for (const key of COUNTERS) tally[key] = num(data[key]) ?? 0;
  tally.startedAt = num(data.startedAt);
  tally.lastKillAt = num(data.lastKillAt);
  tally.lastTick = tick(data.lastTick);
  if (isObject(data.pokemon)) {
    for (const [id, entry] of Object.entries(data.pokemon)) {
      const xp = num(isObject(entry) ? entry.xp : undefined);
      const ms = num(isObject(entry) ? entry.ms : undefined);
      if (xp !== undefined && ms !== undefined) tally.pokemon[id] = { xp, ms };
    }
  }
  if (Array.isArray(data.catches)) {
    for (const value of data.catches.slice(0, MAX_CATCHES)) {
      if (!isObject(value)) continue;
      const at = num(value.at);
      if (at === undefined || typeof value.name !== 'string') continue;
      tally.catches.push({
        at,
        name: value.name,
        level: num(value.level),
        types: Array.isArray(value.types)
          ? value.types.filter((t): t is string => typeof t === 'string')
          : [],
        shiny: value.shiny === true,
        ball: typeof value.ball === 'string' ? value.ball : undefined,
        chance: num(value.chance),
        ivTotal: num(value.ivTotal),
        quality: num(value.quality),
        id: num(value.id),
        power: num(value.power),
        nota: num(value.nota),
        toDepot: value.toDepot === true ? true : undefined,
      });
    }
  }
  if (Array.isArray(data.samples)) {
    for (const sample of data.samples) {
      const tracked = num(isObject(sample) ? sample.tracked : undefined);
      const xp = num(isObject(sample) ? sample.xp : undefined);
      if (tracked !== undefined && xp !== undefined) tally.samples.push({ tracked, xp });
    }
  }
  return tally;
}

// ---------------------------------------------------------------------------------------------

export interface StatsInput {
  xp?: number;
  xpProximo?: number;
  active?: { id: number; xp?: number; xpProximo?: number };
  ballsTotal: number;
  potionsTotal: number;
}

/** Numbers for the stats view; `null` when unknown (no data yet, or too little). */
export interface SessionStats {
  /** Local time (ms) the stats started (last reset). */
  since: number | null;
  trackedMs: number | null;
  xpGained: number | null;
  /** Average over all tracked time. */
  xpPerHour: number | null;
  /** Over the last {@link RECENT_WINDOW_MS} of tracked time. */
  xpPerHourRecent: number | null;
  /** Time to the next trainer level at the recent rate. */
  levelInMs: number | null;
  trainerLevels: number;
  xpPerKill: number | null;
  pokemonXpPerHour: number | null;
  pokemonLevelInMs: number | null;
  pokemonLevels: number;
  goldEarned: number;
  goldPerHour: number | null;
  /** Gold change after spending. */
  goldNet: number | null;
  sold: number;
  soldGold: number;
  kills: number;
  killsPerHour: number | null;
  captures: number;
  shinies: number;
  ballsThrown: number;
  /** Captures / balls thrown, 0–1. */
  catchRate: number | null;
  fled: number;
  faints: number;
  drops: number;
  centreVisits: number;
  centreMs: number;
  sinceLastKillMs: number | null;
  ballsPerHour: number | null;
  /** How long the balls last at the current use. */
  ballsLastMs: number | null;
  potionsUsed: number;
  potionsPerHour: number | null;
  potionsLastMs: number | null;
  revivesUsed: number;
  /** Newest first. */
  catches: readonly Catch[];
}

const HOUR = 3_600_000;

/** Per hour over `ms`, or null if `ms` is too short. */
const perHour = (amount: number, ms: number): number | null =>
  ms >= MIN_RATE_MS ? (amount * HOUR) / ms : null;

/** Time until `remaining` is used up at `rate` per hour. */
const timeFor = (remaining: number | undefined, rate: number | null): number | null =>
  remaining !== undefined && rate !== null && rate > 0
    ? (Math.max(0, remaining) * HOUR) / rate
    : null;

export function sessionStats(tally: SessionTally, input: StatsInput, now: number): SessionStats {
  const started = tally.startedAt !== undefined;
  const tracked = tally.trackedMs;
  const xpPerHour = perHour(tally.xpGained, tracked);
  const oldest = tally.samples[0];
  const xpPerHourRecent = oldest
    ? perHour(tally.xpGained - oldest.xp, tracked - oldest.tracked)
    : null;
  const level =
    input.xp !== undefined && input.xpProximo !== undefined
      ? input.xpProximo - input.xp
      : undefined;

  const active = input.active;
  const entry = active ? tally.pokemon[active.id] : undefined;
  const pokemonXpPerHour = entry ? perHour(entry.xp, entry.ms) : null;
  const pokemonLeft =
    active?.xp !== undefined && active.xpProximo !== undefined
      ? active.xpProximo - active.xp
      : undefined;

  const ballsPerHour = perHour(tally.ballsThrown, tracked);
  const potionsPerHour = perHour(tally.potionsUsed, tracked);

  return {
    since: tally.startedAt ?? null,
    trackedMs: started ? tracked : null,
    xpGained: started ? tally.xpGained : null,
    xpPerHour,
    xpPerHourRecent,
    levelInMs: timeFor(level, xpPerHourRecent ?? xpPerHour),
    trainerLevels: tally.trainerLevels,
    xpPerKill: tally.kills > 0 ? tally.killXp / tally.kills : null,
    pokemonXpPerHour,
    pokemonLevelInMs: timeFor(pokemonLeft, pokemonXpPerHour),
    pokemonLevels: tally.pokemonLevels,
    goldEarned: tally.goldEarned,
    goldPerHour: perHour(tally.goldEarned, tracked),
    goldNet: started ? tally.goldNet : null,
    sold: tally.sold,
    soldGold: tally.soldGold,
    kills: tally.kills,
    killsPerHour: perHour(tally.kills, tracked),
    captures: tally.captures,
    shinies: tally.shinies,
    ballsThrown: tally.ballsThrown,
    catchRate: tally.ballsThrown > 0 ? tally.captures / tally.ballsThrown : null,
    fled: tally.fled,
    faints: tally.faints,
    drops: tally.drops,
    centreVisits: tally.centreVisits,
    centreMs: tally.centreMs,
    sinceLastKillMs: tally.lastKillAt === undefined ? null : now - tally.lastKillAt,
    ballsPerHour,
    ballsLastMs: timeFor(input.ballsTotal, ballsPerHour),
    potionsUsed: tally.potionsUsed,
    potionsPerHour,
    potionsLastMs: timeFor(input.potionsTotal, potionsPerHour),
    revivesUsed: tally.revivesUsed,
    catches: tally.catches,
  };
}

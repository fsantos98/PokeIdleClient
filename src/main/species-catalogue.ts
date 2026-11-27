import { net } from 'electron';

/**
 * Species types from the game's public species lists (the same files the game loads), used to
 * rate hunts. Fetched once per run on the app's default session — never an account's — so no
 * account cookies are sent. On failure the sidebar falls back to types seen in battle.
 */
const SOURCES = [
  'https://pokeidle.io/assets/creatures.json',
  'https://pokeidle.io/assets/creatures-novos.json',
  'https://pokeidle.io/assets/creatures-outland-novos.json',
];

interface Creature {
  pokeId?: unknown;
  type1?: unknown;
  type2?: unknown;
}

/** pokeId → its one or two types, from one species file's JSON. */
export function typesFromCreatures(json: unknown, into = new Map<number, string[]>()) {
  const creatures = (json as { creatures?: unknown } | null)?.creatures;
  if (!Array.isArray(creatures)) return into;
  for (const c of creatures as Creature[]) {
    if (typeof c.pokeId !== 'number' || typeof c.type1 !== 'string') continue;
    const types = [c.type1, c.type2].filter((t): t is string => typeof t === 'string' && t !== '');
    into.set(
      c.pokeId,
      types.map((t) => t.toUpperCase()),
    );
  }
  return into;
}

export async function loadSpeciesTypes(): Promise<Map<number, string[]>> {
  const types = new Map<number, string[]>();
  for (const url of SOURCES) {
    try {
      const response = await net.fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      typesFromCreatures(await response.json(), types);
    } catch (error: unknown) {
      console.error(`Failed to load species types from ${url}:`, error);
    }
  }
  return types;
}

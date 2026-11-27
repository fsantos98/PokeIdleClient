/**
 * Rates hunts by type matchup for one Pokémon, the way the game's own map filter does (×2, ×4,
 * ×½, …; see pokeidle.io/hunt-analyser.mjs and shared/tipo-efetividade.mjs). Pure: no Electron.
 */

/** Attack type → defending type → multiplier, as sent by the game (`tabelaTipos`). */
export type TypeChart = Record<string, Record<string, number>>;

export interface HuntSpecies {
  pokeId: number;
  nome: string;
  /** Spawn weight. */
  pontos: number;
}

export interface Hunt {
  slug: string;
  nome: string;
  /** Trainer level needed to hunt there (also the wild Pokémon's level). */
  nivel: number;
  area?: string;
  especies: HuntSpecies[];
}

export interface HuntRating {
  slug: string;
  name: string;
  level: number;
  /** Average multiplier of our best attack type against the hunt's Pokémon. */
  offence: number;
  /** Average multiplier of their best attack type against us. */
  defence: number;
}

/** Same-type matchups the chart leaves out (from the game's DIAGONAL_DE_TIPOS). */
const SAME_TYPE: Record<string, number> = {
  FIRE: 0.5,
  WATER: 0.5,
  ELECTRIC: 0.5,
  GRASS: 0.5,
  ICE: 0.5,
  POISON: 0.5,
  PSYCHIC: 0.5,
  DARK: 0.5,
  STEEL: 0.5,
  GHOST: 2,
  DRAGON: 2,
};

function single(attack: string, defence: string, chart: TypeChart): number {
  if (attack === defence) return SAME_TYPE[attack] ?? 1;
  return chart[attack]?.[defence] ?? 1;
}

/** Multiplier of one attack type against a one- or two-type defender. */
export function effectiveness(
  attack: string,
  defence: readonly string[],
  chart: TypeChart,
): number {
  const [d1, d2] = defence;
  if (!d1) return 1;
  let value = single(attack, d1, chart);
  if (d2 && d2 !== d1) value *= single(attack, d2, chart);
  return value;
}

/** The best multiplier any of the attacker's types gets against the defender. */
export function bestEffectiveness(
  attackTypes: readonly string[],
  defence: readonly string[],
  chart: TypeChart,
): number {
  if (attackTypes.length === 0) return 1;
  return Math.max(...attackTypes.map((attack) => effectiveness(attack, defence, chart)));
}

/** Rates one hunt for a Pokémon of `ourTypes`; null when no species types are known. */
export function rateHunt(
  hunt: Hunt,
  ourTypes: readonly string[],
  speciesTypes: ReadonlyMap<number, readonly string[]>,
  chart: TypeChart,
): HuntRating | null {
  let weight = 0;
  let offence = 0;
  let defence = 0;
  for (const species of hunt.especies) {
    const types = speciesTypes.get(species.pokeId);
    if (!types?.length) continue;
    const w = species.pontos > 0 ? species.pontos : 1;
    weight += w;
    offence += w * bestEffectiveness(ourTypes, types, chart);
    defence += w * bestEffectiveness(types, ourTypes, chart);
  }
  if (weight === 0) return null;
  return {
    slug: hunt.slug,
    name: hunt.nome,
    level: hunt.nivel,
    offence: offence / weight,
    defence: defence / weight,
  };
}

/** Advantage used for sorting: damage dealt over damage taken. */
const advantage = (r: HuntRating): number => r.offence / Math.max(r.defence, 0.125);

/**
 * The best unlocked hunts for a Pokémon: only hunts where it deals at least ×2 on average,
 * best advantage first, then higher level (more XP and gold).
 */
export function suggestHunts(
  hunts: readonly Hunt[],
  ourTypes: readonly string[],
  trainerLevel: number,
  speciesTypes: ReadonlyMap<number, readonly string[]>,
  chart: TypeChart,
  limit = 3,
): HuntRating[] {
  return hunts
    .filter((hunt) => hunt.nivel <= trainerLevel)
    .map((hunt) => rateHunt(hunt, ourTypes, speciesTypes, chart))
    .filter((r): r is HuntRating => r !== null && r.offence >= 2)
    .sort((a, b) => advantage(b) - advantage(a) || b.level - a.level)
    .slice(0, limit);
}

/** A multiplier as the game shows it: ×4, ×2, ×1, ×½, ×¼, ×0, else one decimal. */
export function formatMultiplier(value: number): string {
  const known: Record<string, string> = { 0: '×0', 0.25: '×¼', 0.5: '×½' };
  const rounded = Math.round(value * 100) / 100;
  return known[rounded] ?? `×${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}`;
}

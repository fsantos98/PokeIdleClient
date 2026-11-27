import { describe, expect, it } from 'vitest';
import {
  effectiveness,
  formatMultiplier,
  rateHunt,
  suggestHunts,
  type Hunt,
  type TypeChart,
} from './hunt-advisor';

const chart: TypeChart = {
  WATER: { GROUND: 2, ROCK: 2, FIRE: 2, GRASS: 0.5 },
  GRASS: { WATER: 2, GROUND: 2, ROCK: 2, FIRE: 0.5 },
  GROUND: { FIRE: 2, ELECTRIC: 2, ROCK: 2, GRASS: 0.5 },
  ROCK: { FIRE: 2 },
  FIRE: { GRASS: 2, WATER: 0.5 },
};

const types = new Map<number, string[]>([
  [50, ['GROUND']],
  [74, ['ROCK', 'GROUND']],
  [43, ['GRASS']],
  [4, ['FIRE']],
]);

const hunt = (slug: string, nivel: number, ...ids: number[]): Hunt => ({
  slug,
  nome: slug,
  nivel,
  especies: ids.map((pokeId) => ({ pokeId, nome: String(pokeId), pontos: 15 })),
});

describe('effectiveness', () => {
  it('multiplies both defending types and uses the same-type defaults', () => {
    expect(effectiveness('WATER', ['ROCK', 'GROUND'], chart)).toBe(4);
    expect(effectiveness('WATER', ['WATER'], chart)).toBe(0.5);
    expect(effectiveness('NORMAL', ['GRASS'], chart)).toBe(1);
  });
});

describe('suggestHunts', () => {
  it('rates attack and defence, keeps unlocked ×2+ hunts, best advantage first', () => {
    const hunts = [
      hunt('diglett', 10, 50),
      hunt('geodude', 1, 74),
      hunt('oddish', 1, 43),
      hunt('charmander', 20, 4),
      hunt('locked', 99, 74),
    ];
    expect(rateHunt(hunts[0]!, ['WATER'], types, chart)).toMatchObject({ offence: 2, defence: 1 });
    expect(suggestHunts(hunts, ['WATER'], 20, types, chart).map((r) => r.slug)).toEqual([
      'charmander', // ×2, takes ×½ — same advantage as geodude, higher level
      'geodude', // ×4, takes ×1
      'diglett',
    ]);
  });

  it('skips species with unknown types and hunts with none known', () => {
    expect(rateHunt(hunt('x', 1, 999), ['WATER'], types, chart)).toBeNull();
    expect(rateHunt(hunt('x', 1, 999, 50), ['WATER'], types, chart)?.offence).toBe(2);
  });
});

describe('formatMultiplier', () => {
  it('shows game-style labels', () => {
    expect([4, 2, 1, 0.5, 0.25, 0, 1.5].map(formatMultiplier)).toEqual([
      '×4',
      '×2',
      '×1',
      '×½',
      '×¼',
      '×0',
      '×1.5',
    ]);
  });
});

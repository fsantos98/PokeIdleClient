import { describe, expect, it } from 'vitest';
import { applyMessage, initialGameState, summarise } from './game-state';
import { catchRow, compact, duration, statGroups } from './stats-view';

describe('stats view', () => {
  it('formats numbers compactly and durations readably', () => {
    expect([compact(950), compact(12_345), compact(4_560_000), compact(9_564_368_195)]).toEqual([
      '950',
      '12.3k',
      '4.56M',
      '9.56B',
    ]);
    expect([
      duration(45_000),
      duration(12 * 60_000),
      duration(185 * 60_000),
      duration(52 * 3_600_000),
    ]).toEqual(['45s', '12m', '3h 05m', '2d 4h']);
    expect([compact(null), duration(null)]).toEqual(['–', '–']);
  });

  it('formats a catch: name and level, ball, chance and types, time of day', () => {
    const at = new Date(2026, 10, 27, 14, 32).getTime();
    const c = {
      at,
      name: 'Pikachu',
      level: 12,
      types: ['ELECTRIC'],
      shiny: true,
      ball: 'Ultra Ball',
      chance: 0.032,
    };
    expect(catchRow(c, at + 60_000)).toEqual({
      name: 'Pikachu Lv 12',
      detail: 'Ultra Ball · 3.2% · Electric',
      when: '14:32',
      shiny: true,
    });
    expect(catchRow(c, at + 2 * 86_400_000).when).toBe('27 Nov 14:32');
  });

  it('flags low supplies and supplies about to run out', () => {
    const state = initialGameState();
    applyMessage(
      state,
      JSON.stringify({
        t: 'welcome',
        estado: { xp: 0, balls: { 1: 3 }, items: {}, noCentro: false },
      }),
      0,
    );
    applyMessage(
      state,
      JSON.stringify({ t: 'batalha', ev: [{ k: 'bola', sucesso: false }] }),
      1_000,
    );
    // An hour of tracked time: one ball thrown per hour.
    for (let m = 1; m <= 60; m += 1) {
      applyMessage(state, JSON.stringify({ t: 'estado', estado: {} }), m * 60_000);
    }
    const supplies = statGroups(summarise(state, 60 * 60_000)).find((g) => g.title === 'Supplies');
    expect(supplies?.rows).toEqual(
      expect.arrayContaining([
        { label: 'Balls', value: '3', alert: 'warn', icon: 'ball' },
        { label: 'Balls last', value: '3h 00m' },
        { label: 'Potions', value: '0', alert: 'bad', icon: 'potion' },
      ]),
    );
  });
});

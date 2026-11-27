import { describe, expect, it } from 'vitest';
import { applyMessage, IDLE_AFTER_MS, initialGameState, summarise } from './game-state';

const welcome = JSON.stringify({
  t: 'welcome',
  catalogoBolas: [{ id: 2, nome: 'Great Ball' }],
  estado: {
    nick: 'ash',
    level: 9,
    xp: 7938,
    xpNivel: 6400,
    xpProximo: 9300,
    gold: 7942,
    diamonds: 0,
    huntSlug: 'paras',
    activeId: 7,
    items: { 40: 5, 200: 100, 201: 3, 205: 20 },
    balls: { 1: 0, 2: 214 },
    automation: { potionIds: [200, 201, 202], reviveIds: [205, 206] },
    pokemons: [{ id: 7, nome: 'Charmander', level: 9, hp: 161, maxHp: 168 }],
    selvagem: null,
    noCentro: false,
  },
});

const battle = (...ev: object[]): string => JSON.stringify({ t: 'batalha', ev });

describe('game state', () => {
  it('summarises the welcome state: gold, XP, balls, potions, revives, active Pokémon', () => {
    const state = initialGameState();
    expect(applyMessage(state, welcome, 0)).toBe(true);
    const summary = summarise(state, 0);
    expect(summary).toMatchObject({
      nick: 'ash',
      level: 9,
      gold: 7942,
      xp: { percent: 53, text: '1538 / 2900' },
      balls: [{ name: 'Great Ball', count: 214 }],
      ballsTotal: 214,
      potions: [
        { name: 'Small Potion', count: 100 },
        { name: 'Great Potion', count: 3 },
      ],
      potionsTotal: 103,
      revivesTotal: 20,
      active: { label: 'Charmander Lv 9', percent: 96 },
      hunt: 'paras',
      activity: 'idle',
    });
  });

  it('follows a fight: spawn, attacks, heal, kill, partial updates', () => {
    const state = initialGameState();
    applyMessage(state, welcome, 0);
    applyMessage(
      state,
      battle({ k: 'spawn', nome: 'Paras', level: 10, hp: 400, maxHp: 400 }),
      1000,
    );
    applyMessage(
      state,
      battle(
        { k: 'ataque', por: 'jogador', hpAlvo: 100 },
        { k: 'ataque', por: 'selvagem', hpAlvo: 50 },
      ),
      2000,
    );
    let summary = summarise(state, 2000);
    expect(summary.activity).toBe('fighting');
    expect(summary.wild).toMatchObject({ label: 'vs Paras Lv 10', percent: 25 });
    expect(summary.active?.text).toBe('50 / 168');

    applyMessage(state, battle({ k: 'cura', id: 7, hp: 150 }), 2500);
    applyMessage(state, battle({ k: 'morte', quem: 'selvagem', ouro: 170, ouroLoot: 26 }), 3000);
    applyMessage(state, JSON.stringify({ t: 'estado', estado: { gold: 8138 } }), 3000);
    summary = summarise(state, 3000);
    expect(summary).toMatchObject({ activity: 'hunting', gold: 8138, kills: 1, goldEarned: 196 });
    expect(summary.active?.text).toBe('150 / 168');
    expect(summarise(state, 3000 + IDLE_AFTER_MS + 1).activity).toBe('idle');
  });

  it('shows the centre with its reason and countdown on the server clock', () => {
    const state = initialGameState();
    applyMessage(state, welcome, 0);
    applyMessage(
      state,
      JSON.stringify({
        t: 'estado',
        estado: {
          noCentro: true,
          centroMotivo: 'morte',
          centroLivreEm: 95_000,
          servidorAgora: 5_000,
        },
      }),
      1_000,
    );
    expect(summarise(state, 1_000).activityText).toBe(
      'In the Pokémon Centre (team fainted) · 1:30',
    );
    applyMessage(state, battle({ k: 'curado' }), 2_000);
    expect(summarise(state, 2_000).activity).toBe('hunting');
  });

  it('warns about low supplies and rates hunts for the active Pokémon', () => {
    const state = initialGameState();
    const message = JSON.parse(welcome) as { estado: Record<string, unknown> } & Record<
      string,
      unknown
    >;
    message.hunts = [
      {
        slug: 'paras',
        nome: 'Paras',
        nivel: 1,
        especies: [{ pokeId: 46, nome: 'Paras', pontos: 15 }],
      },
      {
        slug: 'oddish',
        nome: 'Oddish',
        nivel: 1,
        especies: [{ pokeId: 43, nome: 'Oddish', pontos: 15 }],
      },
      {
        slug: 'squirtle',
        nome: 'Squirtle',
        nivel: 20,
        especies: [{ pokeId: 7, nome: 'Squirtle', pontos: 15 }],
      },
    ];
    message.tabelaTipos = { FIRE: { GRASS: 2, BUG: 2, WATER: 0.5 }, WATER: { FIRE: 2 } };
    message.estado.balls = { 2: 10 };
    message.estado.items = { 200: 0 };
    message.estado.pokemons = [
      { id: 7, nome: 'Charmander', level: 9, hp: 1, maxHp: 1, tipos: ['FIRE'] },
    ];
    applyMessage(state, JSON.stringify(message), 0);
    // Species types learned from a spawn (the public catalogue covers the rest).
    applyMessage(
      state,
      battle({ k: 'spawn', speciesId: 46, nome: 'Paras', tipos: ['BUG', 'GRASS'] }),
      0,
    );
    const summary = summarise(state, 0, new Map([[43, ['GRASS']]]));
    expect(summary.warnings.map((w) => [w.level, w.text, w.field])).toEqual([
      ['bad', 'No potions', 'potions'],
      ['warn', 'Low Poké Balls', 'balls'],
    ]);
    expect(summary.hunt).toBe('Paras');
    expect(summary.currentHunt).toMatchObject({ offence: '×4', defence: '×1' });
    // Squirtle (unknown types, and above level 9) is never suggested.
    expect(summary.suggestions).toEqual([
      { name: 'Oddish', level: 1, offence: '×2', defence: '×1' },
    ]);
  });

  it('ignores frames that are not game messages', () => {
    const state = initialGameState();
    expect(applyMessage(state, 'not json', 0)).toBe(false);
    expect(applyMessage(state, '{"t":"pong"}', 0)).toBe(false);
    expect(summarise(state, 0).activity).toBe('offline');
  });
});

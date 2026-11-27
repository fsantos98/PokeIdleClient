import { describe, expect, it } from 'vitest';
import { applyMessage, initialGameState, summarise, type GameState } from './game-state';
import { parseTally, serialiseTally } from './session-stats';

const MIN = 60_000;

const estado = (fields: object): string => JSON.stringify({ t: 'estado', estado: fields });
const battle = (...ev: object[]): string => JSON.stringify({ t: 'batalha', ev });
const welcome = (xp: number): string =>
  JSON.stringify({
    t: 'welcome',
    estado: {
      level: 10,
      xp,
      xpNivel: 0,
      xpProximo: 7_000,
      gold: 500,
      activeId: 7,
      balls: { 1: 100 },
      items: { 200: 30, 205: 5 },
      automation: { potionIds: [200], reviveIds: [205] },
      pokemons: [{ id: 7, nome: 'Squirtle', xp: 100, xpProximo: 1_100 }],
      noCentro: false,
    },
  });

/** One `estado` a minute: +100 trainer XP, +10 gold, +20 Pokémon XP. */
function playMinutes(state: GameState, from: number, to: number): void {
  for (let m = from; m <= to; m += 1) {
    const pokemon = { id: 7, nome: 'Squirtle', xp: 100 + 20 * m, xpProximo: 1_100 };
    applyMessage(
      state,
      estado({ xp: 1_000 + 100 * m, gold: 500 + 10 * m, pkMud: [pokemon] }),
      m * MIN,
    );
  }
}

describe('session stats', () => {
  it('counts battle events and derives hourly rates and time to level', () => {
    const state = initialGameState();
    applyMessage(state, welcome(1_000), 0);
    playMinutes(state, 1, 10);
    const kill = {
      k: 'morte',
      quem: 'selvagem',
      xpTreinador: 250,
      ouro: 40,
      ouroLoot: 10,
      drops: [1],
    };
    applyMessage(
      state,
      battle(
        kill,
        { k: 'bola', sucesso: false },
        { k: 'bola', sucesso: true, shiny: true },
        { k: 'fugiu' },
        { k: 'cura', itemId: 200 },
        { k: 'cura', itemId: 205 },
        { k: 'levelup', quem: 'treinador', level: 11 },
        { k: 'levelup', quem: 'pokemon', id: 7 },
        { k: 'venda', qtd: 3, ganho: 150 },
      ),
      10 * MIN,
    );
    playMinutes(state, 11, 30);
    expect(summarise(state, 30 * MIN).stats).toMatchObject({
      since: 0,
      trackedMs: 30 * MIN,
      xpGained: 3_000,
      xpPerHour: 6_000,
      xpPerHourRecent: 6_000,
      levelInMs: 30 * MIN, // 3000 XP left at 6000/h
      trainerLevels: 1,
      xpPerKill: 250,
      pokemonXpPerHour: 1_200,
      pokemonLevelInMs: 20 * MIN, // 400 XP left at 1200/h
      pokemonLevels: 1,
      goldEarned: 200,
      goldPerHour: 400,
      goldNet: 300,
      sold: 3,
      kills: 1,
      killsPerHour: 2,
      captures: 1,
      shinies: 1,
      ballsThrown: 2,
      catchRate: 0.5,
      fled: 1,
      drops: 1,
      potionsUsed: 1,
      revivesUsed: 1,
      ballsPerHour: 4,
      ballsLastMs: 25 * 60 * MIN, // 100 balls at 4/h
      sinceLastKillMs: 20 * MIN,
    });
  });

  it('survives a restart without counting the time or XP while closed', () => {
    const before = initialGameState();
    applyMessage(before, welcome(1_000), 0);
    playMinutes(before, 1, 30);
    applyMessage(before, battle({ k: 'morte', quem: 'selvagem' }), 30 * MIN);

    const after = initialGameState();
    after.tally = parseTally(serialiseTally(before.tally));
    // Two hours later the game reports 5000 more XP, gained while the app was closed.
    applyMessage(after, welcome(9_000), 150 * MIN);
    applyMessage(after, estado({ xp: 9_100 }), 151 * MIN);
    expect(summarise(after, 151 * MIN).stats).toMatchObject({
      since: 0,
      trackedMs: 31 * MIN,
      xpGained: 3_100,
      kills: 1,
    });
  });

  it('records each catch from the last spawn, newest first, and keeps it across restarts', () => {
    const state = initialGameState();
    applyMessage(
      state,
      JSON.stringify({
        t: 'welcome',
        catalogoBolas: [{ id: 4, nome: 'Ultra Ball' }],
        estado: { xp: 0 },
      }),
      0,
    );
    const spawn = (slot: number, nome: string) => ({
      k: 'spawn',
      slot,
      nome,
      level: 12,
      tipos: ['ELECTRIC'],
    });
    applyMessage(
      state,
      battle(
        spawn(1, 'Pikachu'),
        { k: 'morte', quem: 'selvagem', slot: 1 },
        { k: 'bola', slot: 1, ballId: 4, sucesso: true, chance: 0.25, shiny: false },
        spawn(2, 'Pichu'),
        { k: 'morte', quem: 'selvagem', slot: 2 },
        { k: 'bola', slot: 2, ballId: 4, sucesso: false },
        { k: 'fugiu' },
      ),
      MIN,
    );
    applyMessage(
      state,
      battle(spawn(3, 'Raichu'), { k: 'bola', slot: 3, ballId: 9, sucesso: true, shiny: true }),
      2 * MIN,
    );
    const restored = parseTally(serialiseTally(state.tally));
    expect(restored.catches).toEqual([
      { at: 2 * MIN, name: 'Raichu', level: 12, types: ['ELECTRIC'], shiny: true, ball: 'Ball #9' },
      {
        at: MIN,
        name: 'Pikachu',
        level: 12,
        types: ['ELECTRIC'],
        shiny: false,
        ball: 'Ultra Ball',
        chance: 0.25,
      },
    ]);
  });

  it('names a catch when the wild Pokémon comes in estado.selvagem, completed by capturado', () => {
    // The sequence seen on account 4: no spawn event; the ball comes after the kill.
    const state = initialGameState();
    applyMessage(
      state,
      JSON.stringify({
        t: 'welcome',
        catalogoBolas: [{ id: 4, nome: 'Ultra Ball' }],
        estado: { xp: 0 },
      }),
      0,
    );
    const gloom = {
      slot: 725,
      speciesId: 44,
      nome: 'Gloom',
      tipos: ['GRASS', 'POISON'],
      level: 30,
      hp: 1200,
      maxHp: 1200,
    };
    applyMessage(state, estado({ selvagem: gloom }), 1_000);
    applyMessage(state, battle({ k: 'morte', quem: 'selvagem', slot: 725, nome: 'Gloom' }), 2_000);
    applyMessage(state, estado({ selvagem: null }), 2_010);
    applyMessage(
      state,
      battle({ k: 'bola', ballId: 4, slot: 725, sucesso: true, chance: 0.012, shiny: false }),
      2_200,
    );
    const ivs = { hp: 26, atk: 19, def: 22, spAtk: 26, spDef: 32, speed: 12 };
    const pokemon = {
      id: 1,
      nome: 'Gloom',
      level: 30,
      shiny: false,
      quality: 1.052,
      speciesId: 44,
      potencia: 2,
      ivs,
    };
    applyMessage(state, battle({ k: 'capturado', pokemon, paraDepot: true }), 2_400);
    // The full record, with the nota, follows in pkMud.
    applyMessage(state, estado({ pkMud: [{ ...pokemon, nota: 3.704, poder: 74 }] }), 2_900);
    expect(state.tally.catches).toEqual([
      {
        at: 2_200,
        name: 'Gloom',
        level: 30,
        types: ['GRASS', 'POISON'],
        shiny: false,
        ball: 'Ultra Ball',
        chance: 0.012,
        id: 1,
        ivTotal: 137,
        quality: 1.052,
        power: 2,
        nota: 3.704,
        toDepot: true,
      },
    ]);
    expect(state.tally.captures).toBe(1);
    const saved = parseTally(serialiseTally(state.tally));
    expect(saved?.catches[0]).toMatchObject({ id: 1, power: 2, nota: 3.704 });
  });

  it('measures time in the centre', () => {
    const state = initialGameState();
    applyMessage(state, welcome(1_000), 0);
    applyMessage(state, battle({ k: 'centro', motivo: 'morte' }), MIN);
    applyMessage(state, battle({ k: 'curado' }), 3 * MIN);
    applyMessage(state, battle({ k: 'centro', motivo: 'morte' }), 5 * MIN);
    applyMessage(state, estado({}), 6 * MIN);
    expect(summarise(state, 6 * MIN).stats).toMatchObject({ centreVisits: 2, centreMs: 3 * MIN });
  });

  it('leaves rates unknown until there is a minute of data, and ignores bad saved files', () => {
    const state = initialGameState();
    applyMessage(state, welcome(1_000), 0);
    applyMessage(state, estado({ xp: 1_100 }), 30_000);
    expect(summarise(state, 30_000).stats).toMatchObject({ xpPerHour: null, levelInMs: null });
    expect(parseTally('{oops')).toEqual(parseTally('{"version":1}'));
    expect(parseTally('{"version":1}').kills).toBe(0);
  });
});

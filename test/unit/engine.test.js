import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MAX_PLAYERS, countsProblem, suggestedCounts } from '../../js/engine.js';

/** A small seeded generator, so a failing random game can be repeated. */
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Starts a game with fixed roles. Players are p1, p2, ... in that order. */
function setup(roles, settings = {}) {
  const clock = { t: 1_000_000 };
  const game = new Game({ random: seeded(1), now: () => clock.t });
  roles.forEach((_, i) => game.addPlayer(`Player ${i + 1}`));
  const counts = {};
  for (const role of roles) counts[role] = (counts[role] ?? 0) + 1;
  game.updateSettings({ counts, ...settings });
  assert.deepEqual(game.start(), {});
  game.state.players.forEach((p, i) => { p.role = roles[i]; });
  return { game, clock };
}

const ready = (game) => game.alive.map((p) => p.id).forEach((id) => game.act(id, { done: true }));
const pick = (game, id, ...targets) => game.act(id, { targets, done: true });

/** Lets everybody who has not acted yet tap the first possible name. */
function fill(game, skip = []) {
  const { phase } = game.state;
  for (const p of [...game.alive]) {
    if (game.state.phase !== phase) return;
    if (game.state.choices[p.id]?.done || skip.includes(p.id)) continue;
    const prompt = game.promptFor(p.id);
    game.act(p.id, { targets: prompt.optional ? [] : prompt.targets.slice(0, prompt.count), done: true });
  }
}

function voteOut(game, id) {
  ready(game);
  assert.equal(game.state.phase, 'vote');
  for (const p of [...game.alive]) pick(game, p.id, ...(p.id === id ? [] : [id]));
}

test('suggested roles are playable for every group size', () => {
  for (let n = 4; n <= MAX_PLAYERS; n += 1) assert.equal(countsProblem(suggestedCounts(n), n), null, `${n} players`);
});

test('impossible role settings are refused', () => {
  const none = { werewolf: 1 };
  assert.equal(countsProblem(none, 3), 'tooFewPlayers');
  assert.equal(countsProblem({ werewolf: 2 }, 4), 'tooManyWerewolves');
  assert.equal(countsProblem({ werewolf: 1, seer: 1, witch: 1, hunter: 1, cupid: 1 }, 4), 'tooManyRoles');
});

test('names are cleaned and made unique', () => {
  const game = new Game();
  assert.equal(game.addPlayer('  Anna   Lena ').player.name, 'Anna Lena');
  assert.equal(game.addPlayer('anna lena').player.name, 'anna lena 2');
  assert.equal(game.addPlayer('   ').error, 'nameMissing');
  assert.equal([...game.addPlayer('🐺'.repeat(40)).player.name].length, 16);
});

test('the pack kills, the village votes, the village wins', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  assert.equal(game.state.phase, 'night');
  pick(game, 'p1', 'p2');
  fill(game);
  assert.equal(game.state.phase, 'day');
  assert.deepEqual(game.state.report.deaths, [{ id: 'p2', cause: 'night' }]);
  voteOut(game, 'p1');
  assert.equal(game.state.winner, 'village');
});

test('werewolves win when they are as many as the rest', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p2');
  fill(game);
  voteOut(game, 'p3');
  assert.equal(game.state.winner, 'werewolves');
});

test('the night waits until the pack agrees', () => {
  const { game, clock } = setup(['werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p3');
  fill(game, ['p2']);
  pick(game, 'p2', 'p4');
  assert.equal(game.state.phase, 'night');
  assert.deepEqual(game.viewFor('p1').pack.map((x) => x.target), ['p3', 'p4']);
  pick(game, 'p2', 'p3');
  assert.equal(game.state.phase, 'day');
  assert.equal(game.player('p3').alive, false);
  assert.equal(clock.t, 1_000_000);
});

test('the clock ends a phase that nobody finishes', () => {
  const { game, clock } = setup(['werewolf', 'villager', 'villager', 'villager']);
  clock.t += 59_000;
  assert.equal(game.tick(), false);
  clock.t += 1_000;
  assert.equal(game.tick(), true);
  assert.equal(game.state.phase, 'night');
  game.act('p1', { targets: ['p2'], done: false });
  clock.t += 45_000;
  game.tick();
  assert.equal(game.player('p2').alive, false, 'an unconfirmed pick of the pack counts');
});

test('the seer learns who is a werewolf and nobody else is told', () => {
  const { game } = setup(['werewolf', 'seer', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p2', 'p1');
  assert.deepEqual(game.viewFor('p2').seen, [{ round: 1, id: 'p1', wolf: true }]);
  assert.equal(game.viewFor('p3').seen, undefined);
  assert.equal(pick(game, 'p2', 'p3'), false, 'only one look per night');
});

test('the guard saves the victim but not twice in a row', () => {
  const { game } = setup(['werewolf', 'guard', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p3');
  pick(game, 'p2', 'p3');
  fill(game);
  assert.deepEqual(game.state.report.deaths, []);
  ready(game);
  fill(game);
  assert.equal(game.state.phase, 'verdict');
  ready(game);
  assert.equal(game.state.phase, 'night');
  assert.ok(!game.promptFor('p2').targets.includes('p3'));
  assert.equal(pick(game, 'p2', 'p3'), false);
});

test('the witch heals and poisons, each once', () => {
  const { game } = setup(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p3');
  fill(game);
  assert.equal(game.state.phase, 'late');
  assert.equal(game.promptFor('p2').victim, 'p3');
  game.act('p2', { heal: true, targets: ['p4'], done: true });
  fill(game);
  assert.deepEqual(game.state.report.deaths, [{ id: 'p4', cause: 'night' }]);
  ready(game);
  fill(game);
  ready(game);
  pick(game, 'p1', 'p3');
  fill(game);
  assert.equal(game.state.phase, 'late', 'the late night takes place without potions too');
  assert.equal(game.promptFor('p2').kind, 'trust');
  fill(game);
  assert.equal(game.player('p3').alive, false);
});

test('a hunter shoots after dying and can still win it', () => {
  const { game } = setup(['werewolf', 'hunter', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p3');
  fill(game);
  voteOut(game, 'p2');
  assert.equal(game.state.phase, 'hunter');
  assert.equal(game.viewFor('p2').players[0].role, undefined, 'no peeking before the shot');
  assert.equal(game.promptFor('p4'), null);
  pick(game, 'p2', 'p1');
  assert.equal(game.state.winner, 'village');
});

test('lovers die together', () => {
  const { game } = setup(['werewolf', 'cupid', 'villager', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p2', 'p3', 'p4');
  pick(game, 'p1', 'p3');
  fill(game);
  assert.deepEqual(game.state.report.deaths, [{ id: 'p3', cause: 'night' }, { id: 'p4', cause: 'love' }]);
  assert.equal(game.state.phase, 'day');
});

test('a werewolf and a villager in love win as the last two', () => {
  const { game } = setup(['werewolf', 'cupid', 'villager', 'villager']);
  ready(game);
  pick(game, 'p2', 'p1', 'p3');
  pick(game, 'p1', 'p4');
  fill(game);
  assert.equal(game.state.phase, 'day', 'three left, the couple plays on');
  assert.equal(game.viewFor('p1').lover, 'p3');
  assert.equal(game.viewFor('p2').lover, undefined);
  voteOut(game, 'p2');
  assert.equal(game.state.winner, 'lovers');
});

test('a tie leads to a runoff, a second tie spares everybody', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p5');
  fill(game);
  ready(game);
  pick(game, 'p1', 'p2');
  pick(game, 'p2', 'p1');
  pick(game, 'p3', 'p2');
  pick(game, 'p4', 'p1');
  assert.equal(game.state.phase, 'runoff');
  assert.deepEqual(game.promptFor('p3').targets, ['p1', 'p2']);
  pick(game, 'p1', 'p2');
  pick(game, 'p2', 'p1');
  pick(game, 'p3', 'p2');
  pick(game, 'p4', 'p1');
  assert.equal(game.state.phase, 'verdict');
  assert.equal(game.state.report.tie, true);
  assert.deepEqual(game.state.report.deaths, []);
});

test('villagers dream, and the village hears what most of them dreamt', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  assert.equal(game.promptFor('p2').kind, 'suspect');
  pick(game, 'p2', 'p1');
  pick(game, 'p3', 'p1');
  pick(game, 'p4', 'p2');
  pick(game, 'p5', 'p3');
  pick(game, 'p1', 'p5');
  assert.equal(game.state.report.suspect, 'p1');
});

test('at night everybody who is alive has something to tap', () => {
  const roles = ['werewolf', 'werewolf', 'seer', 'witch', 'hunter', 'cupid', 'guard', 'villager', 'villager'];
  const { game } = setup(roles);
  ready(game);
  for (const phase of ['night', 'late']) {
    assert.equal(game.state.phase, phase);
    for (const p of game.alive) assert.ok(game.promptFor(p.id).targets.length > 0, `${p.role} in ${phase}`);
    fill(game);
  }
});

test('actions that are not allowed are dropped', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager']);
  ready(game);
  assert.equal(pick(game, 'p1', 'p1'), false, 'a werewolf cannot pick itself');
  assert.equal(pick(game, 'p2', 'p9'), false, 'unknown target');
  assert.equal(pick(game, 'p2', 'p3', 'p4'), false, 'too many targets');
  assert.equal(game.act('p2', null), false);
  assert.equal(game.act('p2', { targets: 'p3', done: true }), false);
  assert.equal(game.act('p1', { targets: ['p2'], done: true, phase: 'vote' }), false, 'too late');
  assert.equal(game.act('p1', { targets: ['p2'], done: true, round: 7 }), false);
});

test('views do not leak roles', () => {
  const { game } = setup(['werewolf', 'werewolf', 'seer', 'villager', 'villager', 'villager']);
  ready(game);
  const rolesSeenBy = (id) => game.viewFor(id).players.filter((p) => p.role).map((p) => p.id);
  assert.deepEqual(rolesSeenBy('p1'), ['p1', 'p2']);
  assert.deepEqual(rolesSeenBy('p3'), ['p3']);
  assert.equal(game.viewFor('p4').pack, undefined);
  pick(game, 'p1', 'p4');
  pick(game, 'p2', 'p4');
  fill(game);
  assert.deepEqual(rolesSeenBy('p5'), ['p4', 'p5']);
  assert.equal(rolesSeenBy('p4').length, 6, 'the dead see everything');
  game.state.settings.reveal = false;
  assert.deepEqual(rolesSeenBy('p5'), ['p5']);
});

test('somebody who leaves does not block the game', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  fill(game, ['p6']);
  assert.equal(game.state.phase, 'night');
  game.removePlayer('p6');
  assert.equal(game.state.phase, 'day');
  game.removePlayer('p1');
  assert.equal(game.state.winner, 'village');
  game.again();
  assert.equal(game.state.players.length, 4);
  assert.equal(game.state.phase, 'lobby');
});

test('a hunter who leaves before shooting does not block the game', () => {
  const { game } = setup(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager']);
  ready(game);
  pick(game, 'p1', 'p3');
  fill(game);
  voteOut(game, 'p2');
  assert.equal(game.state.phase, 'hunter');
  game.removePlayer('p2');
  assert.equal(game.state.phase, 'verdict');
});

test('random games of every size end, survive a restart and leak nothing', () => {
  const winners = new Set();
  for (let seed = 1; seed <= 1500; seed += 1) {
    const random = seeded(seed);
    const clock = { t: 0 };
    let game = new Game({ random, now: () => clock.t });
    const n = 4 + Math.floor(random() * (MAX_PLAYERS - 3));
    for (let i = 0; i < n; i += 1) game.addPlayer(`P${i}`);
    if (random() < 0.5) {
      const counts = { ...suggestedCounts(n), cupid: 1 };
      if (countsProblem(counts, n) === null) game.updateSettings({ counts });
    }
    assert.deepEqual(game.start(), {});

    let steps = 0;
    while (game.state.phase !== 'end') {
      steps += 1;
      assert.ok(steps < 5000, `seed ${seed} never ends`);
      if (random() < 0.02) {
        clock.t += 1_000_000;
        game.tick();
        continue;
      }
      if (random() < 0.002) {
        game.removePlayer(game.state.players[Math.floor(random() * n)].id);
        continue;
      }
      if (random() < 0.05) {
        game = new Game({ random, now: () => clock.t, state: JSON.parse(JSON.stringify(game.state)) });
      }
      const p = game.state.players[Math.floor(random() * n)];
      const view = game.viewFor(p.id);
      if (view.me.alive) {
        const known = view.players.filter((x) => x.alive && x.role && x.id !== p.id);
        assert.ok(known.every((x) => x.role === 'werewolf' && p.role === 'werewolf'), `seed ${seed} leaks`);
      }
      if (!view.prompt) continue;
      const pool = [...view.prompt.targets];
      const targets = [];
      while (targets.length < view.prompt.count && pool.length > 0) {
        targets.push(...pool.splice(Math.floor(random() * pool.length), 1));
      }
      game.act(p.id, { targets, done: true, heal: random() < 0.5 });
    }
    winners.add(game.state.winner);
    const alive = game.alive.length;
    if (game.state.winner === 'nobody') assert.equal(alive, 0);
    if (game.state.winner === 'village') assert.ok(game.alive.every((p) => p.role !== 'werewolf'));
  }
  assert.ok(winners.has('village') && winners.has('werewolves') && winners.has('lovers'), [...winners].join());
});

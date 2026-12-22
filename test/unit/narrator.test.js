import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, ROLES, WINNERS } from '../../js/engine.js';
import { Host } from '../../js/host.js';
import { seeded } from './random.js';

/** A narrated game with exactly these roles for p1, p2, ... */
function setup(roles) {
  const clock = { t: 1_000 };
  const game = new Game({ now: () => clock.t, random: () => 0.5 });
  game.updateSettings({ narrator: true });
  roles.forEach((role, i) => {
    game.addPlayer(`Player ${i + 1}`);
    game.give(`p${i + 1}`, role);
  });
  assert.deepEqual(game.start(), {});
  assert.deepEqual(game.state.players.map((p) => p.role), roles);
  return { game, clock };
}
const pick = (game, id, ...targets) => game.act(id, { targets, done: true });
const proposed = (game) => game.state.review.deaths.map((d) => d.id);
const dead = (game) => game.state.players.filter((p) => !p.alive).map((p) => p.id);

test('given roles are kept, the rest is drawn from the list', () => {
  const game = new Game();
  game.updateSettings({ narrator: true, counts: { werewolf: 1, seer: 1 } });
  for (let i = 0; i < 6; i += 1) game.addPlayer(`P${i}`);
  game.give('p3', 'werewolf');
  game.give('p4', 'witch');
  assert.deepEqual(game.start(), {});
  assert.equal(game.player('p3').role, 'werewolf');
  assert.equal(game.player('p4').role, 'witch');
  const rest = game.state.players.filter((p) => !['p3', 'p4'].includes(p.id)).map((p) => p.role).sort();
  assert.deepEqual(rest, ['seer', 'villager', 'villager', 'villager']);
});

test('a special role exists once, and a game needs a werewolf', () => {
  const game = new Game();
  game.updateSettings({ narrator: true });
  for (let i = 0; i < 4; i += 1) game.addPlayer(`P${i}`);
  game.give('p1', 'seer');
  game.give('p2', 'seer');
  assert.deepEqual(game.state.given, { p2: 'seer' });
  game.give('p2', null);
  assert.deepEqual(game.state.given, {});
  for (const p of ['p1', 'p2', 'p3', 'p4']) game.give(p, 'villager');
  assert.equal(game.start().error, 'noWerewolf');
  assert.equal(game.give('p1', 'king'), false);
});

test('nothing moves on by itself', () => {
  const { game, clock } = setup(['werewolf', 'villager', 'villager', 'villager']);
  for (const p of game.alive) game.act(p.id, { done: true });
  clock.t += 10_000_000;
  assert.equal(game.tick(), false);
  assert.equal(game.state.phase, 'roles');
  game.advance();
  assert.equal(game.state.phase, 'night');
  assert.equal(game.viewFor('p1').remaining, null);
});

test('the narrator may follow the suggestion or not', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager', 'villager']);
  game.advance();
  pick(game, 'p1', 'p2');
  game.advance();
  assert.equal(game.state.phase, 'review');
  assert.deepEqual(proposed(game), ['p2']);
  assert.deepEqual(dead(game), [], 'nobody dies before the narrator says so');
  assert.equal(game.advance(), false, 'a review needs a decision');
  game.decide(['p3']);
  assert.deepEqual(dead(game), ['p3']);
  assert.equal(game.state.phase, 'day');
  assert.deepEqual(game.state.report.deaths, [{ id: 'p3', cause: 'fate' }]);
});

test('lovers are suggested together, but the narrator can spare one', () => {
  const { game } = setup(['werewolf', 'cupid', 'villager', 'villager', 'villager']);
  game.advance();
  pick(game, 'p2', 'p3', 'p4');
  pick(game, 'p1', 'p3');
  game.advance();
  assert.deepEqual(game.state.review.deaths, [{ id: 'p3', cause: 'night' }, { id: 'p4', cause: 'love' }]);
  game.decide(['p4']);
  assert.deepEqual(game.state.report.deaths, [{ id: 'p4', cause: 'fate' }]);
});

test('a lover who leaves during a decision does not block it', () => {
  const { game } = setup(['werewolf', 'cupid', 'villager', 'villager', 'villager']);
  game.advance();
  pick(game, 'p2', 'p3', 'p4');
  pick(game, 'p1', 'p3');
  game.advance();
  game.removePlayer('p3');
  assert.equal(game.decide(['p3', 'p4']), true);
  assert.deepEqual(game.state.report.deaths, [{ id: 'p4', cause: 'fate' }]);
});

test('a tie can lead to a runoff', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager']);
  game.advance();
  game.advance();
  game.decide([]);
  game.advance();
  assert.equal(game.state.phase, 'vote');
  pick(game, 'p1', 'p2');
  pick(game, 'p2', 'p1');
  game.advance();
  assert.deepEqual(proposed(game), []);
  assert.equal(game.callRunoff(), true);
  assert.deepEqual(game.promptFor('p3').targets, ['p1', 'p2']);
  for (const p of ['p2', 'p3']) pick(game, p, 'p1');
  game.advance();
  assert.deepEqual(proposed(game), ['p1']);
  assert.equal(game.callRunoff(), false);
  game.decide(['p1']);
  assert.equal(game.state.phase, 'verdict');
  assert.equal(game.narratorView().suggestion, 'village');
  game.declareWinner('village');
  assert.equal(game.state.phase, 'end');
});

test('dead and alive at any time, and the village hears about it', () => {
  const { game } = setup(['werewolf', 'hunter', 'villager', 'villager', 'villager']);
  game.advance();
  game.setAlive('p2', false);
  assert.equal(game.state.phase, 'night', 'no last shot for a hunter who is simply declared dead');
  game.setAlive('p3', false);
  game.setAlive('p3', true);
  game.advance();
  game.decide([]);
  assert.deepEqual(game.state.report.deaths, [{ id: 'p2', cause: 'fate' }]);
  game.setAlive('p2', true);
  assert.deepEqual(game.state.report.deaths, []);
  assert.deepEqual(dead(game), []);
});

test('a hunter who dies by decision still shoots, and can be brought back', () => {
  const { game } = setup(['werewolf', 'hunter', 'villager', 'villager']);
  game.advance();
  game.advance();
  game.decide(['p2']);
  assert.equal(game.state.phase, 'hunter');
  game.setAlive('p2', true);
  assert.equal(game.state.phase, 'day');
});

test('changing a role during the game swaps special roles', () => {
  const { game } = setup(['werewolf', 'seer', 'villager', 'villager']);
  game.advance();
  pick(game, 'p2', 'p1');
  game.give('p3', 'seer');
  assert.deepEqual(game.state.players.map((p) => p.role), ['werewolf', 'villager', 'seer', 'villager']);
  assert.equal(game.promptFor('p3').kind, 'see');
  assert.deepEqual(game.viewFor('p3').seen, [], 'the new seer does not know what the old one saw');
  assert.equal(game.state.choices.p2, undefined, 'and the old one is asked again');
});

test('players never see what only the narrator may know', () => {
  const { game } = setup(['werewolf', 'villager', 'villager', 'villager']);
  assert.ok(!('given' in game.viewFor('p2')) && !('narrating' in game.viewFor('p2')));
  game.advance();
  pick(game, 'p1', 'p2');
  game.advance();
  const view = game.viewFor('p2');
  assert.equal(view.reviewOf, 'night');
  assert.equal(view.review, undefined);
  assert.deepEqual(view.players.filter((p) => p.role).map((p) => p.id), ['p2']);
});

test('without a narrator these powers do not exist', () => {
  const game = new Game();
  for (let i = 0; i < 4; i += 1) game.addPlayer(`P${i}`);
  assert.equal(game.give('p1', 'werewolf'), false);
  game.start();
  assert.equal(game.setAlive('p1', false), false);
  assert.equal(game.declareWinner('village'), false);
  assert.equal(game.decide([]), false);
});

test('random decisions never break a game', () => {
  let ended = 0;
  for (let run = 0; run < 1000; run += 1) {
    const random = seeded(run);
    let game = new Game({ random });
    const any = (list) => list[Math.floor(random() * list.length)];
    game.updateSettings({ narrator: true });
    const n = 4 + Math.floor(random() * 12);
    for (let i = 0; i < n; i += 1) game.addPlayer(`P${i}`);
    game.give('p1', 'werewolf');
    assert.deepEqual(game.start(), {});
    for (let step = 0; step < 400 && game.state.phase !== 'end'; step += 1) {
      const p = any(game.state.players);
      const moves = [
        () => game.advance(),
        () => game.decide(game.state.players.filter(() => random() < 0.2).map((x) => x.id)),
        () => game.callRunoff(),
        () => game.setAlive(p.id, random() < 0.6),
        () => game.give(p.id, any(ROLES)),
        () => random() < 0.02 && game.removePlayer(p.id),
        () => random() < 0.02 && game.declareWinner(any(WINNERS)),
        () => { game = new Game({ random, state: JSON.parse(JSON.stringify(game.state)) }); },
      ];
      for (let i = 0; i < 4; i += 1) {
        const q = any(game.state.players);
        const prompt = game.promptFor(q.id);
        if (prompt) game.act(q.id, { targets: prompt.targets.slice(0, prompt.count), done: true, heal: true });
      }
      any(moves)();
      game.narratorView();
      for (const q of game.state.players) game.viewFor(q.id);
      if (game.state.phase === 'hunter') assert.ok(game.state.hunters.length > 0);
    }
    if (game.state.phase === 'end') ended += 1;
  }
  assert.ok(ended > 250);
});

test('the host gets up and sits down again', () => {
  let view;
  const host = new Host({ code: 'ABCDE', onView: (v) => { view = v; } });
  host.sitDown('Miriam');
  host.narrate(true);
  assert.equal(view.narrating, true);
  assert.equal(view.hostName, 'Miriam');
  assert.deepEqual(view.players, []);
  const again = new Host({ code: 'ABCDE', saved: JSON.parse(JSON.stringify(host.snapshot())), onView: (v) => { view = v; } });
  again.changed();
  assert.equal(view.narrating, true, 'also after a reload');
  assert.deepEqual(again.narrate(false), {});
  assert.deepEqual(view.players.map((p) => p.name), ['Miriam']);
  assert.equal(view.narrating, undefined);
  assert.equal(view.settings.narrator, false);
});

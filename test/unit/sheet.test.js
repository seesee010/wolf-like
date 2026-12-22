import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PLAYERS } from '../../js/engine.js';
import { Sheet } from '../../js/sheet.js';

function setup(names = 'Anna, Ben, Cem') {
  const sheet = Sheet.create('s1', 'Friday');
  sheet.add(names);
  return sheet;
}

test('several names at once, tidied up and never the same twice', () => {
  const sheet = setup('  Anna ,, Ben;anna');
  assert.deepEqual(sheet.state.players.map((p) => p.name), ['Anna', 'Ben', 'anna 2']);
  assert.equal(sheet.add(' , '), 0);
  assert.equal(sheet.add(Array(MAX_PLAYERS).fill('X').join()), MAX_PLAYERS - 3);
  assert.equal(sheet.add('Late'), 0);
});

test('a character can be renamed, but not to nothing', () => {
  const sheet = setup();
  assert.equal(sheet.rename('c1', 'ANNA'), true);
  assert.equal(sheet.player('c1').name, 'ANNA');
  sheet.rename('c1', 'Ben');
  assert.equal(sheet.player('c1').name, 'Ben 2');
  assert.equal(sheet.rename('c1', '  '), false);
});

test('roles of the game, own roles and none', () => {
  const sheet = setup();
  sheet.give('c1', 'witch');
  sheet.give('c2', '  Little   girl ');
  sheet.give('c3', ' ');
  assert.deepEqual(sheet.state.players.map((p) => p.role), ['witch', 'Little girl', null]);
});

test('there is one mayor at most', () => {
  const sheet = setup();
  sheet.setMayor('c1', true);
  sheet.setMayor('c2', true);
  assert.equal(sheet.state.mayor, 'c2');
  sheet.setMayor('c1', false);
  assert.equal(sheet.state.mayor, 'c2');
  sheet.setMayor('c2', false);
  assert.equal(sheet.state.mayor, null);
});

test('nobody dies twice', () => {
  const sheet = setup();
  assert.equal(sheet.mark('c1', 'wolves'), true);
  assert.equal(sheet.isAlive('c1'), false);
  assert.equal(sheet.mark('c1', 'poison'), false);
  assert.equal(sheet.mark('c2', 'nonsense'), false);
  assert.equal(sheet.mark('c9', 'wolves'), false);
  assert.equal(sheet.state.events.length, 1);
});

test('the witch heals only victims of the werewolves from the same day', () => {
  const sheet = setup();
  assert.equal(sheet.mark('c1', 'heal'), false);
  sheet.mark('c1', 'wolves');
  assert.equal(sheet.mark('c1', 'heal'), true);
  assert.equal(sheet.isAlive('c1'), true);
  assert.equal(sheet.mark('c1', 'poison'), true, 'and may poison the same person');
  assert.equal(sheet.canHeal('c1'), false);
  sheet.mark('c2', 'wolves');
  sheet.setDay(2);
  assert.equal(sheet.canHeal('c2'), false);
});

test('entries are taken back one by one', () => {
  const sheet = setup();
  sheet.mark('c1', 'wolves');
  sheet.mark('c2', 'vote');
  sheet.mark('c1', 'heal');
  sheet.undo('c1');
  assert.equal(sheet.isAlive('c1'), false);
  sheet.undo('c1');
  assert.equal(sheet.isAlive('c1'), true);
  assert.equal(sheet.undo('c1'), false);
  assert.equal(sheet.isAlive('c2'), false);
});

test('the record is sorted by day, also after going back', () => {
  const sheet = setup();
  sheet.setDay(3);
  sheet.mark('c1', 'vote');
  sheet.setDay(1);
  sheet.mark('c2', 'wolves');
  assert.deepEqual(sheet.days.map((d) => [d.day, d.events[0].player]), [[1, 'c2'], [3, 'c1']]);
  sheet.setDay(0);
  assert.equal(sheet.state.day, 1);
});

test('removing a character removes every trace', () => {
  const sheet = setup();
  sheet.setMayor('c1', true);
  sheet.mark('c1', 'fate');
  sheet.remove('c1');
  assert.deepEqual([sheet.state.players.length, sheet.state.events, sheet.state.mayor], [2, [], null]);
  sheet.add('Dora');
  assert.equal(sheet.state.players.at(-1).id, 'c4', 'ids are not used again');
});

test('a new round keeps the characters, also after a reload', () => {
  const before = setup();
  before.give('c1', 'werewolf');
  before.setMayor('c2', true);
  before.setDay(4);
  before.mark('c1', 'vote');
  const sheet = new Sheet(JSON.parse(JSON.stringify(before.state)));
  sheet.newRound({ keepRoles: true });
  assert.deepEqual([sheet.state.day, sheet.state.mayor, sheet.state.events], [1, null, []]);
  assert.equal(sheet.player('c1').role, 'werewolf');
  sheet.newRound({ keepRoles: false });
  assert.deepEqual(sheet.state.players.map((p) => [p.name, p.role]), [['Anna', null], ['Ben', null], ['Cem', null]]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { Host, SILENCE_LIMIT } from '../../js/host.js';
import { ALPHABET, createCode, inviteLink, isCode, randomToken, readCode } from '../../js/code.js';
import { qrPath } from '../../js/qr.js';

function village() {
  const clock = { t: 5_000 };
  const seen = { view: null, saved: null };
  const make = (saved) => new Host({
    code: 'ABCDE',
    saved,
    now: () => clock.t,
    onView: (view) => { seen.view = view; },
    onSave: (snapshot) => { seen.saved = JSON.stringify(snapshot); },
  });
  const host = make();
  host.sitDown('Host');
  return { host, clock, seen, make };
}

function phone(host, name, token = randomToken()) {
  const link = { sent: [], closed: false, send(m) { this.sent.push(m); }, close() { this.closed = true; } };
  link.token = token;
  link.last = () => link.sent.at(-1);
  host.receive(link, { t: 'join', name, token });
  return link;
}

test('phones join, get their own view and see who is online', () => {
  const { host, seen } = village();
  const anna = phone(host, 'Anna');
  assert.equal(anna.last().t, 'view');
  assert.equal(anna.last().view.me.name, 'Anna');
  assert.deepEqual(seen.view.players.map((p) => [p.name, p.online]), [['Host', true], ['Anna', true]]);
  host.dropped(anna);
  assert.equal(seen.view.players[1].online, false);
});

test('the secret of a phone is never sent to anybody', () => {
  const { host } = village();
  const anna = phone(host, 'Anna');
  const ben = phone(host, 'Ben');
  assert.ok(!JSON.stringify(ben.sent).includes(anna.token));
});

test('a phone gets its seat back, also in the middle of a game', () => {
  const { host } = village();
  const links = ['Anna', 'Ben', 'Cleo'].map((n) => phone(host, n));
  assert.deepEqual(host.start(), {});
  host.dropped(links[0]);
  const back = phone(host, 'whatever', links[0].token);
  assert.equal(back.last().view.me.name, 'Anna');
  assert.equal(host.game.state.players.length, 4);
  const stranger = phone(host, 'Zoe');
  assert.deepEqual(stranger.last(), { t: 'refused', reason: 'gameRunning' });
  assert.equal(stranger.closed, true);
});

test('a second page with the same seat replaces the first', () => {
  const { host } = village();
  const first = phone(host, 'Anna');
  const second = phone(host, 'Anna', first.token);
  assert.deepEqual(first.last(), { t: 'bye', reason: 'replaced' });
  host.dropped(first);
  assert.equal(host.links.get(second.playerId), second);
});

test('the host carries on after a reload', () => {
  const { host, seen, make } = village();
  const links = ['Anna', 'Ben', 'Cleo'].map((n) => phone(host, n));
  host.start();
  const again = make(JSON.parse(seen.saved));
  const back = phone(again, '', links[1].token);
  assert.equal(back.last().view.me.name, 'Ben');
  assert.equal(back.last().view.phase, 'roles');
  assert.equal(again.hostId, host.hostId);
});

test('a phone that falls silent counts as offline', () => {
  const { host, clock, seen } = village();
  const anna = phone(host, 'Anna');
  clock.t += SILENCE_LIMIT;
  host.tick();
  assert.equal(seen.view.players[1].online, true);
  clock.t += 1;
  host.tick();
  assert.equal(seen.view.players[1].online, false);
  assert.equal(anna.closed, true);
});

test('only somebody with a seat can act, and only for themselves', () => {
  const { host } = village();
  const stranger = { sent: [], send(m) { this.sent.push(m); }, close() {} };
  ['Anna', 'Ben', 'Cleo'].forEach((n) => phone(host, n));
  host.start();
  host.receive(stranger, { t: 'act', action: { done: true } });
  for (const junk of [null, 7, 'x', [], {}, { t: 'join' }, { t: 'join', token: 5 }]) host.receive(stranger, junk);
  assert.deepEqual(host.game.state.choices, {});
  assert.equal(host.game.state.players.length, 4);
});

test('the host can remove players but not itself', () => {
  const { host } = village();
  const anna = phone(host, 'Anna');
  host.remove(anna.playerId ?? 'p2');
  assert.deepEqual(anna.last(), { t: 'bye', reason: 'removed' });
  host.remove(host.hostId);
  assert.deepEqual(host.game.state.players.map((p) => p.name), ['Host']);
});

test('invite codes', () => {
  for (let i = 0; i < 200; i += 1) assert.ok(isCode(createCode()));
  assert.doesNotMatch(ALPHABET, /[01OILUV]/);
  const link = inviteLink('ABCDE', 'https://example.org/wolf-like/?x=1#OLD');
  assert.equal(link, 'https://example.org/wolf-like/#ABCDE');
  assert.equal(readCode(link), 'ABCDE');
  assert.equal(readCode(' ab-c de '), 'ABCDE');
  assert.equal(isCode('ABCD0'), false);
});

test('the QR code has a quiet zone and grows with the text', () => {
  const small = qrPath('https://example.org/#ABCDE');
  assert.ok(small.size >= 25 + 8);
  assert.ok(small.path.startsWith('M4 4h7'));
  assert.ok(qrPath('x'.repeat(200)).size > small.size);
});

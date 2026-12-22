// The narrator's sheet: a game that is played without phones. The narrator types
// in the characters and writes down what happens to them. This file knows
// nothing about the page.
//
// A sheet is a template at the same time. Its characters stay, and every new
// round starts with a clean record. `state` is plain JSON, so it can be stored.

import { MAX_PLAYERS, NAME_LENGTH, freeName } from './engine.js';

export const DEATHS = ['wolves', 'poison', 'vote', 'hunter', 'love', 'fate'];
export const LAST_DAY = 99;

const TITLE_LENGTH = 30;
const ROLE_LENGTH = 20;

const clean = (raw, length) => [...String(raw ?? '').replace(/\s+/g, ' ').trim()].slice(0, length).join('').trim();

export class Sheet {
  constructor(state) {
    this.state = state;
  }

  static create(id, title) {
    return new Sheet({ id, title: clean(title, TITLE_LENGTH), day: 1, mayor: null, nextId: 1, players: [], events: [] });
  }

  player(id) {
    return this.state.players.find((p) => p.id === id);
  }

  // ----------------------------------------------------------- characters

  /** Takes one name or several with commas between them. Returns how many fit in. */
  add(text) {
    const s = this.state;
    let added = 0;
    for (const raw of String(text ?? '').split(/[,;\n]/)) {
      const name = freeName(raw, s.players);
      if (!name || s.players.length >= MAX_PLAYERS) continue;
      s.players.push({ id: `c${s.nextId}`, name, role: null });
      s.nextId += 1;
      added += 1;
    }
    return added;
  }

  rename(id, rawName) {
    const player = this.player(id);
    if (!player) return false;
    const name = freeName(rawName, this.state.players.filter((p) => p !== player));
    if (!name) return false;
    player.name = name;
    return true;
  }

  remove(id) {
    const s = this.state;
    s.players = s.players.filter((p) => p.id !== id);
    s.events = s.events.filter((e) => e.player !== id);
    if (s.mayor === id) s.mayor = null;
  }

  /** `role` is one of the game, any other text, or null for none. */
  give(id, role) {
    const player = this.player(id);
    if (player) player.role = clean(role, ROLE_LENGTH) || null;
  }

  /** There is one mayor. The office stays with the dead until somebody else gets it. */
  setMayor(id, on) {
    const s = this.state;
    if (on) s.mayor = id;
    else if (s.mayor === id) s.mayor = null;
  }

  // --------------------------------------------------------------- record

  lastEvent(id) {
    return this.state.events.findLast((e) => e.player === id) ?? null;
  }

  isAlive(id) {
    return !DEATHS.includes(this.lastEvent(id)?.kind);
  }

  /** The witch saves the victim of the werewolves, and only on the same day. */
  canHeal(id) {
    const last = this.lastEvent(id);
    return last?.kind === 'wolves' && last.day === this.state.day;
  }

  mark(id, kind) {
    const s = this.state;
    if (!this.player(id)) return false;
    const possible = kind === 'heal' ? this.canHeal(id) : DEATHS.includes(kind) && this.isAlive(id);
    if (!possible) return false;
    s.events.push({ day: s.day, player: id, kind });
    return true;
  }

  /** Takes back the last thing that was written down about this character. */
  undo(id) {
    const s = this.state;
    const last = this.lastEvent(id);
    s.events = s.events.filter((e) => e !== last);
    return Boolean(last);
  }

  setDay(day) {
    this.state.day = Math.min(Math.max(Math.trunc(day) || 1, 1), LAST_DAY);
  }

  /** The record by day: [{ day, events }], earliest first. */
  get days() {
    const { events } = this.state;
    return [...new Set(events.map((e) => e.day))]
      .sort((a, b) => a - b)
      .map((day) => ({ day, events: events.filter((e) => e.day === day) }));
  }

  /** Same characters, clean record. */
  newRound({ keepRoles }) {
    const s = this.state;
    s.day = 1;
    s.mayor = null;
    s.events = [];
    if (keepRoles) return;
    for (const p of s.players) p.role = null;
  }
}

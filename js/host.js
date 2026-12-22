// The phone that opened the village. It runs the rules and sends every player
// the view that belongs to them.
//
// This file only needs connections with `send`, `close` and an `open` flag, so
// the tests can use fake ones. Real connections come from link.js.

import { Game } from './engine.js';

export const SILENCE_LIMIT = 12_000;

export class Host {
  /**
   * @param {object} options
   * @param {string} options.code     invite code
   * @param {object} [options.saved]  result of an earlier `snapshot()`
   * @param {(view: object) => void} options.onView  the host plays too
   * @param {(snapshot: object) => void} [options.onSave]
   */
  constructor({ code, saved, onView, onSave = () => {}, game, now = Date.now }) {
    this.code = code;
    this.now = now;
    this.onView = onView;
    this.onSave = onSave;
    this.game = game ?? new Game({ state: saved?.state, now });
    this.hostId = saved?.hostId ?? null;
    // Secret of each phone -> player. This is how a phone gets its seat back.
    this.seats = new Map(saved?.seats ?? []);
    this.links = new Map(); // player id -> connection
  }

  snapshot() {
    return {
      code: this.code,
      state: this.game.state,
      hostId: this.hostId,
      seats: [...this.seats],
      savedAt: this.now(),
    };
  }

  /** The host's own seat. */
  sitDown(name) {
    const { player, error } = this.game.addPlayer(name);
    if (error) return { error };
    this.hostId = player.id;
    this.changed();
    return {};
  }

  // -------------------------------------------------------- other players

  receive(link, message) {
    if (!message || typeof message !== 'object') return;
    link.heardAt = this.now();
    if (message.t === 'join') {
      this.join(link, message);
      return;
    }
    if (!link.playerId) return;
    if (message.t === 'ping') {
      link.send({ t: 'pong' });
      return;
    }
    if (message.t === 'act') {
      if (this.game.act(link.playerId, message.action)) {
        this.changed();
        return;
      }
      // The phone shows something outdated, so tell it how things stand.
      this.sendView(link.playerId);
      return;
    }
    if (message.t === 'leave') this.remove(link.playerId, null);
  }

  join(link, { name, token }) {
    if (typeof token !== 'string' || token.length < 16 || token.length > 64) {
      this.refuse(link, 'badRequest');
      return;
    }
    let playerId = this.seats.get(token);
    if (!playerId) {
      const { player, error } = this.game.addPlayer(name);
      if (error) {
        this.refuse(link, error);
        return;
      }
      playerId = player.id;
      this.seats.set(token, playerId);
    }
    const old = this.links.get(playerId);
    link.playerId = playerId;
    this.links.set(playerId, link);
    if (old && old !== link) {
      old.playerId = null;
      old.send({ t: 'bye', reason: 'replaced' });
      old.close();
    }
    this.changed();
  }

  refuse(link, reason) {
    link.send({ t: 'refused', reason });
    link.close();
  }

  dropped(link) {
    if (!link.playerId || this.links.get(link.playerId) !== link) return;
    this.links.delete(link.playerId);
    this.changed();
  }

  // -------------------------------------------------------- host controls

  act(action) {
    if (this.game.act(this.hostId, action)) this.changed();
  }

  settings(patch) {
    if (this.game.updateSettings(patch)) this.changed();
  }

  start() {
    const result = this.game.start();
    if (!result.error) this.changed();
    return result;
  }

  skip() {
    if (this.game.advance()) this.changed();
  }

  again() {
    if (!this.game.again()) return;
    const here = new Set(this.game.state.players.map((p) => p.id));
    this.seats = new Map([...this.seats].filter(([, id]) => here.has(id)));
    this.changed();
  }

  remove(playerId, reason = 'removed') {
    if (playerId === this.hostId) return;
    if (!this.game.removePlayer(playerId)) return;
    for (const [token, id] of this.seats) if (id === playerId) this.seats.delete(token);
    const link = this.links.get(playerId);
    this.links.delete(playerId);
    if (link) {
      link.playerId = null;
      if (reason) link.send({ t: 'bye', reason });
      link.close();
    }
    this.changed();
  }

  /** Ends the village for everybody. */
  close() {
    for (const link of this.links.values()) {
      link.playerId = null;
      link.send({ t: 'bye', reason: 'closed' });
      link.close();
    }
    this.links.clear();
  }

  // -------------------------------------------------------------- upkeep

  /** Call this about twice a second. */
  tick() {
    for (const link of [...this.links.values()]) {
      if (this.now() - link.heardAt <= SILENCE_LIMIT) continue;
      this.dropped(link);
      link.close();
    }
    if (this.game.tick()) this.changed();
  }

  viewFor(playerId) {
    const view = this.game.viewFor(playerId);
    if (!view) return null;
    view.code = this.code;
    view.hostId = this.hostId;
    for (const p of view.players) p.online = p.id === this.hostId || this.links.has(p.id);
    return view;
  }

  sendView(playerId) {
    this.links.get(playerId)?.send({ t: 'view', view: this.viewFor(playerId) });
  }

  changed() {
    this.onSave(this.snapshot());
    for (const playerId of this.links.keys()) this.sendView(playerId);
    this.onView(this.viewFor(this.hostId));
  }
}

// Real connections between the phones, made with PeerJS (WebRTC).
// `window.Peer` comes from vendor/peerjs, loaded in index.html.

import { BROKER, ROOM_PREFIX } from './config.js';
import { randomToken } from './code.js';

const PING_EVERY = 4_000;
const LOST_AFTER = 11_000;
const CONNECT_LIMIT = 15_000;
const RETRY_DELAYS = [500, 1_000, 2_000, 4_000, 5_000];
// After a reload the broker needs a moment to notice that the old page is gone.
const RECLAIM_LIMIT = 90_000;

const peerId = (code) => ROOM_PREFIX + code.toLowerCase();

/** Wraps a PeerJS connection so that sending on a dead one does no harm. */
function wrap(connection) {
  return {
    heardAt: Date.now(),
    playerId: null,
    send(message) {
      if (connection.open) connection.send(message);
    },
    // Closing right away would swallow the message that was sent just before.
    close() {
      setTimeout(() => connection.close(), 300);
    },
  };
}

/** Keeps the village reachable under its code. */
export class Doorway {
  /**
   * @param {string} code
   * @param {object} on
   * @param {() => void} on.open
   * @param {(reason: 'codeTaken' | 'noBroker') => void} on.fail  only before the first `open`
   * @param {(link, message) => void} on.message
   * @param {(link) => void} on.lost
   */
  constructor(code, on, { reclaim = false } = {}) {
    this.code = code;
    this.on = on;
    this.opened = false;
    this.stopped = false;
    this.reclaim = reclaim;
    this.startedAt = Date.now();
    this.wake = () => {
      if (document.visibilityState === 'visible' && this.opened && this.peer?.disconnected) this.reopen(0);
    };
    document.addEventListener('visibilitychange', this.wake);
    this.openUp();
  }

  openUp() {
    if (this.stopped) return;
    const peer = new window.Peer(peerId(this.code), { ...BROKER, debug: 0 });
    this.peer = peer;
    peer.on('open', () => {
      this.opened = true;
      this.attempt = 0;
      this.on.open();
    });
    peer.on('connection', (connection) => this.accept(connection));
    peer.on('disconnected', () => {
      if (this.peer === peer && this.opened) this.reopen();
    });
    peer.on('error', (error) => {
      if (this.peer === peer) this.failed(error.type);
    });
  }

  accept(connection) {
    const link = wrap(connection);
    connection.on('data', (message) => {
      if (!this.stopped) this.on.message(link, message);
    });
    connection.on('close', () => this.on.lost(link));
    connection.on('error', () => this.on.lost(link));
  }

  failed(type) {
    if (this.stopped) return;
    // Trouble with a single player's connection does not concern the doorway.
    if (type === 'peer-unavailable' || type === 'webrtc') return;
    if (this.opened) {
      this.reopen();
      return;
    }
    const patient = this.reclaim && Date.now() - this.startedAt < RECLAIM_LIMIT;
    if (patient) {
      this.reopen();
      return;
    }
    this.close();
    this.on.fail(type === 'unavailable-id' ? 'codeTaken' : 'noBroker');
  }

  /** Players who are already connected stay connected while this happens. */
  reopen(delay) {
    clearTimeout(this.timer);
    this.attempt = (this.attempt ?? 0) + 1;
    const wait = delay ?? RETRY_DELAYS[Math.min(this.attempt, RETRY_DELAYS.length) - 1];
    this.timer = setTimeout(() => {
      if (this.stopped) return;
      if (this.peer.destroyed) {
        this.openUp();
        return;
      }
      if (this.peer.disconnected) this.peer.reconnect();
    }, wait);
  }

  close() {
    this.stopped = true;
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.wake);
    const { peer } = this;
    setTimeout(() => peer.destroy(), 600);
  }
}

/** A player's way to the host. Reconnects until told to stop. */
export class Guest {
  /**
   * @param {object} options  { code, name, token }
   * @param {object} on
   * @param {(view) => void} on.view
   * @param {(state: 'connecting' | 'online') => void} on.state
   * @param {(reason: string) => void} on.end  the guest has given up or was sent away
   */
  constructor({ code, name, token }, on) {
    this.code = code;
    this.name = name;
    this.token = token;
    this.on = on;
    this.attempt = 0;
    this.welcomed = false;
    this.stopped = false;
    this.wake = () => {
      if (document.visibilityState === 'visible') this.check(true);
    };
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
    this.pinger = setInterval(() => this.check(false), PING_EVERY);
    this.connect();
  }

  connect() {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.dropPeer();
    this.on.state('connecting');
    // A fresh peer for every attempt. Reviving a half-dead one is less reliable.
    const peer = new window.Peer(`${ROOM_PREFIX}guest-${randomToken()}`, { ...BROKER, debug: 0 });
    this.peer = peer;
    this.online = false;
    const current = (handler) => (...args) => {
      if (this.peer === peer && !this.stopped) handler(...args);
    };
    this.timer = setTimeout(current(() => this.retry('timeout')), CONNECT_LIMIT);
    peer.on('error', current((error) => this.retry(error.type)));
    peer.on('open', current(() => {
      const connection = peer.connect(peerId(this.code), { reliable: true, serialization: 'json' });
      this.connection = connection;
      connection.on('open', current(() => {
        this.heardAt = Date.now();
        connection.send({ t: 'join', name: this.name, token: this.token });
      }));
      connection.on('data', current((message) => this.receive(message)));
      connection.on('close', current(() => this.retry('closed')));
      connection.on('error', current(() => this.retry('closed')));
    }));
  }

  receive(message) {
    this.heardAt = Date.now();
    if (message.t === 'view') {
      clearTimeout(this.timer);
      this.attempt = 0;
      this.welcomed = true;
      if (!this.online) {
        this.online = true;
        this.on.state('online');
      }
      this.on.view(message.view);
      return;
    }
    if (message.t === 'refused' || message.t === 'bye') this.finish(message.reason);
  }

  /** Before the first welcome a failure is final, afterwards it is just a gap. */
  retry(reason) {
    if (this.stopped) return;
    if (!this.welcomed) {
      this.attempt += 1;
      if (reason === 'peer-unavailable') {
        this.finish('noVillage');
        return;
      }
      if (this.attempt >= 3) {
        this.finish(reason === 'timeout' || reason === 'closed' ? 'noConnection' : 'noBroker');
        return;
      }
    }
    clearTimeout(this.timer);
    this.dropPeer();
    this.online = false;
    this.on.state('connecting');
    const wait = RETRY_DELAYS[Math.min(this.attempt, RETRY_DELAYS.length - 1)];
    if (this.welcomed) this.attempt += 1;
    this.timer = setTimeout(() => this.connect(), wait);
  }

  check(now) {
    if (this.stopped || !this.online) {
      // Back from the lock screen: do not sit out the waiting time.
      if (now && !this.stopped && !this.peer) this.connect();
      return;
    }
    if (Date.now() - this.heardAt > LOST_AFTER) {
      this.retry('closed');
      return;
    }
    this.send({ t: 'ping' });
  }

  send(message) {
    if (this.connection?.open) this.connection.send(message);
  }

  act(action) {
    this.send({ t: 'act', action });
  }

  leave() {
    this.send({ t: 'leave' });
    this.stop();
  }

  finish(reason) {
    this.stop();
    this.on.end(reason);
  }

  dropPeer() {
    const { peer } = this;
    this.peer = null;
    this.connection = null;
    peer?.destroy();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearInterval(this.pinger);
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.wake);
    const { peer } = this;
    this.peer = null;
    // Gives a last message time to leave.
    setTimeout(() => peer?.destroy(), 400);
  }
}

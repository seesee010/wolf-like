// Ties everything together: which screen is shown, what a tap does, and how
// a phone finds its way back into a village.

import { createCode, inviteLink, isCode, randomToken, readCode } from './code.js';
import { h } from './dom.js';
import { Host } from './host.js';
import { TEXTS, pickLanguage } from './i18n.js';
import { Doorway, Guest } from './link.js';
import { Scene } from './scene.js';
import { personDialog } from './narrator.js';
import { Sheet } from './sheet.js';
import { characterDialog, sheet, sheetMenu, sheets } from './sheet-ui.js';
import * as ui from './ui.js';

const KEEP_FOR = 6 * 60 * 60 * 1000;

// Storage can be switched off in the browser. The game works without it, only
// coming back after a reload does not.
const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(`wolf-like:${key}`));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`wolf-like:${key}`, JSON.stringify(value));
    } catch { /* see above */ }
  },
  drop(key) {
    try {
      localStorage.removeItem(`wolf-like:${key}`);
    } catch { /* see above */ }
  },
};

const $ = (id) => document.getElementById(id);

class App {
  constructor() {
    this.scene = new Scene($('scene'));
    this.language = pickLanguage(store.get('language'), navigator.languages);
    this.draft = { name: store.get('name') ?? '', code: '', invited: false };
    this.place = 'home';
    this.view = null;
    this.room = null;
    this.picked = [];
    this.heal = false;
    this.dying = new Set(); // what the narrator is about to announce
    this.seen = false;
    this.holding = null;
    this.sheets = (store.get('sheets') ?? []).map((state) => new Sheet(state));
    this.sheet = null; // the one that is open
    this.newNames = '';
    $('menu-button').addEventListener('click', () => this.openMenu());
    $('dialog').addEventListener('click', (e) => {
      if (e.target === $('dialog')) this.closeDialog();
    });
    this.makeHoldable($('peek'), $('peek-panel'));
    document.addEventListener('visibilitychange', () => this.stayAwake());
    window.addEventListener('hashchange', () => this.readLink());
    setInterval(() => this.updateClock(), 250);
    this.applyLanguage();
    this.resume();
  }

  get t() {
    return TEXTS[this.language];
  }

  get isHost() {
    return this.room instanceof Host;
  }

  // ------------------------------------------------- in and out of a village

  resume() {
    const invited = this.codeInLink();
    const hosted = store.get('host');
    const fresh = hosted && Date.now() - hosted.savedAt < KEEP_FOR;
    if (fresh && (!invited || invited === hosted.code)) {
      this.host(hosted.code, hosted);
      return;
    }
    const seat = store.get('seat');
    const mine = seat && Date.now() - seat.savedAt < KEEP_FOR;
    if (mine && (!invited || invited === seat.code)) {
      this.visit(seat);
      return;
    }
    const open = !invited && this.sheets.find((s) => s.state.id === store.get('sheet'));
    if (open) {
      this.openSheet(open);
      return;
    }
    this.readLink();
  }

  codeInLink() {
    const code = readCode(location.hash);
    return isCode(code) ? code : null;
  }

  readLink() {
    if (this.room) return;
    const code = this.codeInLink();
    if (code) this.draft = { ...this.draft, code, invited: true };
    this.go('home');
  }

  forgetInvite() {
    this.draft.invited = false;
    this.draft.code = '';
    this.setLink('');
    this.go('home');
  }

  setLink(code) {
    history.replaceState(null, '', code ? `#${code}` : location.pathname);
  }

  checkName() {
    const name = this.draft.name.trim();
    if (!name) {
      this.go('home', this.t.nameMissing);
      document.querySelector('[data-key="name"]').focus();
      return null;
    }
    store.set('name', name);
    return name;
  }

  open() {
    const name = this.checkName();
    if (name) this.host(createCode(), null, name);
  }

  host(code, saved, name) {
    this.busyText = saved ? this.t.resuming : this.t.opening;
    this.go('busy');
    const room = new Host({
      code,
      saved,
      onView: (view) => this.show(view),
      onSave: (snapshot) => store.set('host', snapshot),
    });
    this.room = room;
    this.doorway = new Doorway(code, {
      open: () => {
        if (this.ticker) return; // only the way to the broker was lost
        this.ticker = setInterval(() => room.tick(), 500);
        this.setLink(code);
        store.drop('seat');
        if (saved) room.changed();
        else room.sitDown(name);
      },
      fail: (reason) => {
        // Somebody else has this code. With a new one it will work.
        if (reason === 'codeTaken' && !saved) {
          this.room = null;
          this.host(createCode(), null, name);
          return;
        }
        this.leaveRoom();
        this.go('home', this.t.errors[reason]);
      },
      message: (link, message) => room.receive(link, message),
      lost: (link) => room.dropped(link),
    }, { reclaim: Boolean(saved) });
  }

  join() {
    const code = readCode(this.draft.code);
    const name = this.checkName();
    if (!name) return;
    if (!isCode(code)) {
      this.go('home', this.t.codeWrong);
      document.querySelector('[data-key="code"]')?.focus();
      return;
    }
    const seat = store.get('seat');
    const token = seat?.code === code ? seat.token : randomToken();
    this.visit({ code, name, token });
  }

  visit({ code, name, token }) {
    this.busyText = this.t.joining(code);
    this.go('busy');
    this.setLink(code);
    this.room = new Guest({ code, name, token }, {
      state: (state) => { $('banner').hidden = !this.view || state === 'online'; },
      view: (view) => {
        store.set('seat', { code, name, token, savedAt: Date.now() });
        this.show(view);
      },
      end: (reason) => {
        // The seat is still ours if only the connection failed.
        const keepSeat = ['noConnection', 'noBroker', 'replaced'].includes(reason);
        this.leaveRoom();
        if (!keepSeat) store.drop('seat');
        this.draft = { ...this.draft, name, code, invited: true };
        this.go('home', this.t.errors[reason] ?? this.t.errors.noConnection);
      },
    });
  }

  leaveRoom() {
    clearInterval(this.ticker);
    this.ticker = null;
    this.doorway?.close();
    this.doorway = null;
    this.room = null;
    this.view = null;
    this.letGo();
    this.closeDialog();
    $('banner').hidden = true;
    this.stayAwake();
  }

  quit() {
    if (this.isHost) {
      this.room.close();
      store.drop('host');
    } else {
      this.room?.leave();
      store.drop('seat');
    }
    this.leaveRoom();
    this.draft.invited = false;
    this.draft.code = '';
    this.setLink('');
    this.go('home');
  }

  // -------------------------------------------- the narrator without phones

  createSheet(title) {
    const created = Sheet.create(randomToken(), title.trim() || this.t.sheet.untitled);
    this.sheets.push(created);
    this.openSheet(created);
    document.querySelector('[data-key="new-names"]').focus();
  }

  openSheet(opened) {
    this.sheet = opened;
    this.newNames = '';
    this.saveSheets();
    this.go('sheet');
    $('content').scrollTo(0, 0);
    this.stayAwake();
  }

  closeSheet() {
    this.sheet = null;
    this.saveSheets();
    this.go('sheets');
    this.stayAwake();
  }

  deleteSheet() {
    this.sheets = this.sheets.filter((s) => s !== this.sheet);
    this.closeDialog();
    this.closeSheet();
  }

  /** Changes the open sheet, stores it and draws it again. */
  edit(change) {
    change(this.sheet);
    this.saveSheets();
    this.render();
  }

  saveSheets() {
    store.set('sheets', this.sheets.map((s) => s.state));
    store.set('sheet', this.sheet?.state.id ?? null);
  }

  // ---------------------------------------------------------------- playing

  show(view) {
    const moment = `${view.phase}/${view.round}`;
    const isNew = moment !== this.moment;
    this.view = view;
    this.endsAt = view.remaining === null || view.remaining === undefined ? null : performance.now() + view.remaining;
    if (isNew) {
      this.moment = moment;
      this.picked = view.choice?.targets ?? [];
      this.heal = false;
      this.dying = new Set(view.review?.deaths.map((d) => d.id));
      if (view.phase === 'lobby') this.seen = false;
      if (view.phase !== 'roles' && view.phase !== 'lobby') this.seen = true;
      this.letGo();
      if (view.phase !== 'lobby') navigator.vibrate?.(60);
    }
    this.go(view.phase);
    if (isNew) $('content').scrollTo(0, 0);
    this.stayAwake();
  }

  act(action) {
    const { phase, round } = this.view;
    const full = { ...action, phase, round };
    this.room.act(full);
  }

  pick(id) {
    const { prompt, choice } = this.view;
    const chosen = this.picked.includes(id);
    if (chosen) this.picked = this.picked.filter((p) => p !== id);
    else this.picked = [...this.picked, id].slice(-prompt.count);
    if (prompt.kind === 'hunt') {
      this.picked = [id];
      if (!chosen || !choice) this.act({ targets: [id], done: false });
    }
    this.render();
  }

  narrate(on) {
    const { error } = this.room.narrate(on);
    if (error) this.toast(this.t.errors[error]);
  }

  confirm() {
    this.act({ targets: this.picked, heal: this.heal, done: true });
  }

  async share() {
    const { code } = this.view;
    const url = inviteLink(code);
    const text = this.t.shareText(code);
    if (navigator.share) {
      // Rejects if the person closes the share sheet, which is fine.
      await navigator.share({ title: 'wolf-like', text, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      this.toast(this.t.copied);
    } catch {
      this.toast(url);
    }
  }

  // ---------------------------------------------------------------- drawing

  go(place, message = null) {
    this.place = place;
    this.message = message;
    this.render();
  }

  render() {
    // Drawing now would tear the window out of the finger that holds it open.
    if (this.holding) {
      this.renderLater = true;
      return;
    }
    const { place, view } = this;
    const draw = { home: ui.home, busy: ui.busy, lobby: ui.lobby, sheets, sheet }[place] ?? ui.game;
    const { title, body, bar, village } = draw(this);
    const focused = document.activeElement?.dataset?.key;
    this.scene.show(place, title, village ?? view);
    $('content').replaceChildren(h('div', { class: 'screen' }, body));
    $('actions').replaceChildren(...(bar ?? []).filter(Boolean));
    const canPeek = Boolean(view?.me.role) && view.phase !== 'roles' && view.phase !== 'end';
    $('peek').hidden = !canPeek;
    $('peek').textContent = this.t.myRole;
    $('peek').setAttribute('aria-label', this.t.holdMyRole);
    $('bar').hidden = !canPeek && $('actions').childElementCount === 0;
    $('menu-button').hidden = !view && place !== 'sheet';
    if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
    this.updateClock();
  }

  updateClock() {
    if (!this.view?.total || !this.endsAt) {
      this.scene.setTime(1);
      return;
    }
    const left = Math.max(0, this.endsAt - performance.now());
    const seconds = Math.ceil(left / 1000);
    this.scene.setTime(left / this.view.total, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
  }

  toast(text) {
    const toast = $('toast');
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { toast.hidden = true; }, 2500);
  }

  // ---------------------------------------------------------- hidden things

  /** The window with closed shutters on the first screen of a game. */
  window() {
    const inside = h('div', { class: 'inside' });
    const element = h(
      'button',
      { type: 'button', class: 'window-button', 'aria-label': this.t.holdToOpen },
      inside,
      h('span', { class: 'shutter left' }),
      h('span', { class: 'shutter right' }),
      h('span', { class: 'knob' }, this.t.holdToOpen),
    );
    this.makeHoldable(element, inside, () => { this.seen = true; });
    return element;
  }

  /** Shows the player's secrets in `panel` for as long as `element` is held. */
  makeHoldable(element, panel, onSeen = () => {}) {
    const open = () => {
      if (this.holding || !this.view?.me.role) return;
      this.holding = { element, panel };
      panel.replaceChildren(...ui.secret(this).filter(Boolean));
      panel.hidden = false;
      element.classList.add('held');
      onSeen();
      this.renderLater = true;
    };
    const release = () => {
      if (this.holding?.element === element) this.letGo(true);
    };
    element.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      element.setPointerCapture(e.pointerId);
      open();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) element.addEventListener(type, release);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    element.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) open();
    });
    element.addEventListener('keyup', release);
    // Screen readers cannot hold, they only click.
    element.addEventListener('click', (e) => {
      if (e.detail !== 0 || this.holding) return;
      open();
      setTimeout(release, 6000);
    });
  }

  letGo(redraw = false) {
    if (!this.holding) return;
    const { element, panel } = this.holding;
    this.holding = null;
    element.classList.remove('held');
    if (panel === $('peek-panel')) panel.hidden = true;
    panel.replaceChildren();
    const due = this.renderLater;
    this.renderLater = false;
    if (redraw && due) this.render();
  }

  // --------------------------------------------------------------- dialogs

  openDialog(content) {
    this.asked = null;
    $('dialog-body').replaceChildren(...content.flat().filter(Boolean));
    $('dialog-close').textContent = this.t.close;
    if (!$('dialog').open) $('dialog').showModal();
    $('dialog').scrollTo(0, 0);
  }

  openRules() {
    this.openDialog(ui.rules(this));
  }

  openMenu() {
    if (this.view) this.openDialog(ui.menu(this));
    else if (this.place === 'sheet') this.openDialog(sheetMenu(this));
  }

  openCharacter(id) {
    this.openDialog(characterDialog(this, id));
  }

  openPerson(id) {
    this.openDialog(personDialog(this, id));
  }

  closeDialog() {
    if ($('dialog').open) $('dialog').close();
  }

  /** A button for things that cannot be undone: it wants a second tap. */
  sure(key, label, action) {
    const element = h('button', { type: 'button', class: 'danger' }, label);
    element.addEventListener('click', () => {
      if (this.asked === key) {
        action();
        return;
      }
      this.asked = key;
      element.textContent = this.t.sure;
    });
    return element;
  }

  // ------------------------------------------------------------------ rest

  switchLanguage() {
    this.language = this.language === 'de' ? 'en' : 'de';
    store.set('language', this.language);
    this.applyLanguage();
    this.closeDialog();
    this.message = null;
    this.render();
  }

  applyLanguage() {
    document.documentElement.lang = this.language;
    document.title = this.t.htmlTitle;
    $('menu-button').setAttribute('aria-label', this.t.menu);
    $('banner').textContent = this.t.reconnecting;
  }

  /** Keeps the screen on, because a locked phone drops out of the game. */
  async stayAwake() {
    if (!this.view && this.place !== 'sheet') {
      this.wakeLock?.release().catch(() => {});
      this.wakeLock = null;
      return;
    }
    if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    if ((this.wakeLock && !this.wakeLock.released) || this.askingToStayAwake) return;
    this.askingToStayAwake = true;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      this.wakeLock = null; // for example in power saving mode
    }
    this.askingToStayAwake = false;
  }
}

new App();

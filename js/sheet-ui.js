// The screens of the narrator's sheet, for a game without phones.
// Like the narrator's screens they show every role.

import { MAX_PLAYERS, NAME_LENGTH, ROLES } from './engine.js';
import { h } from './dom.js';
import { roleIcon } from './icons.js';
import { DEATHS, LAST_DAY } from './sheet.js';

// These happen all the time, so they get a button next to every name.
const QUICK = ['wolves', 'poison', 'vote'];

const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
const roleName = (t, role) => (ROLES.includes(role) ? t.role[role] : role);
const icon = (role) => (role ? roleIcon(ROLES.includes(role) ? role : 'villager') : h('span', { class: 'icon' }));

/** One line of text with a button. */
function line(key, label, action, onsubmit, props = {}) {
  const input = h('input', { 'data-key': key, autocomplete: 'off', enterkeyhint: 'done', ...props });
  return h(
    'form',
    {
      class: 'code-row',
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        onsubmit(input.value);
      },
    },
    h('label', { class: 'field' }, label, input),
    h('button', { 'data-key': `${key}-ok` }, action),
  );
}

// -------------------------------------------------------------- templates

export function sheets(app) {
  const { t } = app;
  const s = t.sheet;
  return {
    title: s.title,
    body: [
      h('p', { class: 'lead' }, s.lead),
      app.sheets.length > 0 && h('section', null, h('h2', null, s.templates), h('ul', { class: 'people' }, app.sheets.map((sheet) => h(
        'li',
        null,
        button(
          h(
            'span',
            null,
            h('span', { class: 'name' }, sheet.state.title),
            h('small', null, `${s.characters(sheet.state.players.length)}, ${t.phase.day(sheet.state.day)}`),
          ),
          () => app.openSheet(sheet),
          { class: 'person', 'data-key': `sheet-${sheet.state.id}` },
        ),
      )))),
      line('new-sheet', s.newTemplate, s.create, (title) => app.createSheet(title), { maxlength: 30, placeholder: s.example }),
    ],
    bar: [button(s.back, () => app.go('home'), { 'data-key': 'back' })],
  };
}

// ------------------------------------------------------------------ sheet

export function sheet(app) {
  const { t, sheet: { state } } = app;
  const s = t.sheet;
  const players = state.players.map((p) => ({ ...p, alive: app.sheet.isAlive(p.id) }));
  const full = players.length >= MAX_PLAYERS;
  return {
    title: t.phase.day(state.day),
    village: { players },
    body: [
      h('h2', null, state.title),
      h('div', { class: 'option' }, h('b', null, s.day), dayStepper(app)),
      players.length > 0 && h(
        'section',
        null,
        h('p', { class: 'progress', role: 'status' }, s.living(players.filter((p) => p.alive).length, players.length)),
        h('ul', { class: 'people sheet' }, players.map((p) => character(app, p))),
        h('p', { class: 'hint' }, s.tapHint),
      ),
      full
        ? h('p', { class: 'hint' }, s.full(MAX_PLAYERS))
        : line('new-names', s.addNames, s.add, (names) => app.edit((x) => {
          if (x.add(names) > 0) app.newNames = '';
        }), {
          value: app.newNames,
          placeholder: s.namesExample,
          oninput: (e) => { app.newNames = e.target.value; },
        }),
      record(app),
    ],
    bar: [
      button(s.templates, () => app.closeSheet(), { 'data-key': 'back' }),
      button(s.beginDay(state.day + 1), () => app.edit((x) => x.setDay(state.day + 1)), {
        class: 'primary', 'data-key': 'next-day', disabled: players.length === 0 || state.day >= LAST_DAY,
      }),
    ],
  };
}

function dayStepper(app) {
  const { t, sheet: { state: { day } } } = app;
  const step = (sign, label, key, to, disabled) => button(sign, () => app.edit((x) => x.setDay(to)), {
    'aria-label': label, 'data-key': key, disabled,
  });
  return h(
    'span',
    { class: 'stepper' },
    step('−', t.sheet.dayBack, 'day-back', day - 1, day <= 1),
    h('output', null, String(day)),
    step('+', t.sheet.dayOn, 'day-on', day + 1, day >= LAST_DAY),
  );
}

/** The name on the left, what can happen to the character on the right. */
function character(app, p) {
  const { t, sheet: current } = app;
  const s = t.sheet;
  const last = current.lastEvent(p.id);
  const mark = (kind, disabled = false) => button(s.mark[kind], () => app.edit((x) => x.mark(p.id, kind)), {
    'aria-label': `${p.name}: ${s.happened[kind]}`, 'data-key': `${kind}-${p.id}`, disabled,
  });
  return h(
    'li',
    { class: p.alive ? null : 'offline' },
    h(
      'button',
      { type: 'button', class: 'person', 'data-key': `person-${p.id}`, onclick: () => app.openCharacter(p.id) },
      icon(p.role),
      h(
        'span',
        null,
        h('span', { class: 'name' }, p.name),
        h('small', null, p.role ? roleName(t, p.role) : s.noRole),
        current.state.mayor === p.id && h('small', { class: 'mayor' }, s.mayor),
        last && h('small', { class: 'doing' }, `${s.happened[last.kind]} (${t.phase.day(last.day)})`),
      ),
    ),
    h(
      'div',
      { class: 'marks', role: 'group', 'aria-label': p.name },
      p.alive && QUICK.map((kind) => mark(kind)),
      mark('heal', !current.canHeal(p.id)),
      !p.alive && button(s.undo, () => app.edit((x) => x.undo(p.id)), {
        'aria-label': `${p.name}: ${s.undo}`, 'data-key': `undo-${p.id}`,
      }),
    ),
  );
}

function record({ t, sheet: current }) {
  const { days } = current;
  if (days.length === 0) return null;
  return h(
    'section',
    null,
    h('h2', null, t.sheet.record),
    h('dl', { class: 'record' }, days.map(({ day, events }) => [
      h('dt', null, t.phase.day(day)),
      events.map((e) => h('dd', null, `${current.player(e.player).name}: ${t.sheet.happened[e.kind]}`)),
    ])),
  );
}

// ---------------------------------------------------------------- dialogs

/** The dialog behind a name: role, mayor, rarer deaths, name, remove. */
export function characterDialog(app, id) {
  const { t, sheet: current } = app;
  const s = t.sheet;
  const p = current.player(id);
  const act = (change) => () => {
    app.closeDialog();
    app.edit(change);
  };
  const roleButton = (role) => h(
    'button',
    { type: 'button', 'aria-pressed': String(p.role === role), onclick: act((x) => x.give(id, role)) },
    role && roleIcon(role),
    role ? t.role[role] : s.noRole,
  );
  const isMayor = current.state.mayor === id;
  return [
    h('h2', null, p.name),
    button(isMayor ? s.dismissMayor : s.makeMayor, act((x) => x.setMayor(id, !isMayor)), { 'data-key': 'mayor' }),
    h('p', null, h('b', null, s.role)),
    h('div', { class: 'role-choice' }, roleButton(null), ROLES.map(roleButton)),
    line('own-role', s.ownRole, s.save, (role) => act((x) => x.give(id, role))(), {
      maxlength: 20, value: ROLES.includes(p.role) ? '' : p.role,
    }),
    current.isAlive(id) && [
      h('p', null, h('b', null, s.otherDeaths)),
      h('div', { class: 'role-choice' }, DEATHS.filter((kind) => !QUICK.includes(kind)).map((kind) => (
        button(s.mark[kind], act((x) => x.mark(id, kind)), { 'data-key': kind })
      ))),
    ],
    current.lastEvent(id) && button(s.undoLast, act((x) => x.undo(id)), { 'data-key': 'undo' }),
    line('rename', s.name, s.save, (name) => act((x) => x.rename(id, name))(), { maxlength: NAME_LENGTH, value: p.name }),
    app.sure(`remove-${id}`, t.removePlayer(p.name), act((x) => x.remove(id))),
  ].flat();
}

export function sheetMenu(app) {
  const { t } = app;
  const s = t.sheet;
  const again = (keepRoles) => () => {
    app.closeDialog();
    app.edit((x) => x.newRound({ keepRoles }));
  };
  return [
    h('h2', null, t.menu),
    h(
      'div',
      { class: 'stack' },
      app.sure('again-same', s.againSameRoles, again(true)),
      app.sure('again-new', s.againNoRoles, again(false)),
      button(t.howToPlay, () => app.openRules()),
      button(t.switchLanguage, () => app.switchLanguage()),
      app.sure('delete-sheet', s.deleteTemplate, () => app.deleteSheet()),
    ),
  ];
}

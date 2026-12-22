// The screens of a host who runs the game instead of playing along.
// They show every role, so this phone must not lie around openly.

import { ROLES, WINNERS } from './engine.js';
import { h } from './dom.js';
import { roleIcon } from './icons.js';

const nameOf = (view, id) => view.players.find((p) => p.id === id)?.name ?? '?';

export function narrator(app, { nightReport, voteReport, voteList }) {
  const { t, view } = app;
  const { review } = view;
  const n = t.narrator;
  const lead = review ? n.review[review.kind] : n.lead[view.phase](view.hunter && nameOf(view, view.hunter));
  return {
    title: phaseTitle(app),
    body: [
      suggestion(app),
      h('p', { class: 'lead' }, lead),
      review && reviewNotes(app),
      ['day', 'verdict', 'hunter'].includes(view.phase) && [nightReport(app), voteReport(app)],
      view.waiting.of > 0 && h('p', { class: 'progress', role: 'status' }, t.waitingFor(view.waiting.done, view.waiting.of)),
      h('ul', { class: 'people cast' }, view.players.map((p) => person(app, p))),
      review?.votes && voteList(app, review.votes),
      h('p', { class: 'hint' }, n.tapHint),
    ],
    bar: review
      ? [
        review.tied && h('button', { type: 'button', 'data-key': 'runoff', onclick: () => app.room.direct('callRunoff') }, n.runoff),
        h('button', {
          type: 'button',
          class: 'primary',
          'data-key': 'decide',
          onclick: () => app.room.direct('decide', [...app.dying]),
        }, n.announce),
      ]
      : [h('button', { type: 'button', class: 'primary', 'data-key': 'next', onclick: () => app.room.skip() }, n.next[view.phase])],
  };
}

function phaseTitle({ t, view }) {
  const name = t.phase[view.phase];
  return typeof name === 'function' ? name(view.round) : name;
}

function suggestion(app) {
  const { t, view } = app;
  if (!view.suggestion || view.phase === 'review' || view.phase === 'roles') return null;
  return h(
    'section',
    { class: 'notice' },
    h('p', null, t.narrator.byTheRules(t.wins[view.suggestion])),
    h('button', {
      type: 'button',
      'data-key': 'finish',
      onclick: () => app.room.direct('declareWinner', view.suggestion),
    }, t.narrator.finish),
  );
}

/** What the narrator should know before deciding. */
function reviewNotes({ t, view }) {
  const { review } = view;
  if (review.kind === 'vote') {
    const [first] = review.deaths;
    return h('p', null, h('b', null, t.narrator.voteResult(review.tie, first && nameOf(view, first.id))));
  }
  return [
    review.suspect && h('p', null, t.dreamSuspect(nameOf(view, review.suspect))),
    review.trust && h('p', null, t.dreamTrust(nameOf(view, review.trust))),
  ];
}

/** One player: role, what they are doing, and in a review whether they die. */
function person(app, p) {
  const { t, view } = app;
  const notes = [t.role[p.role]];
  if (view.lovers?.includes(p.id)) notes.push(t.inLove);
  if (p.left) notes.push(t.gone);
  else if (!p.alive) notes.push(t.dead);
  else if (!p.online) notes.push(t.offline);
  const dies = view.review && p.alive && h(
    'label',
    { class: 'dies' },
    t.narrator.dies,
    h('input', {
      type: 'checkbox',
      class: 'switch',
      'data-key': `dies-${p.id}`,
      'aria-label': `${p.name}: ${t.narrator.dies}`,
      checked: app.dying.has(p.id),
      onchange: (e) => {
        if (e.target.checked) app.dying.add(p.id);
        else app.dying.delete(p.id);
      },
    }),
  );
  return h(
    'li',
    { class: p.alive ? null : 'offline' },
    h(
      'button',
      { type: 'button', class: 'person', 'data-key': `person-${p.id}`, disabled: Boolean(p.left), onclick: () => app.openPerson(p.id) },
      roleIcon(p.role),
      h(
        'span',
        null,
        h('span', { class: 'name' }, p.name),
        h('small', null, notes.join(', ')),
        p.task && h('small', { class: 'doing' }, doing(app, p)),
      ),
    ),
    dies,
  );
}

function doing({ t, view }, p) {
  const { choice, task } = p;
  const n = t.narrator;
  if (!choice) return n.thinking;
  if (task === 'ready') return n.isReady;
  if (task === 'brew') {
    const { heal, poison } = choice.brew;
    const parts = [heal && n.heals, poison && n.poisons(nameOf(view, poison))].filter(Boolean);
    return parts.join(', ') || n.nothing;
  }
  if (choice.targets.length === 0) return n.abstains;
  const text = n.does[task](choice.targets.map((id) => nameOf(view, id)).join(' & '));
  return choice.done ? text : `${text} …`;
}

/** The dialog behind a name: role, dead or alive, remove. */
export function personDialog(app, id) {
  const { t, view } = app;
  const p = view.players.find((x) => x.id === id);
  const lobby = view.phase === 'lobby';
  const act = (...args) => () => {
    app.closeDialog();
    app.room.direct(...args);
  };
  const roleButton = (role) => h(
    'button',
    { type: 'button', 'aria-pressed': String(p.role === role), onclick: act('give', id, role) },
    role && roleIcon(role),
    role ? t.role[role] : t.narrator.chance,
  );
  return [
    h('h2', null, p.name),
    !lobby && h(
      'button',
      { type: 'button', class: p.alive ? 'danger' : null, 'data-key': 'alive', onclick: act('setAlive', id, !p.alive) },
      p.alive ? t.narrator.declareDead : t.narrator.declareAlive,
    ),
    h('p', null, lobby ? t.narrator.giveRole : t.narrator.changeRole),
    h('div', { class: 'role-choice' }, lobby && roleButton(null), ROLES.map(roleButton)),
    app.sure(`remove-${id}`, t.removePlayer(p.name), () => {
      app.closeDialog();
      app.room.remove(id);
    }),
  ];
}

export function winnerButtons(app) {
  const { t } = app;
  return WINNERS.map((w) => app.sure(`win-${w}`, t.wins[w], () => {
    app.closeDialog();
    app.room.direct('declareWinner', w);
  }));
}

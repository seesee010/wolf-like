// The screens. Every function takes the app and returns what to show:
// { title, body: [elements], bar: [elements] }

import {
  DAY_MINUTES, MIN_PLAYERS, NIGHT_SECONDS, ROLES, SINGLE_ROLES, countsProblem, narratorProblem,
} from './engine.js';
import { inviteLink } from './code.js';
import { h, svg } from './dom.js';
import { roleIcon } from './icons.js';
import { narrator, winnerButtons } from './narrator.js';
import { qrPath } from './qr.js';

const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
const primary = (label, onclick, props = {}) => button(label, onclick, { class: 'primary', ...props });

// ------------------------------------------------------------------ start

export function home(app) {
  const { t, draft } = app;
  const name = h(
    'label',
    { class: 'field' },
    t.yourName,
    h('input', {
      name: 'name',
      'data-key': 'name',
      maxlength: 16,
      autocomplete: 'nickname',
      enterkeyhint: 'done',
      required: true,
      value: draft.name,
      oninput: (e) => { draft.name = e.target.value; },
    }),
  );
  const message = app.message && h('p', { class: 'notice', role: 'alert' }, app.message);
  const links = h(
    'nav',
    { class: 'links' },
    button(t.howToPlay, () => app.openRules()),
    button(t.switchLanguage, () => app.switchLanguage()),
    h('a', { href: 'https://github.com/seesee010/wolf-like' }, t.source),
  );
  const submit = (e) => {
    e.preventDefault();
    app.join();
  };

  if (draft.invited) {
    return {
      title: 'wolf-like',
      body: [
        message,
        h('p', { class: 'lead' }, t.invitedTo(draft.code)),
        h(
          'form',
          { class: 'stack', novalidate: true, onsubmit: submit },
          name,
          h('button', { class: 'primary', 'data-key': 'join' }, t.join),
        ),
        button(t.otherVillage, () => app.forgetInvite(), { class: 'quiet' }),
        links,
      ],
    };
  }
  return {
    title: 'wolf-like',
    body: [
      message,
      h('p', { class: 'lead' }, t.tagline),
      h(
        'form',
        { class: 'stack', novalidate: true, onsubmit: submit },
        name,
        h(
          'div',
          { class: 'code-row' },
          h(
            'label',
            { class: 'field' },
            t.inviteCode,
            h('input', {
              name: 'code',
              'data-key': 'code',
              class: 'code-input',
              autocomplete: 'off',
              autocapitalize: 'characters',
              spellcheck: 'false',
              enterkeyhint: 'go',
              value: draft.code,
              oninput: (e) => { draft.code = e.target.value; },
            }),
          ),
          h('button', { 'data-key': 'join' }, t.join),
        ),
      ),
      h('p', { class: 'or' }, t.or),
      primary(t.openVillage, () => app.open(), { 'data-key': 'open' }),
      button(t.sheet.open, () => app.go('sheets'), { 'data-key': 'sheets' }),
      links,
    ],
  };
}

export function busy(app) {
  const { t } = app;
  return {
    title: 'wolf-like',
    body: [h('p', { class: 'lead', role: 'status' }, app.busyText)],
    bar: [button(t.cancel, () => app.quit())],
  };
}

// ------------------------------------------------------------------ lobby

export function lobby(app) {
  const { t, view, isHost } = app;
  const { players, settings } = view;
  const { path, size } = qrPath(inviteLink(view.code));
  const { hostName, narrating } = view;
  const problem = narrating
    ? narratorProblem(settings.counts, players.map((p) => p.role).filter(Boolean), players.length)
    : countsProblem(settings.counts, players.length);

  const invite = h(
    'section',
    { class: 'invite' },
    svg(
      'svg',
      { class: 'qr', viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': t.qrLabel(view.code) },
      svg('rect', { width: size, height: size, fill: '#fff' }),
      svg('path', { d: path, fill: '#17223b', 'shape-rendering': 'crispEdges' }),
    ),
    h(
      'div',
      { class: 'invite-text' },
      h('p', { class: 'code' }, view.code),
      h('p', null, t.scanToJoin),
      button(t.shareInvite, () => app.share(), { 'data-key': 'share' }),
    ),
  );

  const people = h(
    'section',
    null,
    h('h2', null, t.players(players.length)),
    !narrating && settings.narrator && h('p', null, t.narrator.runs(hostName)),
    narrating && h('p', null, t.narrator.lobbyHint),
    h('ul', { class: 'people' }, players.map((p) => h(
      'li',
      { class: p.online ? null : 'offline' },
      narrating
        ? h(
          'button',
          { type: 'button', class: 'person', 'data-key': `person-${p.id}`, onclick: () => app.openPerson(p.id) },
          p.role && roleIcon(p.role),
          h('span', null, h('span', { class: 'name' }, p.name), h('small', null, p.role ? t.role[p.role] : t.narrator.chance)),
        )
        : h('span', { class: 'name' }, p.name),
      h('span', { class: 'note' }, personNote(app, p)),
      isHost && p.id !== view.hostId
        && button(t.remove, () => app.room.remove(p.id), { class: 'small quiet', 'aria-label': t.removePlayer(p.name) }),
    ))),
  );

  return {
    title: t.village,
    body: [invite, narratorSwitch(app), people, roleList(app), options(app)],
    bar: [
      isHost
        ? primary(problem ? t.problems[problem](players.length) : t.start, () => app.room.start(), {
          disabled: Boolean(problem),
          'data-key': 'start',
        })
        : h('p', { class: 'wait', role: 'status' }, t.waitForStart(hostName)),
    ],
  };
}

function narratorSwitch(app) {
  const { t, view, isHost } = app;
  if (!isHost) return null;
  return h(
    'label',
    { class: 'option' },
    h('span', null, h('b', null, t.narrator.option), h('small', { class: 'below' }, t.narrator.optionHint)),
    h('input', {
      type: 'checkbox',
      class: 'switch',
      'data-key': 'narrator',
      checked: Boolean(view.narrating),
      onchange: (e) => app.narrate(e.target.checked),
    }),
  );
}

function personNote({ t, view }, p) {
  const notes = [];
  if (p.id === view.me.id) notes.push(t.you);
  if (p.id === view.hostId) notes.push(t.host);
  if (!p.online) notes.push(t.offline);
  return notes.join(', ');
}

function roleList(app) {
  const { t, view, isHost } = app;
  const { counts, auto } = view.settings;
  const n = view.players.length;
  const change = (role, value) => app.room.settings({ counts: { ...counts, [role]: value } });
  const special = Object.values(counts).reduce((a, b) => a + b, 0);

  const control = (role) => {
    if (role === 'villager') return h('output', null, String(Math.max(0, n - special)));
    if (!isHost) return h('output', null, String(counts[role]));
    if (SINGLE_ROLES.includes(role)) {
      return h('input', {
        type: 'checkbox',
        class: 'switch',
        'data-key': `role-${role}`,
        'aria-label': t.role[role],
        checked: counts[role] > 0,
        onchange: (e) => change(role, e.target.checked ? 1 : 0),
      });
    }
    return h(
      'span',
      { class: 'stepper' },
      button('−', () => change(role, counts[role] - 1), {
        'aria-label': t.fewer(t.role[role]), disabled: counts[role] <= 1, 'data-key': 'fewer',
      }),
      h('output', null, String(counts[role])),
      button('+', () => change(role, counts[role] + 1), {
        'aria-label': t.more(t.role[role]), disabled: (counts[role] + 1) * 2 >= Math.max(n, MIN_PLAYERS), 'data-key': 'more',
      }),
    );
  };
  // Guests only need to see what is in the game.
  const shown = ROLES.filter((r) => isHost || (r === 'villager' ? n > special : counts[r] > 0));
  return h(
    'section',
    null,
    h('h2', null, t.roles),
    h('ul', { class: 'deck' }, shown.map((role) => h(
      'li',
      null,
      roleIcon(role),
      h('span', { class: 'deck-text' }, h('b', null, t.role[role]), h('small', null, t.roleShort[role])),
      control(role),
    ))),
    isHost && !auto && button(t.useSuggestion, () => app.room.settings({ auto: true }), { class: 'quiet', 'data-key': 'auto' }),
  );
}

function options(app) {
  const { t, view, isHost } = app;
  const { night, day, reveal } = view.settings;
  if (!isHost) return null;
  const select = (key, label, values, current, format) => h(
    'label',
    { class: 'option' },
    label,
    h(
      'select',
      { 'data-key': key, onchange: (e) => app.room.settings({ [key]: Number(e.target.value) }) },
      values.map((v) => h('option', { value: v, selected: v === current }, format(v))),
    ),
  );
  return h(
    'section',
    null,
    h('h2', null, t.options),
    !view.narrating && select('night', t.nightTime, NIGHT_SECONDS, night, t.seconds),
    !view.narrating && select('day', t.dayTime, DAY_MINUTES, day, (m) => (m === 0 ? t.noLimit : t.minutes(m))),
    h(
      'label',
      { class: 'option' },
      t.revealRoles,
      h('input', {
        type: 'checkbox',
        class: 'switch',
        'data-key': 'reveal',
        checked: reveal,
        onchange: (e) => app.room.settings({ reveal: e.target.checked }),
      }),
    ),
  );
}

// ------------------------------------------------------------------- game

export function game(app) {
  const { t, view } = app;
  if (view.narrating && view.phase !== 'end') return narrator(app, { nightReport, voteReport, voteList });
  const name = t.phase[view.phase];
  const title = typeof name === 'function' ? name(view.round) : name;
  const screens = {
    roles: rolesScreen, night: nameScreen, late: nameScreen, day, vote: nameScreen, runoff: nameScreen, hunter, verdict, review, end,
  };
  const screen = screens[view.phase](app);
  // The dead only watch. The hunter still has a shot and so still has a prompt.
  const watching = !view.me.alive && !view.prompt && view.phase !== 'end' && view.hunter !== view.me.id;
  if (watching) return { title, body: [screen.public, ghostNote(app)] };
  return { title, body: [screen.public, screen.body], bar: screen.bar };
}

const nameOf = (view, id) => view.players.find((p) => p.id === id)?.name ?? '?';
const names = (view, ids) => ids.map((id) => nameOf(view, id)).join(', ');

function review({ t, view }) {
  return { public: h('p', { class: 'lead', role: 'status' }, t.narrator.decides(view.hostName)) };
}

function progress({ t, view }) {
  return h('p', { class: 'progress', role: 'status' }, t.waitingFor(view.waiting.done, view.waiting.of));
}

function readyBar(app, label) {
  const { t, view } = app;
  if (view.phase === 'end') return null;
  const done = Boolean(view.choice?.done);
  return primary(done ? t.confirmed : label, () => app.act({ done: true }), { disabled: done, 'data-key': 'ready' });
}

function rolesScreen(app) {
  const { t, seen, view } = app;
  const ready = readyBar(app, t.imReady);
  ready.disabled = !seen || Boolean(view.choice?.done);
  return {
    body: [
      h('p', { class: 'lead' }, t.lookAtRole),
      app.window(),
      progress(app),
    ],
    bar: [ready],
  };
}

/** What the role window shows while it is held open. */
export function secret({ t, view }) {
  const { role } = view.me;
  const pack = view.players.filter((p) => role === 'werewolf' && p.role === 'werewolf' && p.id !== view.me.id);
  const isHunting = pack.length > 0 && view.me.alive;
  // What only this player knows comes first. On a small screen the end of a
  // long text may be cut off, and that should be the general description.
  return [
    roleIcon(role),
    h('h2', null, t.role[role]),
    isHunting && h('p', null, t.packIs(pack.map((p) => p.name).join(', '))),
    view.lover && h('p', null, `${t.loverIs(nameOf(view, view.lover))} ${t.loverGoal}`),
    view.seen?.length > 0 && h('ul', null, [...view.seen].reverse().map((s) => h(
      'li',
      null,
      `${t.phase.night(s.round)}: ${(s.wolf ? t.seenWolf : t.seenSafe)(nameOf(view, s.id))}`,
    ))),
    h('p', null, t.roleLong[role]),
  ];
}

/** Every screen on which names are tapped. They all look alike on purpose. */
function nameScreen(app) {
  const { t, view } = app;
  const { prompt, choice } = view;
  const voting = view.phase === 'vote' || view.phase === 'runoff';
  const tie = view.phase === 'runoff' && [h('p', { class: 'lead' }, t.runoffWho), voteList(app, view.firstVotes)];
  const hint = voting ? null : h('p', { class: 'hint' }, t.everybodyTaps);
  if (!prompt) return { public: tie || progress(app) };

  // A pack with several members sees its picks change until it agrees.
  const pack = prompt.kind === 'hunt' && packMates(view).length > 0;
  if (choice?.done && !pack) {
    return {
      public: tie,
      body: [h('p', { class: 'lead' }, answer(app) ?? t.sleeping), progress(app), hint],
      bar: [primary(t.confirmed, null, { disabled: true })],
    };
  }

  const picked = app.picked;
  const complete = picked.length === prompt.count;
  const label = (() => {
    if (pack && choice?.done) return t.confirmed;
    if (prompt.optional) {
      if (voting) return complete ? t.vote : t.abstain;
      return t.done;
    }
    if (complete) return t.confirm;
    return prompt.count === 2 ? t.tapTwo : t.tapName;
  })();
  const blocked = (!prompt.optional && !complete) || (pack && Boolean(choice?.done));
  return {
    public: tie,
    body: [
      question(app),
      prompt.targets.length > 0 && nameGrid(app),
      progress(app),
      hint,
    ],
    bar: [primary(label, () => app.confirm(), { disabled: blocked, 'data-key': 'confirm' })],
  };
}

const packMates = (view) => view.players.filter((p) => p.alive && p.role === 'werewolf' && p.id !== view.me.id);

/** The seer gets the result right after confirming. */
function answer({ t, view }) {
  if (view.prompt.kind !== 'see') return null;
  const last = view.seen.at(-1);
  if (last?.round !== view.round) return null;
  return (last.wolf ? t.seenWolf : t.seenSafe)(nameOf(view, last.id));
}

function question(app) {
  const { t, view } = app;
  const { prompt } = view;
  if (prompt.kind === 'vote') return view.phase === 'vote' && h('p', { class: 'lead' }, t.voteWho);
  if (prompt.kind === 'brew') {
    return [
      prompt.canHeal && h('p', { class: 'lead' }, prompt.victim ? t.victimIs(nameOf(view, prompt.victim)) : t.noVictim),
      prompt.victim && h(
        'label',
        { class: 'option' },
        t.heal(nameOf(view, prompt.victim)),
        h('input', {
          type: 'checkbox',
          class: 'switch',
          'data-key': 'heal',
          checked: app.heal,
          onchange: (e) => { app.heal = e.target.checked; },
        }),
      ),
      h('p', { class: prompt.canHeal ? null : 'lead' }, prompt.canPoison ? t.poisonWho : t.onlyHeal),
    ];
  }
  if (prompt.kind !== 'hunt') return h('p', { class: 'lead' }, t.prompt[prompt.kind]);
  const mates = packMates(view);
  return [
    h('p', { class: 'lead' }, t.prompt.hunt),
    h('p', null, mates.length > 0 ? `${t.packWith(mates.map((p) => p.name).join(', '))} ${t.packAgree}` : t.packAlone),
  ];
}

function nameGrid(app) {
  const { t, view, picked } = app;
  const { prompt } = view;
  const notes = (id) => (view.pack ?? [])
    .filter((p) => p.id !== view.me.id && p.target === id)
    .map((p) => t.packPick(nameOf(view, p.id)));
  return h('div', { class: 'names', role: 'group' }, prompt.targets.map((id) => {
    const extra = notes(id);
    return button(
      [h('span', { class: 'name' }, nameOf(view, id)), extra.length > 0 && h('small', null, extra.join(', '))],
      () => app.pick(id),
      { 'aria-pressed': String(picked.includes(id)), 'data-key': `pick-${id}` },
    );
  }));
}

function deaths(app) {
  const { t, view } = app;
  return view.report?.deaths.map(({ id, cause }) => {
    const player = view.players.find((p) => p.id === id);
    return h(
      'p',
      { class: 'death' },
      h('b', null, t.died[cause](player?.name ?? '?')),
      player?.role && h('span', null, t.wasRole(t.role[player.role])),
    );
  }) ?? [];
}

function nightReport(app) {
  const { t, view } = app;
  const { report } = view;
  if (report?.kind !== 'night') return null;
  return h(
    'section',
    { class: 'report' },
    report.deaths.length > 0 ? deaths(app) : h('p', null, h('b', null, t.nobodyDied)),
    report.suspect && h('p', null, t.dreamSuspect(nameOf(view, report.suspect))),
    report.trust && h('p', null, t.dreamTrust(nameOf(view, report.trust))),
    view.loveNews && h('p', null, t.loveNews),
  );
}

function day(app) {
  const { t } = app;
  return {
    public: [nightReport(app), h('p', { class: 'lead' }, t.talk)],
    body: progress(app),
    bar: [readyBar(app, t.readyToVote)],
  };
}

function voteReport(app) {
  const { t, view } = app;
  const { report } = view;
  if (report?.kind !== 'vote') return null;
  return h(
    'section',
    { class: 'report' },
    report.deaths.length > 0 ? deaths(app) : h('p', null, h('b', null, report.tie ? t.sparedTie : t.spared)),
    voteList(app, report.votes),
  );
}

function voteList({ t, view }, votes) {
  const byTarget = new Map();
  for (const [voter, target] of Object.entries(votes ?? {})) {
    byTarget.set(target, [...(byTarget.get(target) ?? []), voter]);
  }
  const rows = [...byTarget].sort(([a, x], [b, y]) => Number(a === null) - Number(b === null) || y.length - x.length);
  return h(
    'div',
    { class: 'votes' },
    h('h2', null, t.votes),
    h('dl', null, rows.map(([target, voters]) => [
      h('dt', null, h('span', null, target === null ? t.abstained : nameOf(view, target)), h('b', null, String(voters.length))),
      h('dd', null, t.votedFor(names(view, voters))),
    ])),
  );
}

function verdict(app) {
  return {
    public: voteReport(app),
    body: progress(app),
    bar: [readyBar(app, app.t.goOn)],
  };
}

function hunter(app) {
  const { t, view, picked } = app;
  const report = [nightReport(app), voteReport(app)];
  const call = h('p', { class: 'lead' }, t.hunterShoots(nameOf(view, view.hunter)));
  if (!view.prompt) return { public: [call, report] };
  const ready = picked.length === 1;
  return {
    public: h('p', { class: 'lead' }, t.prompt.shoot),
    body: nameGrid(app),
    bar: [primary(ready ? t.confirm : t.tapName, () => app.confirm(), { disabled: !ready, 'data-key': 'confirm' })],
  };
}

function ghostNote(app) {
  const { t, view } = app;
  const omniscient = view.players.every((p) => p.role);
  return h(
    'section',
    null,
    h('h2', null, t.youAreDead),
    omniscient && h('p', null, t.deadHint),
    omniscient && cast(app),
  );
}

function cast({ t, view }) {
  return h('ul', { class: 'people cast' }, view.players.map((p) => {
    const notes = [];
    if (view.lovers?.includes(p.id)) notes.push(t.inLove);
    if (p.left) notes.push(t.gone);
    else if (!p.alive) notes.push(t.dead);
    return h(
      'li',
      { class: p.alive ? null : 'offline' },
      roleIcon(p.role),
      h('span', { class: 'name' }, p.name),
      h('span', { class: 'note' }, [t.role[p.role], ...notes].join(', ')),
    );
  }));
}

function end(app) {
  const { t, view, isHost } = app;
  return {
    public: [
      h('h2', { class: 'winner' }, t.wins[view.winner]),
      h('p', { class: 'lead' }, t.winText[view.winner]),
      nightReport(app),
      voteReport(app),
      h('h2', null, t.whoWasWho),
      cast(app),
    ],
    bar: [
      isHost
        ? primary(t.playAgain, () => app.room.again(), { 'data-key': 'again' })
        : h('p', { class: 'wait', role: 'status' }, t.waitForAgain(view.hostName)),
    ],
  };
}

// ---------------------------------------------------------------- dialogs

export function rules({ t }) {
  return [
    h('h2', null, t.howToPlay),
    h('ol', null, t.rules.map((line) => h('li', null, line))),
    h('h2', null, t.roles),
    h('dl', { class: 'role-help' }, ROLES.map((r) => [h('dt', null, roleIcon(r), t.role[r]), h('dd', null, t.roleLong[r])])),
  ];
}

export function menu(app) {
  const { t, view, isHost } = app;
  const playing = view && view.phase !== 'lobby' && view.phase !== 'end';
  const others = view.players.filter((p) => p.id !== view.hostId && !p.left);
  return [
    h('h2', null, t.menu),
    h(
      'div',
      { class: 'stack' },
      button(t.howToPlay, () => app.openRules()),
      button(t.switchLanguage, () => app.switchLanguage()),
      !isHost && app.sure('leave', t.leave, () => app.quit()),
    ),
    isHost && h('h2', null, t.hostTools),
    isHost && h(
      'div',
      { class: 'stack' },
      playing && !view.narrating && button(t.skip, () => {
        app.closeDialog();
        app.room.skip();
      }),
      playing && !view.narrating && others.length > 0 && h(
        'details',
        null,
        h('summary', null, t.removeSomebody),
        h('div', { class: 'stack' }, others.map((p) => app.sure(`remove-${p.id}`, t.removePlayer(p.name), () => {
          app.closeDialog();
          app.room.remove(p.id);
        }))),
      ),
      playing && view.narrating && h(
        'details',
        null,
        h('summary', null, t.narrator.endGame),
        h('div', { class: 'stack' }, winnerButtons(app)),
      ),
      playing && app.sure('lobby', t.backToLobby, () => {
        app.closeDialog();
        app.room.again();
      }),
      app.sure('close', t.closeVillage, () => app.quit()),
    ),
  ];
}

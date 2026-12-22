// The rules of the game. This file knows nothing about the page or the network.
//
// `Game` keeps everything in `state`, which is plain JSON, so the host can store
// it and carry on after a reload. Players never see `state`. They get `viewFor(id)`,
// which only holds what that player may know.

export const ROLES = ['werewolf', 'villager', 'seer', 'witch', 'hunter', 'cupid', 'guard'];
export const SINGLE_ROLES = ['seer', 'witch', 'hunter', 'cupid', 'guard'];
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 20;
export const NAME_LENGTH = 16;

export const NIGHT_SECONDS = [30, 45, 60, 90];
export const DAY_MINUTES = [1, 2, 3, 5, 8, 0]; // 0 means no limit

export const WINNERS = ['village', 'werewolves', 'lovers', 'nobody'];

const SECONDS = { roles: 60, vote: 60, runoff: 45, hunter: 40, verdict: 25 };
// A dream is only told if at least this many people had the same one.
const DREAM_MINIMUM = 2;

export function suggestedCounts(n) {
  const counts = { werewolf: 1, seer: 1, witch: 0, hunter: 0, cupid: 0, guard: 0 };
  if (n >= 7) counts.werewolf = 2;
  if (n >= 12) counts.werewolf = 3;
  if (n >= 16) counts.werewolf = Math.floor(n / 4);
  if (n >= 6) counts.hunter = 1;
  if (n >= 7) counts.witch = 1;
  if (n >= 9) counts.guard = 1;
  if (n >= 10) counts.cupid = 1;
  return counts;
}

/** Returns null if the roles fit, otherwise the reason why they do not. */
export function countsProblem(counts, n) {
  if (n < MIN_PLAYERS) return 'tooFewPlayers';
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > n) return 'tooManyRoles';
  if (counts.werewolf < 1) return 'noWerewolf';
  if (counts.werewolf * 2 >= n) return 'tooManyWerewolves';
  return null;
}

/**
 * The cards for the players a narrator has not given a role to. Roles that were
 * given out are taken from the deck. If too few players are left for the rest,
 * the werewolves come first.
 */
function openCards(counts, given, open) {
  const cards = ROLES.flatMap((role) => {
    const used = given.filter((g) => g === role).length;
    return Array(Math.max(0, (counts[role] ?? 0) - used)).fill(role);
  }).slice(0, open);
  while (cards.length < open) cards.push('villager');
  return cards;
}

/** Like `countsProblem`, but a narrator may break the balance on purpose. */
export function narratorProblem(counts, given, n) {
  if (n < MIN_PLAYERS) return 'tooFewPlayers';
  const deck = [...given, ...openCards(counts, given, n - given.length)];
  return deck.includes('werewolf') ? null : 'noWerewolf';
}

function cleanCounts(raw) {
  const counts = {};
  const wolves = Math.trunc(Number(raw?.werewolf));
  counts.werewolf = Number.isFinite(wolves) ? Math.min(Math.max(wolves, 1), 9) : 1;
  for (const role of SINGLE_ROLES) counts[role] = raw?.[role] ? 1 : 0;
  return counts;
}

/** The name, tidied up and with a number if one of the players has it already. */
export function freeName(rawName, players) {
  const name = [...String(rawName ?? '').replace(/\s+/g, ' ').trim()].slice(0, NAME_LENGTH).join('').trim();
  if (!name) return '';
  const taken = new Set(players.map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i += 1) {
    const candidate = `${name} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

function secureRandom() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

export class Game {
  constructor({ state, random = secureRandom, now = Date.now } = {}) {
    this.random = random;
    this.now = now;
    this.state = state ?? {
      phase: 'lobby',
      round: 0,
      nextId: 1,
      players: [],
      given: {},
      settings: { auto: true, counts: suggestedCounts(0), night: 45, day: 3, reveal: true, narrator: false },
    };
    // A game that was saved by an older version of this file.
    this.state.given ??= {};
  }

  // ---------------------------------------------------------------- lobby

  player(id) {
    return this.state.players.find((p) => p.id === id);
  }

  get alive() {
    return this.state.players.filter((p) => p.alive);
  }

  addPlayer(rawName) {
    const s = this.state;
    if (s.phase !== 'lobby') return { error: 'gameRunning' };
    if (s.players.length >= MAX_PLAYERS) return { error: 'gameFull' };
    const name = freeName(rawName, s.players);
    if (!name) return { error: 'nameMissing' };
    const player = { id: `p${s.nextId}`, name, role: null, alive: true };
    s.nextId += 1;
    s.players.push(player);
    this.refreshCounts();
    return { player };
  }

  removePlayer(id) {
    const s = this.state;
    const player = this.player(id);
    if (!player) return false;
    if (s.phase === 'lobby') {
      s.players = s.players.filter((p) => p !== player);
      delete s.given[id];
      this.refreshCounts();
      return true;
    }
    if (player.left) return false;
    player.left = true;
    if (s.phase === 'end') return true;

    // Someone who leaves does not take their lover along.
    player.alive = false;
    if (s.lovers?.includes(id)) s.lovers = null;
    delete s.choices[id];
    const wasShooting = s.phase === 'hunter' && s.hunters[0] === id;
    s.hunters = s.hunters.filter((h) => h !== id);
    const winner = this.findWinner();
    if (winner && s.hunters.length === 0 && !this.narrated) {
      this.finish(winner);
      return true;
    }
    if (wasShooting) {
      this.afterDeaths();
      return true;
    }
    this.advanceIfDone();
    return true;
  }

  refreshCounts() {
    const { settings, players } = this.state;
    if (settings.auto) settings.counts = suggestedCounts(players.length);
  }

  updateSettings(patch) {
    const s = this.state;
    if (s.phase !== 'lobby') return false;
    if (patch.counts) {
      s.settings.counts = cleanCounts(patch.counts);
      s.settings.auto = false;
    }
    if (patch.auto === true) s.settings.auto = true;
    if (NIGHT_SECONDS.includes(patch.night)) s.settings.night = patch.night;
    if (DAY_MINUTES.includes(patch.day)) s.settings.day = patch.day;
    if (typeof patch.reveal === 'boolean') s.settings.reveal = patch.reveal;
    if (typeof patch.narrator === 'boolean') {
      s.settings.narrator = patch.narrator;
      s.given = {};
    }
    this.refreshCounts();
    return true;
  }

  start() {
    const s = this.state;
    if (s.phase !== 'lobby') return { error: 'gameRunning' };
    const { counts } = s.settings;
    const given = this.narrated ? Object.values(s.given) : [];
    const problem = this.narrated
      ? narratorProblem(counts, given, s.players.length)
      : countsProblem(counts, s.players.length);
    if (problem) return { error: problem };

    const deck = openCards(counts, given, s.players.length - given.length);
    this.shuffle(deck);
    for (const p of s.players) {
      p.role = (this.narrated && s.given[p.id]) || deck.pop();
      p.alive = true;
    }
    s.round = 0;
    s.lovers = null;
    s.potions = { heal: true, poison: true };
    s.guarded = null;
    s.seen = [];
    s.hunters = [];
    s.report = null;
    s.night = null;
    s.candidates = null;
    s.firstVotes = null;
    s.winner = null;
    s.review = null;
    s.unreported = [];
    s.lateNights = false;
    this.enter('roles', SECONDS.roles);
    return {};
  }

  /** Back to the lobby with everybody who is still here. */
  again() {
    const s = this.state;
    if (s.phase === 'lobby') return false;
    s.players = s.players.filter((p) => !p.left);
    for (const p of s.players) {
      p.role = null;
      p.alive = true;
    }
    s.phase = 'lobby';
    s.deadline = null;
    s.given = {};
    this.refreshCounts();
    return true;
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }

  // --------------------------------------------------------------- phases

  enter(phase, limit) {
    const s = this.state;
    // A narrator sets the pace.
    const seconds = this.narrated ? 0 : limit;
    s.phase = phase;
    s.choices = {};
    s.total = seconds ? seconds * 1000 : null;
    s.deadline = seconds ? this.now() + s.total : null;
  }

  /** Call this regularly. Returns true if a phase ran out of time. */
  tick() {
    const { deadline } = this.state;
    if (!deadline || this.now() < deadline) return false;
    this.advance();
    return true;
  }

  /** The people the current phase is waiting for. */
  get actors() {
    const s = this.state;
    if (s.phase === 'lobby' || s.phase === 'end' || s.phase === 'review') return [];
    if (s.phase === 'hunter') return [this.player(s.hunters[0])];
    return this.alive;
  }

  advanceIfDone() {
    const s = this.state;
    if (this.narrated) return;
    const { actors } = this;
    if (actors.length === 0) return;
    if (!actors.every((p) => s.choices[p.id]?.done)) return;
    if (s.phase === 'night' && !this.packAgrees()) return;
    this.advance();
  }

  packAgrees() {
    const picks = this.alive
      .filter((p) => p.role === 'werewolf')
      .map((p) => this.state.choices[p.id]?.targets[0]);
    return new Set(picks).size <= 1;
  }

  /** Ends the current phase with whatever has been chosen so far. */
  advance() {
    const s = this.state;
    switch (s.phase) {
      case 'roles':
      case 'verdict':
        this.startNight();
        return true;
      case 'night':
        this.endNight();
        return true;
      case 'late':
        this.endLateNight();
        return true;
      case 'day':
        s.candidates = this.alive.map((p) => p.id);
        s.firstVotes = null;
        this.enter('vote', SECONDS.vote);
        return true;
      case 'vote':
      case 'runoff':
        this.endVote();
        return true;
      case 'hunter':
        this.endShot();
        return true;
      default:
        return false;
    }
  }

  startNight() {
    const s = this.state;
    s.round += 1;
    s.report = null;
    s.night = { victim: null, suspect: null, trust: null };
    this.enter('night', s.settings.night);
  }

  endNight() {
    const s = this.state;
    const pick = (role) => this.alive
      .filter((p) => p.role === role)
      .flatMap((p) => s.choices[p.id]?.targets ?? []);

    // Unfinished picks of the pack count too, everybody else has to confirm.
    const victim = this.mostFrequent(pick('werewolf'));
    const guard = this.alive.find((p) => p.role === 'guard');
    const guarded = guard && s.choices[guard.id]?.done ? s.choices[guard.id].targets[0] : null;
    s.guarded = guarded;
    s.night.victim = victim === guarded ? null : victim;

    if (s.round === 1) {
      const cupid = this.alive.find((p) => p.role === 'cupid');
      const pair = cupid && s.choices[cupid.id]?.done ? s.choices[cupid.id].targets : null;
      s.lovers = pair;
    }

    s.night.suspect = this.dream();
    // The late night takes place even if the witch is dead or out of potions.
    // Skipping it would tell everybody.
    if (s.players.some((p) => p.role === 'witch')) s.lateNights = true;
    if (s.lateNights) {
      this.enter('late', s.settings.night);
      return;
    }
    this.dawn([s.night.victim]);
  }

  endLateNight() {
    const s = this.state;
    const deaths = [];
    const witch = this.alive.find((p) => p.role === 'witch');
    const brew = witch && s.choices[witch.id]?.brew;
    if (brew?.heal) s.potions.heal = false;
    if (!brew?.heal) deaths.push(s.night.victim);
    if (brew?.poison) {
      s.potions.poison = false;
      deaths.push(brew.poison);
    }
    s.night.trust = this.dream();
    this.dawn(deaths);
  }

  /** What most of the people without a task tapped on. */
  dream() {
    const s = this.state;
    const targets = this.alive
      .filter((p) => s.choices[p.id]?.dream && s.choices[p.id].done)
      .flatMap((p) => s.choices[p.id].targets);
    const { ids, votes } = leaders(targets);
    if (ids.length !== 1 || votes < DREAM_MINIMUM) return null;
    return ids[0];
  }

  dawn(deaths) {
    const s = this.state;
    if (this.narrated) {
      const { suspect, trust } = s.night;
      this.propose({ kind: 'night', suspect, trust }, deaths);
      return;
    }
    s.report = {
      kind: 'night',
      deaths: [],
      suspect: s.night.suspect,
      trust: s.night.trust,
    };
    s.after = 'day';
    this.kill(deaths, 'night');
    this.afterDeaths();
  }

  endVote() {
    const s = this.state;
    const votes = {};
    for (const p of this.alive) {
      const choice = s.choices[p.id];
      votes[p.id] = choice?.done ? choice.targets[0] ?? null : null;
    }
    const { ids } = leaders(Object.values(votes).filter(Boolean));
    const tie = ids.length > 1;
    if (this.narrated) {
      const tied = tie && s.phase === 'vote' ? ids : null;
      this.propose({ kind: 'vote', votes, tie, tied }, tie ? [] : ids);
      return;
    }
    if (tie && s.phase === 'vote') {
      this.startRunoff(ids, votes);
      return;
    }
    s.report = { kind: 'vote', deaths: [], votes, tie };
    s.after = 'verdict';
    if (ids.length === 1) this.kill(ids, 'vote');
    this.afterDeaths();
  }

  startRunoff(ids, votes) {
    const s = this.state;
    s.candidates = ids;
    s.firstVotes = votes;
    this.enter('runoff', SECONDS.runoff);
  }

  kill(ids, cause, { lovers = true } = {}) {
    const s = this.state;
    for (const id of ids) {
      const player = id ? this.player(id) : null;
      if (!player?.alive) continue;
      player.alive = false;
      s.report.deaths.push({ id, cause });
      if (player.role === 'hunter') s.hunters.push(id);
      if (lovers && s.lovers?.includes(id)) this.kill(s.lovers, 'love');
    }
  }

  afterDeaths() {
    const s = this.state;
    const winner = this.findWinner();
    // A shot can still turn the game around, unless no werewolf is left.
    const over = winner === 'village' && !this.narrated;
    if (s.hunters.length > 0 && this.alive.length > 0 && !over) {
      this.enter('hunter', SECONDS.hunter);
      return;
    }
    s.hunters = [];
    if (winner && !this.narrated) {
      this.finish(winner);
      return;
    }
    if (s.after === 'day') {
      this.enter('day', s.settings.day * 60);
      return;
    }
    this.enter('verdict', SECONDS.verdict);
  }

  endShot() {
    const s = this.state;
    const hunter = s.hunters.shift();
    const choice = s.choices[hunter];
    if (choice?.done) this.kill(choice.targets, 'hunter');
    this.afterDeaths();
  }

  findWinner() {
    const { alive } = this;
    if (alive.length === 0) return 'nobody';
    const wolves = alive.filter((p) => p.role === 'werewolf').length;
    if (this.mixedCouple()) return alive.length === 2 ? 'lovers' : null;
    if (wolves === 0) return 'village';
    if (wolves * 2 >= alive.length) return 'werewolves';
    return null;
  }

  /** A werewolf and a villager in love, both alive. They play for themselves. */
  mixedCouple() {
    const couple = (this.state.lovers ?? []).map((id) => this.player(id));
    if (couple.length !== 2 || !couple.every((p) => p.alive)) return false;
    return (couple[0].role === 'werewolf') !== (couple[1].role === 'werewolf');
  }

  finish(winner) {
    this.state.winner = winner;
    this.enter('end', 0);
  }

  // ------------------------------------------------------------- narrator
  //
  // With a narrator the host does not play. Nothing moves on by itself, and the
  // rules only make suggestions. All of these return whether something changed.

  get narrated() {
    return Boolean(this.state.settings.narrator);
  }

  get running() {
    return this.narrated && !['lobby', 'end'].includes(this.state.phase);
  }

  /** Gives a role to a player, or takes it back (`null` means chance). */
  give(id, role) {
    const s = this.state;
    const player = this.player(id);
    if (!this.narrated || !player || player.left) return false;
    if (s.phase === 'lobby') {
      if (role === null) return delete s.given[id];
      if (!ROLES.includes(role)) return false;
      if (SINGLE_ROLES.includes(role)) {
        for (const p of s.players) if (s.given[p.id] === role) delete s.given[p.id];
      }
      s.given[id] = role;
      return true;
    }
    if (!this.running || !ROLES.includes(role) || player.role === role) return false;
    // The rules know every special role once, so its holder takes the old one.
    const holder = SINGLE_ROLES.includes(role) && this.alive.find((p) => p.role === role);
    if (holder) {
      holder.role = player.role;
      delete s.choices[holder.id];
    }
    player.role = role;
    delete s.choices[id];
    return true;
  }

  /** Exactly this player dies or comes back. No shot, no broken heart. */
  setAlive(id, alive) {
    const s = this.state;
    const player = this.player(id);
    if (!this.running || !player || player.left || player.alive === alive) return false;
    player.alive = alive;
    delete s.choices[id];
    // Outside of these phases nobody sees the report, so it waits for the next.
    const shown = ['day', 'hunter', 'verdict'].includes(s.phase);
    const list = shown ? s.report.deaths : s.unreported;
    if (!alive) {
      list.push({ id, cause: 'fate' });
      return true;
    }
    s.unreported = s.unreported.filter((d) => d.id !== id);
    if (s.report) s.report.deaths = s.report.deaths.filter((d) => d.id !== id);
    s.hunters = s.hunters.filter((h) => h !== id);
    if (s.phase === 'hunter' && s.hunters.length === 0) this.afterDeaths();
    return true;
  }

  /** Puts what would happen by the rules in front of the narrator. */
  propose(review, ids) {
    const s = this.state;
    const deaths = [];
    const add = (id, cause) => {
      if (!this.player(id)?.alive || deaths.some((d) => d.id === id)) return;
      deaths.push({ id, cause });
      if (s.lovers?.includes(id)) add(s.lovers.find((l) => l !== id), 'love');
    };
    for (const id of ids) if (id) add(id, review.kind);
    s.review = { ...review, deaths };
    this.enter('review', 0);
  }

  /** The narrator's word: these players die, whatever the rules suggested. */
  decide(ids) {
    const s = this.state;
    if (!this.narrated || s.phase !== 'review' || !Array.isArray(ids)) return false;
    const { deaths, tied, ...report } = s.review;
    s.report = { ...report, deaths: s.unreported };
    s.unreported = [];
    s.review = null;
    s.after = report.kind === 'night' ? 'day' : 'verdict';
    for (const id of new Set(ids)) {
      let cause = deaths.find((d) => d.id === id)?.cause ?? 'fate';
      // Nobody dies of a broken heart if the other one is spared.
      if (cause === 'love' && !s.lovers?.every((l) => ids.includes(l))) cause = 'fate';
      this.kill([id], cause, { lovers: false });
    }
    this.afterDeaths();
    return true;
  }

  callRunoff() {
    const s = this.state;
    if (s.phase !== 'review' || !s.review.tied) return false;
    const { tied, votes } = s.review;
    s.review = null;
    this.startRunoff(tied, votes);
    return true;
  }

  declareWinner(winner) {
    if (!this.running || !WINNERS.includes(winner)) return false;
    this.finish(winner);
    return true;
  }

  /** The narrator sees everything. */
  narratorView() {
    const s = this.state;
    const inGame = s.phase !== 'lobby';
    const { actors } = this;
    return {
      narrating: true,
      phase: s.phase,
      round: s.round,
      settings: s.settings,
      me: { id: null, name: null, role: null, alive: false },
      players: s.players.map((p) => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
        left: p.left,
        role: inGame ? p.role : s.given[p.id] ?? null,
        task: inGame ? this.promptFor(p.id)?.kind ?? null : null,
        choice: (inGame && s.choices[p.id]) || null,
      })),
      total: null,
      remaining: null,
      waiting: { done: actors.filter((p) => s.choices[p.id]?.done).length, of: actors.length },
      report: inGame ? s.report : null,
      review: inGame ? s.review : null,
      lovers: inGame ? s.lovers : null,
      hunter: s.phase === 'hunter' ? s.hunters[0] : null,
      winner: s.winner,
      suggestion: this.running ? this.findWinner() : null,
    };
  }

  mostFrequent(ids) {
    const top = leaders(ids).ids;
    if (top.length === 0) return null;
    return top[Math.floor(this.random() * top.length)];
  }

  // -------------------------------------------------------------- actions

  /**
   * What the player is asked right now, or null.
   * `kind` decides the wording, `targets` who can be tapped, `count` how many.
   */
  promptFor(id) {
    const s = this.state;
    const me = this.player(id);
    if (!me || !this.actors.includes(me)) return null;
    const everyone = this.alive.map((p) => p.id);
    const others = everyone.filter((p) => p !== id);
    switch (s.phase) {
      case 'roles':
      case 'day':
      case 'verdict':
        return { kind: 'ready', targets: [], count: 0 };
      case 'vote':
      case 'runoff':
        return { kind: 'vote', targets: others.filter((o) => s.candidates.includes(o)), count: 1, optional: true };
      case 'hunter':
        return { kind: 'shoot', targets: others, count: 1 };
      case 'night':
        return this.nightPrompt(me, everyone, others);
      case 'late':
        if (me.role === 'witch' && (s.potions.heal || s.potions.poison)) {
          return {
            kind: 'brew',
            targets: s.potions.poison ? others : [],
            count: 1,
            optional: true,
            canHeal: s.potions.heal,
            canPoison: s.potions.poison,
            victim: s.potions.heal ? s.night.victim : null,
          };
        }
        return { kind: 'trust', targets: others, count: 1, dream: true };
      default:
        return null;
    }
  }

  nightPrompt(me, everyone, others) {
    const s = this.state;
    if (me.role === 'werewolf') {
      const prey = others.filter((p) => this.player(p).role !== 'werewolf');
      return { kind: 'hunt', targets: prey, count: 1 };
    }
    if (me.role === 'seer') return { kind: 'see', targets: others, count: 1 };
    if (me.role === 'guard') {
      return { kind: 'guard', targets: everyone.filter((p) => p !== s.guarded), count: 1 };
    }
    if (me.role === 'cupid' && s.round === 1) return { kind: 'couple', targets: everyone, count: 2 };
    return { kind: 'suspect', targets: others, count: 1, dream: true };
  }

  /**
   * action: { targets: [id], done: boolean, heal: boolean, phase, round }
   * `phase` and `round` are optional. If given, an action that arrives after
   * the phase has changed is dropped.
   */
  act(id, action) {
    const s = this.state;
    if (!action || typeof action !== 'object') return false;
    if (action.phase !== undefined && action.phase !== s.phase) return false;
    if (action.round !== undefined && action.round !== s.round) return false;
    const prompt = this.promptFor(id);
    if (!prompt) return false;
    // The pack may change its mind until the night is over, others may not.
    const inPack = prompt.kind === 'hunt';
    if (s.choices[id]?.done && !inPack) return false;
    if (!action.done && !inPack) return false;

    const targets = Array.isArray(action.targets) ? [...new Set(action.targets)] : [];
    if (!targets.every((t) => prompt.targets.includes(t))) return false;
    const complete = targets.length === prompt.count || (prompt.optional && targets.length === 0);
    if (!complete) return false;

    const choice = { targets, done: Boolean(action.done) };
    if (prompt.dream) choice.dream = true;
    if (prompt.kind === 'brew') {
      const heal = Boolean(action.heal && prompt.victim);
      choice.brew = { heal, poison: targets[0] ?? null };
    }
    s.choices[id] = choice;
    if (prompt.kind === 'see') {
      s.seen.push({ by: id, round: s.round, id: targets[0], wolf: this.player(targets[0]).role === 'werewolf' });
    }
    this.advanceIfDone();
    return true;
  }

  // ---------------------------------------------------------------- views

  /** Everything this player may know, and nothing else. */
  viewFor(id) {
    const s = this.state;
    const me = this.player(id);
    if (!me) return null;
    const view = {
      phase: s.phase,
      round: s.round,
      settings: s.settings,
      me: { id, name: me.name, role: me.role, alive: me.alive },
      players: s.players.map((p) => this.playerFor(me, p)),
    };
    if (s.phase === 'lobby') return view;

    const { actors } = this;
    view.total = s.total;
    view.remaining = s.deadline ? Math.max(0, s.deadline - this.now()) : null;
    view.prompt = this.promptFor(id);
    view.choice = s.choices[id] ?? null;
    view.waiting = { done: actors.filter((p) => s.choices[p.id]?.done).length, of: actors.length };
    view.report = s.report;
    view.winner = s.winner;
    if (s.phase === 'review') view.reviewOf = s.review.kind;
    view.loveNews = s.phase === 'day' && s.round === 1 && s.players.some((p) => p.role === 'cupid');
    if (s.phase === 'runoff') view.firstVotes = s.firstVotes;
    if (s.phase === 'hunter') view.hunter = s.hunters[0];
    if (me.role === 'seer') view.seen = s.seen.filter((x) => x.by === id).map(({ by, ...x }) => x);
    if (s.lovers?.includes(id)) view.lover = s.lovers.find((l) => l !== id);
    if (s.phase === 'end') view.lovers = s.lovers;
    if (s.phase === 'night' && me.role === 'werewolf' && me.alive) {
      view.pack = this.alive
        .filter((p) => p.role === 'werewolf' && s.choices[p.id])
        .map((p) => ({ id: p.id, target: s.choices[p.id].targets[0], done: s.choices[p.id].done }));
    }
    return view;
  }

  playerFor(me, p) {
    const shown = { id: p.id, name: p.name, alive: p.alive };
    if (p.left) shown.left = true;
    if (this.knowsRole(me, p)) shown.role = p.role;
    return shown;
  }

  knowsRole(me, p) {
    const s = this.state;
    if (s.phase === 'lobby') return false;
    if (s.phase === 'end' || me === p) return true;
    if (me.role === 'werewolf' && p.role === 'werewolf') return true;
    // The dead see everything, but only once they have no shot left to fire.
    if (!me.alive && !s.hunters.includes(me.id)) return true;
    return !p.alive && s.settings.reveal;
  }
}

function leaders(ids) {
  const counts = new Map();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const votes = Math.max(0, ...counts.values());
  return { votes, ids: [...counts.keys()].filter((id) => counts.get(id) === votes) };
}

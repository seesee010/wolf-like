// The landscape at the top. It carries information:
// - every player is a house, and the light goes out when the player dies
// - the moon wanes and the sun sets as the time of a phase runs out

import { h, svg } from './dom.js';

const SKIES = {
  home: 'night',
  busy: 'night',
  sheets: 'night',
  sheet: 'day',
  lobby: 'day',
  roles: 'dusk',
  night: 'night',
  late: 'night',
  day: 'day',
  vote: 'dusk',
  runoff: 'dusk',
  hunter: 'dusk',
  verdict: 'dusk',
};
const REVIEW_SKIES = { night: 'night', vote: 'dusk' };
const SKY_COLORS = { night: '#0f1a3a', day: '#8fb4cf', dusk: '#463f73' };
const END_SKIES = { village: 'day', werewolves: 'night', lovers: 'dusk', nobody: 'night' };

const SHAPES = [
  // roof, wall, window, chimney x
  { roof: 'M2 22L20 5l18 17-3 3L20 11 5 25z', wall: 'M7 22L20 10l13 12v20H7z', chimney: 27 },
  { roof: 'M2 24L9 11h22l7 13-3 2H5z', wall: 'M6 23h28v19H6z', chimney: 11 },
  { roof: 'M6 19L20 2l14 17-3 3L20 8 9 22z', wall: 'M10 19L20 7l10 12v23H10z', chimney: 24 },
];

/** The bright part of the moon. 1 is a full moon, 0 a new moon. */
export function moonPath(light) {
  const r = 30;
  const k = Math.max(0, Math.min(1, light));
  const bulge = Math.abs(2 * k - 1) * r;
  const sweep = k > 0.5 ? 0 : 1;
  return `M32 2A${r} ${r} 0 0 0 32 62A${bulge.toFixed(2)} ${r} 0 0 ${sweep} 32 2z`;
}

function spruces(count, base, height) {
  let path = '';
  for (let i = 0; i <= count; i += 1) {
    // A fixed pattern, so the forest does not change between visits.
    const x = (i / count) * 800;
    const tall = height * (0.6 + 0.4 * Math.abs(Math.sin(i * 12.9)));
    const w = tall * 0.24;
    const y = base + 5 * Math.sin(i * 0.7);
    const [left, right, foot, top] = [x - w, x + w, y + 14, y - tall].map((v) => v.toFixed(1));
    path += `M${left} ${foot}L${x.toFixed(1)} ${top}L${right} ${foot}z`;
  }
  return path;
}

export class Scene {
  constructor(root) {
    this.title = h('h1', { id: 'phase' });
    this.clock = h('p', { class: 'clock', role: 'timer' });
    this.lit = svg('path', { class: 'moon-lit' });
    this.moon = svg(
      'svg',
      { class: 'moon', viewBox: '0 0 64 64', 'aria-hidden': 'true' },
      svg('circle', { class: 'moon-dark', cx: 32, cy: 32, r: 30 }),
      this.lit,
    );
    this.sun = h('div', { class: 'sun', 'aria-hidden': 'true' });
    this.houses = h('div', { class: 'houses', 'aria-hidden': 'true' });
    const land = svg(
      'svg',
      { class: 'land', viewBox: '0 0 800 300', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' },
      svg('path', { class: 'far', d: 'M0 190L70 128l48 34 92-92 62 66 40-28 86 82 74-98 58 54 46-34 74 74 60-52 90 74v112H0z' }),
      svg('path', { class: 'near', d: spruces(46, 226, 48) }),
      svg('path', { class: 'near', d: 'M0 226q200-26 400-6t400-8v88H0z' }),
      svg('path', { class: 'snow', d: 'M0 246q170-22 370-6t430-14v74H0z' }),
    );
    root.replaceChildren(
      this.moon,
      this.sun,
      land,
      this.houses,
      h('div', { class: 'sky-text' }, this.title, this.clock),
    );
    this.root = root;
    this.setTime(1);
  }

  /** @param {object|null} view  the player's view or a narrator's sheet, or null without a village */
  show(place, title, view) {
    const sky = SKIES[place] ?? (place === 'end' ? END_SKIES[view.winner] : REVIEW_SKIES[view.review?.kind ?? view.reviewOf]);
    document.documentElement.dataset.sky = sky;
    document.documentElement.dataset.place = place;
    document.querySelector('meta[name="theme-color"]').content = SKY_COLORS[sky];
    this.title.textContent = title;
    this.setHouses(view?.players ?? []);
  }

  setHouses(players) {
    const key = JSON.stringify(players.map((p) => [p.name, p.alive]));
    if (key === this.housesKey) return;
    this.housesKey = key;
    this.houses.dataset.many = players.length > 10;
    this.houses.replaceChildren(...players.map((p, i) => this.house(p, i)));
  }

  house(player, i) {
    const shape = SHAPES[(i * 7 + 1) % SHAPES.length];
    const picture = svg(
      'svg',
      { viewBox: '0 0 40 44' },
      svg('path', { class: 'chimney', d: `M${shape.chimney} 6h5v12h-5z` }),
      svg('path', { class: 'wall', d: shape.wall }),
      svg('path', { class: 'roof', d: shape.roof }),
      svg('path', { class: 'window', d: 'M13 25h6v8h-6zM21 25h6v8h-6z' }),
    );
    return h('div', { class: player.alive ? 'house' : 'house dark' }, picture, h('span', null, player.name));
  }

  /** @param {number} left  share of the time that is left, from 1 to 0 */
  setTime(left, text = '') {
    this.lit.setAttribute('d', moonPath(left));
    this.root.style.setProperty('--sunk', (1 - left).toFixed(3));
    if (this.clock.textContent !== text) this.clock.textContent = text;
  }
}

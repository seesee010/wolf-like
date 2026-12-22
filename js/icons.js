// One plain silhouette per role, drawn on a 48 x 48 grid.

import { svg } from './dom.js';

const PATHS = {
  werewolf: 'M7 4l11 9h12L41 4l1 17 3 6-9 5-5 11-7 2-7-2-5-11-9-5 3-6zM14 22l3 5 5 1zM34 22l-3 5-5 1zM21 37h6l-3 3z',
  villager: 'M24 5a9 9 0 110 18 9 9 0 010-18zM8 44c0-11 6-18 16-18s16 7 16 18z',
  seer: 'M2 24C8 14 15 9 24 9s16 5 22 15c-6 10-13 15-22 15S8 34 2 24zM24 14a10 10 0 100 20 10 10 0 000-20zM24 19a5 5 0 110 10 5 5 0 010-10z',
  witch: 'M17 4h14v4h-2v10l11 20c2 4 0 7-4 7H12c-4 0-6-3-4-7l11-20V8h-2zM18 28l-5 10h22l-5-10z',
  hunter: 'M23 3h3v6.3a15 15 0 0112.7 12.7H45v3h-6.3A15 15 0 0126 37.7V45h-3v-7.3A15 15 0 0110.3 25H3v-3h7.3A15 15 0 0123 9.3zM24.5 13a10.5 10.5 0 100 21 10.5 10.5 0 000-21zM24.5 20a3.5 3.5 0 110 7 3.5 3.5 0 010-7z',
  cupid: 'M24 43C10 32 4 25 4 16 4 9 9 5 14 5c4 0 8 2 10 6 2-4 6-6 10-6 5 0 10 4 10 11 0 9-6 16-20 27z',
  guard: 'M24 3l18 6v13c0 11-7 19-18 23C13 41 6 33 6 22V9zM24 9L12 13v9c0 8 4 13 12 17z',
};

export function roleIcon(role) {
  return svg(
    'svg',
    { class: 'icon', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    svg('path', { d: PATHS[role], 'fill-rule': 'evenodd' }),
  );
}

import type Battle from '../scenes/Battle';
import { drop } from './drops';
export const SCROLL_MAX = 10;
const CHANCE = { box: 0.30, green: 0.20, red: 0.36, boss: 1 };
/** 판당 획득 총량(보유+소모+바닥) SCROLL_MAX개. 미드랍마다 +5%p, 8회째 확정. 보스 외에는 직전 드랍 32초 뒤부터 */
export function rollScroll(s: Battle, from: keyof typeof CHANCE, x: number, y: number, rnd = Math.random()) {
  if (s.scrolls + s.scrollsUsed + s.pickups.filter(p => p.kind === 'scroll').length >= SCROLL_MAX) return;
  if (from !== 'boss') {
    if (s.time_ < s.scrollAt) return;
    if (s.scrollMiss < 7 && rnd >= CHANCE[from] + s.scrollMiss * 0.05) { s.scrollMiss++; return; }
  }
  s.scrollMiss = 0; s.scrollAt = s.time_ + 32;
  drop(s, 'scroll', x, y);
}

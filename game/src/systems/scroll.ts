import type Battle from '../scenes/Battle';
import { drop } from './drops';
export const SCROLL_MAX = 4;
const CHANCE = { box: 0.22, green: 0.14, red: 0.28, boss: 1 };
/** 판당 획득 총량(보유+소모+바닥) SCROLL_MAX개. 미드랍마다 +4%p, 12회째 확정. 보스 외에는 직전 드랍 60초 뒤부터 */
export function rollScroll(s: Battle, from: keyof typeof CHANCE, x: number, y: number, rnd = Math.random()) {
  if (s.scrolls + s.scrollsUsed + s.pickups.filter(p => p.kind === 'scroll').length >= SCROLL_MAX) return;
  if (from !== 'boss') {
    if (s.time_ < s.scrollAt) return;
    if (s.scrollMiss < 11 && rnd >= CHANCE[from] + s.scrollMiss * 0.04) { s.scrollMiss++; return; }
  }
  s.scrollMiss = 0; s.scrollAt = s.time_ + 60;
  drop(s, 'scroll', x, y);
}

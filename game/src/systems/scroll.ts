import type Battle from '../scenes/Battle';
import { drop } from './drops';
export const SCROLL_MAX = 10;
const CHANCE = { box: 0.48, green: 0.34, red: 0.52, boss: 1 };
const totalScrolls = (s: Battle) => s.scrolls + s.scrollsUsed + s.pickups.filter(p => p.kind === 'scroll').length;
/** 누적 획득이 sec초당 1개 페이싱보다 뒤처졌는지 */
const behind = (s: Battle, sec: number) => totalScrolls(s) < Math.min(SCROLL_MAX, Math.floor(s.time_ / sec));
/** 판당 획득 총량(보유+소모+바닥) SCROLL_MAX개. 미드랍마다 +10%p, 4회째 확정. 보스 외에는 직전 드랍 20초 뒤부터. 44초 페이싱에 뒤처지면 즉시 확정 */
export function rollScroll(s: Battle, from: keyof typeof CHANCE, x: number, y: number, rnd = Math.random()) {
  if (totalScrolls(s) >= SCROLL_MAX) return;
  if (from !== 'boss' && !behind(s, 44)) {
    if (s.time_ < s.scrollAt) return;
    if (s.scrollMiss < 3 && rnd >= CHANCE[from] + s.scrollMiss * 0.10) { s.scrollMiss++; return; }
  }
  s.scrollMiss = 0; s.scrollAt = s.time_ + 20;
  drop(s, 'scroll', x, y);
}
/** 안전장치: 48초당 1개(8분에 10개)에 뒤처지면 일반 적 처치 시 확정 드랍 */
export function paceScroll(s: Battle, x: number, y: number) {
  if (!behind(s, 48)) return;
  s.scrollMiss = 0; s.scrollAt = s.time_ + 16;
  drop(s, 'scroll', x, y);
}

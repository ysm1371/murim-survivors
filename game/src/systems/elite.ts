import W from '../data/waves.json';

/** 0 일반 · 1 녹색 정예 · 2 혈마 정예 · 3 흑색 마기(무한 후반) */
export type EliteTier = 0 | 1 | 2 | 3;
const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));

/** [녹색, 붉은색, 흑마기] 등장 확률 */
export function eliteOdds(t: number, endless: boolean, sura: boolean): [number, number, number] {
  const green = sura ? (t < 30 ? 0 : lerp(0.12, 0.25, (t - 30) / 390)) : t < 150 ? 0 : lerp(0.03, 0.12, (t - 150) / 450);
  const red = sura ? (t < 210 ? 0 : lerp(0.06, 0.12, (t - 210) / 210)) : t < 480 ? 0 : 0.03;
  if (!endless) return [green, red, 0];
  // 흑마기: 무한 모드 후반 전용. 늘어난 만큼 붉은색에서 차감
  const from = sura ? 660 : 900, to = sura ? 1020 : 1320;
  const black = t < from ? 0 : lerp(sura ? 0.08 : 0.05, sura ? 0.35 : 0.3, (t - from) / (to - from));
  const start = W.bossAt, mid = sura ? 720 : 960, late = sura ? 1020 : 1320;
  if (t < mid) { const k = (t - start) / (mid - start); return [lerp(green, 0.45, k), Math.max(0, lerp(red, 0.4, k) - black), black]; }
  const k = (t - mid) / (late - mid);
  return [lerp(0.45, 0.03, k), Math.max(0, lerp(0.4, 0.95, k) - black), black];
}
export function rollElite(t: number, endless: boolean, sura: boolean, r = Math.random()): EliteTier {
  const [g, red, black] = eliteOdds(t, endless, sura);
  return r < black ? 3 : r < black + red ? 2 : r < black + red + g ? 1 : 0;
}

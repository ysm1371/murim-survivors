import W from '../data/waves.json';

/** 0 일반 · 1 녹색 정예 · 2 혈마 정예 · 3 흑색 마기(예약) */
export type EliteTier = 0 | 1 | 2 | 3;
const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));

/** [녹색, 붉은색] 등장 확률 */
export function eliteOdds(t: number, endless: boolean, sura: boolean): [number, number] {
  const green = sura ? (t < 30 ? 0 : lerp(0.12, 0.25, (t - 30) / 270)) : t < 150 ? 0 : lerp(0.03, 0.12, (t - 150) / 450);
  const red = sura ? (t < 150 ? 0 : lerp(0.06, 0.12, (t - 150) / 150)) : t < 480 ? 0 : 0.03;
  if (!endless) return [green, red];
  const start = W.bossAt, mid = sura ? 600 : 960, late = sura ? 900 : 1320;
  if (t < mid) { const k = (t - start) / (mid - start); return [lerp(green, 0.45, k), lerp(red, 0.4, k)]; }
  const k = (t - mid) / (late - mid);
  return [lerp(0.45, 0.03, k), lerp(0.4, 0.95, k)];
}
export function rollElite(t: number, endless: boolean, sura: boolean, r = Math.random()): EliteTier {
  const [g, red] = eliteOdds(t, endless, sura);
  return r < red ? 2 : r < red + g ? 1 : 0;
}

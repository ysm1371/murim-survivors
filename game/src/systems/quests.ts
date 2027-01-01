import Q from '../data/quests.json';
import META from '../data/meta.json';
import ITEMS from '../data/items.json';
import { load, persist } from './save';

const up = (k: string, v: number) => { const s = load().stats; s[k] = Math.max(s[k] ?? 0, Math.floor(v)); };
const pick = (avoid: string[]) => { const l = Q.bounties.filter(b => !avoid.includes(b.id) && (!('need' in b) || load().cleared.length > 0)); return { id: l[Math.floor(Math.random() * l.length)].id, n: 0 }; };
/** 저장에서 알 수 있는 진행도 반영 + 현상금 3칸 채우기 */
export function syncQuests() {
  const s = load();
  for (const id of s.cleared) up(id, 1);
  up('sura', s.suraCleared.length); up('reinc', s.reincarnations); up('costume', s.costumes.unlocked.filter(c => c !== 'default').length);
  up('elixir', Object.values(s.elixirBought).reduce((a, b) => a + b, 0));
  up('merge', s.codex.length); up('realm', s.realm);
  up('enhance', Math.min(ITEMS.enhance.max, Math.max(0, ...s.equipment.map(i => i.level))));
  up('mastery', Object.values(s.mastery).filter(v => v >= META.mastery.tiers[1].at).length);
  while (s.bounties.length < 3) s.bounties.push(pick(s.bounties.map(b => b.id)));
  persist();
}
export interface Tally { crit: number; brk: number; boss: number; move: number; well: number; siphon: number; raid: number; eboss: number; suraWin?: number; level?: number; merges?: number; ults?: number; endless?: boolean; stage?: string }
/** 판 종료 정산 (저장은 호출한 쪽) */
export function record(run: Tally & { kills: number; seconds: number; silver: number }) {
  const { endless, stage, ...nums } = run;
  const s = load(), add = { ...nums, long: run.seconds >= 180 ? 1 : 0 } as unknown as Record<string, number>;
  const sum = (k: string, v: number) => { s.stats[k] = (s.stats[k] ?? 0) + Math.floor(v); };
  sum('move', run.move);
  up('level', run.level ?? 0); up('run_kills', run.kills); up('run_merges', run.merges ?? 0);
  // 환생 전용 의뢰는 환생 이후의 기록만 누적
  if (s.reincarnations >= 1) {
    sum('r_kills', run.kills);
    if (stage === 'namgung' || stage === 'hwasan') sum(`r_${stage}`, run.boss);
    if ((run.ults ?? 0) >= 2) up('r_ult2', 1);
    if (endless) up('r_endless', run.seconds);
  }
  s.stats.kills = (s.stats.kills ?? 0) + run.kills;
  s.stats.well = (s.stats.well ?? 0) + run.well;
  up('time', run.seconds);
  s.stats.siphon = (s.stats.siphon ?? 0) + run.siphon;
  s.stats.bosses = (s.stats.bosses ?? 0) + run.boss;
  for (const b of s.bounties) {
    const def = Q.bounties.find(d => d.id === b.id) as { key?: string } | undefined;
    b.n += Math.floor(add[def?.key ?? b.id] ?? 0);
  }
}
export interface Row { key: string; name: string; info: string; n: number; goal: number; silver: number; stones: number; neigong: number; ready: boolean; claimed: boolean; reinc?: boolean }
const row = (key: string, d: { name: string; goal: number; silver: number; stones: number; neigong: number }, n: number, info: string, claimed = false): Row =>
  ({ ...d, key, info, n: Math.min(d.goal, n), ready: !claimed && n >= d.goal, claimed });
const order = (l: Row[]) => l.sort((a, b) => Number(b.ready) - Number(a.ready) || Number(a.claimed) - Number(b.claimed));
export function bountyRows() {
  return order(load().bounties.map(b => row(b.id, Q.bounties.find(d => d.id === b.id)!, b.n, '반복 현상금')));
}
/** 계열마다 아직 받지 않은 첫 단계만 표시 */
export function chainRows() {
  const s = load();
  return order(Q.chains.filter(c => !('reinc' in c) || s.reincarnations >= 1).map(c => {
    const i = c.stages.findIndex(d => !s.quests[d.id]?.claimed), at = i < 0 ? c.stages.length - 1 : i;
    const d = c.stages[at] as (typeof c.stages)[number] & { metric?: string };
    return { reinc: 'reinc' in c, ...row(d.id, d, s.stats[d.metric ?? c.metric] ?? 0, `${at + 1}/${c.stages.length}단계${(d as { tp?: number }).tp ? ` · 특성 +${(d as { tp?: number }).tp}P` : ''}`, i < 0) };
  }));
}
export const readyCount = () => [...bountyRows(), ...chainRows()].filter(r => r.ready).length;
export function claim(key: string, repeat: boolean) {
  const s = load(), r = (repeat ? bountyRows() : chainRows()).find(x => x.key === key);
  if (!r?.ready) return;
  s.silver += r.silver; s.stones += r.stones; s.neigong += r.neigong; s.honwondan += (r as { honwon?: number }).honwon ?? 0;
  if (repeat) s.bounties[s.bounties.findIndex(b => b.id === key)] = pick(s.bounties.map(b => b.id));
  else s.quests[key] = { n: r.goal, claimed: true };
  persist();
}

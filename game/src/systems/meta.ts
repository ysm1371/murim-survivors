import { worn } from './costumes';
import { realmLuck } from './levels';
import { BIG_REALMS, earnedPoints } from './save';
import { sfx } from './audio';
import META from '../data/meta.json';
import D from '../data/game.json';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import { load, persist, type Item } from './save';
import ITEMS from '../data/items.json';
import { addRandomItem, equipBonus } from './items';
import { record, syncQuests, type Tally } from './quests';

const M = META.mastery, R = META.realm;
export const realmName = (realm: number) => `${R.names[Math.floor((realm - 1) / 3)]} ${R.stages[(realm - 1) % 3]}`;
export const breakCost = (realm: number) => R.costPer * realm;
export const breakPoints = (realm: number) => META.points.realm + (Math.floor((realm + 1) / 6) - Math.floor(realm / 6)) + (BIG_REALMS.includes(realm + 1) ? META.points.big : 0);
export const TRAIT_CAP = META.traits.flatMap(t => t.stats).reduce((n, x) => n + x.max, 0);
export const freePoints = () => { const s = load(); return Math.max(0, Math.min(TRAIT_CAP, earnedPoints(s)) - Object.values(s.traits).reduce((a, b) => a + b, 0)); };

export const REINC_REALM = 12;
export const karmaFor = (realm: number) => realm >= R.max ? 3 : realm >= 18 ? 2 : realm >= REINC_REALM ? 1 : 0;
export function reincarnate() {
  const s = load(), g = karmaFor(s.realm);
  if (!g) return false;
  s.karma += g; s.reincarnations++; s.realm = 1; s.neigong = 0; s.traits = {}; s.elixirBought = {}; persist();
  return true;
}
export function breakthrough() {
  const s = load();
  if (s.realm >= R.max || s.neigong < breakCost(s.realm)) return false;
  s.neigong -= breakCost(s.realm); s.realm++; persist(); sfx('level');
  return true;
}
export function invest(id: string) {
  const s = load(), stat = META.traits.flatMap(t => t.stats).find(x => x.id === id)!;
  if (freePoints() <= 0 || (s.traits[id] ?? 0) >= stat.max) return;
  s.traits[id] = (s.traits[id] ?? 0) + 1; persist();
}
export function resetTraits() { load().traits = {}; persist(); }

/** 출격 시점의 영구 특성 → 전투 스탯 */
export function combatStats() {
  const { realm, traits: t, karma } = load(), eq = equipBonus();
  const v = (id: string) => (t[id] ?? 0) * META.traits.flatMap(x => x.stats).find(x => x.id === id)!.per;
  const c = worn().stats;
  const out = {
    dmg: (1 + (v('dmg') + eq.dmg) / 100) * (1 + karma * 0.08), hp: D.player.hp + v('hp') + eq.hp, crit: D.player.crit + (v('crit') + eq.crit) / 100,
    atkSpeed: 1 + v('atkSpeed') / 100, cdr: 1, area: 1 + v('area') / 100,
    move: 1 + (v('move') + eq.move) / 100, dashCd: 1 - v('dashCd') / 100,
    magnet: D.player.magnet * (1 + v('magnet') / 100), silver: (1 + v('silver') / 100) * (1 + karma * 0.15), rerolls: D.growth.rerolls + v('reroll'), luck: v('luck') / 100 + realmLuck(realm), critDmg: c.critDmg ?? 0, armorPen: v('armorPen') / 100,
  };
  out.dmg *= 1 + (c.dmg ?? 0); out.hp = Math.round(out.hp * (1 + (c.hp ?? 0))); out.move += c.move ?? 0; out.crit += c.crit ?? 0;
  out.dashCd *= 1 - (c.dashCd ?? 0); out.area *= 1 + (c.area ?? 0); out.cdr *= 1 - (c.cdr ?? 0);
  return out;
}

export const tierOf = (points: number) => M.tiers.reduce((tier, x, i) => points >= x.at ? i : tier, 0);

/** 합성 무공은 재료 중 공격 무공에 숙련도가 쌓임 */
export const activeIds = (id: string) => {
  const merge = MERGES.find(m => m.id === id);
  return (merge ? merge.mats : [id]).filter(x => SKILLS.find(k => k.id === x)?.act);
};

export interface Mastery { dmg: number; cd: number; hits: number; passive: number }
/** 출격 시점의 숙련도 보상 (무공 id별) */
export function masteryBonus(): Record<string, Mastery> {
  const have = load().mastery;
  return Object.fromEntries([...SKILLS, ...MERGES].map(({ id }) => {
    const merge = MERGES.some(m => m.id === id), act = activeIds(id);
    // 심법 2종 합성은 공격 재료가 없으므로 재료 전체의 숙련도를 반영
    const mObj = MERGES.find(m => m.id === id);
    const ids = act.length ? act : mObj ? mObj.mats : [id];
    const tier = Math.max(0, ...ids.map(x => tierOf(have[x] ?? 0)));
    return [id, {
      dmg: (tier >= 1 ? M.damage : 1) * (merge && tier >= 3 ? M.mergeMaxDamage : 1),
      cd: tier >= 2 ? M.cooldown : 1, hits: tier >= 3 ? 1 : 0,
      passive: M.passive[tierOf(have[id] ?? 0)],
    }];
  }));
}

export interface Run extends Tally { neigongMult?: number; sura?: boolean; kills: number; seconds: number; silver: number; stones: number; jiangshi: number; killsBy: Record<string, number>; bossBy: Record<string, number>; passiveSec: Record<string, number>; bonusNeigong?: number }
export interface Reward { neigong: number; silver: number; stones: number; mastery: Record<string, number>; item?: Item }

/** 보스 격파 즉시 클리어·다음 지역 해금을 저장 (무한 생존 중 앱이 닫혀도 유지) */
export function markCleared(stage: string) {
  const s = load();
  if (!s.cleared.includes(stage)) s.cleared.push(stage);
  syncQuests();
}

/** 판 종료 정산 후 즉시 저장 (승패 무관 전액) */
export function settle(run: Run, clearedStage?: string): Reward {
  const s = load(), mastery: Record<string, number> = {};
  const add = (id: string, n: number) => { if (n > 0) mastery[id] = (mastery[id] ?? 0) + n; };
  for (const [src, n] of Object.entries(run.killsBy)) for (const id of activeIds(src)) add(id, n);
  const boss: Record<string, number> = {};
  for (const [src, n] of Object.entries(run.bossBy)) for (const id of activeIds(src)) boss[id] = (boss[id] ?? 0) + n;
  for (const [id, n] of Object.entries(boss)) add(id, Math.floor(n / M.bossDmgPer));
  for (const [id, sec] of Object.entries(run.passiveSec)) add(id, Math.floor(sec / 60) * M.passivePerMin);
  const reward: Reward = {
    neigong: Math.floor((run.neigongMult ?? 1) * (1 + s.karma * 0.2) * (Math.floor(run.kills / META.neigong.killDiv + run.seconds / 60 * META.neigong.perMin) + (run.bonusNeigong ?? 0))),
    silver: Math.floor(run.silver), stones: run.stones, mastery,
  };
  s.neigong += reward.neigong; s.silver += reward.silver; s.stones += reward.stones;
  for (const [id, n] of Object.entries(mastery)) s.mastery[id] = (s.mastery[id] ?? 0) + n;
  if (clearedStage && !s.cleared.includes(clearedStage)) s.cleared.push(clearedStage);
  record(run);
  // 보스 처치(승리) 시 장비 1개 확정
  if (clearedStage) reward.item = addRandomItem(run.sura ? ITEMS.bossWeights.map((n, i) => n * (1 + i)) : ITEMS.bossWeights);
  syncQuests();
  return reward;
}

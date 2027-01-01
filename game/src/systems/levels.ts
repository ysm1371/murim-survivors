import L from '../data/levels.json';
import META from '../data/meta.json';
import SKILLS from '../data/skills.json';
import D from '../data/game.json';
import W from '../data/waves.json';
import { load } from './save';

const passed = (list: number[], realm: number) => list.filter(r => realm >= r).length;
/** 경지 보너스: 보유 스킬 레벨 +N */
export const realmPlus = (realm: number) => passed(META.unlock.plus, realm);
/** 공격 무공(기초·합성) 만렙: 기본 + 경지 해방 */
export const activeMaxLevel = (realm = load().realm) => D.growth.maxLevel + passed(META.unlock.maxUp, realm);
export const maxOf = (id: string, realm = load().realm) => SKILLS.some(k => k.id === id && !k.act) ? D.growth.passiveMaxLevel : activeMaxLevel(realm);
export const mergeLevelOf = (realm = 1) => Math.max(4, D.growth.mergeLevel - passed(META.unlock.mergeDown, realm));
/** 경지 해방: 출격 시 운 가산 (0.2 = +20%) */
export const realmLuck = (realm: number) => passed(META.unlock.luckUp, realm) * 0.2;
/** "Lv.4/9 (기본2+경지2)" */
export const lvText = (id: string, level: number, plus: number) => `Lv.${level}/${maxOf(id)}${plus ? ` (기본${level - plus}+경지${plus})` : ''}`;

const at = (table: number[], level: number) => table[Math.min(table.length, Math.max(1, Math.round(level))) - 1];
/** 희귀도로 더 얻은 위력 (일반 카드만 고르면 0). 레벨이 오를 때 줄지 않음 */
const bonus = (o: { level: number; power: number }) => o.power - (1 + 0.2 * (o.level - 1));
export const hitsOf = (level: number) => 1 + passed(L.hitsAt, level);
/** 타격 1회 위력(레벨이 올라도 줄지 않음) / 한 번 시전의 총 위력 */
export const hitPower = (o: { level: number; power: number }) => at(L.hit, o.level) + bonus(o);
export const totalPower = (o: { level: number; power: number }) => hitPower(o) * hitsOf(o.level);
export const passivePower = (o: { level: number; power: number }) => at(L.passive, o.level) + bonus(o);
/** 레벨업 쿨감은 표의 35%만 반영 */
const softCd = (v: number) => 1 - (1 - v) * 0.35;
export const levelCd = (level: number) => softCd(at(L.cd, level));
export const levelArea = (level: number) => at(L.area, level);
/** 만천화우 중독 초당 배율: Lv.1 65% → Lv.8 150%, Lv.10 약 174% */
export const venomRate = (level: number) => 0.65 + 0.85 * Math.min(9, level - 1) / 7;
/** 합성 무공 위력: 재료 평균 레벨 + 재료의 희귀도 보너스 평균 */
export const mergePower = (mats: { level: number; power: number }[]) => {
  const n = mats.length || 1, level = mats.reduce((a, o) => a + o.level, 0) / n;
  return L.merge.base + L.merge.per * (level - L.merge.from) + mats.reduce((a, o) => a + bonus(o), 0) / n;
};

export interface MergeStats { damage: number; cd: number; area: number; count: number }
/** 합성 무공 성장식 (전투·선택 카드·상세창 공용). power는 합성 시점의 재료 위력 */
export function mergeStats(m: { damage: number; count: number; per?: number; perLevel?: number; max?: number }, o: { level: number; power: number; extra?: number; boost?: number }, extra = 0): MergeStats {
  const F = L.fusion;
  return { damage: m.damage * o.power * at(F.hit, o.level), cd: softCd(at(F.cd, o.level)) * (1 - Math.min(0.2, 0.03 * (o.boost ?? 0))), area: at(F.area, o.level) * (1 + Math.min(0.3, 0.05 * (o.boost ?? 0))), count: Math.min(m.max ?? Infinity, m.count
    // perLevel이 있으면 구간(countAt) 대신 매 레벨 고정 증가
    + (m.perLevel ? m.perLevel * (o.level - 1) : passed(F.countAt, o.level) * (m.per ?? 1))
    + (extra + (o.extra ?? 0)) * (m.per ?? 1)) };
}

const ease = (r: number[], t: number) => r[0] + (r[1] - r[0]) * Math.min(1, Math.max(0, t / W.hard.ramp));
export const mode = { sura: false };
/** 우물 회복 비율: 일반 10분·수라 7분부터 분당 +1.5%p·+2%p, 최대 45% */
export const wellHeal = (t: number) => Math.min(0.45, D.well.heal + Math.max(0, t / 60 - (mode.sura ? 7 : 10)) * (mode.sura ? 0.02 : 0.015));
/** 한 번에 받는 피해 상한(최대 체력 비율): 종결 전 25%(최소 4대), 일반 22분·수라 17분 이후 34%(최소 3대) */
export const hitCap = (t: number) => t >= (mode.sura ? 1020 : 1320) ? 0.34 : 0.25;
export const maxLv = () => mode.sura ? 70 : 75;
/** 시간·무한 생존에 따른 적 배율. 10분 이후에는 매 분 단계가 오름 */
export function difficulty(t: number, endless: boolean) {
  const E = W.endless, n = endless ? Math.floor(Math.max(0, t - W.bossAt) / 60) + 1 : 0;
  const x = (m: number) => mode.sura ? m : 1;
  // 종결 구간: 일반 22분 · 수라 17분부터 공격력이 급등해 판이 끝남
  const over = endless ? Math.max(0, n - (mode.sura ? 10 : 12)) : 0;
  const wall = over ? 2.5 * Math.pow(1.3, over - 1) : 1;
  return {
    step: n,
    hp: x(2) * (1 + E.hp * n + E.hp2 * n * n),
    // 무한 구간은 분이 지날수록 가파르게 상승 (방치 방지)
    atk: x(1.8) * ease(W.hard.atk, t) * (1 + E.atk * n) * (1 + 0.02 * n * n) * wall,
    speed: x(1.25) * ease(W.hard.speed, t) * Math.min(E.speedMax, 1 + E.speed * n),
    rate: x(1.8) * ease(W.hard.rate, t) * (1 + E.rate * n),
    cap: Math.min(E.capMax, W.max + E.cap * n),
  };
}
/** 강화 보스: 15:00부터 5분마다. tier 1, 2, 3… */
export const bossTier = (t: number) => Math.max(1, Math.floor((t - W.bossAt) / W.endless.bossEvery));
export const nextBossAt = (t: number) => W.bossAt + W.endless.bossEvery * (Math.floor(Math.max(0, t - W.bossAt) / W.endless.bossEvery) + 1);

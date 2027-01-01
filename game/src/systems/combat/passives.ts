// 심법 계산·효과: Battle의 siphon() · passive() · syncFrost() · hurt()가 위임
import SKILLS from '../../data/skills.json';
import type Battle from '../../scenes/Battle';
import type { Sprite } from '../../scenes/Battle';
import { passivePower } from '../levels';

export function passiveValue(s: Battle, id: string): number {
  const k = SKILLS.find(x => x.id === id);
  if (!k?.value) return 0; // 미등록·수치 없는 심법
  const base = k.value, mastery = s.mastery[id]?.passive ?? 1;
  return s.owned.reduce((sum, o) => sum + base * mastery * ((!o.reserve && o.id === id ? passivePower(o) : 0) + (o.inherit?.[id] ?? 0)), 0);
}
export function siphon(s: Battle) {
  const p = s.passive('blood_siphon');
  if (!p) return;
  // 직접 보유 레벨과 합성 내장 레벨 중 최댓값 (inheritLv 없는 구/수련장 데이터는 Lv.5 취급)
  const lv = Math.max(1, ...s.owned.map(x => Math.max(x.id === 'blood_siphon' && !x.reserve ? x.level : 0, x.inheritLv?.blood_siphon ?? (x.inherit?.blood_siphon ? 5 : 0))));
  if (++s.siphonN < Math.max(8, Math.round(25 - 3.4 * (lv - 1))) || s.time_ < s.siphonAt) return;
  s.tally.siphon++; s.siphonN = 0; s.siphonAt = s.time_ + 2.5;
  s.sustain(s.stats.hp * p);
}
/** 현빙심결: 최대 체력 보너스를 현재 레벨에 맞춤 */
export function syncFrost(s: Battle) {
  const base = s.stats.hp - s.frostAdd, add = Math.round(base * Math.min(0.15, s.passive('frost_heart'))), d = add - s.frostAdd;
  if (d) { s.stats.hp += d; s.hp = Math.min(s.stats.hp, s.hp + Math.max(0, d)); s.frostAdd = add; }
}
/** 현빙심결 보호막: 피격 시도 시 3초에 한 번 주변 적 둔화 (무적·점프 판정보다 먼저) */
export function frostGuard(s: Battle) {
  if (s.passive('frost_heart') && s.time_ >= s.frostAt) {
    s.frostAt = s.time_ + 3;
    for (const f of s.foes.getChildren() as Sprite[]) if (Math.hypot(f.x - s.hero.x, f.y - s.hero.y) <= 90) f.setData('chill', 2);
  }
}

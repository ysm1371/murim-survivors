import D from '../data/game.json';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import STAGES from '../data/stages.json';
import { levelCd, mergeStats } from './levels';
import { buffMods } from './combat/buffs';
import type Battle from '../scenes/Battle';

/** 혈기 버프의 공속 배율 (버프가 없으면 1) */
export const orbHaste = (s: Battle) => s.buff > 0 ? 1 + (STAGES.find(x => x.id === s.stage)!.orb?.atkSpeed ?? 0) : 1;

/** 무공 재사용 시간: 레벨 · 특성 · 숙련도 · 혈기 */
export function cooldownOf(s: Battle, id: string, level = s.owned.find(o => o.id === id)?.level ?? 1, buffed = true, boost = s.owned.find(o => o.id === id)?.boost) {
  const m = MERGES.find(m => m.id === id);
  const base = m ? m.cooldown * mergeStats(m, { level, power: 1, boost }).cd : SKILLS.find(k => k.id === id)!.cooldown! * levelCd(level);
  const entry = (m ?? SKILLS.find(k => k.id === id)!) as { cooldown?: number; fixedCd?: boolean };
  // 고정 쿨: 공속·쿨감·청허·숙련도·혈기 전부 무시 (cdMult는 수련장 전용)
  if (entry.fixedCd) return entry.cooldown! * s.cdMult;
  const g = s.passive('gale_haste'), bm = buffed ? buffMods(s) : null;
  // 전역 하한: 기본 쿨타임의 65% (파천 활성 중에는 52%)
  const floor = entry.cooldown! * (bm ? bm.cdFloor : 0.65);
  return Math.max(floor, base / (1 + g) * s.stats.cdr * s.mastery[id].cd / ((s.stats.atkSpeed + (bm ? bm.atkSpeed : 0)) * (buffed ? orbHaste(s) : 1))) * s.cdMult;
}

/** 대시 재사용 시간. flash(유성일섬)가 있으면 모든 감소 적용 후 ×1.65, 최소 2.2초 */
export function dashCooldown(s: Battle, flash = s.owned.find(o => o.id === 'meteor_flash') as { level: number; power: number } | undefined, buffed = true) {
  // 합성 전 미리보기에서는 재료 초상비가 그대로 내장되므로 passive 합계가 같음
  const base = D.player.dashCooldown * s.stats.dashCd * (1 - Math.min(0.5, s.passive('light_step') * 1.25));
  const move = buffed ? buffMods(s).moveCdMult : 1;
  if (!flash) return base * move * s.cdMult;
  const m = MERGES.find(m => m.id === 'meteor_flash')!;
  const cd = base * m.dashPenalty! * mergeStats(m, flash).cd / (buffed ? orbHaste(s) : 1);
  return Math.max(m.dashMin!, cd) * move * s.cdMult;
}

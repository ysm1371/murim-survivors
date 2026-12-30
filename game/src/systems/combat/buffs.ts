// 고정 쿨 버프 무공: 지속(on) → 공백(off) 상태와 보정치 집계
import type Battle from '../../scenes/Battle';

export interface SkillBuff { on: number; off: number; level: number }

/** 레벨별 지속시간(초). 고정 쿨 12초 기준 */
const DUR = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 10.0, 12.0];
export const buffDuration = (level: number) => DUR[Math.min(DUR.length, Math.max(1, Math.round(level))) - 1];

export function triggerSkillBuff(s: Battle, id: string, level: number, cd = 12) {
  const dur = Math.min(cd, buffDuration(level));
  s.skillBuffs[id] = { on: dur, off: Math.max(0, cd - dur), level };
}

export function updateBuffs(s: Battle, dt: number) {
  for (const [id, b] of Object.entries(s.skillBuffs)) {
    const o = s.owned.find(o => o.id === id);
    if (!o || o.reserve || (b.on <= 0 && b.off <= 0)) { delete s.skillBuffs[id]; continue; }
    if (b.on > 0) {
      const over = Math.max(0, dt - b.on);
      b.on = Math.max(0, b.on - dt);
      b.off = Math.max(0, b.off - over);
    } else b.off = Math.max(0, b.off - dt);
  }
}

/** 현재 활성/공백기 보정치 */
export function buffMods(s: Battle) {
  const m = { dmgMult: 1, crit: 0, critDmg: 0, atkSpeed: 0, cdFloor: 0.65, moveCdMult: 1 };
  const rank = (level: number) => Math.min(9, Math.max(0, level - 1)) / 9;
  const aura = s.skillBuffs.cheonsal_aura, gates = s.skillBuffs.eight_gates;
  if (aura) {
    const t = rank(aura.level);
    if (aura.on > 0) { m.dmgMult *= 1 + (0.20 + 0.18 * t); m.critDmg += 0.25 + 0.20 * t; }
    else if (aura.off > 0) m.dmgMult *= 0.92;
  }
  if (gates) {
    const t = rank(gates.level);
    if (gates.on > 0) { m.crit += 0.14 + 0.12 * t; m.atkSpeed += 0.15 + 0.13 * t; m.cdFloor = Math.min(m.cdFloor, 0.52); }
    else if (gates.off > 0) m.moveCdMult *= 1.20;
  }
  return m;
}

/** HUD 상태 글자 */
export function buffStatus(s: Battle): string {
  return ([['cheonsal_aura', '천살'], ['eight_gates', '파천']] as const).flatMap(([id, name]) => {
    const b = s.skillBuffs[id];
    if (b?.on > 0) return [`${name} ${Math.ceil(b.on)}초`];
    if (b?.off > 0) return [`${name} 공백 ${Math.ceil(b.off)}초`];
    return [];
  }).join(' · ');
}

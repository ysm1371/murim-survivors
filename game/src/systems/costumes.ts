import { load, persist } from './save';

type Stat = 'dmg' | 'hp' | 'move' | 'crit' | 'dashCd' | 'critDmg' | 'area' | 'cdr';
export const COSTUMES: { id: string; name: string; price: number; tint: number; need: string; desc: string; stats: Partial<Record<Stat, number>> }[] = [
  { id: 'default', name: '무명 협객', price: 0, tint: 0x9fd8ff, need: '기본', desc: '보너스 없음', stats: {} },
  { id: 'orthodox', name: '정파 검객', price: 1200, tint: 0x8fe8d0, need: '1지역 보스', desc: '피해+8% 체력+10%', stats: { dmg: 0.08, hp: 0.1 } },
  { id: 'assassin', name: '암영 자객', price: 1800, tint: 0x9a6fd0, need: '처치 2000이면 무료', desc: '이속+8% 치명+5% 대시쿨-6%', stats: { move: 0.08, crit: 0.05, dashCd: 0.06 } },
  { id: 'demonic', name: '천마 교도', price: 0, tint: 0xe0435a, need: '3지역 보스/처치 5000', desc: '피해+10% 치명피해+15%', stats: { dmg: 0.1, critDmg: 0.15 } },
  { id: 'hermit', name: '은둔 고수', price: 0, tint: 0x8fa8c0, need: '환생 1회/경지 18', desc: '범위+10% 쿨감5%', stats: { area: 0.1, cdr: 0.05 } },
];
export function canUnlock(id: string) {
  const s = load(), kills = s.stats.kills ?? 0;
  if (id === 'orthodox') return s.cleared.includes('bamboo') && s.silver >= 1200;
  if (id === 'assassin') return kills >= 2000 || s.silver >= 1800;
  if (id === 'demonic') return s.cleared.includes('battlefield') || kills >= 5000;
  if (id === 'hermit') return s.reincarnations >= 1 || s.realm >= 18;
  return true;
}
export const owned = (id: string) => id === 'default' || load().costumes.unlocked.includes(id);
export function wear(id: string, lookOnly = false) {
  const s = load(), c = s.costumes;
  if (!owned(id)) {
    if (!canUnlock(id)) return;
    if (!(id === 'assassin' && (s.stats.kills ?? 0) >= 2000)) s.silver -= COSTUMES.find(x => x.id === id)!.price;
    c.unlocked.push(id);
  }
  if (lookOnly) c.look = c.look === id ? undefined : id;
  else { c.equipped = id; c.look = undefined; }
  persist();
}
/** 수련장 임시 착용 (저장하지 않음) */
let trial: string | undefined;
export const tryOn = (id?: string) => { trial = id; };
export const worn = () => COSTUMES.find(x => x.id === (trial ?? load().costumes.equipped)) ?? COSTUMES[0];
const lookId = () => trial ?? load().costumes.look ?? load().costumes.equipped;
export const lookTint = () => (COSTUMES.find(x => x.id === lookId()) ?? COSTUMES[0]).tint;
/** 'hero_run' → 'hero_demonic_run' */
export const skin = (key: string) => lookId() === 'default' ? key : `hero_${lookId()}_${key.startsWith('hero_eq_') ? 'idle' : key.slice(5)}`;

/** 현재 적용 외형의 초상화 키 */
export const heroPortraitKey = () => { const id = lookId(); return id === 'default' ? 'portrait_hero' : `portrait_${id}`; };

import type Phaser from 'phaser';
import type Battle from '../scenes/Battle';
import { hit } from './damage';

const near = (s: Battle, r: number) => (s.foes.getChildren() as Phaser.GameObjects.Sprite[])
  .filter(f => f.active && !f.getData('prop') && Math.hypot(f.x - s.hero.x, f.y - s.hero.y) <= r);
const ring = (s: Battle, x: number, y: number, r: number, color: number) => {
  const c = s.add.circle(x, y, r, color, 0.3).setScale(0.2);
  s.tweens.add({ targets: c, scale: 1, alpha: 0, duration: 250, onComplete: () => c.destroy() });
};
function blast(s: Battle, list: Phaser.GameObjects.Sprite[], dmg: number, src: string) {
  for (const f of list) {
    const a = Math.atan2(f.y - s.hero.y, f.x - s.hero.x);
    if (f !== s.boss) f.setPosition(f.x + Math.cos(a) * 40, f.y + Math.sin(a) * 40);
    hit(s, f, dmg, src, false, false);
  }
}
/** 혈마도: 치명타 시 최대 체력 0.5% 회복 */
export function relicCrit(s: Battle) {
  if (!s.relic.has('relic_blood_dao') || s.time_ < s.bloodAt) return;
  s.bloodAt = s.time_ + 3; s.sustain(s.stats.hp * 0.005);
}
/** 청룡비늘갑: 피격 반격 */
export function relicHurt(s: Battle) {
  if (!s.relic.has('relic_dragon_armor') || s.time_ < s.dragonAt) return;
  s.dragonAt = s.time_ + 12;
  ring(s, s.hero.x, s.hero.y, 150, 0x4fd6b8);
  blast(s, near(s, 150), 34, 'gear_dragon');
}
/** 화운수갑 장착 보너스: 피해·범위 +3% */
export function gauntletBonus(s: Battle, on: boolean) {
  const k = on ? 1.03 : 1 / 1.03;
  s.stats.dmg *= k; s.stats.area *= k; s.baseArea *= k;
}
/** 화운수갑: 무공 8회마다 전방 화염파 */
export function relicCast(s: Battle) {
  if (!s.relic.has('relic_flame_gauntlet') || ++s.gauntletN < 8) return;
  s.gauntletN = 0;
  const dir = s.face.angle();
  ring(s, s.hero.x + Math.cos(dir) * 90, s.hero.y + Math.sin(dir) * 90, 80, 0xff7a2f);
  blast(s, near(s, 180).filter(f => Math.cos(Math.atan2(f.y - s.hero.y, f.x - s.hero.x) - dir) > 0.7), 30, 'gear_flame');
}
/** 축지신행화: 대시·점프 직후 가속 + 확정 치명타 */
export function relicMove(s: Battle) {
  if (!s.relic.has('relic_wind_boots') || s.time_ < s.windAt) return;
  s.windAt = s.time_ + 9; s.windUntil = s.time_ + 2.5; s.windCrit = true;
}

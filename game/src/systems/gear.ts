import Phaser from 'phaser';
import I from '../data/items.json';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import { fx, hit } from './damage';
import { bodyY, DEPTH_GROUND_FX, FALL_ORIGIN_Y, flat, footY, GROUND_SQUASH, HERO_FOOT } from './ground';

const U = I.unique, dist = Phaser.Math.Distance.Between;
const enemies = (s: Battle) => [...s.foes.getChildren()] as Sprite[];

/** 무기: 무공을 4번 시전할 때마다 관통 검파 */
export function onCast(s: Battle) {
  if (!s.uniq.weapon || ++s.casts % U.weapon.every) return;
  const h = s.hero;
  const t = enemies(s).filter(f => !f.getData('prop')).sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y))[0];
  const a = s.controls.manual ? s.controls.aim.angle() : t ? Math.atan2(t.y - h.y, t.x - h.x) : s.face.angle();
  const o = s.add.image(h.x, h.y, 'sword_flying').setDisplaySize(60 * s.stats.area, 30 * s.stats.area).setRotation(a).setDepth(6);
  s.swords.push({ o, vx: Math.cos(a) * U.weapon.speed, vy: Math.sin(a) * U.weapon.speed, life: U.weapon.life, seen: new Set() });
}

/** 갑옷: 피격 시 강기 폭발. 적 갱신 루프 밖에서 처리하도록 다음 스텝으로 미룸 */
export function onHurt(s: Battle) {
  if (!s.uniq.armor || s.time_ < s.hyunmuAt) return;
  s.hyunmuAt = s.time_ + 4;
  s.later(0.01, () => {
    const h = s.hero, ring = flat(s.add.circle(h.x, h.y + HERO_FOOT, U.armor.radius * s.stats.area, 0xffd36b, 0.25).setStrokeStyle(3, 0xffe9a8), 0.2);
    s.tweens.add({ targets: ring, scaleX: 1, scaleY: GROUND_SQUASH, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
    for (const f of enemies(s)) if (dist(h.x, h.y, f.x, bodyY(f)) <= U.armor.radius * s.stats.area + 12) hit(s, f, U.armor.damage, 'gear_armor');
  });
}

/** 장갑: 치명타를 맞은 적에게 낙뢰 (quiet 피해라 다시 치명타가 나지 않음) */
export function onCrit(s: Battle, f: Sprite) {
  if (!s.uniq.glove || s.time_ < s.boltAt) return;
  s.boltAt = s.time_ + 1.5;
  const x = f.x, y = footY(f);
  s.later(0.08, () => {
    if (s.boltFx < 6) { s.boltFx++; fx(s, 'lightning-strike', x, y).setOrigin(0.5, FALL_ORIGIN_Y).setRotation(0).setScale(0.45 * s.stats.area).once('destroy', () => s.boltFx--); }
    // 치명타로 이미 쓰러진 적에게는 낙뢰 연출만 (hit이 비활성 대상은 무시)
    hit(s, f, U.glove.damage, 'gear_glove', true);
  });
}

export function updateGear(s: Battle, dt: number) {
  for (const w of [...s.swords]) {
    w.o.x += w.vx * dt; w.o.y += w.vy * dt; w.life -= dt;
    for (const f of enemies(s)) if (!w.seen.has(f) && dist(w.o.x, w.o.y, f.x, bodyY(f)) <= U.weapon.radius * s.stats.area) { w.seen.add(f); hit(s, f, U.weapon.damage, 'gear_weapon'); }
    if (w.life <= 0) { w.o.destroy(); s.swords.splice(s.swords.indexOf(w), 1); }
  }
  // 신발: 대시 경로에 서리 장판
  const h = s.hero, B = U.boots;
  if (s.uniq.boots && s.dashT > 0) {
    const last = s.frost[s.frost.length - 1];
    if (!last || dist(last.o.x, last.o.y, h.x, h.y + HERO_FOOT) > 16) s.frost.push({ o: s.add.image(h.x, h.y + HERO_FOOT, 'frost').setDisplaySize(B.radius * 2.2 * s.stats.area, B.radius * 2.2 * s.stats.area * GROUND_SQUASH).setAlpha(0.28).setDepth(DEPTH_GROUND_FX), t: B.life });
  }
  for (const p of [...s.frost]) if ((p.t -= dt) <= 0) { p.o.destroy(); s.frost.splice(s.frost.indexOf(p), 1); }
    else if (p.t < 0.8) p.o.setAlpha(0.28 * p.t / 0.8);
  if ((s.frostTick -= dt) > 0 || !s.frost.length) return;
  s.frostTick = B.tick;
  for (const f of enemies(s)) {
    if (f.getData('prop') || !s.frost.some(p => dist(p.o.x, p.o.y, f.x, footY(f)) <= B.radius * s.stats.area + 12)) continue;
    f.setData('slow', B.tick + 0.3);
    hit(s, f, B.damage, 'gear_boots', true);
  }
}

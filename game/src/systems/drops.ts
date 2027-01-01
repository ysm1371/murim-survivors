import { sfx } from './audio';
import Phaser from 'phaser';
import P from '../data/drops.json';
import D from '../data/game.json';
import STAGES from '../data/stages.json';
import { safePlay } from './anim';
import { toast } from './toast';
import { rollScroll, SCROLL_MAX } from './scroll';
import { fx, hit } from './damage';
import { ember } from './vfx';
import { depthAt, FALL_ORIGIN_Y, footY, HERO_FOOT } from './ground';
import FX from '../data/fx.json';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';

export type Kind = 'xp' | 'silver' | 'gourd' | 'magnet' | 'stone' | 'orb' | 'scroll';
export interface Pickup { o: Sprite; kind: Kind; v: number; pull: number; glint: number }
const rand = ([a, b]: number[]) => Phaser.Math.Between(a, b);

export function drop(s: Battle, kind: Kind, x: number, y: number, v = 1) {
  if (kind === 'xp' || kind === 'silver') {
    // 한 번의 순회로 개수와 가장 가까운 것을 함께 구함
    let n = 0, best = Infinity, near: Pickup | undefined;
    for (const p of s.pickups) {
      if (p.kind !== kind) continue;
      n++;
      const dx = p.o.x - x, dy = p.o.y - y, d = dx * dx + dy * dy;
      if (d < best) { best = d; near = p; }
    }
    // 바닥 상한: 새 값을 버리지 않고 가장 가까운 기존 것에 합산
    if (near && n >= (kind === 'xp' ? P.maxXp : P.maxSilver)) {
      near.v += v;
      if (kind === 'xp') dense(near.o, near.v);
      return;
    }
  }
  if (kind === 'orb') {
    const orb = STAGES.find(x => x.id === s.stage)!.orb!;
    if (s.time_ < s.orbAt || s.pickups.filter(p => p.kind === 'orb').length >= orb.max) return;
    s.orbAt = s.time_ + orb.cooldown;
  }
  let o: Sprite;
  if (kind === 'xp') {
    const m = FX['xp-orb'];
    o = s.add.sprite(x, y, 'fx_xp-orb').setOrigin(m.px / m.w, m.py / m.h).setScale(0.6);
    safePlay(o, 'fx_xp-orb');
  } else o = s.add.sprite(x, y, kind === 'scroll' ? 'item_secret_scroll' : `item_${kind}`);
  if (kind === 'scroll') {
    o.setDisplaySize(24, 24);
    const ring = s.add.ellipse(x, y, 30, 14).setStrokeStyle(2, 0xffd54a).setDepth(2.04);
    s.tweens.add({ targets: ring, scale: 1.4, alpha: 0.3, duration: 500, yoyo: true, repeat: -1 });
    s.tweens.add({ targets: o, alpha: 0.7, duration: 400, yoyo: true, repeat: -1 });
    const off = () => s.events.off('update', follow);
    const follow = () => {
      if (o.active) { ring.setPosition(o.x, o.y); return; }
      off(); s.events.off('shutdown', off);
      s.tweens.killTweensOf([ring, o]);
      ring.destroy();
    };
    s.events.on('update', follow);
    s.events.once('shutdown', off);
  }
  if (kind !== 'xp') {
    // (x, y)는 착지할 바닥. 짧은 포물선 두 번 뒤에는 그대로 누워 있음
    o.setOrigin(0.5, 1);
    const base = o.displayOriginY, hop = { t: 0 };
    s.tweens.add({ targets: hop, t: 1, duration: 460, onUpdate: () => {
      const t = hop.t;
      if (o.active) o.displayOriginY = base + (t < 0.7 ? Math.sin(t / 0.7 * Math.PI) * 16 : Math.sin((t - 0.7) / 0.3 * Math.PI) * 4);
    } });
  }
  if (kind === 'orb') { const q = s.field.slide(o.x, o.y, 0, 0, 12); o.setPosition(q.x, q.y); }
  if (kind === 'xp') dense(o, v);
  s.pickups.push({ o: o.setDepth(2.05), kind, v, pull: 0, glint: Phaser.Math.FloatBetween(0.6, 1.8) });
}

/** 고농축 경험치 구슬: 누적치에 따라 청옥·금빛, 크게 */
function dense(o: Sprite, v: number) {
  const tier = [...P.xpTiers].reverse().find(t => v >= t.v);
  if (tier) o.setScale(0.6 * tier.scale).setTint(tier.tint);
}

/** 혈기 획득: 주인공에게 짧은 붉은 기운 */
function bloodFlash(s: Battle) {
  const h = s.hero;
  const g = s.add.sprite(h.x, h.y, h.texture.key, h.frame.name).setOrigin(h.originX, h.originY).setFlipX(h.flipX)
    .setTint(0xff3344).setTintMode(Phaser.TintModes.FILL).setAlpha(0.7).setDepth(h.depth + 0.001);
  s.tweens.add({ targets: g, alpha: 0, scale: 1.45, duration: 380, onComplete: () => g.destroy() });
  for (let i = 0; i < 6; i++) ember(s, h.x + (i - 3) * 5, h.y + HERO_FOOT, i * 25);
}

export const dropMobSilver = (s: Battle, x: number, y: number) => drop(s, 'silver', x + 8, y + 4, rand(P.mobSilver) * s.stats.silver);

function take(s: Battle, p: Pickup) {
  sfx('pickup');
  if (p.kind === 'xp') s.xp += p.v * (1 + s.passive('lotus_array') * 1.25);
  else if (p.kind === 'scroll') { s.scrolls++; sfx('revive'); toast(`절기 비급 획득! (보유 ${s.scrolls} · 누적 ${s.scrolls + s.scrollsUsed}/${SCROLL_MAX})`, true); }
  else if (p.kind === 'silver') s.silver += p.v;
  else if (p.kind === 'stone') s.stones += p.v;
  else if (p.kind === 'orb') { s.buff = STAGES.find(x => x.id === s.stage)!.orb!.seconds; bloodFlash(s); }
  else if (p.kind === 'gourd') s.hp = Math.min(s.stats.hp, s.hp + s.stats.hp * P.gourdHeal);
  else for (const q of s.pickups) if (q.kind === 'xp' || q.kind === 'silver' || q.kind === 'scroll') q.pull = 900;
  p.o.destroy();
}

/** 보스 처치 시 맵의 모든 전리품 즉시 회수 */
export function collectAll(s: Battle) {
  for (const p of s.pickups.splice(0)) if (p.kind !== 'magnet') take(s, p); else p.o.destroy();
}

/** 작은 십자 반짝임 */
function glint(s: Battle, x: number, y: number) {
  // 화면(+150px) 밖은 도형·트윈을 만들지 않음
  const v = s.cameras.main.worldView;
  if (v.width && (x < v.x - 150 || x > v.right + 150 || y < v.y - 150 || y > v.bottom + 150)) return;
  for (const [w, h] of [[5, 1], [1, 5]]) {
    const r = s.add.rectangle(x, y, w, h, 0xffffff).setDepth(2.1).setAlpha(0);
    s.tweens.add({ targets: r, alpha: 0.85, duration: 160, yoyo: true, onComplete: () => r.destroy() });
  }
}

export function updatePickups(s: Battle, dt: number) {
  const h = s.hero, hy = h.y + HERO_FOOT;
  for (let i = s.pickups.length - 1; i >= 0; i--) {
    const p = s.pickups[i];
    if (p.kind !== 'xp' && (p.glint -= dt) <= 0) { p.glint = Phaser.Math.FloatBetween(1.2, 2.2); glint(s, p.o.x + Phaser.Math.Between(-4, 4), p.o.y - Phaser.Math.Between(4, 10)); }
    const dx = h.x - p.o.x, dy = hy - p.o.y, d2 = dx * dx + dy * dy;
    if (!p.pull && d2 <= s.stats.magnet * s.stats.magnet) p.pull = 260;
    if (!p.pull) continue;
    const dist = Math.sqrt(d2);
    const step = Math.min(dist, p.pull * dt), a = Math.atan2(hy - p.o.y, h.x - p.o.x);
    p.o.x += Math.cos(a) * step; p.o.y += Math.sin(a) * step;
    if (dist < 12) { s.pickups.splice(i, 1); take(s, p); }
  }
}

export function updateBoxes(s: Battle, dt: number) {
  if ((s.boxTimer -= dt) > 0) return;
  s.boxTimer += P.box.interval;
  const boxes = (s.foes.getChildren() as Sprite[]).filter(f => f.getData('prop') === true).length;
  for (let i = Math.min(rand(P.box.count), P.box.max - boxes); i > 0; i--) {
    const a = Math.random() * Math.PI * 2, r = Phaser.Math.Between(P.box.near, P.box.far);
    const x = Phaser.Math.Clamp(s.hero.x + Math.cos(a) * r, 32, D.map - 32), y = Phaser.Math.Clamp(s.hero.y + Math.sin(a) * r, 32, D.map - 32);
    const at = s.field.slide(x, y, 0, 0, 16);
    const box = s.add.sprite(at.x, at.y, 'prop_box').setOrigin(0.5, 1).setDepth(depthAt(at.y));
    s.foes.add(box);
    box.setData({ prop: true, grounded: true, hp: P.box.hp, burn: 0, bladeT: 0 });
  }
}

export function updateBeacons(s: Battle, dt: number) {
  const B = STAGES.find(x => x.id === s.stage)!.beacon;
  if (!B || (s.beaconTimer -= dt) > 0) return;
  s.beaconTimer += B.interval;
  if ((s.foes.getChildren() as Sprite[]).filter(f => f.getData('prop') === 'beacon').length >= B.max) return;
  const a = Math.random() * Math.PI * 2;
  const at = s.field.slide(Phaser.Math.Clamp(s.hero.x + Math.cos(a) * 140, 32, D.map - 32), Phaser.Math.Clamp(s.hero.y + Math.sin(a) * 140, 32, D.map - 32), 0, 0, 16);
  const o = s.add.sprite(at.x, at.y, 'prop_beacon').setOrigin(0.5, 1).setDepth(depthAt(at.y)).setScale(1.4);
  s.foes.add(o);
  o.setData({ prop: 'beacon', grounded: true, hp: B.hp, burn: 0, bladeT: 0 });
}

/** 봉화대 파괴: 주변 적에게 화염 폭발 + 은자·강화석 */
function breakBeacon(s: Battle, o: Sprite) {
  const B = STAGES.find(x => x.id === s.stage)!.beacon!, { x, y } = o;
  o.destroy();
  drop(s, 'silver', x - 10, y, rand(B.silver) * s.stats.silver);
  drop(s, 'stone', x + 10, y, B.stones);
  // 타격 처리 도중이므로 폭발은 다음 스텝에
  s.later(0.01, () => {
    fx(s, 'flame-pillar', x, y).setOrigin(0.5, FALL_ORIGIN_Y);
    for (const f of [...s.foes.getChildren()] as Sprite[])
      if (!f.getData('prop') && Phaser.Math.Distance.Between(x, y, f.x, footY(f)) <= B.radius) hit(s, f, B.damage, 'beacon');
  });
}

export function breakBox(s: Battle, box: Sprite) {
  sfx('break');
  s.tally.brk++;
  if (box.getData('prop') === 'beacon') return breakBeacon(s, box);
  let r = Math.random() * P.table.reduce((a, t) => a + +t[1], 0);
  const kind = P.table.find(t => (r -= +t[1]) < 0)![0] as Kind;
  rollScroll(s, 'box', box.x + 12, box.y);
  drop(s, kind, box.x, box.y, kind === 'silver' ? rand(P.boxSilver) * s.stats.silver : 1);
  box.destroy();
}

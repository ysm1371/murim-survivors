import Phaser from 'phaser';
import E from '../data/enemies.json';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import { safePlay } from './anim';
import { hit } from './damage';
import STAGES from '../data/stages.json';
import D from '../data/game.json';
import { lateMult } from './spawner';
import { difficulty } from './levels';
import W from '../data/waves.json';
import { depthAt, footY, HERO_FOOT, GROUND_SQUASH, DEPTH_GROUND_FX } from './ground';
import { addChill } from './stages/icePlains';
import { px, take, pfx, petals } from './vfx';
import { iceSpikes } from './iceFx';
import { sfx } from './audio';
import { rollElite, type EliteTier } from './elite';
import { mode } from './levels';
import I from '../data/items.json';
const S = I.unique.boots.slow;
/** 흑마기 연기: 칠흑 · 심자색 · 혈자홍 */
const MIASMA = [0x12061c, 0x8c28ff, 0xd81858];
interface Ranged { range: number; aim: number; cooldown: number; speed: number; damage: number }
interface Charge { range: number; aim: number; speed: number; time: number; cooldown: number }
interface Kind { hp: number; speed: number; damage: number; reach?: number; leapVault?: boolean; ranged?: Ranged; charge?: Charge; kbRes?: number; chillOnHit?: number; frostTrail?: boolean; spikeCast?: SpikeCast; scale?: number; cleave?: Cleave }
interface Cleave { range: number; aim: number; radius: number; arc: number; damage: number; cooldown: number }
interface SpikeCast { range: number; aim: number; cooldown: number; radius: number; damage: number; chill: number; max: number }
const kindOf = (type: string) => (E.types as Record<string, Kind>)[type] as Kind | undefined;

export interface Bullet { o: Phaser.GameObjects.Image; vx: number; vy: number; life: number; dmg: number; chill?: number; pierce?: number; cap?: number; /** 꼬리 입자 색 · 발광 */ trail?: number; tick?: number; glow?: Phaser.GameObjects.Ellipse }
export type EnemyType = keyof typeof E.types;

const atkKeys = new Map<string, string>();
const atkKey = (type: string) => { let k = atkKeys.get(type); if (!k) atkKeys.set(type, k = `${type}_atk`); return k; };

export function spawnEnemy(s: Battle, type: EnemyType, x: number, y: number, opt: { elite?: boolean; swift?: boolean; hp?: number; tier?: EliteTier } = {}) {
  const k = E.types[type] as Kind, d = difficulty(s.time_, s.endless), rolled = s.training ? 0 : rollElite(s.time_, s.endless, mode.sura);
  // 남궁 호법은 고유 친위 개체: elite 지정이 없으면 정예 굴림(보스 소환 등급 포함)을 타지 않음
  const tier = (type === 'namgung_guardian' && !opt.elite ? 0 : opt.tier ?? (opt.elite ? Math.max(1, rolled) : rolled)) as EliteTier, el = tier ? E.elites[String(tier) as '1' | '2' | '3'] : undefined;
  const endlessHp = (el as { endlessHp?: number } | undefined)?.endlessHp;
  const st = STAGES.find(x => x.id === s.stage)!;
  const mult = st.hpMult * lateMult(s.time_) * d.hp * ((s.endless ? endlessHp ?? el?.hp : el?.hp) ?? 1) * (opt.hp ?? 1);
  const spd = d.speed * st.speedMult * (opt.swift ? W.swift : 1) * (el?.speed ?? 1), atk = d.atk * st.atkMult * (el?.damage ?? 1), size = Math.min(2, Math.round((el?.scale ?? 1) * (k.scale ?? 1) * 4) / 4);
  const f = s.add.sprite(x, y, type).setDepth(3).setScale(size);
  s.foes.add(f);
  f.setData({ type, hp: k.hp * mult * (1 + E.hpGrowthPerMin * s.time_ / 60), speed: k.speed * spd, spd, atk, damage: k.damage * E.mobDamage * atk, rx: (k.reach ?? 18) * size, ry: (k.reach ?? 24) * size, rush: 0,
    elite: !!el, eliteTier: tier, kbRes: Math.min(0.95, (el?.kbRes ?? 0) + (k.kbRes ?? 0)), cast: 0, maxHp: k.hp * mult * (1 + E.hpGrowthPerMin * s.time_ / 60), size, baseTint: el?.tint ?? 0, kb: 0, kv: 200, burn: 0, burnDps: 0, burnTick: 0, burnSrc: '', cool: 1, aim: 0, ang: 0, bladeT: 0, cleaveT: 0, cleaveCool: 1.5, cleaveAng: 0 });
  if (el) f.setTint(el.tint);
  safePlay(f, type);
  return f;
}
/** 화상·점멸이 끝난 뒤 원래 색 (정예는 금빛 유지) */
export const restoreTint = (f: Sprite) => { const t = f.getData('baseTint'); if (t) f.setTint(t); else f.clearTint(); };

export function shoot(s: Battle, x: number, y: number, a: number, speed: number, dmg: number, chill = 0) {
  if (s.bullets.length >= W.endless.bullets) return;
  const o = s.add.image(x, y, s.stage === 'battlefield' ? 'proj_blood' : 'proj_talisman').setRotation(a).setDepth(6);
  if (chill) o.setTint(0x9fe8ff).setTintMode(Phaser.TintModes.FILL);
  else if (s.stage === 'namgung') o.setTint(0x6cd8ff).setTintMode(Phaser.TintModes.FILL);
  else if (s.stage === 'hwasan') o.setTint(0xff78b4).setTintMode(Phaser.TintModes.FILL);
  s.bullets.push({ o, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 6, dmg, chill });
}

/** 5·6지역 기공 몹 전용 소형 검기. 다른 지역 몹·보스 투사체는 그대로 */
function swordQi(s: Battle, b: Battle['bullets'][number], type: string) {
  const qi = type.startsWith('namgung') ? 'ng' : type.startsWith('hwasan') ? 'hs' : '';
  const o = b.o as Phaser.GameObjects.Image;
  if (!qi || !s.textures.exists(`proj_${qi}_swordqi`)) return;
  o.setTexture(`proj_${qi}_swordqi`).clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  o.setData('qi', qi);
  if (qi === 'ng') {
    const tail = s.add.rectangle(o.x, o.y, 22, 2, 0x48c8ff, 0.55).setOrigin(1, 0.5).setRotation(o.rotation).setDepth(5.9);
    o.setData('tail', tail).once('destroy', () => tail.destroy());
  }
}

/** 직전 프레임의 주인공 위치 (빙술사의 예측 시전용) */
const heroAt = new WeakMap<Battle, { x: number; y: number }>();
/** 매 프레임 순회용 재사용 배열 (순회 중 적이 파괴돼도 안전) */
const walk: Sprite[] = [];

/** 빙술사: 주인공 진행 방향 약간 앞 바닥에 예고 후 빙주. 바닥에서 솟으므로 절벽 너머로도 닿음 */
function spikeCast(s: Battle, c: SpikeCast, atk: number, vx: number, vy: number) {
  const lead = Math.min(1, 60 / (Math.hypot(vx, vy) * c.aim * 0.6 || 1)) * c.aim * 0.6;
  const x = s.hero.x + vx * lead, y = s.hero.y + HERO_FOOT + vy * lead;
  s.marks.push({ x, y, r: c.radius, t: c.aim, max: c.aim, kind: 'circle', ang: 0, arc: 0, width: 0, ice: true, mob: true });
  sfx('ice_cast');
  s.later(c.aim, () => {
    iceSpikes(s, x, y, c.radius);
    const inside = Math.hypot(s.hero.x - x, (s.hero.y + HERO_FOOT - y) / GROUND_SQUASH) <= c.radius;
    if (inside && s.air <= 0 && s.hurt(c.damage * E.mobDamage * atk)) addChill(s, c.chill);
  });
}

/** 남궁 호법 베기: 창천·황금 부채꼴 검기. (x, y)는 발밑 좌표, 점프 체공 중에는 회피 */
function cleaveStrike(s: Battle, c: Cleave, x: number, y: number, a: number, atk: number) {
  const arc = Phaser.Math.DegToRad(c.arc);
  // 타격 몸체는 도트 참격 1회. 도형 부채꼴·점 호는 그리지 않음
  pfx(s, 'mob_slash', x + Math.cos(a) * c.radius * 0.5, y - 10 + Math.sin(a) * c.radius * 0.5, { w: c.radius * 1.1, ms: 260, rot: a, depth: 6 });
  sfx('blood_slash');
  const dx = s.hero.x - x, dy = s.hero.y + HERO_FOOT - y;
  if (s.air <= 0 && Math.hypot(dx, dy) <= c.radius && Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - a)) <= arc / 2) s.hurt(c.damage * E.mobDamage * atk);
}

export function updateEnemies(s: Battle, dt: number) {
  const h = s.hero, view = s.cameras.main.worldView;
  const was = heroAt.get(s) ?? h, hvx = dt ? (h.x - was.x) / dt : 0, hvy = dt ? (h.y - was.y) / dt : 0;
  heroAt.set(s, { x: h.x, y: h.y });
  let casts = s.marks.filter(m => m.mob).length;
  const all = s.foes.getChildren() as Sprite[];
  walk.length = all.length;
  for (let i = 0; i < all.length; i++) walk[i] = all[i];
  for (const f of walk) {
    if (!f.active || f.getData('prop')) continue;
    const d = f.data.values, a = Math.atan2(h.y - f.y, h.x - f.x);
    const k = kindOf(d.type), r = k?.ranged, c = k?.charge, sp = k?.spikeCast, cl = k?.cleave;
    let speed = d.speed;
    const far = s.stage !== 'bamboo' || mode.sura || s.endless ? 1.15 : 1;
    if (r) {
      const seen = view.contains(f.x, f.y), near = (f.x - h.x) ** 2 + (f.y - h.y) ** 2 < (r.range * far) ** 2;
      if (seen && near) speed = 0;
      if (d.aim > 0) {
        speed = 0; d.aim -= dt;
        if (!seen) d.aim = 0;
        else if (d.aim <= 0) { const n = s.bullets.length; shoot(s, f.x, f.y, d.ang, r.speed * far, r.damage * E.mobDamage * (d.atk ?? 1)); if (s.bullets.length > n) swordQi(s, s.bullets[n], d.type); d.cool = r.cooldown; }
      } else if ((d.cool -= dt) <= 0 && seen && near) { d.aim = r.aim; d.ang = Math.atan2(h.y + HERO_FOOT - D.player.hurtbox.h / 2 - f.y, h.x - f.x); }
    }
    if (sp) {
      const seen = view.contains(f.x, f.y), near = (f.x - h.x) ** 2 + (f.y - h.y) ** 2 < (sp.range * far) ** 2;
      if (seen && near) speed = 0;
      if (d.cast > 0) { speed = 0; d.cast -= dt; }
      else if ((d.cool -= dt) <= 0 && seen && near && casts < sp.max && !(d.freeze > 0)) {
        casts++; d.cast = sp.aim; d.cool = sp.cooldown;
        spikeCast(s, sp, d.atk ?? 1, hvx, hvy);
      }
    }
    // 돌진형: 붉은 조준선으로 예고한 방향으로 달려듦
    let dir = a;
    // 베기: 돌진·조준과 겹치지 않게 분기
    if (cl) {
      if (d.cleaveT > 0) {
        speed = 0;
        if (!(d.freeze > 0) && (d.cleaveT -= dt) <= 0) cleaveStrike(s, cl, f.x, footY(f), d.cleaveAng, d.atk ?? 1);
      } else if ((d.cleaveCool -= dt) <= 0 && !(d.rush > 0) && !(d.aim > 0) && !(d.freeze > 0) && view.contains(f.x, f.y) && Math.hypot(h.x - f.x, h.y + HERO_FOOT - footY(f)) < cl.range) {
        d.cleaveT = cl.aim; d.cleaveCool = cl.cooldown; d.cleaveAng = Math.atan2(h.y + HERO_FOOT - footY(f), h.x - f.x);
        // 얇은 예고: 타격 지점의 납작한 테두리
        const tell = s.add.ellipse(f.x + Math.cos(d.cleaveAng) * cl.radius * 0.5, footY(f) + Math.sin(d.cleaveAng) * cl.radius * 0.5, cl.radius, cl.radius * GROUND_SQUASH).setStrokeStyle(1, 0xff6a5a, 0.7).setDepth(DEPTH_GROUND_FX);
        s.later(cl.aim, () => tell.destroy());
        safePlay(f, atkKey(d.type));
      }
    }
    if (c && !(d.cleaveT > 0)) {
      if (d.rush > 0) { d.rush -= dt; speed = c.speed * (d.spd ?? 1); dir = d.ang; }
      else if (d.aim > 0) { speed = 0; if ((d.aim -= dt) <= 0) { d.rush = c.time; d.cool = c.cooldown; } }
      else if ((d.cool -= dt) <= 0 && view.contains(f.x, f.y) && (f.x - h.x) ** 2 + (f.y - h.y) ** 2 < c.range ** 2) { d.aim = c.aim; d.ang = a; }
    }
    if (d.boss && d.casting) speed = 0;
    if (d.chill > 0) { d.chill -= dt; speed *= d.boss ? 0.85 : d.elite ? 0.84 : 0.7; }
    if (d.freeze > 0) { d.freeze -= dt; if (!d.boss) speed = 0; }
    if (d.slow > 0) { d.slow -= dt; speed *= S; }
    // 지형지물: 보스는 무시(도약·돌진 패턴 유지). 잡몹은 막히면 돌아감(돌진 중에는 예고 방향 유지)
    const cr = Math.max(6, d.rx * 0.35), x0 = f.x, y0 = f.y, leap = !!k?.leapVault;
    if (!d.boss && speed > 0 && !(d.rush > 0)) dir = s.field.steer(f.x, footY(f), dir, cr, d, leap);
    if (d.kb > 0) {
      d.kb -= dt;
      const v = d.kv ?? 200;
      const res = d.kbRes ?? 0, push = v * (1 + Math.min(0.6, s.passive('ganggi_mind') * 5)) * (1 - res) * dt, walk = speed * res * dt;
      f.x = Phaser.Math.Clamp(f.x + d.kx * push + Math.cos(dir) * walk, 0, D.map); f.y = Phaser.Math.Clamp(f.y + d.ky * push + Math.sin(dir) * walk, 0, D.map);
    }
    else { f.x += Math.cos(dir) * speed * dt; f.y += Math.sin(dir) * speed * dt; }
    if (!d.boss) {
      const fy = footY(f), at = s.field.slide(f.x, fy, f.x - x0, f.y - y0, cr, Infinity, leap);
      f.x = at.x; f.y += at.y - fy;
      // 절벽·균열 위에서는 뛰어오른 모습 (좌표는 그대로, 그림만 띄움)
      if (leap) f.setOrigin(0.5, s.field.inVault(f.x, footY(f), cr) ? 0.72 : 0.5);
    }
    // 빙창 돌진: 지나온 발밑에 2px 서리 자국
    if (k?.frostTrail && d.rush > 0) {
      const lift = footY(f) - f.y;
      const line = take(s, 'px', () => s.add.line(0, 0, x0, y0 + lift, f.x, f.y + lift, 0xd6f4ff).setOrigin(0, 0).setLineWidth(1).setDepth(DEPTH_GROUND_FX));
      if (line) s.tweens.add({ targets: line, alpha: 0, delay: 250, duration: 400, onComplete: () => line.destroy() });
    }
    // 흑마기 정예: 화면 안에서만 몸통·발밑의 마기 연기가 피어오름
    if (d.eliteTier === 3 && view.contains(f.x, f.y) && (d.miasmaT = (d.miasmaT ?? 0) - dt) <= 0) {
      d.miasmaT = 0.15;
      for (let i = 0; i < 2; i++) {
        const y = i ? footY(f) : f.y;
        px(s, f.x + Phaser.Math.FloatBetween(-0.3, 0.3) * f.displayWidth, y, Phaser.Utils.Array.GetRandom(MIASMA), Phaser.Math.Between(-6, 6), -Phaser.Math.Between(14, 26), 420, Phaser.Math.Between(3, 4))?.setDepth(depthAt(footY(f)) + 0.001);
      }
    }
    // 화면(+120px) 밖 일반 적은 깊이 정렬 생략. 가까워지면 바로 반영
    if (d.boss || (f.x > view.x - 120 && f.x < view.right + 120 && f.y > view.y - 120 && f.y < view.bottom + 120)) f.setDepth(depthAt(footY(f)));
    f.setFlipX(f.x > h.x);
    // 공격 동작: 요도사는 조준 중 투척, 녹림도는 근접 시 베기
    const atk = atkKey(d.type);
    if (s.anims.exists(atk)) {
      const busy = f.anims.currentAnim?.key === atk && f.anims.isPlaying;
      const start = d.cleaveT > 0 ? true : sp ? d.cast > 0 : r ? d.aim > 0 : c ? d.aim > 0 || d.rush > 0 : Math.abs(f.x - h.x) < 34 && Math.abs(f.y - h.y) < 34;
      const next = start ? atk : d.type;
      if (!busy && !(f.anims.currentAnim?.key === next && f.anims.isPlaying)) safePlay(f, next, !start);
    }
    // 발밑 기준 상자끼리 겹칠 때만 접촉 (적은 판정 크기의 40%를 반폭·반높이로)
    const B = D.player.hurtbox, ex = d.rx * 0.4, ey = d.ry * 0.4;
    if (s.air <= 0 && Math.abs(f.x - h.x) < B.w / 2 + ex && Math.abs(footY(f) - ey - (h.y + HERO_FOOT - B.h / 2)) < B.h / 2 + ey) {
      // 첫 보스의 접촉·돌진: 방어 35% 관통 + 피격 상한 33%
      const hitHero = f === s.boss && f.getData('tier') === 0 ? s.hurt(d.damage, 0.35, 0.33) : s.hurt(d.damage);
      if (hitHero && k?.chillOnHit) addChill(s, k.chillOnHit);
    }
    if (d.burn > 0) {
      d.burn -= dt; d.burnTick += dt;
      if (d.burn <= 0) restoreTint(f);
      if (d.burnTick >= 0.5) { d.burnTick = 0; hit(s, f, d.burnDps * 0.5, d.burnSrc, true); }
    }
  }
}

export function updateBullets(s: Battle, dt: number) {
  for (const b of [...s.bullets]) {
    b.o.x += b.vx * dt; b.o.y += b.vy * dt; b.life -= dt;
    b.glow?.setPosition(b.o.x, b.o.y);
    const o = b.o as Phaser.GameObjects.Image;
    o.data?.values.tail?.setPosition(o.x, o.y);
    if (o.data?.values.qi === 'hs' && (b.tick = (b.tick ?? 0) - dt) <= 0) { b.tick = 0.14; petals(s, o.x - b.vx * 0.04, o.y - b.vy * 0.04, 1, 10, [0xffc0d8], 300); }
    if (b.trail !== undefined && (b.tick = (b.tick ?? 0) - dt) <= 0) { b.tick = 0.07; px(s, b.o.x, b.o.y, b.trail, -b.vx * 0.04, -b.vy * 0.04, 240, 3); }
    const B = D.player.hurtbox;
    const touch = Math.abs(b.o.x - s.hero.x) < B.w / 2 + 3 && Math.abs(b.o.y - (s.hero.y + HERO_FOOT - B.h / 2)) < B.h / 2 + 3;
    if (touch && s.hurt(b.dmg, b.pierce ?? 0, b.cap) && b.chill) addChill(s, b.chill);
    if (touch || b.life <= 0) { b.o.destroy(); s.bullets.splice(s.bullets.indexOf(b), 1); }
  }
}

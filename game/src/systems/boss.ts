import { mode } from './levels';
import { sfx } from './audio';
import { toast } from './toast';
import { canPlay, safePlay } from './anim';
import Phaser from 'phaser';
import E from '../data/enemies.json';
import Exx from '../data/enemies.json';
import D from '../data/game.json';
import W from '../data/waves.json';
import STAGES from '../data/stages.json';
import type Battle from '../scenes/Battle';
import { shoot, spawnEnemy, type EnemyType } from './enemies';
import { fx } from './damage';
import { drop } from './drops';
import { deathFx } from './juice';
import { alive } from './spawner';
import type { EliteTier } from './elite';
import { DEPTH_GROUND_FX, flat, footY, GROUND_SQUASH, HERO_FOOT } from './ground';
import { addChill, startDesperation } from './stages/icePlains';
import { iceSpikes } from './iceFx';
import type { Mark } from './telegraph';
import { blade, blossom, burst, crack as groundCrack, ghost, glow, petals as petalFx, px, scatter, spindle, take } from './vfx';
import { difficulty } from './levels';
import type { Sprite } from '../scenes/Battle';

export type { Mark } from './telegraph';
export interface BossCfg {
  key: string; name: string; line?: string; hp: number; speed: number; damage: number; sizeMult: number; telegraph: number; interval: number; patterns: string[];
  def?: number;
  leap?: { radius: number; damage: number }; summon?: { count: number; radius: number; type: string; extraType?: string; extraCount?: number };
  ring?: { count: number; speed: number; damage: number }; fan?: { radius: number; arc: number; damage: number };
  dash?: { count: number; length: number; width: number; time: number; damage: number }; cross?: { length: number; width: number; damage: number };
  spears?: { count: number; rageCount: number; spread: number; length: number; width: number; damage: number };
  donut?: { inner: number; outer: number; damage: number; chill: number };
  chase?: { count: number; gap: number; delay: number; radius: number; damage: number };
  frost?: { wolves: number; guards: number; radius: number; count: number; speed: number; damage: number; chill: number };
  ngSlash?: { count: number; spread: number; length: number; width: number; damage: number };
  ngDomain?: { radius: number; crossLen: number; crossWidth: number; damage: number };
  ngSummon?: { add: number; cap: number; radius: number; fallbackCount: number; fallbackSpeed: number; fallbackDamage: number };
  ngDash?: { count: number; length: number; width: number; time: number; damage: number };
  hsBlossom?: { waves: number; radius: number; damage: number };
  hsBlink?: { count: number; length: number; width: number; time: number; damage: number };
  hsFan?: { count: number; spread: number; speed: number; damage: number };
  hsStorm?: { petals: number; radius: number; damage: number };
}
const stageOf = (stage: string) => STAGES.find(x => x.id === stage)!;
/** 지역별 패턴 속도(tempo)를 반영한 보스 설정. first(첫 보스)는 패턴 범위 ×1.5, 추적 빙주만 ×1.35 (도넛 안전지대 inner는 유지) */
export function bossOf(stage: string, first = false): BossCfg {
  const B = (E.bosses as Record<string, BossCfg>)[stage], k = stageOf(stage).boss.tempo;
  const X = E.bossScale, s = first ? 1.5 : 1;
  const line = <T extends { length: number; width: number }>(p?: T) => p && { ...p, length: p.length * s, width: p.width * s };
  const round = <T extends { radius: number }>(p?: T) => p && { ...p, radius: p.radius * s };
  const dash = line(B.dash);
  return { ...B, telegraph: B.telegraph / k, interval: B.interval / k * X.interval * (mode.sura ? X.suraInterval : 1), ring: B.ring && { ...B.ring, speed: B.ring.speed * k }, dash: dash && { ...dash, time: dash.time / k },
    leap: round(B.leap), fan: round(B.fan), chase: B.chase && { ...B.chase, radius: B.chase.radius * (first ? 1.35 : 1) }, cross: line(B.cross), spears: line(B.spears),
    donut: B.donut && { ...B.donut, outer: B.donut.outer * s },
    ngSlash: line(B.ngSlash), ngDomain: B.ngDomain && { ...B.ngDomain, radius: B.ngDomain.radius * s, crossLen: B.ngDomain.crossLen * s, crossWidth: B.ngDomain.crossWidth * s },
    ngDash: B.ngDash && { ...line(B.ngDash)!, time: B.ngDash.time / k }, ngSummon: B.ngSummon && { ...B.ngSummon, fallbackSpeed: B.ngSummon.fallbackSpeed * k },
    hsBlossom: round(B.hsBlossom), hsBlink: line(B.hsBlink), hsFan: B.hsFan && { ...B.hsFan, speed: B.hsFan.speed * k }, hsStorm: round(B.hsStorm) };
}
const clamp = (v: number) => Phaser.Math.Clamp(v, 40, D.map - 40);

/** 첫 보스 전용 아레나: 남은 잡몹을 경험치로 바꾸고 진행 중인 습격을 끝냄 */
function clearArena(s: Battle) {
  for (const f of (s.foes.getChildren() as Sprite[]).filter(f => f.active && !f.getData('prop') && !f.getData('boss'))) {
    const fy = footY(f);
    s.kills++;
    drop(s, 'xp', f.x, fy);
    const t = f.getData('eliteTier');
    if (f.getData('elite')) drop(s, 'xp', f.x + 6, fy, W.elite.xp * (t === 3 ? 6 : t === 2 ? 3 : 1));
    deathFx(s, f);
    f.destroy();
  }
  s.raid.until = 0; s.raid.warned = false;
}

/** 보스 소환 몹의 엘리트 등급: 보스전이 길어질수록 확률 상승 */
function rollBossSummonTier(elapsed: number): EliteTier {
  const [t1, t2] = elapsed < 20 ? [0.1, 0] : elapsed < 45 ? [0.25, 0.05] : elapsed < 75 ? [0.35, 0.15] : [0.4, 0.25];
  const r = Math.random();
  return (r < t2 ? 2 : r < t2 + t1 ? 1 : 0) as EliteTier;
}
/** 보스 소환: 소환 몹마다 등급을 따로 굴림 */
function summonMob(s: Battle, b: Sprite, type: EnemyType, x: number, y: number) {
  const elapsed = s.time_ - (b.getData('spawnedAt') ?? s.time_);
  return spawnEnemy(s, type, x, y, { tier: rollBossSummonTier(elapsed) });
}

/** tier 0: 10분 보스, 1 이상: 무한 생존의 강화 보스 */
export function spawnBoss(s: Battle, tier = 0) {
  const first = tier === 0;
  const B = bossOf(s.stage, first), E = W.endless.boss, base = difficulty(s.time_, false);
  const st = stageOf(s.stage);
  const X = Exx.bossScale;
  // 무한 2번째 보스부터 체력 완화 (첫 보스는 1배)
  const tierHp = tier === 0 ? 1 : 0.65 * Math.pow(1.3, tier - 1);
  // base.atk에는 수라 1.8배가 들어 있어 제거한 뒤 보스 배율을 적용
  const hp = B.hp * st.boss.hp * X.hp * (mode.sura ? X.suraHp : 1) * tierHp,
    atk = base.atk / (mode.sura ? 1.8 : 1) * st.boss.atk * X.atk * (mode.sura ? X.suraAtk : 1) * (1 + E.atk * tier) * Math.pow(X.endlessAtk, tier) * (first ? 1.45 : 1), spd = base.speed * st.speedMult * Math.min(E.speedMax, 1 + E.speed * tier);
  // 보스 전용 받는 피해 감소 (수라는 추가, 상한 적용)
  const def = Math.min(X.defCap ?? 0.75, (B.def ?? 0) + (mode.sura ? (X.suraDef ?? 0.08) : 0));
  const name = tier ? `강화 · ${B.name}` : B.name;
  // 훈련장의 보스 시험 소환은 허수아비를 지우지 않음
  if (tier === 0 && !s.training) clearArena(s);
  // 화면 밖에서 등장 (맵 안쪽 방향의 위 또는 아래)
  const v = s.cameras.main.worldView;
  const x = clamp(s.hero.x), y = clamp(s.hero.y > D.map / 2 ? v.y - W.margin : v.bottom + W.margin);
  const f = s.add.sprite(x, y, B.key).setDepth(4.5);
  f.setScale(40 * B.sizeMult / f.width);
  if (tier) f.setTint(0xffb0b0);
  f.setData('baseTint', tier ? 0xffb0b0 : 0);
  s.foes.add(f);
  f.setData({ type: 'boss', boss: true, tier, name, atk, hp, maxHp: hp, speed: B.speed * spd, damage: B.damage * atk, rx: 28, ry: 36,
    kb: 0, burn: 0, burnDps: 0, burnTick: 0, burnSrc: '', bladeT: 0, casting: false, next: 2, pattern: 0, move: null, spawnedAt: s.time_,
    def, invulnUntil: s.time_ + 2.2 });
  safePlay(f, B.key);
  shield(s, f);
  s.boss = f;
  if (tier === 0) s.setSpeed(1);
  s.bossWarn = 0;
  s.events.emit('boss-cutin', { key: B.key, name, line: B.line ?? '', stage: s.stage, tier });
  sfx('boss');
}

/** 보스 등장 무적 보호막: 무적이 끝나면 페이드 아웃, 보스 파괴·씬 종료 시 즉시 정리 */
function shield(s: Battle, b: Sprite) {
  const o = s.add.ellipse(b.x, b.y, 76, 76, 0xffd86b, 0.14).setStrokeStyle(2.5, 0xffe28a, 0.85).setDepth(4.7);
  const off = () => {
    s.events.off('update', follow);
    s.events.off('shutdown', clear);
    b.off('destroy', clear);
  };
  const clear = () => { off(); s.tweens.killTweensOf(o); o.destroy(); };
  const follow = () => {
    o.setPosition(b.x, b.y);
    if (s.time_ < b.getData('invulnUntil')) return;
    off();
    s.tweens.add({ targets: o, alpha: 0, duration: 220, onComplete: () => o.destroy() });
  };
  s.events.on('update', follow);
  s.events.once('shutdown', clear);
  b.once('destroy', clear);
}

function mark(s: Battle, m: Partial<Mark> & { x: number; y: number; r: number }) {
  const t = bossOf(s.stage).telegraph;
  s.marks.push({ t, max: t, kind: 'circle', ang: 0, arc: 0, width: 0, own: true, ...m });
}

/** 점프 중에는 지상 공격을 피함 */
function strike(s: Battle, inside: boolean, damage: number) { if (inside && s.air <= 0) bossHurt(s, damage * (s.boss?.getData('atk') ?? 1)); }
/** 첫 보스의 타격은 방어 35% 관통 + 피격 상한 33% */
function bossHurt(s: Battle, amount: number) { return s.boss?.getData('tier') === 0 ? s.hurt(amount, 0.35, 0.33) : s.hurt(amount); }

function inLine(hx: number, hy: number, x: number, y: number, a: number, length: number, width: number) {
  const dx = hx - x, dy = hy - y, along = dx * Math.cos(a) + dy * Math.sin(a);
  return along >= 0 && along <= length && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) <= width / 2 + 8;
}

/** 도트 시트가 있는 보스만 지정 프레임으로 자세 고정 */
function pose(b: Sprite, frame: number) {
  if (b.texture.has(String(frame))) { b.anims.stop(); b.setFrame(frame); }
}

export function updateBoss(s: Battle, dt: number) {
  for (const m of [...s.marks]) if ((m.t -= dt) <= 0) s.marks.splice(s.marks.indexOf(m), 1);
  const b = s.boss;
  if (!b?.active) return;
  const d = b.data.values, B = bossOf(s.stage, d.tier === 0);
  // 절대 벽: 다른 모든 행동보다 먼저 처리
  if (s.stage === 'hwasan' && b.getData('wallTriggered')) {
    if (!b.getData('wallCasting')) hwasanWall(s, b);
    s.invuln = 99;
    b.setPosition(d.hold.x, d.hold.y);
    return;
  }
  // seq: 발악이 진행 중인 패턴을 끊으면 이미 예약된 후속타를 버림
  const later = (fn: () => void) => { const seq = d.seq; s.later(B.telegraph, () => { if (b.active && d.seq === seq) fn(); }); };
  // 혈전 마장 발악: 체력 25% 이하에서 보스당 한 번 (일반·수라 공통)
  if (B.key === 'boss_blood' && !d.desperation && d.hp > 0 && d.hp <= d.maxHp * 0.25) bloodDesperation(s, b, B);
  // 축기 중에는 넉백에도 예고 원 중심에 고정
  if (d.hold) { b.setPosition(d.hold.x, d.hold.y); return; }
  // 도약·돌진 이동
  if (d.move) {
    const m = d.move; m.t += dt;
    const k = Math.min(1, m.t / m.time);
    b.x = m.x0 + (m.x1 - m.x0) * k; b.y = m.y0 + (m.y1 - m.y0) * k - Math.sin(k * Math.PI) * m.height;
    // 돌진 잔상 (채주는 발밑 흙먼지도)
    if (m.trail && (m.tick = (m.tick ?? 0) - dt) <= 0) {
      m.tick = 0.035;
      const sect = s.stage === 'namgung' || s.stage === 'hwasan';
      ghost(s, b, m.trail, 0.55, sect ? 420 : 240)?.setTintMode(Phaser.TintModes.FILL);
      if (m.dust) puff(s, b.x, footY(b), 3, 26);
    }
    if (k >= 1) { d.move = null; pose(b, B.key === 'boss_siwang' ? 6 : 5); m.done(); }
    return;
  }
  // 수라: 체력 50% 이하 광폭화 (패턴 가속 + 12초마다 정예 소환)
  if (mode.sura && d.hp <= d.maxHp / 2) {
    if (!d.rage) { d.rage = true; d.rageAt = 0; d.speed *= 1.2; b.setTint(0xff6666).setData('baseTint', 0xff6666); }
    d.next -= dt * 0.4;
    if ((d.rageAt -= dt) <= 0) {
      d.rageAt = 12;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, type = (B.summon?.type ?? { bamboo: 'jiangshi', canyon: 'bandit', battlefield: 'blooddemon', ice: 'ice_guard', namgung: 'namgung_disciple', hwasan: 'hwasan_disciple' }[s.stage]) as EnemyType;
        spawnEnemy(s, type, clamp(b.x + Math.cos(a) * 110), clamp(b.y + Math.sin(a) * 110), { tier: i % 3 ? 1 : 2 });
      }
    }
  }
  // 백야 발악: 체력 25% 이하에서 한 번 (일반·수라 공통)
  if (B.key === 'boss_ice' && !d.desperation && d.hp > 0 && d.hp <= d.maxHp * 0.25) {
    d.desperation = true; d.next = Math.max(d.next, 1.2);
    startDesperation(s); swirl(s, b);
  }
  // 남궁천 필살기: 체력 30% 이하에서 한 번
  if (B.key === 'boss_namgung' && !d.desperation && d.hp > 0 && d.hp <= d.maxHp * 0.3) { namgungDesperation(s, b, B); return; }
  // 착지·시전 자세를 잠깐 보여준 뒤 기본 도약으로 복귀
  if (!d.casting && !b.anims.isPlaying && (d.poseT -= dt) <= 0 && canPlay(s, b.texture.key)) safePlay(b, b.texture.key);
  if (d.casting || (d.next -= dt) > 0) return;
  d.casting = true; d.next = B.interval;
  const pattern = B.patterns[d.pattern++ % B.patterns.length];
  // 시왕(도약·팔 들기)과 채주·마장(올려베기·베기·돌진·손짓)은 프레임 구성이 다름
  const poses: Record<string, number> = B.key === 'boss_siwang' ? { leap: 5, fan: 7, summon: 4, ring: 4, dash: 5, cross: 6 }
    : { leap: 4, fan: 5, summon: 7, ring: 7, dash: 6, cross: 4 };
  const end = () => { d.casting = false; d.poseT = 0.4; };
  if (B.key === 'boss_ice') { icePattern(s, b, B, pattern, later, end); return; }
  if (B.key === 'boss_namgung') { namgungPattern(s, b, B, pattern, later, end); return; }
  if (B.key === 'boss_hwasan') { hwasanPattern(s, b, B, pattern, later, end); return; }
  pose(b, poses[pattern]);
  const toHero = () => Math.atan2(s.hero.y - b.y, s.hero.x - b.x);
  if (pattern === 'leap') {
    const L = B.leap!, x = s.hero.x, y = s.hero.y;
    mark(s, { x, y, r: L.radius });
    later(() => {
      d.move = { t: 0, time: 0.3, height: 60, x0: b.x, y0: b.y, x1: x, y1: y, done: () => {
        end();
        const fy = b.y + HERO_FOOT;
        flat(fx(s, 'ground-slam', b.x, fy), 0.7 * 1.25);
        ring(s, b.x, fy, L.radius, 0x1b4038, 9, 0.35); ring(s, b.x, fy, L.radius * 0.72, 0x52e0b8, 4, 0.25);
        debris(s, b.x, fy, [0xe8d27a, 0xc23a2a, 0x8a7655, 0x52e0b8], 14, L.radius);
        s.cameras.main.shake(180, 0.006);
        strike(s, Phaser.Math.Distance.Between(b.x, b.y, s.hero.x, s.hero.y) <= L.radius, L.damage);
      } };
    });
  } else if (pattern === 'fan') {
    const F = B.fan!, a = toHero(), x = b.x, y = b.y, arc = Phaser.Math.DegToRad(F.arc);
    mark(s, { x, y, r: F.radius, kind: 'fan', ang: a, arc });
    later(() => {
      end(); nokrimCleave(s, x, y + HERO_FOOT, F.radius, a, arc);
      const diff = Phaser.Math.Angle.Wrap(toHero() - a);
      strike(s, Phaser.Math.Distance.Between(x, y, s.hero.x, s.hero.y) <= F.radius && Math.abs(diff) <= arc / 2, F.damage);
    });
  } else if (pattern === 'dash') {
    const C = B.dash!;
    const charge = (left: number) => {
      const a = toHero(), x = b.x, y = b.y;
      mark(s, { x, y, r: C.length, kind: 'line', ang: a, width: C.width * 2 });
      later(() => {
        d.damage = C.damage * d.atk;
        const nokrim = B.key === 'boss_nokrim', x1 = clamp(x + Math.cos(a) * C.length), y1 = clamp(y + Math.sin(a) * C.length);
        d.move = { t: 0, time: C.time, height: 0, x0: x, y0: y, x1, y1, trail: nokrim ? 0x6e2a16 : 0xd82038, dust: nokrim,
          done: () => { dashImpact(s, x1, y1 + HERO_FOOT, a, nokrim); d.damage = B.damage * d.atk; if (left > 1) charge(left - 1); else end(); } };
      });
    };
    charge(C.count);
  } else if (pattern === 'cross') {
    const C = B.cross!, x = b.x, y = b.y, angles = [0, 1, 2, 3].map(i => i * Math.PI / 2);
    // 직선 대신 판정 범위를 따라 번지는 원형 파동
    for (const a of angles) for (let d = C.width; d < C.length; d += C.width * 2) mark(s, { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: C.width });
    later(() => {
      end();
      bloodCross(s, x, y + HERO_FOOT, C.length, C.width * 2);
      strike(s, angles.some(a => inLine(s.hero.x, s.hero.y, x, y, a, C.length, C.width * 2)), C.damage);
    });
  } else if (pattern === 'summon') {
    const S = B.summon!, extra = S.extraType ? S.extraCount ?? 0 : 0, total = S.count + extra;
    const spots = Array.from({ length: total }, (_, i) => {
      const a = Math.PI * 2 * i / total;
      // 추가 몹은 원 둘레에 고르게 끼워 넣음
      const type = Math.floor((i + 1) * extra / total) > Math.floor(i * extra / total) ? S.extraType! : S.type;
      return [clamp(b.x + Math.cos(a) * S.radius), clamp(b.y + Math.sin(a) * S.radius), type as EnemyType] as const;
    });
    spots.forEach(([x, y]) => mark(s, { x, y, r: 18 }));
    later(() => {
      end();
      const nokrim = B.key === 'boss_nokrim', blood = B.key === 'boss_blood';
      if (nokrim) {
        ring(s, b.x, b.y + HERO_FOOT, 130, 0xc98a2a, 9, 0.15); ring(s, b.x, b.y + HERO_FOOT, 105, 0xffd35a, 4, 0.15);
        s.cameras.main.shake(200, 0.004);
      }
      if (blood) {
        ring(s, b.x, b.y + HERO_FOOT, 130, 0xb8142a, 10, 0.15); ring(s, b.x, b.y + HERO_FOOT, 105, 0xff4055, 4, 0.15);
        s.cameras.main.shake(200, 0.004);
      }
      for (const [x, y, type] of spots) if (alive(s) < W.max) {
        const foot = footY(summonMob(s, b, type, x, y));
        if (nokrim) { puff(s, x, foot, 6, 24); scatter(s, x, foot - 6, [0xff3b22, 0xc41c10, 0xff8a3a], 8, 30, 380); }
        else if (blood) { ring(s, x, foot, 22, 0xb8142a, 4, 0.3); scatter(s, x, foot - 6, BLOOD, 8, 30, 380); }
        else { talisman(s, x, foot); for (let i = 0; i < 6; i++) rise(s, x + Phaser.Math.Between(-13, 13), foot - Phaser.Math.Between(0, 6), i * 45); }
      }
    });
  } else {
    const R = B.ring!;
    mark(s, { x: b.x, y: b.y, r: 50, spokes: R.count });
    later(() => {
      end();
      const fy = b.y + HERO_FOOT, blood = B.key === 'boss_blood';
      if (blood) { ring(s, b.x, fy, 90, 0xb8142a, 10, 0.2); ring(s, b.x, fy, 72, 0xff4055, 4, 0.2); }
      else burst(s, 'dark-explosion', b.x, fy, { scale: 0.55, tint: 0x52e0b8, from: 6, speed: 2, ms: 520, alpha: 0.75 })?.setTintMode(Phaser.TintModes.FILL);
      volley(s, b, R.count, R.speed, R.damage * d.atk, blood);
    });
  }
}

const BLOOD = [0xff4055, 0xb8142a, 0x5a0610];

/** 원형 탄막: 1.25배 + 꼬리 입자, 혈탄은 따라다니는 발광 (판정은 그대로) */
function volley(s: Battle, b: Sprite, count: number, speed: number, damage: number, blood: boolean) {
  const from = s.bullets.length;
  for (let i = 0; i < count; i++) shoot(s, b.x, b.y, Math.PI * 2 * i / count, speed, damage);
  for (const u of s.bullets.slice(from)) {
    u.o.setScale(1.25);
    u.trail = blood ? 0xd81830 : s.stage === 'namgung' ? 0x6cd8ff : 0x52e0b8;
    if (b.getData('tier') === 0) { u.pierce = 0.35; u.cap = 0.33; }
    if (!blood) continue;
    const glow = s.add.ellipse(u.o.x, u.o.y, 22, 22, 0xff2038, 0.45).setDepth(5.9).setBlendMode('ADD');
    u.glow = glow; u.o.once('destroy', () => glow.destroy());
  }
}

/** 바닥에 퍼지는 흙먼지 연무 */
function puff(s: Battle, x: number, y: number, n: number, r: number) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = r * Phaser.Math.FloatBetween(0.4, 1);
    const o = take(s, 'px', () => s.add.ellipse(x, y, 12, 12 * GROUND_SQUASH, Phaser.Math.RND.pick([0x8a7655, 0x6b5a3e, 0xa8906a]), 0.6).setDepth(DEPTH_GROUND_FX + 0.25));
    if (o) s.tweens.add({ targets: o, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * GROUND_SQUASH, scaleX: 2, scaleY: 2, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => o.destroy() });
  }
}

/** 튀어 올랐다가 바닥에 떨어지는 도트 파편. dir·arc를 주면 그 부채꼴 안으로만 */
function debris(s: Battle, x: number, y: number, colors: number[], n: number, r: number, dir = 0, arc = Math.PI * 2) {
  for (let i = 0; i < n; i++) {
    const a = dir - arc / 2 + arc * (i + Math.random()) / n, d = r * Phaser.Math.FloatBetween(0.55, 1.05);
    const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * GROUND_SQUASH;
    const o = take(s, 'px', () => s.add.rectangle(x, y, 3, i % 3 ? 3 : 6, colors[i % colors.length]).setDepth(6.3));
    if (!o) continue;
    s.tweens.add({ targets: o, x: tx, duration: 340, onComplete: () => o.destroy() });
    s.tweens.chain({ targets: o, tweens: [{ y: ty - Phaser.Math.Between(14, 30), duration: 160, ease: 'Quad.easeOut' }, { y: ty, duration: 180, ease: 'Quad.easeIn' }] });
  }
}

/** 강시 소환: 발밑의 납작한 청록 부적진 */
function talisman(s: Battle, x: number, y: number) {
  const g = s.add.graphics().fillStyle(0x1b4038, 0.65).fillCircle(0, 0, 22).lineStyle(2, 0x52e0b8, 0.95).strokeCircle(0, 0, 22).strokeCircle(0, 0, 13);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.fillStyle(0xe8d27a, 0.9).fillRect(Math.cos(a) * 17 - 2, Math.sin(a) * 17 - 4, 4, 8); }
  const c = s.add.container(x, y, [g]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.2);
  s.tweens.add({ targets: g, rotation: Math.PI / 2, duration: 700 });
  s.tweens.add({ targets: c, alpha: 0, delay: 450, duration: 250, onComplete: () => c.destroy() });
}

/** 솟아오르는 영혼 불티 하나 */
function rise(s: Battle, x: number, y: number, delay: number) {
  const o = take(s, 'px', () => s.add.rectangle(x, y, 3, 4, delay % 90 ? 0xb8fff0 : 0x52e0b8).setDepth(6.3).setAlpha(0));
  if (o) s.tweens.add({ targets: o, delay, alpha: { from: 1, to: 0 }, y: y - Phaser.Math.Between(24, 40), duration: 520, onComplete: () => o.destroy() });
}

/** 채주 대도: 판정 부채꼴을 채우는 섬광 + 황토·적금 2중 참격 + 지면 강타. (x, y)는 예고를 그린 발밑 좌표 */
function nokrimCleave(s: Battle, x: number, y: number, r: number, a: number, arc: number) {
  // 판정·예고가 원형이라 섬광도 납작하게 누르지 않음
  const g = s.add.graphics().setDepth(DEPTH_GROUND_FX + 0.2);
  for (const [k, color, alpha] of [[1, 0xc9791e, 0.55], [0.7, 0xffc04a, 0.4]]) g.fillStyle(color, alpha).slice(x, y, r * k, a - arc / 2, a + arc / 2).fillPath();
  s.tweens.add({ targets: g, alpha: 0, delay: 100, duration: 260, onComplete: () => g.destroy() });
  // vfx_slash(142×192)의 보이는 초승달 약 125×170을 호의 현 길이에 맞춤
  const sy = 2 * r * Math.sin(arc / 2) / 170;
  for (const [tint, k, reach, ms] of [[0xff8c2a, 1, 1, 300], [0xffe090, 0.72, 0.9, 240]]) {
    const w = r * 0.62 * k, at = r * reach - w * 0.44;
    blade(s, x + Math.cos(a) * at, y + Math.sin(a) * at, a, w * 142 / 125, 192 * sy * k, tint, ms);
  }
  burst(s, 'heavy-cleave', x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, { scale: 1.3, flip: Math.cos(a) < 0, from: 3, speed: 1.6 });
  debris(s, x, y, [0x8a7655, 0xc9b184, 0xff8c2a, 0xffd35a], 16, r, a, arc);
  s.cameras.main.shake(200, 0.007);
}

/** 돌진 끝점: 채주는 지면 충격파, 마장은 혈적 2연참 */
function dashImpact(s: Battle, x: number, y: number, a: number, nokrim: boolean) {
  if (nokrim) {
    flat(fx(s, 'ground-slam', x, y), 0.4);
    puff(s, x, y, 8, 40);
    s.cameras.main.shake(120, 0.004);
    return;
  }
  const k = 1.6;
  burst(s, 'double-slash', x, y, { sx: Math.cos(a) < 0 ? -k : k, sy: k, tint: 0xff3048, add: true, speed: 1.5 });
  scatter(s, x, y - 14, BLOOD, 10, 44, 360);
}

/** 마장 십자 검강: 판정 길이·폭을 채우는 2중 띠 + 65px 간격 연쇄 폭발. (x, y)는 예고를 그린 발밑 좌표 */
function bloodCross(s: Battle, x: number, y: number, length: number, width: number) {
  for (let i = 0; i < 4; i++) {
    const cx = Math.round(Math.cos(i * Math.PI / 2)), cy = Math.round(Math.sin(i * Math.PI / 2));
    // 회전 없이 가로·세로 사각형으로 깔아 판정과 같은 길이를 유지
    for (const [w, color, alpha] of [[width, 0xb8142a, 0.75], [width * 0.36, 0xff9090, 0.95]]) {
      const o = s.add.rectangle(x + cx * length / 2, y + cy * length / 2, cx ? length : w, cy ? length : w, color, alpha).setDepth(DEPTH_GROUND_FX + 0.15).setBlendMode('ADD');
      s.tweens.add({ targets: o, alpha: 0, delay: 220, duration: 300, onComplete: () => o.destroy() });
    }
    for (let d = 65; d <= length; d += 65) s.later(0.24 * d / length, () => {
      const ex = x + cx * d, ey = y + cy * d;
      burst(s, 'dark-explosion', ex, ey, { scale: 0.34, tint: 0xff3048, from: 6, speed: 2.4, ms: 440 });
      scatter(s, ex, ey - 6, BLOOD, 4, 34, 340);
    });
  }
  s.cameras.main.shake(220, 0.007);
}

/** 혈해 대폭발: 1.45초 축기 → 반경 270px(첫 보스 378px) 타원 폭발 + 혈탄 24발 */
const SEA = { radius: 270, wait: 1.45, mult: 1.85, bullets: 24 };
function bloodDesperation(s: Battle, b: Sprite, B: BossCfg) {
  const d = b.data.values, x = b.x, y = footY(b);
  // 진행 중인 패턴(예고·돌진)은 끊음
  d.desperation = true; d.seq = 1; d.move = null; d.casting = true; d.damage = B.damage * d.atk; d.hold = { x: b.x, y: b.y };
  s.marks = s.marks.filter(m => !m.own);
  pose(b, 7);
  const seaR = d.tier === 0 ? Math.round(SEA.radius * 1.4) : SEA.radius;
  b.setData('bannerTill', s.time_ + SEA.wait + 0.6);
  // 예고 그래픽은 HERO_FOOT만큼 내려 그려지므로 미리 빼 둠
  mark(s, { x, y: y - HERO_FOOT, r: seaR, t: SEA.wait, max: SEA.wait, flat: true });
  sfx('boss'); sfx('blizzard'); s.cameras.main.shake(SEA.wait * 1000, 0.006);
  for (let i = 0; i < 14; i++) s.later(i * 0.08, () => {
    if (!b.active) return;
    for (let j = 0; j < 5; j++) {
      const a = Math.random() * Math.PI * 2, r = seaR * Phaser.Math.FloatBetween(0.85, 1.2);
      const o = take(s, 'px', () => s.add.rectangle(x + Math.cos(a) * r, y + Math.sin(a) * r * GROUND_SQUASH, 4, 4, BLOOD[j % 3]).setDepth(6.3).setAlpha(0.5));
      if (o) s.tweens.add({ targets: o, x: b.x, y: b.y, alpha: 1, duration: 320, ease: 'Quad.easeIn', onComplete: () => o.destroy() });
    }
  });
  s.later(SEA.wait, () => {
    if (!b.active) return;
    d.hold = null; d.casting = false; d.poseT = 0.4; d.next = B.interval;
    burst(s, 'dark-explosion', x, y, { scale: 1.8 * (seaR / 200), tint: 0xff2838, from: 6, speed: 1.3 });
    burst(s, 'fire-ring', x, y, { flat: true, scale: seaR * 2 / 188, tint: 0xc01428, from: 9, speed: 1.6 });
    ring(s, x, y, seaR, 0xb8142a, 12, 0.3); ring(s, x, y, seaR, 0xff9090, 4, 0.2);
    scatter(s, x, y, BLOOD, 40, seaR, 560);
    sfx('fire_blast'); sfx('blood_slash'); s.cameras.main.shake(500, 0.012);
    strike(s, Math.hypot(s.hero.x - x, (s.hero.y + HERO_FOOT - y) / GROUND_SQUASH) <= seaR, B.damage * SEA.mult);
    volley(s, b, SEA.bullets, B.ring!.speed, B.ring!.damage * d.atk, true);
  });
}

const FROST = [0xffffff, 0xbfefff, 0x6fc6ff];

/** 발악 예고: 보스 발밑의 납작한 냉기 소용돌이 */
function swirl(s: Battle, b: Sprite) {
  const g = s.add.graphics();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    g.lineStyle(i % 2 ? 3 : 6, i % 2 ? 0xffffff : 0x5fbfff, 0.8);
    for (const [r, from] of [[50, 0], [85, 0.7], [120, 1.4]]) { g.beginPath(); g.arc(0, 0, r, a + from, a + from + 0.6); g.strokePath(); }
  }
  const c = s.add.container(b.x, footY(b), [g]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.2);
  s.tweens.add({ targets: g, rotation: Math.PI * 4, duration: 1200 });
  s.tweens.add({ targets: c, alpha: 0, delay: 1000, duration: 200, onComplete: () => c.destroy() });
}

/** 납작 충격파 링 */
function ring(s: Battle, x: number, y: number, r: number, color: number, width: number, from: number) {
  const o = s.add.ellipse(x, y, r * 2, r * 2 * GROUND_SQUASH).setStrokeStyle(width, color).setDepth(DEPTH_GROUND_FX + 0.2).setScale(from);
  s.tweens.add({ targets: o, scale: 1, duration: 200 });
  s.tweens.add({ targets: o, alpha: 0, delay: 220, duration: 280, onComplete: () => o.destroy() });
}

/** 2중 발광 빙창 궤적: 냉기 외곽 + 청백 코어, 60px 간격 폭발 */
function spearTrail(s: Battle, x: number, y: number, a: number, length: number, width: number) {
  for (const [w, color, alpha] of [[width, 0x3a8dff, 0.5], [width * 0.4, 0xeaffff, 0.9]]) {
    const o = s.add.rectangle(x, y, length, w, color, alpha).setOrigin(0, 0.5).setRotation(a).setDepth(DEPTH_GROUND_FX + 0.15).setBlendMode('ADD');
    s.tweens.add({ targets: o, alpha: 0, delay: 180, duration: 320, onComplete: () => o.destroy() });
  }
  for (let d = 60; d <= length; d += 60) s.later(0.22 * d / length, () => {
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    burst(s, 'frost-nova', px, py, { scale: width / 130, speed: 1.6, flat: true });
    scatter(s, px, py, FROST, 3, width, 320);
  });
}

/** 빙주 자리의 바닥 서리 균열 */
function crack(s: Battle, x: number, y: number, r: number) {
  const g = s.add.graphics().setDepth(DEPTH_GROUND_FX + 0.1).lineStyle(2, 0xcff4ff, 0.85);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9, b = a + (i % 2 ? 0.3 : -0.3);
    g.lineBetween(x, y, x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55 * GROUND_SQUASH);
    g.lineBetween(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55 * GROUND_SQUASH, x + Math.cos(b) * r, y + Math.sin(b) * r * GROUND_SQUASH);
  }
  s.tweens.add({ targets: g, alpha: 0, delay: 900, duration: 600, onComplete: () => g.destroy() });
}

/** 북해빙궁주 백야 4패턴. 판정은 발밑 좌표 + 납작한 타원 (규칙 A·B) */
function icePattern(s: Battle, b: Sprite, B: BossCfg, pattern: string, later: (fn: () => void) => void, end: () => void) {
  const d = b.data.values, x = b.x, y = footY(b);
  const hx = () => s.hero.x, hy = () => s.hero.y + HERO_FOOT;
  const dist = (cx: number, cy: number) => Math.hypot(hx() - cx, (hy() - cy) / GROUND_SQUASH);
  const hurt = (inside: boolean, damage: number, chill = 0) => {
    if (inside && s.air <= 0 && bossHurt(s, damage * d.atk) && chill) addChill(s, chill);
  };
  const act = () => { safePlay(b, 'boss_ice_atk'); sfx('ice_cast'); };
  act();
  if (pattern === 'ice_spears') {
    const C = B.spears!, n = d.rage ? C.rageCount : C.count, a0 = Math.atan2(hy() - y, hx() - x);
    const angles = Array.from({ length: n }, (_, i) => a0 + Phaser.Math.DegToRad((i - (n - 1) / 2) * C.spread));
    for (const a of angles) mark(s, { x, y, r: C.length, kind: 'line', ang: a, width: C.width, ice: true });
    later(() => {
      end(); sfx('ice_dragon');
      burst(s, 'frost-nova', x, y, { scale: 0.45, flat: true });
      for (const a of angles) {
        spearTrail(s, x, y, a, C.length, C.width);
        const o = s.add.image(x, y - 16, 'vfx_ice_dragon').setRotation(a).setFlipY(Math.cos(a) < 0).setScale(1.4).setDepth(6);
        s.tweens.add({ targets: o, x: x + Math.cos(a) * C.length, y: y - 16 + Math.sin(a) * C.length, duration: 220, onComplete: () => o.destroy() });
      }
      // 빠른 관통창이라 발사 순간에 선 전체를 판정 (지형 무시)
      hurt(angles.some(a => inLine(hx(), hy(), x, y, a, C.length, C.width)), C.damage);
    });
  } else if (pattern === 'frost_donut') {
    const C = B.donut!;
    mark(s, { x, y, r: C.outer, inner: C.inner, kind: 'donut', ice: true });
    later(() => {
      end(); sfx('ice_burst');
      const mid = (C.inner + C.outer) / 2;
      for (let i = 0; i < 12; i++) s.later(i * 0.02, () => {
        const a = i * Math.PI / 6, px = x + Math.cos(a) * mid, py = y + Math.sin(a) * mid * GROUND_SQUASH;
        burst(s, 'frost-nova', px, py, { scale: 0.45, speed: 1.4 });
        burst(s, 'ice-shatter', px, py, { scale: 0.6, speed: 1.4 });
        scatter(s, px, py, FROST, 5, (C.outer - C.inner) / 2, 380);
      });
      for (const r of [C.inner, C.outer]) { ring(s, x, y, r, 0x5fbfff, 6, 0.85); ring(s, x, y, r, 0xffffff, 2, 0.7); }
      const r = dist(x, y);
      hurt(r > C.inner && r <= C.outer, C.damage, C.chill);
    });
  } else if (pattern === 'glacier_chase') {
    const C = B.chase!;
    const drop = (i: number) => {
      if (!b.active) return;
      act();
      const px = hx(), py = hy();
      mark(s, { x: px, y: py, r: C.radius, t: C.delay, max: C.delay, ice: true });
      s.later(C.delay, () => {
        if (!b.active) return;
        iceSpikes(s, px, py, C.radius * 1.5);
        burst(s, 'ice-shatter', px, py, { scale: C.radius * 3 / 187 });
        crack(s, px, py, C.radius);
        hurt(dist(px, py) <= C.radius, C.damage);
        if (i === C.count - 1) end();
      });
      if (i < C.count - 1) s.later(C.gap, () => drop(i + 1));
    };
    drop(0);
  } else {
    const C = B.frost!, total = C.wolves + C.guards;
    const spots = Array.from({ length: total }, (_, i) => {
      const a = Math.PI * 2 * i / total;
      return [clamp(x + Math.cos(a) * C.radius), clamp(b.y + Math.sin(a) * C.radius), i % 2 ? 'ice_guard' : 'frost_wolf'] as const;
    });
    for (const [px, py] of spots) mark(s, { x: px, y: py + 21, r: 18, ice: true });
    later(() => {
      end(); sfx('ice_burst');
      burst(s, 'frost-nova', x, y, { scale: 1.1, flat: true });
      for (const [px, py, type] of spots) if (alive(s) < W.max) summonMob(s, b, type, px, py);
      const speed = C.speed * STAGES.find(v => v.id === 'ice')!.boss.tempo;
      const from = s.bullets.length;
      for (let i = 0; i < C.count; i++) shoot(s, b.x, b.y, Math.PI * 2 * i / C.count, speed, C.damage * d.atk, C.chill);
      // 시인성: 이번에 쏜 냉기탄만 청백 틴트·1.25배 (판정은 그대로)
      for (const u of s.bullets.slice(from)) {
        u.o.setTint(0xbfefff).setScale(1.25);
        if (b.getData('tier') === 0) { u.pierce = 0.35; u.cap = 0.33; }
      }
    });
  }
}

const AZURE = 0x6cd8ff, GOLDEN = 0xffd35a;
const SWORD = [AZURE, GOLDEN, 0xffffff];

/** 창천·왕금 검기 파동 + 백열 코어 + 푸른 스파크. (x, y)는 발밑 좌표, (x, y)에서 a 방향으로 length */
function swordBeam(s: Battle, x: number, y: number, a: number, length: number, width: number) {
  const c = Math.cos(a), n = Math.sin(a), mx = x + c * length / 2, my = y + n * length / 2;
  // 판정 폭 표시는 바닥에 남김
  const o = s.add.rectangle(x, y, length, width, 0x2a8ce0, 0.35).setOrigin(0, 0.5).setRotation(a).setDepth(DEPTH_GROUND_FX + 0.15).setBlendMode('ADD');
  s.tweens.add({ targets: o, alpha: 0, delay: 180, duration: 300, onComplete: () => o.destroy() });
  spindle(s, mx, my, a, length * 1.1, [[width * 1.2, 0x2a8ce0, 0.6], [width * 0.65, GOLDEN, 0.8], [width * 0.22, 0xffffff, 1]], 300);
  for (let d = 50; d <= length; d += 100) s.later(0.2 * d / length, () => {
    const ex = x + c * d, ey = y + n * d;
    glow(s, 'sword-slash', ex, ey, d % 200 === 50 ? AZURE : GOLDEN, { rot: a, scale: Phaser.Math.Clamp(width / 70, 0.6, 1.3), speed: 1.4 });
    glow(s, 'hit-spark', ex, ey, 0x8fe0ff, { rot: a, scale: 0.7, speed: 1.3 });
    scatter(s, ex, ey, SWORD, 4, width, 320);
  });
}

/** 황금 검강 기둥. (x, y)는 발밑 */
function goldPillar(s: Battle, x: number, y: number, scale: number) {
  glow(s, 'flame-pillar', x, y, GOLDEN, { scale, speed: 1.4 });
  spindle(s, x, y - 75 * scale, -Math.PI / 2, 170 * scale, [[34 * scale, GOLDEN, 0.55], [9 * scale, 0xffffff, 0.95]], 320);
}

/** 호법 소환: 납작한 황금 진법. (x, y)는 발밑 */
function goldSeal(s: Battle, x: number, y: number, ms: number) {
  const g = s.add.graphics().lineStyle(2, GOLDEN, 0.95).strokeCircle(0, 0, 30).strokeCircle(0, 0, 20);
  g.strokeRect(-14, -14, 28, 28).lineStyle(1.5, AZURE, 0.9);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.lineBetween(Math.cos(a) * 20, Math.sin(a) * 20, Math.cos(a) * 30, Math.sin(a) * 30); }
  const c = s.add.container(x, y, [g]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.2);
  s.tweens.add({ targets: g, rotation: Math.PI, duration: ms, onComplete: () => c.destroy() });
}

/** 남궁천 4패턴. 좌표·판정은 기존 보스 패턴과 같이 몸 좌표 기준, 그림만 HERO_FOOT 아래 */
function namgungPattern(s: Battle, b: Sprite, B: BossCfg, pattern: string, later: (fn: () => void) => void, end: () => void) {
  const d = b.data.values;
  const toHero = () => Math.atan2(s.hero.y - b.y, s.hero.x - b.x);
  const act = () => { safePlay(b, 'boss_namgung_atk'); sfx('blood_slash'); };
  act();
  if (pattern === 'ng_slash') {
    const C = B.ngSlash!, x = b.x, y = b.y, a0 = toHero();
    const angles = Array.from({ length: C.count }, (_, i) => a0 + Phaser.Math.DegToRad((i - (C.count - 1) / 2) * C.spread));
    for (const a of angles) mark(s, { x, y, r: C.length, kind: 'line', ang: a, width: C.width });
    later(() => {
      end(); sfx('blood_slash');
      for (const a of angles) {
        swordBeam(s, x, y + HERO_FOOT, a, C.length, C.width);
        blade(s, x + Math.cos(a) * 70, y + HERO_FOOT + Math.sin(a) * 70, a, 70, 110, AZURE, 260);
      }
      strike(s, angles.some(a => inLine(s.hero.x, s.hero.y, x, y, a, C.length, C.width)), C.damage);
    });
  } else if (pattern === 'ng_domain') {
    const C = B.ngDomain!, x = b.x, y = b.y, seq = d.seq;
    const angles = [0, 1, 2, 3].map(i => i * Math.PI / 2);
    mark(s, { x, y, r: C.radius, flat: true });
    later(() => {
      const fy = y + HERO_FOOT;
      ring(s, x, fy, C.radius, GOLDEN, 10, 0.3); ring(s, x, fy, C.radius * 0.72, AZURE, 5, 0.2);
      scatter(s, x, fy, SWORD, 24, C.radius, 420);
      burst(s, 'fire-ring', x, fy, { flat: true, scale: C.radius * 2 / 188, tint: GOLDEN, add: true, from: 9, speed: 1.5 });
      s.later(0.12, () => glow(s, 'ground-slam', x, fy, AZURE, { flat: true, scale: C.radius * 2 / 240 }));
      groundCrack(s, x, fy, C.radius * 0.8, 0x0c1c38, GOLDEN);
      s.cameras.main.shake(200, 0.007); sfx('fire_blast');
      strike(s, Math.hypot(s.hero.x - x, (s.hero.y - y) / GROUND_SQUASH) <= C.radius, C.damage);
      for (const a of angles) mark(s, { x, y, r: C.crossLen, kind: 'line', ang: a, width: C.crossWidth, t: 0.35, max: 0.35 });
      s.later(0.35, () => {
        if (!b.active || d.seq !== seq) return;
        end(); sfx('blood_slash'); s.cameras.main.shake(220, 0.007);
        goldPillar(s, x, fy, 1.2);
        for (const a of angles) {
          swordBeam(s, x, fy, a, C.crossLen, C.crossWidth);
          for (const k of [0.45, 0.85]) goldPillar(s, x + Math.cos(a) * C.crossLen * k, fy + Math.sin(a) * C.crossLen * k, 0.8);
          groundCrack(s, x + Math.cos(a) * C.crossLen * 0.55, fy + Math.sin(a) * C.crossLen * 0.55, C.crossWidth, 0x0c1c38, GOLDEN, 900);
        }
        strike(s, angles.some(a => inLine(s.hero.x, s.hero.y, x, y, a, C.crossLen, C.crossWidth)), C.damage);
      });
    });
  } else if (pattern === 'ng_summon') {
    const C = B.ngSummon!;
    const room = () => Math.max(0, C.cap - (s.foes.getChildren() as Sprite[]).filter(f => f.active && f.getData('type') === 'namgung_guardian').length);
    const n = Math.min(C.add, room());
    if (!n) {
      mark(s, { x: b.x, y: b.y, r: 50, spokes: C.fallbackCount });
      later(() => {
        end();
        ring(s, b.x, b.y + HERO_FOOT, 90, AZURE, 8, 0.2); ring(s, b.x, b.y + HERO_FOOT, 72, GOLDEN, 4, 0.2);
        volley(s, b, C.fallbackCount, C.fallbackSpeed, C.fallbackDamage * d.atk, false);
      });
      return;
    }
    const turn = Math.random() * Math.PI * 2;
    const spots = Array.from({ length: n }, (_, i) => {
      const a = turn + Math.PI * 2 * i / n;
      return [clamp(b.x + Math.cos(a) * C.radius), clamp(b.y + Math.sin(a) * C.radius)] as const;
    });
    spots.forEach(([x, y]) => { mark(s, { x, y, r: 22, flat: true }); goldSeal(s, x, y + HERO_FOOT, B.telegraph * 1000); });
    later(() => {
      end();
      // 예고 중에 수가 바뀌어도 상한을 넘기지 않게 스폰 직전에 다시 셈
      for (const [x, y] of spots.slice(0, room())) {
        const foot = footY(summonMob(s, b, 'namgung_guardian', x, y));
        ring(s, x, foot, 30, GOLDEN, 5, 0.3); ring(s, x, foot, 20, AZURE, 3, 0.3);
        goldSeal(s, x, foot, 600); goldPillar(s, x, foot, 0.85);
        scatter(s, x, foot - 6, SWORD, 10, 32, 400);
      }
    });
  } else {
    const C = B.ngDash!;
    const charge = (left: number) => {
      const a = toHero(), x = b.x, y = b.y;
      act();
      mark(s, { x, y, r: C.length, kind: 'line', ang: a, width: C.width * 2 });
      later(() => {
        d.damage = C.damage * d.atk;
        const x1 = clamp(x + Math.cos(a) * C.length), y1 = clamp(y + Math.sin(a) * C.length);
        ghost(s, b, AZURE, 0.75, 700)?.setTintMode(Phaser.TintModes.FILL).setBlendMode('ADD');
        d.move = { t: 0, time: C.time, height: 0, x0: x, y0: y, x1, y1, trail: 0x2a8ce0,
          done: () => {
            d.damage = B.damage * d.atk;
            const fy = y1 + HERO_FOOT;
            ring(s, x1, fy, 72, AZURE, 7, 0.3); ring(s, x1, fy, 52, GOLDEN, 3, 0.2);
            glow(s, 'ground-slam', x1, fy, AZURE, { flat: true, scale: 0.6 });
            groundCrack(s, x1, fy, 62, 0x0c1c38, AZURE, 500);
            spindle(s, (x + x1) / 2, (y + y1) / 2, a, Math.hypot(x1 - x, y1 - y), [[30, AZURE, 0.6], [8, 0xffffff, 0.95]], 220);
            scatter(s, x1, fy, SWORD, 10, 60, 340); s.cameras.main.shake(120, 0.005);
            strike(s, Math.hypot(s.hero.x - x1, (s.hero.y - y1) / GROUND_SQUASH) <= 72, C.damage);
            if (left > 1) charge(left - 1); else end();
          } };
      });
    };
    charge(C.count);
  }
}

/** 제왕검형·천하호령: 원형 역장 → ±40° X자 일검 2연 + 방사 검기 */
const DECREE = { radius: 260, wait: 1.3, gap: 0.55, mult: 1.6, length: 560, width: 64, bullets: 22 };
function namgungDesperation(s: Battle, b: Sprite, B: BossCfg) {
  const d = b.data.values, x = b.x, y = b.y, fy = y + HERO_FOOT, seq = (d.seq ?? 0) + 1;
  // 진행 중인 패턴(예고·돌진)은 끊음
  d.desperation = true; d.seq = seq; d.move = null; d.casting = true; d.damage = B.damage * d.atk; d.hold = { x, y };
  s.marks = s.marks.filter(m => !m.own);
  d.invulnUntil = s.time_ + 0.9; shield(s, b);
  safePlay(b, 'boss_namgung_atk');
  toast('「제왕검형·천하호령」', true);
  const R = DECREE.radius * (d.tier === 0 ? 1.25 : 1);
  mark(s, { x, y, r: R, flat: true, t: DECREE.wait, max: DECREE.wait });
  sfx('boss'); s.cameras.main.shake(DECREE.wait * 1000, 0.005);
  const alive = () => b.active && d.seq === seq;
  // 바닥 예고보다 아래에 깔아 지면만 어둡게 함
  const dark = s.add.rectangle(x, y, D.map * 2, D.map * 2, 0x020614, 0).setDepth(DEPTH_GROUND_FX - 0.01);
  s.tweens.add({ targets: dark, fillAlpha: 0.62, duration: 300 });
  s.tweens.add({ targets: dark, alpha: 0, delay: (DECREE.wait + DECREE.gap * 2) * 1000, duration: 450, onComplete: () => dark.destroy() });
  const cut = (deg: number, last: boolean) => {
    const a = Phaser.Math.DegToRad(deg), half = DECREE.length, sx = x - Math.cos(a) * half, sy = y - Math.sin(a) * half;
    mark(s, { x: sx, y: sy, r: half * 2, kind: 'line', ang: a, width: DECREE.width, t: DECREE.gap, max: DECREE.gap });
    s.later(DECREE.gap, () => {
      if (!alive()) return;
      safePlay(b, 'boss_namgung_atk'); sfx('blood_slash'); s.cameras.main.shake(240, 0.01);
      swordBeam(s, sx, sy + HERO_FOOT, a, half * 2, DECREE.width);
      spindle(s, x, fy, a, half * 2.2, [[DECREE.width * 2, AZURE, 0.35], [DECREE.width, GOLDEN, 0.5], [18, 0xffffff, 1]], 380);
      for (const k of [-0.6, -0.25, 0.25, 0.6]) glow(s, 'lightning-strike', x + Math.cos(a) * half * k, fy + Math.sin(a) * half * k, 0x9fe4ff, { scale: 0.8, speed: 1.4 });
      strike(s, inLine(s.hero.x, s.hero.y, sx, sy, a, half * 2, DECREE.width), B.damage * DECREE.mult);
      if (!last) return;
      d.hold = null; d.casting = false; d.poseT = 0.4; d.next = B.interval;
      volley(s, b, DECREE.bullets, B.ngSummon!.fallbackSpeed, B.ngSummon!.fallbackDamage * d.atk, false);
    });
  };
  s.later(DECREE.wait, () => {
    if (!alive()) return;
    ring(s, x, fy, R, GOLDEN, 12, 0.3); ring(s, x, fy, R * 0.8, AZURE, 6, 0.2);
    burst(s, 'fire-ring', x, fy, { flat: true, scale: R * 2 / 188, tint: GOLDEN, add: true, from: 9, speed: 1.3 });
    glow(s, 'ground-slam', x, fy, GOLDEN, { flat: true, scale: R * 2 / 240 });
    groundCrack(s, x, fy, R * 0.75, 0x0c1c38, GOLDEN, 1200);
    goldPillar(s, x, fy, 1.6);
    scatter(s, x, fy, SWORD, 40, R, 560); sfx('fire_blast'); s.cameras.main.shake(400, 0.011);
    strike(s, Math.hypot(s.hero.x - x, (s.hero.y - y) / GROUND_SQUASH) <= R, B.damage * DECREE.mult);
    cut(40, false);
    s.later(DECREE.gap, () => { if (alive()) cut(-40, true); });
  });
}

const PLUM = [0xff78b4, 0xd8285a, 0xffd6e8];

/** 매화 진법: 5잎 매화 문양 + 테두리를 도는 꽃잎 (예고 시간 동안 유지) */
function plumArray(s: Battle, x: number, y: number, r: number, ms: number) {
  const flower = s.add.graphics(), rim = s.add.graphics().lineStyle(3, 0xff78b4, 0.95).strokeCircle(0, 0, r * 0.96);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5 - Math.PI / 2, cx = Math.cos(a) * r * 0.46, cy = Math.sin(a) * r * 0.46;
    flower.fillStyle(0xd8285a, 0.32).fillCircle(cx, cy, r * 0.29).lineStyle(2.5, 0xffd6e8, 0.95).strokeCircle(cx, cy, r * 0.29);
  }
  flower.fillStyle(0xff78b4, 0.6).fillCircle(0, 0, r * 0.2).lineStyle(1.5, 0xffe680, 1);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, tx = Math.cos(a) * r * 0.34, ty = Math.sin(a) * r * 0.34;
    flower.lineBetween(0, 0, tx, ty).fillStyle(0xffe680, 1).fillCircle(tx, ty, 2.5);
  }
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    rim.fillStyle(i % 2 ? 0xff78b4 : 0xffd6e8, 0.95).fillCircle(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86, 5).fillCircle(Math.cos(a + 0.07) * r * 0.86, Math.sin(a + 0.07) * r * 0.86, 3.5);
  }
  const c = s.add.container(x, y, [flower, rim]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.15);
  s.tweens.add({ targets: flower, rotation: Math.PI / 5, duration: ms });
  s.tweens.add({ targets: rim, rotation: Math.PI, duration: ms, onComplete: () => c.destroy() });
}

/** 진홍·연분홍 매화 만개 + 꽃잎 폭풍. (x, y)는 발밑 좌표 */
function plumBurst(s: Battle, x: number, y: number, r: number) {
  burst(s, 'fire-ring', x, y, { flat: true, scale: r * 2 / 188, tint: 0xff4f96, add: true, from: 9, speed: 1.6 });
  blossom(s, x, y, r * 0.75);
  petalFx(s, x, y, 34, r * 1.6, PLUM, 700);
  ring(s, x, y, r, 0xd8285a, 10, 0.3); ring(s, x, y, r * 0.7, 0xffb0d4, 4, 0.2);
  sfx('fire_blast'); s.cameras.main.shake(180, 0.007);
}

/** 백열·분홍 일섬 궤적. (x, y)에서 a 방향으로 length */
function plumSlash(s: Battle, x: number, y: number, a: number, length: number, width: number) {
  const c = Math.cos(a), n = Math.sin(a);
  const o = s.add.rectangle(x, y, length, width, 0xa81458, 0.45).setOrigin(0, 0.5).setRotation(a).setDepth(DEPTH_GROUND_FX + 0.15);
  s.tweens.add({ targets: o, alpha: 0, delay: 260, duration: 320, onComplete: () => o.destroy() });
  spindle(s, x + c * length / 2, y + n * length / 2, a, length * 1.15, [[width * 0.8, 0xff3878, 0.7], [width * 0.35, 0xffb0d4, 0.9], [width * 0.12, 0xffffff, 1]], 260);
  glow(s, 'sword-slash', x + c * length * 0.55, y + n * length * 0.55, 0xff78b4, { rot: a, scale: 1.2, speed: 1.4 });
  for (let d = 50; d <= length; d += 70) petalFx(s, x + c * d, y + n * d, 4, width, PLUM, 420);
}

/** 중앙 매화 회오리 참격 */
function plumWhirl(s: Battle, x: number, y: number) {
  for (let i = 0; i < 3; i++) s.later(i * 0.09, () => {
    glow(s, 'spin-slash', x, y, [0xff3878, 0xff9cc4, 0xffffff][i], { rot: i * Math.PI * 2 / 3, scale: 1.3 - i * 0.2, speed: 1.3 });
    petalFx(s, x, y, 8, 70 + i * 20, PLUM, 520);
  });
}

/** 이번에 쏜 매화 탄: 크기·회전·꼬리, 첫 보스는 방어 관통 */
function petals(s: Battle, b: Sprite, from: number) {
  for (const u of s.bullets.slice(from)) {
    u.o.setScale(1.25); u.trail = 0xff78b4;
    const spin = s.tweens.add({ targets: u.o, angle: u.o.angle + 360, duration: 420, repeat: -1 });
    u.o.once('destroy', () => spin.remove());
    if (b.getData('tier') === 0) { u.pierce = 0.35; u.cap = 0.33; }
  }
}

/** 매화검존 백청 4패턴. 좌표·판정은 몸 좌표, 그림만 HERO_FOOT 아래 (남궁천과 동일) */
function hwasanPattern(s: Battle, b: Sprite, B: BossCfg, pattern: string, later: (fn: () => void) => void, end: () => void) {
  const d = b.data.values, seq = d.seq;
  const live = () => b.active && d.seq === seq;
  const toHero = () => Math.atan2(s.hero.y - b.y, s.hero.x - b.x);
  const act = () => { safePlay(b, 'boss_hwasan_atk'); sfx('blood_slash'); };
  const inOval = (x: number, y: number, r: number) => Math.hypot(s.hero.x - x, (s.hero.y - y) / GROUND_SQUASH) <= r;
  act();
  if (pattern === 'hs_blossom') {
    const C = B.hsBlossom!;
    // 앞 진이 터진 뒤 그 순간의 위치를 다시 노림
    const bloom = (i: number) => {
      const x = s.hero.x, y = s.hero.y;
      if (i) act();
      mark(s, { x, y, r: C.radius, flat: true });
      plumArray(s, x, y + HERO_FOOT, C.radius, B.telegraph * 1000);
      later(() => {
        plumBurst(s, x, y + HERO_FOOT, C.radius);
        strike(s, inOval(x, y, C.radius), C.damage);
        if (i < C.waves - 1) bloom(i + 1); else end();
      });
    };
    bloom(0);
  } else if (pattern === 'hs_blink') {
    const C = B.hsBlink!;
    const cut = (left: number) => {
      const x = b.x, y = b.y, to = toHero();
      const x1 = clamp(x + Math.cos(to) * C.length), y1 = clamp(y + Math.sin(to) * C.length);
      // 맵 가장자리에서 잘린 실제 이동 선분으로 예고·판정
      const a = Math.atan2(y1 - y, x1 - x), len = Math.hypot(x1 - x, y1 - y);
      mark(s, { x, y, r: len, kind: 'line', ang: a, width: C.width * 2 });
      later(() => {
        act();
        plumSlash(s, x, y + HERO_FOOT, a, len, C.width * 2);
        strike(s, inLine(s.hero.x, s.hero.y, x, y, a, len, C.width * 2), C.damage);
        d.move = { t: 0, time: C.time, height: 0, x0: x, y0: y, x1, y1, trail: 0xffffff, done: () => { if (left > 1) cut(left - 1); else end(); } };
      });
    };
    cut(C.count);
  } else if (pattern === 'hs_fan') {
    const C = B.hsFan!, a = toHero(), arc = Phaser.Math.DegToRad(C.spread), step = arc / (C.count - 1);
    mark(s, { x: b.x, y: b.y, r: 130, kind: 'fan', ang: a, arc });
    const wave = (off: number) => {
      const from = s.bullets.length;
      for (let i = 0; i < C.count; i++) shoot(s, b.x, b.y, a + (i - (C.count - 1) / 2) * step + off, C.speed, C.damage * d.atk);
      petals(s, b, from);
    };
    later(() => {
      act(); wave(0); plumWhirl(s, b.x, b.y);
      // 2연사는 탄 사이 간격의 절반만큼 엇갈림
      s.later(0.28, () => { if (!live()) return; act(); wave(step / 2); end(); });
    });
  } else {
    const C = B.hsStorm!, F = B.hsFan!, x = b.x, y = b.y;
    mark(s, { x, y, r: C.radius, flat: true });
    plumArray(s, x, y + HERO_FOOT, C.radius, B.telegraph * 1000);
    later(() => {
      act();
      plumBurst(s, x, y + HERO_FOOT, C.radius);
      strike(s, inOval(x, y, C.radius), C.damage);
      plumWhirl(s, x, y);
      const turn = toHero();
      for (let i = 0; i < C.petals; i++) s.later(i * 0.03, () => {
        if (!live()) return;
        const from = s.bullets.length;
        shoot(s, b.x, b.y, turn + Math.PI * 2 * i / C.petals, F.speed, F.damage * d.atk);
        petals(s, b, from);
        if (i === C.petals - 1) end();
      });
    });
  }
}

/** 미공개 신공 ????: 0초 기운 응축 → 1초 전면 참격 → 2.2초 강제 패배 */
function hwasanWall(s: Battle, b: Sprite) {
  const d = b.data.values;
  // seq를 올려 예약된 패턴 후속타를 모두 버림
  b.setData('wallCasting', true);
  d.seq = (d.seq ?? 0) + 1; d.move = null; d.casting = true; d.hold = { x: b.x, y: b.y };
  s.marks = [];
  s.bullets.splice(0).forEach(u => u.o.destroy());
  s.setSpeed(1);
  safePlay(b, 'boss_hwasan_atk'); sfx('boss');

  // 화면 전체 연출은 카메라 배율과 무관한 DOM 오버레이
  const root = document.body.appendChild(document.createElement('div'));
  root.style.cssText = 'position:fixed;inset:0;z-index:7;pointer-events:none;overflow:hidden;font-family:Galmuri11,sans-serif;text-align:center';
  const clear = () => root.remove();
  s.events.once('shutdown', clear);
  const add = (css: string, text = '') => {
    const el = root.appendChild(document.createElement('div'));
    el.textContent = text; el.style.cssText = `position:absolute;${css}`;
    return el;
  };
  add('inset:0;background:rgba(18,0,12,.66)').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'backwards' });
  const line = add('left:0;right:0;top:24%;padding:14px 16px;background:#14060ee6;border-top:2px solid #ff78b4;border-bottom:2px solid #ff78b4;color:#ffe6f0;font-size:15px;line-height:1.6;word-break:keep-all', '"……훌륭하군. 허나 아직 벽을 넘을 순 없다."');
  line.animate([{ opacity: 0, transform: 'translateX(-40px)' }, { opacity: 1, transform: 'none' }], { duration: 250 });

  // 응축하는 매화·암분홍 검기 아우라
  for (let i = 0; i < 10; i++) s.later(i * 0.1, () => {
    if (!b.active) return;
    const fy = footY(b), o = s.add.ellipse(b.x, fy, 340, 340 * GROUND_SQUASH).setStrokeStyle(i % 2 ? 8 : 4, i % 2 ? 0x8a1048 : 0xff78b4).setDepth(DEPTH_GROUND_FX + 0.2);
    s.tweens.add({ targets: o, scaleX: 0.15, scaleY: 0.15, duration: 420, ease: 'Quad.easeIn', onComplete: () => o.destroy() });
    const aura = s.add.ellipse(b.x, b.y, 90 + i * 8, 130 + i * 10, 0xa81458, 0.28).setDepth(4.4).setBlendMode('ADD');
    s.tweens.add({ targets: aura, alpha: 0, scaleX: 0.5, duration: 500, onComplete: () => aura.destroy() });
    for (let j = 0; j < 6; j++) {
      const a = Math.random() * Math.PI * 2;
      const p = take(s, 'px', () => s.add.rectangle(b.x + Math.cos(a) * 170, b.y + Math.sin(a) * 120, 5, 4, PLUM[j % 3]).setDepth(6.3));
      if (p) s.tweens.add({ targets: p, x: b.x, y: b.y, duration: 400, ease: 'Quad.easeIn', onComplete: () => p.destroy() });
    }
  });

  s.later(1, () => {
    line.remove();
    const name = add('left:0;right:0;top:38%;z-index:2;color:#ffe6f0;font-size:44px;font-weight:bold;white-space:nowrap;text-shadow:0 0 6px #ff1f4f,0 0 20px #ff1f4f,0 0 40px #a8003c,3px 3px 0 #3a0014', '『 ???? 』');
    name.animate([{ opacity: 0, transform: 'scale(2.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    // 매화잎 폭풍
    for (let i = 0; i < 120; i++) {
      const size = 6 + Math.random() * 10, y = Math.random() * 100;
      add(`left:0;top:0;width:${size}px;height:${size * 0.7}px;border-radius:80% 20%;background:${['#ff78b4', '#d8285a', '#ffd6e8'][i % 3]}`)
        .animate([{ transform: `translate(110vw, ${y - 20}vh) rotate(0deg)` }, { transform: `translate(-15vw, ${y + 25}vh) rotate(720deg)` }],
          { duration: 500 + Math.random() * 500, delay: Math.random() * 600, iterations: 2, fill: 'backwards' });
    }
    // 중앙에 피어나는 거대 5잎 매화
    const petal = [0, 72, 144, 216, 288].map(r => `<g transform="rotate(${r})"><path d="M0 0C-48-26-52-88-12-96L0-84L12-96C52-88 48-26 0 0Z" fill="#c01860" fill-opacity=".8" stroke="#ffd6e8" stroke-width="2.5"/><path d="M0-6L0-52" stroke="#ffe680" stroke-width="2"/><circle cy="-55" r="3.5" fill="#ffe680"/></g>`).join('');
    const flower = add('left:50%;top:42%;width:92vmin;height:92vmin;margin:-46vmin 0 0 -46vmin;filter:drop-shadow(0 0 16px #ff3f8c)');
    flower.innerHTML = `<svg viewBox="-100 -100 200 200" width="100%" height="100%">${petal}<circle r="11" fill="#fff0c0"/></svg>`;
    flower.animate([{ transform: 'scale(0) rotate(-90deg)', opacity: 0 }, { transform: 'scale(1) rotate(0deg)', opacity: 0.9, offset: 0.6 }, { transform: 'scale(1.12) rotate(12deg)', opacity: 0.75 }], { duration: 1100, easing: 'ease-out', fill: 'forwards' });
    s.cameras.main.shake(1200, 0.018);
  });
  // 다중 교차 일섬 12연속
  for (let i = 0; i < 12; i++) s.later(1 + i * 0.085, () => {
    const angle = (i % 2 ? -1 : 1) * (14 + (i * 23) % 62), top = 14 + (i * 37) % 72, tone = ['#c01860', '#ffd6e8', '#5a0838'][i % 3];
    add(`left:-50vmax;right:-50vmax;top:${top}%;height:${i % 3 ? 7 : 16}px;z-index:1;background:linear-gradient(90deg,transparent,${tone} 20%,#fff 50%,${tone} 80%,transparent);box-shadow:0 0 18px #ff3f8c`)
      .animate([{ transform: `rotate(${angle}deg) scaleX(0)`, opacity: 1 }, { transform: `rotate(${angle}deg) scaleX(1)`, opacity: 1, offset: 0.3 }, { transform: `rotate(${angle}deg) scaleX(1) scaleY(.2)`, opacity: 0.25 }], { duration: 520, fill: 'forwards' });
    sfx('crit');
  });
  s.later(2.2, () => {
    add('inset:0;z-index:3;background:#fff0f6').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, fill: 'forwards' });
    // 수련장은 씬이 끝나지 않으므로 직접 치움
    if (s.training) setTimeout(() => { s.events.off('shutdown', clear); clear(); }, 700);
    s.triggerWallDefeat();
  });
}

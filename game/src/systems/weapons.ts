import { relicCast } from './relics';
import { sfx } from './audio';
import Phaser from 'phaser';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import SKILLS from '../data/skills.json';
import FX from '../data/fx.json';
import MERGES from '../data/merges.json';
import { safePlay } from './anim';
import { fx, hit } from './damage';
import { blade, burst, ember, ghost, petals, playVfx, px, scatter, spindle, take, pfx, cleaveLine, groundMark } from './vfx';
import { bodyY, depthAt, DEPTH_GROUND_FX, FALL_ORIGIN_Y, flat, footY, GROUND_SQUASH, HERO_FOOT } from './ground';
import { baguaArray, emperorSword, plum24Swords, sword36, taiji, tathagata, thunderBlade } from './ultimate';
import { triggerSkillBuff } from './combat/buffs';
import { onCast } from './gear';
import type { Owned } from './growth';
import { hitPower, hitsOf, levelArea, mergeStats, venomRate } from './levels';
import { cooldownOf } from './cooldown';
export { cooldownOf };

const dist = Phaser.Math.Distance.Between;
const foes = (s: Battle) => [...s.foes.getChildren()] as Sprite[];
const area = (s: Battle, x: number, y: number, r: number) => foes(s).filter(f => dist(x, y, f.x, bodyY(f)) <= r * s.stats.area + 12);
/** 지면 스킬 판정: 발밑 좌표끼리 비교 (규칙 A) */
export const areaFoot = (s: Battle, x: number, fy: number, r: number) => foes(s).filter(f => dist(x, fy, f.x, footY(f)) <= r * s.stats.area + 12);
/** 조준 대상은 적 우선, 없을 때만 목함 */
const targets = (s: Battle) => { const all = foes(s), live = all.filter(f => !f.getData('prop')); return live.length ? live : all; };
const nearest = (s: Battle, range: number) => {
  const by = (list: Sprite[]) => list.map(f => [dist(s.hero.x, s.hero.y, f.x, bodyY(f)), f] as const).filter(a => a[0] <= range * s.stats.area + 12).sort((a, b) => a[0] - b[0])[0]?.[1];
  const all = foes(s);
  return by(all.filter(f => !f.getData('prop'))) ?? by(all);
};

/** 도트 투사체의 2px 꼬리 */
const tail = (s: Battle, x: number, y: number, a: number, colors: number[], back = 14) => {
  for (const c of colors) px(s, x - Math.cos(a) * back + Phaser.Math.Between(-3, 3), y - Math.sin(a) * back + Phaser.Math.Between(-3, 3), c, -Math.cos(a) * 9, -Math.sin(a) * 9, 200);
};
/** 독바늘(추혼비·만천화우 공용): 은백 몸통 + 독녹색 바늘 끝 절반 + 녹·보라 독기 꼬리. 바늘 끝이 원점 */
const NEEDLE_W = 34, NEEDLE_CORE = 22, POISON = [0x8a48c8, 0x58ff3a];
function needle(s: Battle, x: number, y: number, a: number) {
  if (!s.textures.exists('needle')) {
    const t = s.textures.createCanvas('needle', NEEDLE_W, 6)!, c = t.context, tail = NEEDLE_W - NEEDLE_CORE;
    for (let i = 0; i < tail + 6; i++) {
      const k = i / (tail + 6);
      c.fillStyle = `rgba(138,72,200,${(1 - k) * k * 2.4})`; c.fillRect(i, i % 4 < 2 ? 0 : 2, 1, 4);
      c.fillStyle = `rgba(46,230,64,${k * 0.95})`; c.fillRect(i, 2, 1, 2);
    }
    const tip = tail + NEEDLE_CORE / 2;
    c.fillStyle = '#cfd8ea'; c.fillRect(tail, 2, NEEDLE_CORE / 2, 2);
    c.fillStyle = 'rgba(46,230,64,0.45)'; c.fillRect(tip, 1, NEEDLE_CORE / 2 - 2, 4);
    c.fillStyle = '#2ee640'; c.fillRect(tip, 2, NEEDLE_CORE / 2, 2);
    c.fillStyle = '#58ff3a'; c.fillRect(tip, 2, NEEDLE_CORE / 2, 1);
    t.refresh();
  }
  return s.add.image(x, y, 'needle').setOrigin(1, 0.5).setRotation(a).setDepth(6.4);
}
/** 바닥에서 퍼지며 사라지는 납작한 고리 */
function ripple(s: Battle, x: number, y: number, r: number, color: number, ms = 240, width = 2) {
  const o = take(s, 'ghost', () => s.add.ellipse(x, y, r * 2, r * 2 * GROUND_SQUASH).setStrokeStyle(width, color, 0.95).setDepth(DEPTH_GROUND_FX + 0.1));
  if (o) s.tweens.add({ targets: o.setScale(0.25), scaleX: 1, scaleY: 1, alpha: 0, duration: ms, ease: 'Quad.easeOut', onComplete: () => o.destroy() });
}
/** 만천화우 착탄 독구름의 동시 표시 상한(모바일 프레임) */
const CLOUD_CAP = 14, clouds = new WeakMap<Battle, Phaser.GameObjects.Sprite[]>();
/** 만천화우: 주인공 안쪽에서 바깥쪽으로 0.65초 동안 하늘에서 독바늘이 빗발침 */
function needleRain(s: Battle, n: number, field: number, splash: number, dmg: number, poisonRate: number) {
  const cx = s.hero.x, cy = s.hero.y + HERO_FOOT;
  sfx('kunai');
  for (let i = 0; i < n; i++) {
    // 황금각 나선: 순서대로 안 → 밖, 원 전체를 고르게 덮음
    const d = field * Math.sqrt((i + 0.5) / n), a = i * 2.39996 + Phaser.Math.FloatBetween(-0.15, 0.15);
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    s.later(0.65 * i / Math.max(1, n - 1), () => {
      const height = Phaser.Math.Between(180, 230), slant = height * 0.24;
      const g = take(s, 'ghost', () => needle(s, x - slant, y - height, Math.atan2(height, slant)));
      if (i % 5 === 0) sfx('kunai');
      const land = () => {
        sfx('poison_pop');
        ripple(s, x, y, splash * 0.7, i % 2 ? POISON[0] : POISON[1]);
        // 파괴된 구름(scene 없음)은 빼고 상한 안에서만 구름·독안개를 띄움
        const alive = (clouds.get(s) ?? []).filter(o => o.scene);
        clouds.set(s, alive);
        if (alive.length < CLOUD_CAP) {
          const cloud = burst(s, 'poison-cloud', x, y + 4, { scale: splash / 92, alpha: 0.62, ms: 420, speed: 1.6, flip: i % 2 === 0, depth: depthAt(y) });
          if (cloud) alive.push(cloud);
          // 겹으로 피어오르는 작은 독안개 (보라 + 형광녹)
          for (const [j, color] of [0x8a48c8, 0x58ff3a].entries()) {
            const mist = take(s, 'px', () => s.add.ellipse(x + (j ? 8 : -8), y - 3, splash * 0.6, splash * 0.45, color, 0.34).setDepth(depthAt(y) + 0.005));
            if (mist) s.tweens.add({ targets: mist, y: y - 14 - j * 6, scaleX: 1.6, scaleY: 1.4, alpha: 0, duration: 400 + j * 80, ease: 'Quad.easeOut', onComplete: () => mist.destroy() });
          }
        }
        for (let j = 0; j < 3; j++) px(s, x, y, POISON[j % 2], Phaser.Math.Between(-10, 10), Phaser.Math.Between(-13, -4), 220);
        for (const f of areaFoot(s, x, y, splash)) { hit(s, f, dmg, 'venom_rain'); if (f.active) dot(s, f, 'poisonId', dmg * poisonRate, 4.0, 'venom_rain'); }
      };
      if (!g) return land();
      s.tweens.add({ targets: g, x, y, duration: 170, ease: 'Quad.easeIn', onComplete: () => {
        land();
        // 바닥에 꽂힌 바늘: 꼬리를 떼고 끝이 살짝 묻힌 채 0.25초
        g.setCrop(NEEDLE_W - NEEDLE_CORE, 0, NEEDLE_CORE - 4, 6).setDepth(depthAt(y) + 0.01);
        s.tweens.add({ targets: g, alpha: 0, delay: 250, duration: 80, onComplete: () => g.destroy() });
      } });
    });
  }
}
/** 롤백 플래그: true면 기존 직선 몸통 띠·직선 서리 균열 */
const USE_LEGACY_ICE_DRAGON_TRAIL: boolean = false;
/** 만년빙룡창: 빙룡 돌진(직선 관통) → 바닥 서리 균열 → 좌·중·우 빙주 도미노 → 쇄빙 */
function dragon(s: Battle, a: number, dmg: number, len: number, w: number, spikes: number) {
  const x = s.hero.x, y = s.hero.y, c = Math.cos(a), v = Math.sin(a), ex = x + c * len, ey = y + v * len;
  const head = s.add.image(x, y, 'vfx_ice_dragon').setRotation(a).setFlipY(c < 0).setDepth(7).setScale(w / 40);
  let step = 0;
  const body = iceBody(s, head, a, x, y, w);
  iceTrail(s, x, y + HERO_FOOT, c, v, len, w);
  s.tweens.add({ targets: head, x: ex, y: ey, duration: 340, ease: 'Quad.easeOut',
    onUpdate: () => {
      body.move();
      const wave = Math.sin(step * 1.1) * w * 0.24, bx = head.x - c * w * 0.55 - v * wave, by = head.y - v * w * 0.55 + c * wave;
      if (step % 2 === 0) ghost(s, head, 0x8fd8ff, 0.45, 220);
      // 몸통 파동: 물결치며 남는 냉기 덩어리
      if (USE_LEGACY_ICE_DRAGON_TRAIL) {
        const body = take(s, 'ghost', () => s.add.ellipse(bx, by, w * 0.6, w * 0.42, step % 2 ? 0x6cc4f0 : 0xd8f6ff, 0.34).setRotation(a).setDepth(6.6));
        if (body) s.tweens.add({ targets: body, scaleX: 1.5, scaleY: 0.25, alpha: 0, duration: 360, onComplete: () => body.destroy() });
      } else frostWake(s, bx, by, w);
      for (let j = 0; j < 3; j++) {
        const side = Phaser.Math.FloatBetween(-0.55, 0.55) * w;
        px(s, bx - v * side, by + c * side, [0xffffff, 0xbfeaff, 0x6cb8f0][j], -c * 16, -v * 16 + 8, 420, Phaser.Math.Between(3, 5))?.setAngle(45);
      }
      step++;
    },
    onComplete: () => {
      s.tweens.add({ targets: head, alpha: 0, duration: 180, onComplete: () => head.destroy() });
      s.tweens.add({ targets: body.parts, alpha: 0, delay: 80, duration: 220, onComplete: () => body.parts.forEach(p => p.destroy()) });
    } });
  for (const f of foes(s)) {
    const dx = f.x - x, dy = bodyY(f) - y, along = dx * c + dy * v;
    if (along >= 0 && along <= len + 12 && Math.abs(dy * c - dx * v) <= w / 2 + 10) { f.setData('chill', 2.5); hit(s, f, dmg, 'ice_dragon'); }
  }
  const frozen = new Set<Sprite>(), broken = new Set<Sprite>(), k = w / 150, fy = y + HERO_FOOT;
  for (let i = 0; i < spikes; i++) {
    // 중·좌·중·우 지그재그. 판정과 그림 모두 발밑 선 기준
    const along = 34 + (len - 34) * (i + 0.5) / spikes, side = [0, -1, 0, 1][i % 4] * w * 0.38;
    const qx = x + c * along - v * side, qy = fy + v * along + c * side;
    s.later(0.05 + i * 0.015, () => frostPatch(s, qx, qy, w * 0.3));
    s.later(0.28 + i * 0.035, () => {
      // 시트에서 키 큰 빙주 구간만 잘라 한 군락으로 씀(가로로 긴 벽처럼 뭉치지 않게)
      burst(s, 'ice-spikes', qx, qy, { scale: k * 0.98, ms: 760, speed: 1.8, from: 3, depth: depthAt(qy) })?.setOrigin(195 / 264, 0.92).setCrop(140, 0, 110, 112);
      scatter(s, qx, qy, [0xbfeaff, 0xffffff], 3, w * 0.4);
      for (const f of areaFoot(s, qx, qy, w * 0.45 / s.stats.area)) if (!frozen.has(f)) { frozen.add(f); f.setData({ freeze: 1.3, chill: 2.8 }); }
    });
    s.later(0.72 + i * 0.035, () => {
      if (i % 3 === 0 || i === spikes - 1) {
        sfx('ice_shatter');
        burst(s, 'ice-shatter', qx, qy, { scale: w / 120, from: 9, speed: 1.8, ms: 560, depth: depthAt(qy) + 0.02 });
        burst(s, 'frost-nova', qx, qy, { scale: w / 170, from: 6, speed: 2.2, ms: 520, depth: depthAt(qy) + 0.01 });
      }
      for (const f of areaFoot(s, qx, qy, w * 0.5 / s.stats.area)) if (!broken.has(f)) { broken.add(f); f.setData({ freeze: 1.3, chill: 2.8 }); hit(s, f, dmg * 0.7, 'ice_dragon'); }
    });
  }
}
/** S자로 꿈틀대는 빙룡 몸통 10마디 + 갈기 + 가늘어지는 꼬리 */
function iceBody(s: Battle, head: Phaser.GameObjects.Image, a: number, x0: number, y0: number, w: number) {
  const N = 10, c = Math.cos(a), v = Math.sin(a), gap = w * 0.3;
  const parts = Array.from({ length: N }, (_, i) => {
    const r = w * (0.27 - 0.018 * i), g = s.add.graphics().setDepth(6.95 - i * 0.01).setVisible(false);
    // 갈기(등지느러미) → 몸통 → 배 비늘. 로컬 +x가 머리 방향
    g.fillStyle(0xe4f8ff, 0.95).fillTriangle(r * 0.5, -r * 0.6, -r * 1.3, -r * 1.5, -r * 0.4, -r * 0.5).fillTriangle(r * 0.5, r * 0.6, -r * 1.3, r * 1.5, -r * 0.4, r * 0.5);
    g.fillStyle(0x24598f, 1).fillEllipse(0, 0, r * 2.5, r * 2).fillStyle(0x6cb8f0, 1).fillEllipse(r * 0.15, 0, r * 2, r * 1.45).fillStyle(0xbfeaff, 1).fillEllipse(r * 0.3, 0, r * 1.1, r * 0.7);
    if (i === N - 1) g.fillStyle(0x6cb8f0, 0.95).fillTriangle(0, 0, -r * 4.5, -r * 2, -r * 2.5, 0).fillTriangle(0, 0, -r * 4.5, r * 2, -r * 2.5, 0);
    return g;
  });
  let tick = 0;
  const move = () => {
    const gone = (head.x - x0) * c + (head.y - y0) * v;
    tick++;
    parts.forEach((g, i) => {
      const d = gone - gap * (i + 1.2);
      if (d < 0) return;
      const at = (q: number) => Math.sin(q / (w * 0.62)) * w * 0.28 * Math.min(1, 0.35 + i * 0.16);
      const off = at(d), slope = at(d + 6) - off;
      g.setVisible(true).setPosition(x0 + c * d - v * off, y0 + v * d + c * off).setRotation(a + Math.atan2(slope, 6));
      if ((tick + i) % 5 === 0) px(s, g.x, g.y, i % 2 ? 0xffffff : 0xbfeaff, -c * 14, 10, 300, 3)?.setAngle(45);
    });
  };
  return { parts, move };
}
/** 지나간 경로를 42px 간격으로 따라 솟아올라 터지는 빙정 가시 (연출 전용) */
function iceTrail(s: Battle, x: number, fy: number, c: number, v: number, len: number, w: number) {
  const STEP = 42, k = w / 68;
  for (let n = 1; n * STEP <= len; n++) {
    const d = n * STEP, qx = x + c * d, qy = fy + v * d;
    // 머리 트윈(0.34초, Quad.easeOut)이 지나간 시각 + 0.05초
    s.later(0.34 * (1 - Math.sqrt(1 - d / len)) + 0.05, () => {
      const g = take(s, 'ghost', () => s.add.graphics().setPosition(qx, qy).setDepth(depthAt(qy)));
      if (!g) return;
      for (const [dx, h, half] of [[-13, 26, 6], [13, 30, 6], [0, 48, 9]]) {
        g.fillStyle(0x3f8fd0, 0.95).fillTriangle((dx - half) * k, 0, (dx + half) * k, 0, dx * 1.5 * k, -h * k)
          .fillStyle(0xe4f8ff, 0.95).fillTriangle((dx - half * 0.4) * k, 0, (dx + half * 0.2) * k, 0, dx * 1.5 * k, -h * k);
      }
      g.setScale(1, 0);
      s.tweens.add({ targets: g, scaleY: 1, duration: 90, ease: 'Back.easeOut' });
      if (n % 3 === 1) sfx('ice_shatter');
      s.later(0.24, () => {
        for (let i = 0; i < 5; i++) shard(s, qx + Phaser.Math.Between(-18, 18) * k, qy - Phaser.Math.Between(6, 36) * k, Phaser.Math.Between(7, 13), 6.7, 320);
        s.tweens.add({ targets: g, alpha: 0, scaleX: 1.35, duration: 140, onComplete: () => g.destroy() });
      });
    });
  }
}
/** 빙룡 뒤에 흩어지는 서리 안개와 마름모 빙정 */
function frostWake(s: Battle, x: number, y: number, w: number) {
  const R = Phaser.Math.FloatBetween;
  const mist = take(s, 'ghost', () => s.add.circle(x + R(-0.2, 0.2) * w, y + R(-0.2, 0.2) * w, w * R(0.12, 0.2), 0xd8f6ff, 0.22).setDepth(6.55));
  if (mist) s.tweens.add({ targets: mist, scale: 1.7, alpha: 0, duration: 340, onComplete: () => mist.destroy() });
  for (let i = 0; i < 2; i++) shard(s, x + R(-0.45, 0.45) * w, y + R(-0.45, 0.45) * w, R(5, 11), 6.6, 380);
}
/** 빙정 파편 하나: 길쭉한 마름모 */
function shard(s: Battle, x: number, y: number, len: number, depth: number, ms: number) {
  const g = take(s, 'ghost', () => s.add.graphics().setPosition(x, y).setDepth(depth));
  if (!g) return;
  g.setRotation(Phaser.Math.FloatBetween(0, Math.PI)).fillStyle(Phaser.Math.RND.pick([0xffffff, 0xbfeaff, 0x6cb8f0]), 0.9)
    .fillPoints([[-len / 2, 0], [0, -len / 5], [len / 2, 0], [0, len / 5]].map(([a, b]) => new Phaser.Math.Vector2(a, b)), true);
  s.tweens.add({ targets: g, alpha: 0, y: y + 5, delay: ms * 0.5, duration: ms * 0.5, onComplete: () => g.destroy() });
}
/** 빙주 아래에 먼저 깔리는 납작한 청백 서리 균열 */
function frostPatch(s: Battle, x: number, y: number, r: number) {
  if (!USE_LEGACY_ICE_DRAGON_TRAIL) {
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2, d = r * Math.sqrt(Math.random()) * 1.2;
      shard(s, x + Math.cos(a) * d, y + Math.sin(a) * d * GROUND_SQUASH, Phaser.Math.Between(6, 13), DEPTH_GROUND_FX, 1600);
    }
    return;
  }
  const g = take(s, 'ghost', () => s.add.graphics().setPosition(x, y).setDepth(DEPTH_GROUND_FX));
  if (!g) return;
  g.fillStyle(0x6cb8e8, 0.3).fillEllipse(0, 0, r * 2.2, r * 2.2 * GROUND_SQUASH).fillStyle(0xe4f8ff, 0.3).fillEllipse(0, 0, r * 1.2, r * 1.2 * GROUND_SQUASH);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.random() * 0.5, m = a + Phaser.Math.FloatBetween(-0.35, 0.35);
    g.lineStyle(1.5, 0xf4fdff, 0.95).beginPath();
    g.moveTo(0, 0); g.lineTo(Math.cos(m) * r * 0.7, Math.sin(m) * r * 0.7 * GROUND_SQUASH); g.lineTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3 * GROUND_SQUASH);
    g.strokePath();
  }
  s.tweens.add({ targets: g, alpha: 0, delay: 1300, duration: 400, onComplete: () => g.destroy() });
}
/** 혈해멸절도 1단계: 화면 기준 대각선 한 획의 초대형 혈참 */
function cleave(s: Battle, x: number, y: number, a: number, half: number, flip: boolean) {
  const g = s.add.graphics().setPosition(x - Math.cos(a) * half, y - Math.sin(a) * half).setRotation(a).setDepth(6.6);
  const lens = (width: number, color: number, alpha: number) => g.fillStyle(color, alpha).fillPoints([[0, 0], [half * 0.7, -width], [half * 1.35, -width * 0.8], [half * 2, 0], [half * 1.3, width * 0.45], [half * 0.7, width * 0.35]].map(([px, py]) => new Phaser.Math.Vector2(px, py)), true);
  lens(16, 0x2a0208, 0.85); lens(10.4, 0xd81828, 0.95); lens(2.8, 0xffd0c8, 1);
  g.setScale(0.1, 1);
  s.tweens.add({ targets: g, scaleX: 1, duration: 70, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: g, alpha: 0, scaleY: 0.2, delay: 120, duration: 170, onComplete: () => g.destroy() });
  for (const [tint, scale, depth] of [[0x5a0610, 2.1, 6.4], [0xd81828, 1.7, 6.5]]) {
    burst(s, 'heavy-cleave', x, y, { scale: half / 100 * scale, rot: flip ? a - Math.PI : a, flip, tint, from: 5, speed: 2.4, ms: 340, depth })?.setOrigin(0.46, 0.62);
  }
  for (let i = 0; i < 12; i++) {
    const t = Phaser.Math.FloatBetween(-1, 1) * half;
    px(s, x + Math.cos(a) * t, y + Math.sin(a) * t, i % 2 ? 0xd81828 : 0x4a040c, Phaser.Math.Between(-26, 26), Phaser.Math.Between(-30, 10), 360, 2 + i % 3);
  }
  s.cameras.main.shake(80, 0.004);
}
/** 혈해멸절도 전용 흡혈: Battle별 다음 회복 가능 시각 */
const bloodHealAt = new WeakMap<Battle, number>();
/** 흡혈 연출: 주인공 주변의 진홍 입자가 몸 쪽으로 빨려듦 */
function bloodSip(s: Battle) {
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    px(s, s.hero.x + Math.cos(a) * 24, s.hero.y + Math.sin(a) * 18, i % 2 ? 0xd81828 : 0xff6070, -Math.cos(a) * 20, -Math.sin(a) * 15, 280, 3);
  }
}
/** 폭발 직전 팽창하는 혈구: 외곽 진홍 + 내부 밝은 적백 */
function bloodOrb(s: Battle, x: number, y: number, k: number, ms: number) {
  const depth = depthAt(y) + 0.02;
  for (const o of [s.add.circle(x, y - 10, 12 * k, 0xa80c20, 0.9).setDepth(depth), s.add.circle(x, y - 10, 6 * k, 0xffd8d0, 1).setDepth(depth + 0.001)]) {
    s.tweens.add({ targets: o.setScale(0.35), scale: 1.25, duration: ms, ease: 'Quad.easeIn', onComplete: () => o.destroy() });
  }
}
/** 롤백 플래그: true면 기존 꺾은선 바닥 균열 */
const USE_LEGACY_BLOOD_SEA_TRAIL: boolean = false;
/** 혈해멸절도: X자 교차 혈참 2연속 → 바닥 직선 균열 → 직선 연쇄 혈구 폭발(70%) */
function bloodSea(s: Battle, a: number, dmg: number, range: number, blasts: number) {
  const x = s.hero.x, y = s.hero.y, c = Math.cos(a), v = Math.sin(a), R = range;
  // X자 혈참은 근~중거리만
  const slashR = Math.min(R * 0.42, 145);
  const mx = x + c * slashR * 0.52, my = y + v * slashR * 0.52, half = slashR * 0.44;
  // 시전당 회복: 첫 적중 1.5%(내부 쿨 2초) + 같은 시전 5명 이상 적중 시 0.5%
  const hitFoes = new Set<Sprite>();
  let baseHealed = false, bonusHealed = false;
  const leech = (f: Sprite) => {
    if (!f.active || f.getData('prop')) return;
    hitFoes.add(f);
    const next = bloodHealAt.get(s) ?? 0;
    // 씬을 재사용해 time_이 0으로 돌아가면 이전 판의 기록은 무시
    if (!baseHealed && (s.time_ >= next || next - s.time_ > 2)) {
      baseHealed = true; bloodHealAt.set(s, s.time_ + 2.0);
      s.sustain(s.stats.hp * 0.015); bloodSip(s);
    }
    if (baseHealed && !bonusHealed && hitFoes.size >= 5) { bonusHealed = true; s.sustain(s.stats.hp * 0.005); }
  };
  [Math.PI * 0.22, Math.PI * 0.78].forEach((diag, n) => s.later(n * 0.08, () => {
    sfx('blood_slash');
    cleave(s, mx, my, diag, half, n === 1);
    for (const f of foes(s)) {
      const d = dist(x, y, f.x, bodyY(f));
      if (d > slashR + 12 || (d > 40 && Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(bodyY(f) - y, f.x - x) - a)) > Math.PI * 0.13)) continue;
      // X자 두 획을 합쳐 100%
      leech(f); bleed(s, f, dmg, 3, 'blood_sea'); hit(s, f, dmg * 0.5, 'blood_sea');
    }
  }));
  const fy = y + HERO_FOOT, hurt = new Set<Sprite>();
  const legacyTrail = () => {
    const pts = [new Phaser.Math.Vector2(x + c * 16, fy + v * 16)];
    for (let i = 1; i <= 12; i++) {
      const d = 16 + (R - 16) * i / 12, side = (i % 2 ? 1 : -1) * Phaser.Math.Between(0, 2);
      pts.push(new Phaser.Math.Vector2(x + c * d - v * side, fy + v * d + c * side));
    }
    const g = s.add.graphics().setDepth(DEPTH_GROUND_FX + 0.2);
    for (const [width, color] of [[11, 0x2a0208], [5, 0xc81428], [1.5, 0xff9088]]) g.lineStyle(width, color, 0.95).strokePoints(pts);
    for (let i = 2; i < 12; i += 2) g.lineStyle(2.5, 0x9a0c1c, 0.9).lineBetween(pts[i].x, pts[i].y, pts[i].x - v * (i % 4 ? 24 : -24) + c * 12, pts[i].y + c * (i % 4 ? 24 : -24) + v * 12);
    s.tweens.add({ targets: g, alpha: 0, delay: 480, duration: 320, onComplete: () => g.destroy() });
  };
  s.later(0.20, () => {
    if (USE_LEGACY_BLOOD_SEA_TRAIL) return legacyTrail();
    // 시작이 굵고 끝으로 날카롭게 좁아지는 검붉은 검강
    const len = R - 16, mid = 16 + len / 2;
    cleaveLine(s, x + c * mid, fy + v * mid, a, len, [[22, 0x1a0006, 0.85], [12, 0xb00c20, 0.95], [3, 0xff9088, 1]], { peak: 0.08, hold: 420, ms: 280, depth: DEPTH_GROUND_FX + 0.2 });
    for (let i = 0; i < 16; i++) {
      const d = 16 + len * i / 16, side = i % 2 ? 1 : -1;
      px(s, x + c * d, fy + v * d, i % 3 ? 0xd81828 : 0xff8070, -v * side * Phaser.Math.Between(6, 18), c * side * Phaser.Math.Between(6, 18) - 8, 380, 2);
    }
  });
  for (let i = 0; i < blasts; i++) {
    const d = R * (i + 0.8) / blasts, qx = x + c * d, qy = fy + v * d;
    const t = 0.24 + i * 0.045, from = Math.max(0.20, t - 0.09), k = i === blasts - 1 ? 1.25 : 1;
    s.later(from, () => bloodOrb(s, qx, qy, k, (t - from) * 1000));
    s.later(t, () => {
      sfx('blood_slash');
      burst(s, 'ground-slam', qx, qy, { flat: true, scale: 0.35 * k, tint: 0xd81828, from: 3, speed: 2.2, ms: 480 });
      burst(s, 'dark-explosion', qx, qy, { scale: 0.42 * k, tint: 0xc81428, from: 6, speed: 2.4, ms: 560, depth: depthAt(qy) + 0.01 });
      scatter(s, qx, qy - 8, [0xd81828, 0x7a0c1c], 8, 36 * k, 380);
      if (k > 1) ripple(s, qx, qy, 48 * k * s.stats.area, 0xd81828, 320, 3);
      s.cameras.main.shake(60, 0.003 * k);
      for (const f of areaFoot(s, qx, qy, 48)) if (!hurt.has(f)) { hurt.add(f); leech(f); bleed(s, f, dmg, 3, 'blood_sea'); hit(s, f, dmg * 0.70, 'blood_sea'); }
    });
  }
}
/** 매화검법: 0.07초 간격 타-타-탓 3연속 찌르기 (중앙 → -10° → +10°). 한 적은 한 번만 맞음 */
function plumThrusts(s: Battle, dir: number, R: number, half: number, dmg: number, src: string) {
  const seen = new Set<Sprite>(), lean = Phaser.Math.DegToRad(10);
  [0, -lean, lean].forEach((off, j) => s.later(j * 0.07, () => {
    const h = s.hero, a = dir + off, c = Math.cos(a), v = Math.sin(a), last = j === 2;
    const tx = h.x + c * R, ty = h.y + v * R;
    s.swing(a); sfx('swish');
    // 시트 속 찌르기 길이는 프레임 폭의 약 0.59
    pfx(s, 'plum_thrust', h.x + c * 10, h.y + v * 10, { w: R * (last ? 1.85 : 1.65), ms: last ? 230 : 170, rot: a, depth: 6.4 });
    petals(s, tx, ty, Phaser.Math.Between(2, 3), 18);
    if (last) sfx('crit');
    // 각 찌르기의 판정 폭을 합치면 기존 부채꼴(±arc/2)과 같음
    for (const f of area(s, h.x, h.y, R / s.stats.area)) {
      if (seen.has(f) || Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(bodyY(f) - h.y, f.x - h.x) - a)) > half - lean) continue;
      seen.add(f); hit(s, f, dmg, src);
    }
  }));
}
/** 창천무애검법: 조준선을 단숨에 긋는 창천청·백금 일섬 + 검압 파편 */
function skySlash(s: Battle, a: number, len: number, w: number) {
  const c = Math.cos(a), v = Math.sin(a), x = s.hero.x + c * len / 2, y = s.hero.y + v * len / 2;
  cleaveLine(s, x, y, a, len, [[w * 0.75, 0x1a5fb8, 0.55], [w * 0.38, 0x48c8ff, 0.95], [3, 0xfff4c8, 1]], { peak: 0.62, hold: 70, depth: 6.5 });
  // 갈라진 틈의 가는 잔선
  s.later(0.05, () => cleaveLine(s, x - v * 5, y + c * 5, a + 0.025, len * 0.8, [[2, 0xbfe8ff, 0.85]], { ms: 190, depth: 6.4 }));
  for (let i = 0; i < 12; i++) {
    const d = len * (i + 0.5) / 12, side = i % 2 ? 1 : -1, k = Phaser.Math.Between(8, 22);
    px(s, s.hero.x + c * d, s.hero.y + v * d, i % 3 ? 0x8fdcff : 0xfff0b0, -v * side * k + c * 8, c * side * k + v * 8, 260, 2 + i % 2);
  }
}
/** 기 폭발: 먼지·지면 파동 + 튕겨 나가는 파편 (0.32초, 주인공보다 아래 depth) */
function qiBlast(s: Battle, x: number, fy: number, r: number, name: 'qi_dust_crimson' | 'qi_dust_azure', colors: number[]) {
  pfx(s, name, x, fy, { w: r * 2.2, ms: 320, depth: DEPTH_GROUND_FX + 0.35, alpha: 1 });
  for (let i = 0; i < 18; i++) {
    const a = i * Math.PI / 9 + Math.random() * 0.2, d = r * Phaser.Math.FloatBetween(0.6, 1);
    px(s, x + Math.cos(a) * 14, fy + Math.sin(a) * 14 * GROUND_SQUASH, colors[i % colors.length], Math.cos(a) * d, Math.sin(a) * d * GROUND_SQUASH, 320, 3 + i % 2)?.setDepth(DEPTH_GROUND_FX + 0.4);
  }
}
/** 발밑에서 방사형으로 쫙 뻗는 날카로운 기류 궤적 */
function rays(s: Battle, x: number, fy: number, r: number, n: number, colors: number[], jitter = 0) {
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n + (i % 2 ? jitter : -jitter * 0.5), len = r * (jitter && i % 2 ? 0.8 : 1.1);
    const g = take(s, 'ult', () => s.add.graphics());
    if (!g) continue;
    g.fillStyle(colors[i % colors.length], 0.9).fillTriangle(0, 0, len * 0.55, -5, len, 0).fillTriangle(0, 0, len * 0.55, 5, len, 0).fillStyle(0xffffff, 0.55).fillRect(len * 0.3, -0.75, len * 0.5, 1.5);
    g.setRotation(a);
    const box = s.add.container(x, fy, [g]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.45);
    g.setScale(0.15, 1);
    s.tweens.add({ targets: g, scaleX: 1, duration: 130, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: g, x: Math.cos(a) * r * 0.25, y: Math.sin(a) * r * 0.25, scaleY: 0.2, alpha: 0, delay: 150, duration: 230, onComplete: () => box.destroy() });
  }
}
/** 천살연기공 발동: 등 뒤 일식 내공 코어 + 검붉은 먼지 + 살기 스트릭 + 회전 기파 링 (모두 주인공 아래 depth) */
function cheonsalBurst(s: Battle, x: number, fy: number, r: number) {
  sfx('fire_blast'); sfx('blood_slash');
  const core = pfx(s, 'cheonsal_core', x, fy - HERO_FOOT, { w: r * 1.35, ms: 500, depth: DEPTH_GROUND_FX + 0.5 });
  if (core) { const k = core.scaleX; core.setScale(k * 0.2); s.tweens.add({ targets: core, scaleX: k, scaleY: k, duration: 320, ease: 'Back.easeOut' }); }
  qiBlast(s, x, fy, r, 'qi_dust_crimson', [0x5a0614, 0xc01830, 0x8a0c24]);
  rays(s, x, fy, r, 11, [0xc01830, 0x5a0614, 0xff3848], 0.14);
  for (const [color, k, dir] of [[0x8a0c24, 0.72, 1], [0x3a0610, 0.95, -1]]) {
    const g = s.add.graphics().lineStyle(4, color, 0.9);
    for (let j = 0; j < 3; j++) g.beginPath().arc(0, 0, r * k, j * 2.09, j * 2.09 + 1.5).strokePath();
    const box = s.add.container(x, fy, [g]).setScale(0.2, 0.2 * GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.4);
    s.tweens.add({ targets: box, scaleX: 1.1, scaleY: 1.1 * GROUND_SQUASH, duration: 320, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: g, rotation: dir * 2.4, duration: 480 });
    s.tweens.add({ targets: box, alpha: 0, delay: 280, duration: 200, onComplete: () => box.destroy() });
  }
  s.cameras.main.shake(130, 0.006);
}
/** 발동 전 응축: 수축 링과 창천·왕금 입자가 주인공(이동을 따라감)에게 빨려 듦 */
function gather(s: Battle, r: number, sec: number) {
  sfx('hw_charge');
  const ring = s.add.graphics().lineStyle(2, 0x48c8ff, 0.95).strokeCircle(0, 0, r * 0.75).lineStyle(1, 0xffd35a, 0.95).strokeCircle(0, 0, r * 0.68);
  const box = s.add.container(s.hero.x, s.hero.y + HERO_FOOT, [ring]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.4);
  const dots = Array.from({ length: 24 }, (_, i) => s.add.rectangle(0, 0, 3 + i % 2, 3 + i % 2, i % 2 ? 0xffd35a : 0x48c8ff).setDepth(6.4));
  const t = { v: 0 };
  s.tweens.add({ targets: t, v: 1, duration: sec * 1000, ease: 'Quad.easeIn',
    onUpdate: () => {
      const hx = s.hero.x, hy = s.hero.y + HERO_FOOT, k = 1 - t.v;
      box.setPosition(hx, hy).setScale(0.08 + k * 0.92, (0.08 + k * 0.92) * GROUND_SQUASH);
      dots.forEach((p, i) => { const a = i * 2.39996, d = (r * 0.35 + (i % 5) * r * 0.1) * k; p.setPosition(hx + Math.cos(a) * d, hy - 8 + Math.sin(a) * d * GROUND_SQUASH); });
    },
    onComplete: () => { box.destroy(); dots.forEach(p => p.destroy()); } });
}
/** 팔문둔갑·파천 발동 (0.28초): 얇은 청금 역장 파동 + 가벼운 먼지 + 짧은 8방위 기류 틱. 모두 주인공 아래 depth */
function gatesBurst(s: Battle, x: number, fy: number, r: number) {
  sfx('wind_kick');
  pfx(s, 'gate_ripple', x, fy, { w: Math.min(r * 1.6, 247), ms: 280, depth: DEPTH_GROUND_FX + 0.3, alpha: 0.68 });
  pfx(s, 'qi_dust_azure', x, fy, { w: Math.min(r * 1.2, 170), ms: 280, depth: DEPTH_GROUND_FX + 0.35, alpha: 0.55 });
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, c = Math.cos(a), v = Math.sin(a) * GROUND_SQUASH;
    const tick = take(s, 'px', () => s.add.rectangle(x + c * r * 0.3, fy + v * r * 0.3, 12, 2, i % 2 ? 0xffd35a : 0x48c8ff).setRotation(Math.atan2(v, c)).setDepth(DEPTH_GROUND_FX + 0.45));
    if (tick) s.tweens.add({ targets: tick, x: x + c * r * 0.55, y: fy + v * r * 0.55, alpha: 0, duration: 280, ease: 'Quad.easeOut', onComplete: () => tick.destroy() });
  }
  s.cameras.main.shake(80, 0.0025);
}
/** 버프 지속 표시. 씬·버프마다 하나만 만들고 스스로 따라다님. 천살: 발밑 윤곽 + 불씨 / 팔문: 같은 크기의 청금 윤곽 + 기류 */
const buffRings = new WeakMap<Battle, Set<string>>();
function buffTrail(s: Battle, id: string) {
  const made = buffRings.get(s) ?? new Set<string>();
  if (!((s.skillBuffs[id]?.on ?? 0) > 0) || made.has(id)) return;
  buffRings.set(s, made.add(id));
  const red = id === 'cheonsal_aura';
  let g: Phaser.GameObjects.Graphics | undefined, box: Phaser.GameObjects.Container | undefined;
  {
    g = s.add.graphics();
    for (const [color, rx, from] of (red ? [[0x8a0c24, 19, 0], [0xc02038, 24, Math.PI]] : [[0x2a9ce8, 19, 0], [0xffd35a, 24, Math.PI]]) as [number, number, number][]) {
      g.lineStyle(1.5, color, 0.85);
      for (const off of [0, Math.PI]) g.beginPath().arc(0, 0, rx, from + off, from + off + 2.2).strokePath();
    }
    box = s.add.container(s.hero.x, s.hero.y + HERO_FOOT, [g]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.25);
  }
  let next = 0, n = 0;
  const follow = () => {
    const on = (s.skillBuffs[id]?.on ?? 0) > 0;
    if (on && s.time_ >= next) {
      next = s.time_ + 0.11; n++;
      const a = n * 2.39996, x = s.hero.x + Math.cos(a) * 22, y = s.hero.y + HERO_FOOT + Math.sin(a) * 22 * GROUND_SQUASH;
      const color = red ? (n % 2 ? 0xc01830 : 0x5a0614) : (n % 2 ? 0x8fe0ff : 0xffe08a);
      px(s, x, y, color, Math.sin(a * 3) * 6, -26, 480, 2 + n % 2)?.setDepth(DEPTH_GROUND_FX + 0.4);
    }
    box?.setPosition(s.hero.x, s.hero.y + HERO_FOOT).setVisible(on);
    if (g) g.rotation = -2 * s.time_;
  };
  s.events.on('update', follow);
  s.events.once('shutdown', () => { s.events.off('update', follow); buffRings.delete(s); });
}
/** 방사형 강넉백: 저항이 높은 정예·호법도 최소한의 순밀림(초당 110px)이 남도록 속도를 보정 */
function blastAway(f: Sprite, a: number) {
  const res = f.getData('kbRes') ?? 0, speed = f.getData('speed') ?? 0;
  knock(f, Math.cos(a), Math.sin(a), 0.34, Math.max(440, (110 + speed * res) / (1 - res)));
}
/** 파공선풍각: 체공 회전각(50%) · 착지 충격파 · 대시 직후 발차기(90%, 1.2초) · 착지 2타부터 55% */
const kicks = new WeakMap<Owned, { air: boolean; dash: boolean; spin: number; wait: number }>();
function skyKick(s: Battle, m: Merge, o: Owned, dt: number) {
  const h = s.hero, st = mergeStats(m, o, s.mastery[m.id].hits), k = kicks.get(o) ?? { air: false, dash: false, spin: 0, wait: 0 };
  kicks.set(o, k);
  const kick = (r: number, dmg: number, color: number) => {
    const R = r * st.area;
    sfx('wind_kick'); spinKick(s, h.x, h.y - s.lift(), R * s.stats.area, color, 0xf4fff8);
    for (const f of area(s, h.x, h.y, R)) hit(s, f, dmg, m.id);
  };
  const air = s.air > 0, dash = s.dashT > 0;
  k.wait -= dt;
  if (air && (k.spin -= dt) <= 0) { k.spin = 0.2; kick(68, st.damage * 0.5, 0x4fe0d0); }
  if (!air && k.air) { k.spin = 0; sfx('wind_land'); for (let i = 0; i < st.count; i++) s.later(i * 0.15, () => { if (!i) landSweep(s, h.x, h.y + HERO_FOOT, 105 * st.area * s.stats.area); kick(105, st.damage * (i ? 0.55 : 1), 0x4fe0d0); }); onCast(s); relicCast(s); }
  if (!dash && k.dash && k.wait <= 0) { k.wait = 1.2 * cooldownOf(s, m.id) / m.cooldown!; kick(68, st.damage * 0.9, 0x4fe0d0); }
  k.air = air; k.dash = dash;
}
/** spin-slash 시트의 고리를 바닥 원근(GROUND_SQUASH)의 반지름 r 타원으로 맞춰 재생 */
function spinRing(s: Battle, x: number, y: number, r: number, tint: number, depth: number, flip = false, alpha = 0.95) {
  const sx = r * 2 / 150, e = burst(s, 'spin-slash', x, y, { sx, sy: sx * GROUND_SQUASH / 0.3, flip, alpha, from: 2, speed: 2.4, ms: 260, depth });
  e?.setOrigin(110 / 208, 62 / 104).setTint(tint).setTintMode(Phaser.TintModes.FILL);
  return e;
}
/** 접선 방향으로 튀어 나가는 얇은 파공선 */
function windLines(s: Battle, x: number, y: number, r: number, color: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n + Math.random() * 0.4, c = Math.cos(a), v = Math.sin(a) * GROUND_SQUASH;
    const line = take(s, 'px', () => s.add.rectangle(x + c * r * 0.75, y + v * r * 0.75, 14, 1.5, color).setRotation(Math.atan2(Math.cos(a) * GROUND_SQUASH, -Math.sin(a))).setDepth(6.2));
    if (line) s.tweens.add({ targets: line, x: x + c * r * 1.25 - Math.sin(a) * 16, y: y + v * r * 1.25 + Math.cos(a) * 11, scaleX: 0.3, alpha: 0, duration: 230, ease: 'Quad.easeOut', onComplete: () => line.destroy() });
  }
}
/** 회전 발차기: 도는 발 궤적 + 빙글 도는 잔상 3개 + 파공선 */
function spinKick(s: Battle, x: number, y: number, r: number, color: number, inner: number) {
  const h = s.hero, waist = y + 8;
  spinRing(s, x, y + HERO_FOOT, r, color, DEPTH_GROUND_FX + 0.1, false, 0.8);
  spinRing(s, x, waist, r * 0.72, inner, 5.9, true);
  // 발 궤적 두 갈래가 한 바퀴 돎(회전은 안쪽 도형, 납작화는 컨테이너)
  const g = s.add.graphics();
  for (const from of [0, Math.PI]) {
    g.lineStyle(5, color, 0.9).beginPath(); g.arc(0, 0, r * 0.8, from, from + 2); g.strokePath();
    g.lineStyle(2, inner, 1).beginPath(); g.arc(0, 0, r * 0.8, from + 0.8, from + 2.1); g.strokePath();
  }
  const box = s.add.container(x, waist, [g]).setScale(1, GROUND_SQUASH).setDepth(6);
  s.tweens.add({ targets: g, rotation: Math.PI * 2, duration: 180 });
  s.tweens.add({ targets: box, alpha: 0, delay: 120, duration: 90, onComplete: () => box.destroy() });
  for (let i = 0; i < 3; i++) s.later(i * 0.06, () => {
    const a = i * Math.PI * 2 / 3, o = take(s, 'ghost', () => s.add.image(h.x + Math.cos(a) * 11, h.y + Math.sin(a) * 6, h.texture.key, h.frame.name));
    if (!o) return;
    o.setOrigin(h.originX, h.originY).setFlipX(i % 2 === 0 ? !h.flipX : h.flipX).setTint(color).setTintMode(Phaser.TintModes.FILL).setAlpha(0.42).setDepth(h.depth - 0.01);
    s.tweens.add({ targets: o, alpha: 0, duration: 120, onComplete: () => o.destroy() });
  });
  windLines(s, x, waist, r, inner, 8);
}
/** 파공선풍각 착지: 2중 대형 회전각 충격파 + 지면 파쇄 + 방사 바람선·흙먼지 고리. (x, y)는 발밑 */
function landSweep(s: Battle, x: number, y: number, r: number) {
  [[1.15, 0xf4fff8], [1.55, 0x4fe0d0]].forEach(([k, tint], n) => s.later(n * 0.07, () => {
    const e = spinRing(s, x, y, r * k, tint, DEPTH_GROUND_FX + 0.2 + n * 0.1, n === 1);
    if (!e) return;
    const sx = e.scaleX, sy = e.scaleY;
    e.setScale(sx * 0.45, sy * 0.45);
    s.tweens.add({ targets: e, scaleX: sx, scaleY: sy, duration: 160, ease: 'Cubic.easeOut' });
  }));
  burst(s, 'ground-slam', x, y, { flat: true, scale: r / 190, from: 2, speed: 2, ms: 460 });
  ripple(s, x, y, r * 1.5, 0xd8fff6, 320, 3);
  windLines(s, x, y, r * 1.25, 0xf4fff8, 14);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7, dust = take(s, 'px', () => s.add.ellipse(x, y, 9, 6, 0x9a8660, 0.6).setDepth(DEPTH_GROUND_FX + 0.3));
    if (dust) s.tweens.add({ targets: dust, x: x + Math.cos(a) * r * 1.35, y: y + Math.sin(a) * r * 1.35 * GROUND_SQUASH, scaleX: 2, scaleY: 2, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => dust.destroy() });
  }
  s.cameras.main.shake(70, 0.0025);
}
/** 맹독: 적마다 하나. 다시 걸어도 0.5초 박자는 유지하고 지속만 갱신, 약한 독은 강한 독을 덮지 않음 */
const poisons = new WeakMap<Sprite, { dps: number; src: string; left: number }>();
function poison(s: Battle, f: Sprite, dps: number, sec: number, src: string) {
  const old = poisons.get(f);
  if (old && old.left > 0) { if (dps >= old.dps) Object.assign(old, { dps, src, left: sec * 2 }); return; }
  const p = { dps, src, left: sec * 2 };
  poisons.set(f, p);
  const tick = () => {
    if (!f.active) return;
    p.left--; hit(s, f, p.dps * 0.5 * (f.getData('elite') || f.getData('boss') ? 1.8 : 1), p.src, true);
    if (p.left > 0) s.later(0.5, tick);
  };
  s.later(0.5, tick);
}
/** 출혈·맹독 지속 피해 (0.5초 간격, 다시 걸면 갱신) */
function dot(s: Battle, f: Sprite, key: string, dps: number, sec: number, src: string) {
  if (key === 'poisonId') {
    f.setData('poisonTill', s.time_ + sec + 0.05);
    return poison(s, f, dps, sec, src);
  }
  const id = (f.getData(key) ?? 0) + 1; f.setData(key, id);
  for (let n = 1; n <= sec * 2; n++) s.later(n * 0.5, () => {
    if (!f.active || f.getData(key) !== id) return;
    hit(s, f, dps * 0.5, src, true);
  });
}
function bleed(s: Battle, f: Sprite, dmg: number, sec: number, src: string) {
  // 마지막 지속 피해로 죽어도 혈폭발이 터지도록 여유를 둠
  f.setData({ bleedTill: s.time_ + sec + 0.05, bleedHit: dmg });
  dot(s, f, 'bleedId', dmg * 0.2, sec, src);
}
/** 빙하창법: 곧게 뻗는 창끝 섬광 + 관통점 충격파·빙편 */
function stab(s: Battle, a: number, len: number, w: number, off: number) {
  const c = Math.cos(a), v = Math.sin(a), x = s.hero.x - v * off, y = s.hero.y + c * off, tx = x + c * len, ty = y + v * len;
  burst(s, 'thrust', x, y, { sx: len / 140, sy: w / 13, rot: a, from: 1, speed: 2, ms: 260, depth: 6 })
    ?.setOrigin(27 / 196, 44 / 76).setTint(0x9fe8ff).setTintMode(Phaser.TintModes.FILL);
  const g = s.add.graphics().setPosition(x, y).setRotation(a).setDepth(6.2);
  const spear = (from: number, half: number, color: number) => g.fillStyle(color, 0.95).fillPoints([[from, 0], [len * 0.76, -half], [len, 0], [len * 0.76, half]].map(([px, py]) => new Phaser.Math.Vector2(px, py)), true);
  spear(4, w * 0.75, 0x4fc8c0); spear(len * 0.2, w * 0.28, 0xffffff);
  g.setScale(0.25, 1);
  s.tweens.add({ targets: g, scaleX: 1, duration: 60, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: g, alpha: 0, scaleY: 0.3, delay: 80, duration: 110, onComplete: () => g.destroy() });
  const ring = s.add.circle(tx, ty, 14).setStrokeStyle(2, 0xeaffff, 1).setScale(0.2).setDepth(6.3);
  s.tweens.add({ targets: ring, scale: 1.2, alpha: 0, duration: 220, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
  for (let i = 0; i < 8; i++) {
    const d = a + (i % 2 ? 1 : -1) * Phaser.Math.FloatBetween(0.4, 1.4), r = Phaser.Math.Between(10, 24);
    px(s, tx, ty, i % 3 ? 0xbfeaff : 0xffffff, Math.cos(d) * r, Math.sin(d) * r, 260);
  }
}
/** 직선 관통 암기·도파 */
function pierceShot(s: Battle, a: number, dmg: number, src: string, range: number, blood: boolean) {
  const sx = s.hero.x, sy = s.hero.y;
  const saber = SKILLS.find(k => k.id === 'blood_saber')!;
  // 초승달 그림은 캔버스 높이의 약 90% → size가 눈에 보이는 지름이 되게 환산 (원본 비율 142:192 유지)
  const tall = saber.size! / 0.9 * s.stats.area;
  // 혈살도법: 검붉은 2겹 도파 / 추혼비: 독바늘 2개 한 다발
  const parts = blood
    ? ([[0x8a1020, 1, 0.9], [0xff5060, 0.78, 0.95]] as const).map(([tint, k, alpha], i) => s.add.image(sx, sy, 'vfx_slash').setDisplaySize(tall * 142 / 192 * k, tall * k).setAlpha(alpha).setTint(tint).setTintMode(Phaser.TintModes.FILL).setRotation(a).setDepth(6 + i * 0.1))
    : [needle(s, sx, sy, a), needle(s, sx, sy, a).setAlpha(0.7)];
  const g = parts[0];
  let n = 0;
  const seen = new Set<Sprite>(), max = blood ? 4 : 2, speed = blood ? saber.speed! : 560;
  let left = range / speed;
  const step = () => {
    const dt = 0.03; g.x += Math.cos(a) * speed * dt; g.y += Math.sin(a) * speed * dt;
    for (const p of parts) p.setPosition(g.x, g.y);
    // 뒤따르는 바늘은 살짝 옆·뒤에
    if (!blood) parts[1].setPosition(g.x - Math.cos(a) * 11 - Math.sin(a) * 4, g.y - Math.sin(a) * 11 + Math.cos(a) * 4);
    if (blood && n++ % 2 === 0) ghost(s, g, 0x8a1020, 0.35)?.setTintMode(Phaser.TintModes.FILL);
    tail(s, g.x, g.y, a, blood ? [0xd81e30] : [...POISON, 0x2ee640]);
    for (const f of area(s, g.x, g.y, blood ? saber.hitRadius! : 10)) {
      if (seen.size >= max) break;
      if (seen.has(f)) continue;
      seen.add(f); hit(s, f, dmg, src);
      if (blood && f.active) bleed(s, f, dmg, 2.5, src);
      if (!blood && f.active) dot(s, f, 'poisonId', dmg * 0.35, 3.5, src);
    }
    if ((left -= dt) <= 0 || seen.size >= max) parts.forEach(p => p.destroy()); else s.later(dt, step);
  };
  step();
}

function cast(s: Battle, o: Owned): boolean {
  const k = SKILLS.find(k => k.id === o.id)!, h = s.hero;
  const hits = hitsOf(o.level) + s.mastery[o.id].hits, dmg = k.damage! * hitPower(o);
  // 레벨에 따른 범위 배율 (특성 범위는 별도로 곱해짐)
  const grow = levelArea(o.level), range = k.range! * grow, radius = (k.radius ?? 0) * grow;
  const manual = s.controls.manual;
  const target = nearest(s, range);
  if (!target && !manual && k.id !== 'thunder_talisman') return false;
  const dir = manual ? s.controls.aim.angle() : target ? Math.atan2(bodyY(target) - h.y, target.x - h.x) : s.face.angle();
  const wrap = Phaser.Math.Angle.Wrap;
  // 열화도법은 발동 순간의 위치·각도를 고정 (이동에 끌려다니지 않음)
  const x0 = h.x, y0 = h.y;
  for (let i = 0; i < hits; i++) s.later(i * (k.id === 'glacial_spear' ? 0.09 : 0.15), () => {
    if (k.id === 'samjae' || k.id === 'flame_blade' || k.id === 'thunder_palm') { s.swing(dir); sfx(k.id === 'thunder_palm' ? 'palm' : 'swing'); }
    if (k.id === 'samjae' || k.id === 'flame_blade') {
      const cx = k.id === 'samjae' ? h.x : x0, cy = k.id === 'samjae' ? h.y : y0;
      playVfx(s, k.id === 'samjae' ? 'slash' : 'flame', cx, cy, range * s.stats.area + 12, wrap(dir));
      for (const f of area(s, cx, cy, range)) {
        if (Math.abs(wrap(Math.atan2(bodyY(f) - cy, f.x - cx) - dir)) > Phaser.Math.DegToRad(k.arc! / 2)) continue;
        if (k.id === 'flame_blade') { f.setData({ burn: 2, burnDps: dmg * 0.25, burnSrc: k.id }); f.setTint(0xff9966); }
        hit(s, f, dmg, k.id);
      }
    } else if (k.id === 'plum_sword') {
      plumThrusts(s, dir, range * s.stats.area, Phaser.Math.DegToRad(k.arc! / 2), dmg, k.id);
    } else if (k.id === 'sky_sword') {
      s.swing(dir); sfx('swing'); sfx('blood_slash');
      const len = range * s.stats.area, w = 26 * grow * s.stats.area, c = Math.cos(dir), v = Math.sin(dir);
      skySlash(s, dir, len, w);
      for (const f of foes(s)) {
        const dx = f.x - h.x, dy = bodyY(f) - h.y, along = dx * c + dy * v;
        if (along < 0 || along > len + 12 || Math.abs(dy * c - dx * v) > w + 10) continue;
        spindle(s, f.x, bodyY(f), dir + Math.PI / 2.6, 34, [[6, 0x38a8ff, 0.9], [2, 0xffffff, 1]], 90);
        knock(f, c, v, 0.1, 120); hit(s, f, dmg, k.id);
      }
    } else if (k.id === 'five_tiger_blade') {
      s.swing(dir); sfx('palm');
      const R = range * 1.14 * s.stats.area, half = Phaser.Math.DegToRad(k.arc! / 2);
      const c = Math.cos(dir);
      pfx(s, 'blade_cleave', h.x + c * R * 0.35, h.y + HERO_FOOT + Math.sin(dir) * R * 0.35 * GROUND_SQUASH, { w: R * 1.9, ms: 340, flip: c < 0, depth: 6.5 });
      for (const f of area(s, h.x, h.y, range * 1.14)) {
        const a = Math.atan2(bodyY(f) - h.y, f.x - h.x);
        if (Math.abs(wrap(a - dir)) > half) continue;
        knock(f, Math.cos(a), Math.sin(a), 0.24, 290); hit(s, f, dmg, k.id);
      }
    } else if (k.id === 'array_talisman') {
      // 대상 발밑(수동이면 조준 방향)에 진법을 깔고 0.28초 뒤 폭격
      const t = manual ? undefined : target!.active ? target! : nearest(s, range);
      const x = t ? t.x : h.x + Math.cos(dir) * range * 0.65, y = t ? footY(t) : h.y + HERO_FOOT + Math.sin(dir) * range * 0.65;
      const r = radius * s.stats.area;
      groundMark(s, 'vfx_bagua_seal', x, y, r * 1.6, 0.65, 650);
      s.later(0.28, () => {
        sfx('thunder');
        ripple(s, x, y, r, 0xffe066);
        for (let j = 0; j < 8; j++) px(s, x + Phaser.Math.Between(-r, r) * 0.6, y + Phaser.Math.Between(-r, r) * 0.6 * GROUND_SQUASH, j % 2 ? 0xffd966 : 0x8affd0, 0, -Phaser.Math.Between(30, 70), 320, 3);
        for (const f of areaFoot(s, x, y, radius)) hit(s, f, dmg, k.id);
      });
    } else if (k.id === 'yinyang_sword') {
      s.swing(dir); sfx('swing');
      const R = range * s.stats.area + 12, half = Phaser.Math.DegToRad(k.arc! / 2);
      for (const d of o.level >= 3 ? [dir, dir + Math.PI] : [dir]) {
        const inside = (x: number, y: number) => dist(h.x, h.y, x, y) <= R && Math.abs(wrap(Math.atan2(y - h.y, x - h.x) - d)) <= half;
        const bx = h.x + Math.cos(d) * R * 0.55, by = h.y + Math.sin(d) * R * 0.55;
        // 회전 없이 고정 각도: 은백(양) → 청먹(음) 순으로 한 번씩 벰
        blade(s, bx, by, d, R * 0.9, R * 1.5, 0xeef3ff);
        s.later(0.05, () => blade(s, bx, by, d, R * 0.65, R * 1.15, 0x2c3a66));
        for (const f of area(s, h.x, h.y, range)) if (inside(f.x, bodyY(f))) hit(s, f, dmg, k.id);
        for (const b of [...s.bullets]) if (inside(b.o.x, b.o.y)) {
          scatter(s, b.o.x, b.o.y, [0x7fe8c0, 0xd8fff0], 6, 18, 220);
          b.o.destroy(); s.bullets.splice(s.bullets.indexOf(b), 1); sfx('parry_shot');
        }
      }
    } else if (k.id === 'chasing_needle') {
      const n = 2 + hits;
      if (i === 0) sfx('kunai');
      if (i === 0) for (let j = 0; j < n; j++) pierceShot(s, dir + (j - (n - 1) / 2) * 0.16, dmg, k.id, range * s.stats.area, false);
    } else if (k.id === 'blood_saber') {
      sfx('blood_slash'); pierceShot(s, dir, dmg, k.id, range * s.stats.area, true);
    } else if (k.id === 'glacial_spear') {
      s.swing(dir); sfx('ice_dragon');
      const len = range * s.stats.area, w = 13 * grow * s.stats.area;
      // 연환 찌르기: 타수마다 각도와 위치를 살짝 엇갈림
      const lean = [0, 1, -1, 0.5, -0.5][i % 5], a = dir + lean * 0.11, c = Math.cos(a), v = Math.sin(a);
      stab(s, a, len, w, lean * 5);
      for (const f of foes(s)) {
        const dx = f.x - h.x, dy = bodyY(f) - h.y, along = dx * c + dy * v;
        if (along < 0 || along > len + 12 || Math.abs(dy * c - dx * v) > w + 10) continue;
        f.setData('chill', 2.5); hit(s, f, dmg, k.id);
      }
    } else if (k.id === 'cyclone_kick') {
      sfx('wind_kick'); sfx('wind_land'); const R = range * s.stats.area;
      spinKick(s, h.x, h.y, R, 0xffcf4a, 0x4fe0c0);
      for (const f of area(s, h.x, h.y, range)) hit(s, f, dmg, k.id);
    } else if (k.id === 'meteor_sword') {
      const a = dir + (i - (hits - 1) / 2) * 0.4;
      const b = s.add.sprite(h.x, h.y, 'sword_flying').setDepth(6).setDisplaySize(52 * grow * s.stats.area, 26 * grow * s.stats.area).setRotation(a);
      s.shots.push({ o: b, a, life: 1.5, dmg, src: k.id });
    } else if (k.id === 'thunder_palm') {
      const d = 50 + i * 45, x = h.x + Math.cos(dir) * d, y = h.y + HERO_FOOT + Math.sin(dir) * d;
      playVfx(s, 'palm', x, y, radius * s.stats.area, dir);
      for (const f of areaFoot(s, x, y, radius)) {
        // 장풍은 주인공 바깥쪽으로 강하게 밀어냄
        const a = Math.atan2(footY(f) - h.y - HERO_FOOT, f.x - h.x);
        knock(f, Math.cos(a), Math.sin(a), 0.22, 430);
        hit(s, f, dmg, k.id);
      }
    } else if (k.id === 'thunder_talisman') {
      const list = targets(s).filter(f => dist(h.x, h.y, f.x, f.y) <= range);
      // 수동: 조준 방향 ±45° 안의 가장 가까운 적, 없으면 다른 적
      const aimed = manual && i === 0 ? list.filter(f => Math.abs(wrap(Math.atan2(f.y - h.y, f.x - h.x) - dir)) < Math.PI / 4)
        .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y))[0] : undefined;
      const t = aimed ?? (list.length ? Phaser.Utils.Array.GetRandom(list) : undefined);
      const x = t ? t.x : h.x + Phaser.Math.Between(-110, 110), y = t ? footY(t) : h.y + HERO_FOOT + Phaser.Math.Between(-90, 90);
      bolt(s, x, y, 0.3 + Math.min(o.level, 10) * 0.025, 0.55 + Math.min(o.level, 10) * 0.045);
      s.later(0.08, () => { for (const f of areaFoot(s, x, y, radius)) hit(s, f, dmg, k.id); });
    } else if (k.id === 'poison_palm') {
      // 대상(수동이면 조준 지점)의 발밑에 깔림
      // 연타의 뒤쪽 타격 때는 처음 대상이 이미 죽었을 수 있어 다시 고름
      const t = manual ? undefined : target!.active ? target! : nearest(s, range);
      const x = (t ? t.x : h.x + Math.cos(dir) * 90) + i * 40, y = t ? footY(t) : h.y + HERO_FOOT + Math.sin(dir) * 90;
      playVfx(s, 'poison', x, y, radius * s.stats.area);
      for (let n = 1; n <= 7; n++) s.later(n * 0.5, () => { for (const f of areaFoot(s, x, y, radius)) {
        hit(s, f, dmg / 2, k.id, true, true);
        if (f.active) dot(s, f, 'poisonId', dmg * 0.45, 3.5, k.id); // 장판을 벗어나도 남는 중독
      } });
    }
  });
  return true;
}

/** 검 뒤의 짧은 잔상(2~3단 페이드)과 청백색 불티 */
function trail(s: Battle, o: Phaser.GameObjects.Sprite, dt: number) {
  if (Math.floor(s.time_ / 0.045) === Math.floor((s.time_ - dt) / 0.045)) return;
  const g = s.add.image(o.x, o.y, 'sword_flying').setScale(o.scaleX, o.scaleY).setRotation(o.rotation).setAlpha(0.4).setTint(0x9fd8ff).setDepth(5.9);
  s.tweens.add({ targets: g, alpha: 0, duration: 140, onComplete: () => g.destroy() });
  const p = s.add.rectangle(o.x + Phaser.Math.Between(-7, 7), o.y + Phaser.Math.Between(-7, 7), 2, 2, 0xe6f6ff).setDepth(6.1).setBlendMode('ADD');
  s.tweens.add({ targets: p, alpha: 0, scale: 2, angle: 90, duration: 240, onComplete: () => p.destroy() });
}

export const knock = (f: Sprite, x: number, y: number, time = 0.2, speed = 200) => { if (!f.getData('boss') && !f.getData('prop') && !f.getData('dummy')) f.setData({ kb: time, kx: x, ky: y, kv: speed }); };

/** 하늘에서 발밑으로 꽂히는 수직 낙뢰 + 착탄 감전 고리. (x, y)는 발밑 좌표 */
export function bolt(s: Battle, x: number, y: number, sx: number, sy: number, sound: 'thunder' | 'thunder_big' = 'thunder') {
  sfx(sound);
  const o = fx(s, 'lightning-strike', x, y).setOrigin(0.5, FALL_ORIGIN_Y).setRotation(0).setAlpha(0.92).setScale(sx * s.stats.area, sy * s.stats.area);
  burst(s, 'fire-ring', x, y, { flat: true, scale: 0.28 * s.stats.area, tint: 0x9fe4ff, add: true });
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.random() * 0.6, p = s.add.rectangle(x, y, 5, 1.5, 0xd8f4ff).setRotation(a).setDepth(DEPTH_GROUND_FX);
    s.tweens.add({ targets: p, x: x + Math.cos(a) * 18, y: y + Math.sin(a) * 18 * GROUND_SQUASH, alpha: 0, duration: 260, onComplete: () => p.destroy() });
  }
  return o;
}
const around = (s: Battle, x: number, y: number, r: number, dmg: number, src: string) => { for (const f of area(s, x, y, r)) hit(s, f, dmg, src); };
type Merge = typeof MERGES[number];

function castMerge(s: Battle, m: Merge, o: Owned): boolean {
  const h = s.hero, st = mergeStats(m, o, s.mastery[m.id].hits), dmg = st.damage, id = m.id, R = (m.radius ?? 0) * st.area, range = m.range! * st.area;
  if (id === 'samjae_array' || id === 'meteor_flash' || id === 'sky_kick') return false; // 상시 공전검 / 대시 진화
  // 버프 무공은 적이 없어도 쿨이 돌면 즉시 발동 (Lv.10 상시 유지)
  if (id === 'cheonsal_aura' || id === 'eight_gates') {
    triggerSkillBuff(s, id, o.level, m.cooldown);
    const x = h.x, fy = h.y + HERO_FOOT, r = m.radius! * s.stats.area;
    const blast = (x: number, fy: number) => {
      (id === 'cheonsal_aura' ? cheonsalBurst : gatesBurst)(s, x, fy, r);
      for (const f of areaFoot(s, x, fy, m.radius!)) {
        blastAway(f, Math.atan2(footY(f) - fy, f.x - x)); hit(s, f, dmg, id);
      }
    };
    if (id === 'cheonsal_aura') blast(x, fy);
    else { gather(s, r, 0.18); s.later(0.18, () => blast(s.hero.x, s.hero.y + HERO_FOOT)); }
    return true;
  }
  const manual = s.controls.manual, target = nearest(s, range);
  if (!target && !manual) return false;
  const dir = manual ? s.controls.aim.angle() : Math.atan2(bodyY(target!) - h.y, target!.x - h.x);
  if (id === 'venom_rain') {
    needleRain(s, st.count, range, R, dmg, venomRate(o.level));
  } else if (id === 'blood_sea') {
    s.swing(dir);
    bloodSea(s, dir, dmg, range, st.count);
  } else if (id === 'ice_dragon') {
    s.swing(dir); sfx('dragon_storm');
    // 가운데 빙룡은 빙주 11~14개, 추가 빙룡은 8개(객체 수 절약)
    const main = Math.min(14, 11 + Math.floor((o.level - 1) / 2));
    for (let i = 0; i < st.count; i++) { const off = i - (st.count - 1) / 2; dragon(s, dir + off * 0.35, dmg, range, 68 * st.area, i === Math.floor((st.count - 1) / 2) ? main : 8); }
  } else if (id === 'thunder_cloud_sword') {
    const done = new Set<Sprite>();
    let x = h.x, y = h.y;
    for (let i = 0; i < st.count; i++) s.later(i * 0.12, () => {
      // 아직 맞지 않은 가까운 적 우선, 없으면(보스전) 가까운 적에게 다시 전이
      const list = targets(s).filter(f => dist(x, y, f.x, f.y) <= (i ? m.jump! * st.area : range)).sort((a, b) => dist(x, y, a.x, a.y) - dist(x, y, b.x, b.y));
      const t = list.find(f => !done.has(f)) ?? list[0];
      if (!t) return;
      // 직전 대상 → 이번 대상을 잇는 연쇄 번개(시트의 번개 구간 약 175px, 아래쪽 바닥 표시는 잘라냄)
      const jx = t.x - x, jy = bodyY(t) - (i ? y : bodyY(h)), len = Math.hypot(jx, jy);
      if (i && len > 8) burst(s, 'chain-lightning', x, y, { sx: len / 175, sy: 0.6, rot: Math.atan2(jy, jx), add: true })?.setOrigin(40 / 248, 60 / 104).setCrop(0, 0, 248, 88);
      done.add(t); x = t.x; y = bodyY(t);
      bolt(s, x, footY(t), i ? 0.4 : 0.5, i ? 0.75 : 1, 'thunder_big');
      around(s, t.x, t.y, R, dmg, id);
    });
  } else if (id === 'vajra_palm') {
    const x = manual ? h.x + s.controls.aim.x * 110 : target!.x, y = manual ? h.y + s.controls.aim.y * 110 : target!.y;
    tathagata(s, x, !manual && target ? footY(target) : y + HERO_FOOT, dmg * (1 + 0.1 * (o.extra ?? 0)), st.area * s.stats.area);
  } else if (id === 'merge_taiji_sword') {
    taiji(s, dmg, st.area * s.stats.area, st.count);
  } else if (id === 'plum_24_swords') {
    s.swing(dir);
    plum24Swords(s, dmg, st.area * s.stats.area, st.count);
  } else if (id === 'emperor_sword') {
    s.swing(dir);
    emperorSword(s, dmg, st.area * s.stats.area, st.count);
  } else if (id === 'bagua_array') {
    baguaArray(s, dmg, st.area * s.stats.area, st.count, o.level);
  } else if (id === 'thunder_blade') {
    // 수동: 조준 방향 ±30° 안의 가장 가까운 적, 없으면 조준 지점의 지면
    const aimed = !manual ? target : foes(s)
      .filter(f => !f.getData('prop') && dist(h.x, h.y, f.x, bodyY(f)) <= range * s.stats.area + 12 && Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(bodyY(f) - h.y, f.x - h.x) - dir)) <= Math.PI / 6)
      .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y))[0];
    const d = range * s.stats.area * 0.8;
    const x = aimed ? aimed.x : h.x + Math.cos(dir) * d, y = aimed ? footY(aimed) : h.y + HERO_FOOT + Math.sin(dir) * d;
    thunderBlade(s, dmg, st.area * s.stats.area, st.count, dir, x, y, o.level);
  } else if (id === 'merge_36_swords') {
    sword36(s, dmg, st.area * s.stats.area, ([36, 39, 42, 44, 46, 48, 51, 54, 58, 62][o.level - 1] ?? 62) + s.mastery[id].hits * 6 + (o.extra ?? 0) * 2);
  } else if (id === 'flame_aura') {
    const list = Phaser.Utils.Array.Shuffle(targets(s).filter(f => s.cameras.main.worldView.contains(f.x, f.y))).slice(0, st.count);
    sfx('fire_blast');
    for (const t of list.length ? list : [target ?? h]) {
      const x = t.x, fy = t === h ? h.y + HERO_FOOT : footY(t as Sprite);
      const k = R * s.stats.area / 85;
      fx(s, 'flame-pillar', x, fy).setOrigin(0.5, FALL_ORIGIN_Y).setScale(k);
      burst(s, 'fire-ring', x, fy, { flat: true, scale: R * s.stats.area * 2 / 188 });
      s.cameras.main.shake(90, 0.003);
      for (let i = 0; i < 5; i++) ember(s, x + (i - 2) * R * 0.3 * s.stats.area, fy, i * 40);
      // 폭발 1회 + 지속 2회
      [0.2, 0.45, 0.7].forEach((t, n) => s.later(t, () => {
        for (const f of areaFoot(s, x, fy, R)) { f.setData({ burn: 2, burnDps: dmg * 0.2, burnSrc: id }); f.setTint(0xff9966); hit(s, f, n ? dmg * 0.25 : dmg, id, n > 0); }
      }));
    }
  }
  return true;
}

/** 곤륜만검진 이기어검: 절반은 공전 호위, 절반까지는 곡선 비행으로 연쇄 관통 */
const ROAM = { range: 340, gap: 75, reach: 22, speed: 430, turn: 7.5, back: 620, limit: 1.8, tint: 0xb8f4ff };
interface Flight { x: number; y: number; a: number; t: number; fx: number; home: boolean; armed: boolean; way: Sprite[] }
// 검 스프라이트·보유 객체가 키라서, 검 재배치·수련장 제거·씬 재시작 때 상태가 함께 버려짐
const flights = new WeakMap<Sprite, Flight>(), sorties = new WeakMap<Owned, { next: number; from: number }>();
/** 서로 75px 이상 떨어진 적 3~4마리 우선, 모자라면 보스 → 정예 → 가까운 적을 다시 지정 */
function route(s: Battle, list: Sprite[]) {
  const n = Phaser.Math.Between(3, 4), gap = (a: Sprite, b: Sprite) => dist(a.x, bodyY(a), b.x, bodyY(b));
  const way = [Phaser.Utils.Array.GetRandom(list) as Sprite];
  while (way.length < n) {
    const last = way[way.length - 1];
    const next = list.filter(f => way.every(w => gap(w, f) >= ROAM.gap)).sort((a, b) => gap(last, a) - gap(last, b))[0];
    if (!next) break;
    way.push(next);
  }
  const rank = (f: Sprite) => f === s.boss ? 2 : f.getData('elite') ? 1 : 0, near = (f: Sprite) => dist(s.hero.x, s.hero.y, f.x, bodyY(f));
  const first = [...list].sort((a, b) => rank(b) - rank(a) || near(a) - near(b));
  for (let i = 0; way.length < n; i++) way.push(first[i % first.length]);
  return way;
}
/** 비행 1스텝. 공전 자리(slot)에 돌아오면 true */
function fly(s: Battle, b: Sprite, k: Flight, dt: number, slot: { x: number; y: number }, damage: number, src: string, grow: number) {
  k.t += dt;
  if (!k.home) {
    while (k.way.length && !k.way[0].active) { k.way.shift(); k.armed = true; }
    if (!k.way.length || k.t >= ROAM.limit) { k.home = true; k.t = 0; }
  }
  const w = k.home ? undefined : k.way[0], tx = w ? w.x : slot.x, ty = w ? bodyY(w) : slot.y;
  // 같은 적을 연달아 노릴 때는 75px 지나친 뒤에 되돌아옴
  if (w && !k.armed && dist(k.x, k.y, tx, ty) >= ROAM.gap) k.armed = true;
  const speed = w ? ROAM.speed : ROAM.back, turn = w ? ROAM.turn : ROAM.turn + k.t * 16, aim = Math.atan2(ty - k.y, tx - k.x);
  if (!w && k.t > 0.8) k.a = aim; // 복귀가 길어지면 곧장 붙음
  else if (!w || k.armed) k.a = Phaser.Math.Angle.RotateTo(k.a, aim, turn * dt);
  k.x += Math.cos(k.a) * speed * dt; k.y += Math.sin(k.a) * speed * dt;
  b.setPosition(k.x, k.y).setRotation(k.a);
  for (const f of area(s, k.x, k.y, 20 * grow)) if (!f.getData('prop') && (f.getData('roamT') ?? 0) <= s.time_) { f.setData('roamT', s.time_ + 0.25); hit(s, f, damage, src); }
  if (w && k.armed && dist(k.x, k.y, tx, ty) <= ROAM.reach) { k.way.shift(); k.armed = k.way[0] !== w; }
  if ((k.fx -= dt) <= 0) {
    k.fx = 0.025;
    ghost(s, b, ROAM.tint, 0.6, 240);
    px(s, k.x + Phaser.Math.Between(-6, 6), k.y + Phaser.Math.Between(-6, 6), ROAM.tint, -Math.cos(k.a) * 10, -Math.sin(k.a) * 10, 240);
  }
  return k.home && dist(k.x, k.y, slot.x, slot.y) <= Math.max(16, speed * dt);
}
/** 상시 동작: 삼재만검진 공전검, 혼원화염강기 화염막 */
function persistent(s: Battle, m: Merge, o: Owned, dt: number) {
  const h = s.hero;
  // 상시 피해의 간격에도 쿨감·공속·숙련도를 적용
  const haste = cooldownOf(s, m.id) / m.cooldown!, st = mergeStats(m, o, s.mastery[m.id].hits);
  if (m.id === 'cheonsal_aura' || m.id === 'eight_gates') buffTrail(s, m.id);
  else if (m.id === 'samjae_array') {
    // 레벨이 올라 자루 수가 늘면 다시 배치
    if (s.blades.length !== st.count) { s.blades.forEach(b => b.destroy()); s.blades = Array.from({ length: st.count }, () => s.add.sprite(h.x, h.y, 'sword_flying').setDepth(6).setDisplaySize(56 * s.stats.area, 28 * s.stats.area)); }
    const N = s.blades.length, orbit = m.orbit!; // 공전 궤도는 범위 증가와 무관하게 고정(근접 호위)
    const slot = (i: number) => { const a = s.time_ * 3.5 + i * Math.PI * 2 / N; return { a, x: h.x + Math.cos(a) * orbit, y: h.y + Math.sin(a) * orbit }; };
    const so = sorties.get(o) ?? { next: 0, from: 0 };
    sorties.set(o, so);
    // 0.45초 시차로 순번대로 출격, 동시에 절반까지. 공전검은 최소 3자루 남김
    const roamCap = Math.max(0, Math.min(Math.floor(N / 2), N - 3));
    if (s.time_ >= so.next && s.blades.filter(b => flights.has(b)).length < roamCap) {
      const list = foes(s).filter(f => f.active && !f.getData('prop') && dist(h.x, h.y, f.x, bodyY(f)) <= ROAM.range * st.area * s.stats.area);
      const i = [...Array(N).keys()].map(n => (so.from + n) % N).find(i => !flights.has(s.blades[i]));
      if (list.length && i !== undefined) {
        const p = slot(i), b = s.blades[i];
        flights.set(b, { x: p.x, y: p.y, a: p.a + Math.PI / 2, t: 0, fx: 0, home: false, armed: true, way: route(s, list) });
        b.setTint(ROAM.tint); sfx('swish');
        so.from = (i + 1) % N; so.next = s.time_ + 0.45 * haste;
      }
    }
    s.blades.forEach((b, i) => {
      const k = flights.get(b), p = slot(i);
      if (k) {
        // 배속·프레임 저하에도 곡선이 유지되도록 잘게 나눠 계산
        const steps = Math.max(1, Math.ceil(dt * 60));
        for (let n = 0; n < steps; n++) if (fly(s, b, k, dt / steps, p, st.damage * 1.95, m.id, st.area)) { flights.delete(b); b.clearTint(); break; }
        return;
      }
      b.setPosition(p.x, p.y).setRotation(p.a + Math.PI / 2);
      trail(s, b, dt);
      for (const f of area(s, b.x, b.y, 20)) if (f.getData('bladeT') <= s.time_) { f.setData('bladeT', s.time_ + 0.4 * haste); hit(s, f, st.damage * 0.75, m.id); }
    });
  } else if (m.id === 'flame_aura') {
    const fy = h.y + HERO_FOOT, R = m.aura! * st.area * s.stats.area;
    s.aura ??= s.add.sprite(h.x, fy, 'fx_fire-ring').setOrigin(0.5, 92 / 128).setAlpha(0.6);
    s.aura.setVisible(s.textures.exists('fx_fire-ring'));
    safePlay(s.aura, 'aura_loop', true);
    flat(s.aura, R * 2 / 188).setPosition(h.x, fy); // 시트 속 고리 지름 약 188px
    if ((o.tick = (o.tick ?? 0) - dt) > 0) return;
    o.tick = 0.5 * haste;
    for (const f of areaFoot(s, h.x, h.y + HERO_FOOT, m.aura! * st.area)) hit(s, f, m.auraDamage! * st.damage / m.damage, m.id, true);
  }
}

const travel = new WeakMap<Owned, { x: number; y: number; d: number }>();
export function updateWeapons(s: Battle, dt: number) {
  for (const o of s.owned) {
    if (o.reserve) continue; // 예비 칸은 미발동
    const m = MERGES.find(m => m.id === o.id), k = SKILLS.find(k => k.id === o.id);
    if (!m && !k!.act) continue;
    if (m) persistent(s, m, o, dt);
    if (o.id === 'sky_kick') skyKick(s, m!, o, dt);
    o.cd -= dt;
    if (o.id === 'cyclone_kick') {
      const t = travel.get(o) ?? { x: s.hero.x, y: s.hero.y, d: 0 };
      t.d += dist(t.x, t.y, s.hero.x, s.hero.y); t.x = s.hero.x; t.y = s.hero.y; travel.set(o, t);
      // 160px마다 1초 단축, 발동 간격은 최소 0.7초
      for (; t.d >= 160; t.d -= 160) o.cd = Math.min(o.cd, Math.max(o.cd - 1, 0.7 - (s.time_ - (o.lastCast ?? -Infinity))));
    }
    // 공전검은 시전이 없으므로 재사용 주기마다 신물 검파 횟수를 셈
    if (o.id === 'samjae_array' && o.cd <= 0) { o.cd = cooldownOf(s, o.id); onCast(s); }
    const tooSoon = o.id === 'cyclone_kick' && s.time_ - (o.lastCast ?? -Infinity) < 0.7;
    if (o.cd <= 0 && !tooSoon && (m ? castMerge(s, m, o) : cast(s, o))) { o.lastCast = s.time_; o.cd = cooldownOf(s, o.id); onCast(s); relicCast(s); }
  }
  for (const b of [...s.shots]) {
    const t = foes(s).map(f => [dist(b.o.x, b.o.y, f.x, bodyY(f)), f] as const).sort((a, c) => a[0] - c[0])[0];
    if (t && t[0] < 160) b.a = Phaser.Math.Angle.RotateTo(b.a, Math.atan2(bodyY(t[1]) - b.o.y, t[1].x - b.o.x), 6 * dt);
    b.o.x += Math.cos(b.a) * 220 * dt; b.o.y += Math.sin(b.a) * 220 * dt; b.o.rotation = b.a; b.life -= dt;
    trail(s, b.o, dt);
    const touch = t && t[0] < 18 * s.stats.area;
    if (touch) hit(s, t[1], b.dmg, b.src);
    if (touch || b.life <= 0) { b.o.destroy(); s.shots.splice(s.shots.indexOf(b), 1); }
  }
}

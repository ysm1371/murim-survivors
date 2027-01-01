import Phaser from 'phaser';
import { safePlay } from './anim';
import { fx } from './damage';
import { DEPTH_GROUND_FX, flat, GROUND_SQUASH } from './ground';
import type Battle from '../scenes/Battle';

/**
 * 아군 스킬 이펙트 레지스트리. 새 이펙트는 PNG를 추가하고 여기에 한 줄을 더하면 됨.
 * size: 판정 반경(또는 사거리)에 곱하는 표시 지름 배율, offset: 진행 방향으로 띄우는 거리(반경 비율)
 */
export interface Vfx { tex: string; alpha: number; size: number; offset: number; from: number; to: number; ms: number; depth: number; linger?: number }
export const VFX = {
  slash: { tex: 'vfx_slash', alpha: 0.85, size: 1.7, offset: 0.55, from: 0.75, to: 1.05, ms: 190, depth: 6 },
} satisfies Record<string, Vfx>;

export function playVfx(s: Battle, id: keyof typeof VFX | 'flame' | 'palm' | 'poison', x: number, y: number, radius: number, dir = 0) {
  if (id === 'poison') return puddle(s, x, y, radius);
  if (id === 'flame') return flameCleave(s, x, y, radius, dir);
  if (id === 'palm') return palmBurst(s, x, y, radius, dir);
  const v: Vfx = VFX[id];
  if (!s.textures.exists(v.tex)) return;
  const o = s.add.image(x + Math.cos(dir) * radius * v.offset, y + Math.sin(dir) * radius * v.offset, v.tex).setDepth(v.depth).setRotation(dir);
  const scale = radius * v.size / Math.max(o.width, o.height);
  o.setScale(scale * v.from).setAlpha(v.alpha).setFlipY(Math.abs(dir) > Math.PI / 2);
  s.tweens.add({ targets: o, scale: scale * v.to, duration: v.ms, ease: 'Quad.easeOut' });
  s.tweens.add({ targets: o, alpha: 0, delay: v.linger ?? 0, duration: v.ms, onComplete: () => o.destroy() });
  return o;
}

/** 취독장: 발밑 바닥에 깔리는 독 웅덩이. (x, y)는 발밑 좌표, 시트는 scaleY = scaleX * 0.65 */
function puddle(s: Battle, x: number, y: number, r: number) {
  const SQ = 0.65;
  const parts: (Phaser.GameObjects.Ellipse | Phaser.GameObjects.Sprite)[] = [];
  const blob = (dx: number, dy: number, size: number, color: number, alpha: number) => {
    const o = flat(s.add.ellipse(x + dx * r, y + dy * r * SQ, r * size * 2, r * size * 2, color, 1), 1, SQ);
    parts.push(o.setAlpha(0));
    s.tweens.add({ targets: o, alpha, duration: 200 });
    return o;
  };
  // 시트가 옆에서 본 얇은 웅덩이라, 판정 범위를 덮는 납작한 독 바닥(가장자리는 들쭉날쭉)을 먼저 깜
  for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9; blob(Math.cos(a) * 0.72, Math.sin(a) * 0.72, Phaser.Math.FloatBetween(0.26, 0.36), 0x2c420e, 0.55); }
  blob(0, 0, 0.82, 0x3a5610, 0.7);
  blob(-0.1, 0.05, 0.5, 0x55781a, 0.55);
  // [x, y(반경 비율), 크기]: 시트 속 웅덩이 몸통은 원점 바로 위에 있음
  for (const [dx, dy, size] of [[-0.3, -0.22, 0.6], [0.34, 0.32, 0.55], [0.02, 0.08, 0.85]]) {
    if (!s.textures.exists('fx_toxic-puddle')) break;
    const o = s.add.sprite(x + dx * r, y + dy * r * SQ, 'fx_toxic-puddle').setOrigin(0.5, 80 / 100);
    safePlay(flat(o, r * size / 96 * 1.3, SQ), 'fx_toxic-puddle', false, Phaser.Math.Between(0, 30));
    parts.push(o.setAlpha(0));
    s.tweens.add({ targets: o, alpha: 0.85, duration: 200 });
  }
  // 보글거리는 독 거품
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.75;
    const o = blob(Math.cos(a) * d, Math.sin(a) * d, Phaser.Math.FloatBetween(0.04, 0.07), 0xb8e636, 0.65);
    s.tweens.add({ targets: o, scaleX: { from: 0.2, to: 1 }, scaleY: { from: 0.2 * SQ, to: SQ }, delay: i * 90, duration: 520, repeat: 3 });
  }
  s.later(3.2, () => s.tweens.add({ targets: parts, alpha: 0, duration: 350, onComplete: () => parts.forEach(o => o.destroy()) }));
}

/** 열화도법: 적금 화염 검기를 조준 방향으로 수평으로 휘두름(준비 동작 없음) + 불티 */
function flameCleave(s: Battle, x: number, y: number, r: number, dir: number) {
  const flip = Math.cos(dir) < 0, side = flip ? -1 : 1;
  // 2중 초승달: 바깥 주황 화염 + 안쪽 금황 코어. 위치는 고정(흔들림 없음)
  for (const [tint, size, alpha, depth] of [[0xff5511, 1.66, 0.95, 6], [0xffb83a, 1.3, 0.95, 6.1]]) {
    const o = s.add.image(x + Math.cos(dir) * r * 0.55, y + Math.sin(dir) * r * 0.55, 'vfx_slash').setTint(tint).setRotation(dir).setFlipY(flip).setAlpha(alpha).setDepth(depth);
    // 안쪽 코어는 원본 푸른빛과 섞이면 연두색이 되므로 단색으로 채움
    if (depth > 6) o.setTintMode(Phaser.TintModes.FILL);
    const k = r * size / Math.max(o.width, o.height);
    o.setScale(k * 0.75);
    s.tweens.add({ targets: o, scale: k * 1.08, duration: 140, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: o, alpha: 0, delay: 120, duration: 140, onComplete: () => o.destroy() });
  }
  // 궤적을 따라 튀어 오르는 도트 잔불 8개
  for (let i = 0; i < 8; i++) {
    const a = dir + side * (-1 + i * 2 / 7), d = r * Phaser.Math.FloatBetween(0.75, 1.1);
    spark(s, x + Math.cos(a) * d, y + Math.sin(a) * d * GROUND_SQUASH);
  }
}

/** 벽력장: 지면 파쇄 + 거친 압축 공기 파공선 + 백금 정전기 + 흙먼지. (x, y)는 발밑 좌표 */
function palmBurst(s: Battle, x: number, y: number, r: number, dir: number) {
  const R = Phaser.Math.FloatBetween, SQ = GROUND_SQUASH;
  const slam = fx(s, 'ground-slam', x, y);
  safePlay(slam, 'slam_fast');
  flat(slam, r / 70).setAlpha(0.95);
  // 압축 공기 파동: 전방의 들쭉날쭉한 호 3겹 + 후방의 짧은 호
  const air = s.add.graphics().setPosition(x, y - 10).setDepth(6);
  const arc = (radius: number, from: number, to: number, width: number, color: number) => {
    air.lineStyle(width, color, 0.95).beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = from + (to - from) * i / 10, d = radius + (i % 2 ? R(-5, 1) : R(0, 4));
      const px = Math.cos(a) * d, py = Math.sin(a) * d * SQ;
      if (i) air.lineTo(px, py); else air.moveTo(px, py);
    }
    air.strokePath();
  };
  arc(r * 1.05, dir - 1.15, dir + 1.15, 4, 0xffbf4a);
  arc(r * 0.82, dir - 0.9, dir + 0.9, 2.5, 0xfff6dc);
  arc(r * 0.55, dir - 0.7, dir + 0.7, 2, 0xffd97a);
  arc(r * 0.7, dir + 2.3, dir + 4, 2, 0xffd97a);
  // 파공선
  for (let i = 0; i < 11; i++) {
    const a = i < 7 ? dir - 0.9 + i * 0.3 : dir + 1.6 + (i - 7) * 1.02, from = r * R(0.45, 0.7), to = r * R(1.1, i < 7 ? 1.55 : 1.2);
    air.lineStyle(1.5, 0xfff6dc, 0.9).lineBetween(Math.cos(a) * from, Math.sin(a) * from * SQ, Math.cos(a) * to, Math.sin(a) * to * SQ);
  }
  air.setScale(0.35);
  s.tweens.add({ targets: air, scale: 1.15, duration: 210, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: air, alpha: 0, delay: 100, duration: 160, onComplete: () => air.destroy() });
  // 백금 정전기 스파크
  for (let i = 0; i < 6; i++) {
    const a = dir + R(-1.4, 1.4), d = r * R(0.4, 1);
    const g = s.add.graphics().setPosition(x + Math.cos(a) * d, y - 10 + Math.sin(a) * d * SQ).setDepth(6.1).lineStyle(1.5, 0xfffbe8, 1);
    g.beginPath(); g.moveTo(-5, R(-3, 3)); g.lineTo(-1, R(-5, 5)); g.lineTo(2, R(-5, 5)); g.lineTo(6, R(-3, 3)); g.strokePath();
    s.tweens.add({ targets: g, alpha: 0, delay: i * 25, duration: 150, onComplete: () => g.destroy() });
  }
  // 흙먼지(바닥)와 파편(튀었다가 낙하)
  for (let i = 0; i < 9; i++) {
    const a = i < 6 ? dir + R(-1, 1) : R(0, Math.PI * 2), d = r * R(0.8, 1.4), tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * SQ;
    const dust = s.add.ellipse(x, y, 10, 7, 0x8a7655, 0.55).setDepth(DEPTH_GROUND_FX);
    s.tweens.add({ targets: dust, x: tx, y: ty, scaleX: 2, scaleY: 2, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => dust.destroy() });
    const chip = s.add.rectangle(x, y, 3, 3, Phaser.Math.RND.pick([0x6b5a3e, 0x9a8660, 0xc9b184])).setDepth(6);
    s.tweens.add({ targets: chip, x: tx, duration: 300, onComplete: () => chip.destroy() });
    s.tweens.chain({ targets: chip, tweens: [{ y: ty - R(10, 22), duration: 140, ease: 'Quad.easeOut' }, { y: ty, duration: 160, ease: 'Quad.easeIn' }] });
  }
  s.cameras.main.shake(70, 0.0022);
}

/** 작은 도트 불티 하나 */
export function ember(s: Battle, x: number, y: number, delay = 0) {
  const p = s.add.rectangle(x, y, 3, 3, Phaser.Math.RND.pick([0xff7722, 0xffaa33, 0xffdd77])).setDepth(6.2).setAlpha(0);
  s.tweens.add({ targets: p, delay, alpha: { from: 1, to: 0 }, x: x + Phaser.Math.Between(-8, 8), y: y - Phaser.Math.Between(8, 22), duration: 320, onComplete: () => p.destroy() });
}

const sparks = new WeakMap<Battle, Phaser.GameObjects.Rectangle[]>();
function spark(s: Battle, x: number, y: number) {
  // 씬이 다시 시작되면 파괴된 객체(scene 없음)는 버림
  const list = (sparks.get(s) ?? []).filter(o => o.scene);
  sparks.set(s, list);
  let p = list.find(o => !o.visible);
  if (!p) { if (list.length >= 40) return; list.push(p = s.add.rectangle(0, 0, 2, 2).setDepth(6.2)); }
  const size = Phaser.Math.Between(2, 3), o = p;
  o.setPosition(x, y).setSize(size, size).setFillStyle(Phaser.Math.RND.pick([0xff7a1e, 0xffa526, 0xffc94a])).setAlpha(1).setVisible(true);
  s.tweens.add({ targets: o, x: x + Phaser.Math.Between(-10, 10), y: y - Phaser.Math.Between(10, 20), alpha: 0, duration: Phaser.Math.Between(250, 350), ease: 'Quad.easeOut', onComplete: () => o.setVisible(false) });
}

/* ───────── v1.3.1 도트 이펙트 공용 헬퍼 (객체 수 상한 + 자동 destroy) ───────── */
interface Load { fx: number; ghost: number; px: number; ult: number }
const loads = new WeakMap<Battle, Load>();
const CAP: Load = { fx: 64, ghost: 90, px: 190, ult: 80 };
/** 화면(+90px) 밖 좌표 */
export function culled(s: Battle, x: number, y: number) {
  const v = s.cameras.main.worldView, m = 90;
  return v.width > 0 && (x < v.x - m || x > v.right + m || y < v.y - m || y > v.bottom + m);
}
let thin = false;
/** 후반부(적 70+) 또는 프레임이 무거우면 장식 px를 하나 걸러 생략 */
const skipDeco = (s: Battle) => (s.foes.getLength() >= 70 || s.game.loop.delta > 24) && (thin = !thin);
/** 상한 안이면 만들고, 파괴될 때 자동으로 수를 되돌림 */
export function take<T extends Phaser.GameObjects.GameObject>(s: Battle, kind: keyof Load, make: () => T, x?: number, y?: number): T | undefined {
  if (x !== undefined && y !== undefined && culled(s, x, y)) return;
  let n = loads.get(s);
  if (!n) {
    loads.set(s, n = { fx: 0, ghost: 0, px: 0, ult: 0 });
    s.events.once('shutdown', () => loads.delete(s));
  }
  if (n[kind] >= CAP[kind]) return;
  const o = make(), c = n;
  c[kind]++; o.once('destroy', () => c[kind]--);
  return o;
}

export interface BurstOpt { scale?: number; sx?: number; sy?: number; tint?: number; add?: boolean; rot?: number; alpha?: number; depth?: number; flip?: boolean; ms?: number; flat?: boolean; speed?: number; from?: number }
/** pixelfx 시트 1회 재생. 반복 시트(sunburst·poison-cloud)는 ms를 반드시 줄 것 */
export function burst(s: Battle, name: Parameters<typeof fx>[1], x: number, y: number, o: BurstOpt = {}) {
  const e = take(s, 'fx', () => fx(s, name, x, y, o.ms ? o.ms / 1000 : 0));
  if (!e) return;
  const k = o.scale ?? 1;
  if (o.flat) flat(e, k); else e.setScale(o.sx ?? k, o.sy ?? k).setRotation(o.rot ?? 0);
  e.setAlpha(o.alpha ?? 0.92).setFlipX(!!o.flip);
  // 긴 시트는 빠르게, 예비 동작 프레임은 건너뜀
  if (e.anims.currentAnim) {
    if (o.from) e.anims.setCurrentFrame(e.anims.currentAnim.frames[Math.min(o.from, e.anims.currentAnim.frames.length - 1)]);
    e.anims.timeScale = o.speed ?? 1;
  }
  if (o.depth !== undefined) e.setDepth(o.depth);
  if (o.tint !== undefined) e.setTint(o.tint);
  if (o.add) e.setBlendMode('ADD');
  if (o.ms) s.tweens.add({ targets: e, alpha: 0, delay: o.ms * 0.65, duration: o.ms * 0.35 });
  return e;
}

/** 2~3px 픽셀 파티클 */
export function px(s: Battle, x: number, y: number, color: number, dx = 0, dy = 0, ms = 260, size = 2) {
  if (culled(s, x, y) || (size <= 3 && skipDeco(s))) return;
  const p = take(s, 'px', () => s.add.rectangle(x, y, size, size, color).setDepth(6.3));
  if (p) s.tweens.add({ targets: p, x: x + dx, y: y + dy, alpha: 0, duration: ms, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
  return p;
}
export function scatter(s: Battle, x: number, y: number, colors: number[], n: number, r: number, ms = 300) {
  if (culled(s, x, y)) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = r * Phaser.Math.FloatBetween(0.35, 1);
    px(s, x, y, colors[i % colors.length], Math.cos(a) * d, Math.sin(a) * d * GROUND_SQUASH, ms, 2 + i % 2);
  }
}

/** 스프라이트의 현재 모습을 색 잔상으로 남김 */
export function ghost(s: Battle, src: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, tint: number, alpha = 0.4, ms = 150) {
  const g = take(s, 'ghost', () => s.add.image(src.x, src.y, src.texture.key, src.frame.name), src.x, src.y);
  if (!g) return;
  g.setScale(src.scaleX, src.scaleY).setRotation(src.rotation).setFlip(src.flipX, src.flipY).setDepth(src.depth - 0.1).setTint(tint).setAlpha(alpha);
  s.tweens.add({ targets: g, alpha: 0, duration: ms, onComplete: () => g.destroy() });
  return g;
}

/** 바닥에 납작하게 깔린 채 도는 도트 그림. 회전은 안쪽 이미지, 납작화는 컨테이너가 담당 */
export function groundSeal(s: Battle, tex: string, x: number, y: number, diam: number, alpha: number, turn = 1.6, ms = 4000) {
  const img = s.add.image(0, 0, tex).setAlpha(alpha);
  img.setScale(diam / img.width);
  const c = s.add.container(x, y, [img]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX);
  s.tweens.add({ targets: img, rotation: turn, duration: ms });
  return { c, img };
}

/** vfx_slash 검호 한 겹. 고정 각도로 앞으로 살짝 밀고 짧게 사라짐 */
export function blade(s: Battle, x: number, y: number, a: number, w: number, h: number, tint: number, ms = 130) {
  const o = take(s, 'ghost', () => s.add.image(x, y, 'vfx_slash'), x, y);
  if (!o) return;
  o.setDisplaySize(w, h).setRotation(a).setFlipY(Math.cos(a) < 0).setTint(tint).setTintMode(Phaser.TintModes.FILL).setDepth(6);
  s.tweens.add({ targets: o, x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 10, duration: ms * 0.5, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: o, alpha: 0, delay: ms * 0.45, duration: ms * 0.55, onComplete: () => o.destroy() });
}

/* ───────── v1.5.1 다층 가산블렌딩 이펙트 헬퍼 ───────── */
/** 시트마다 회전·확대 기준으로 삼을 그림 중심 */
const ANCHOR: Partial<Record<Parameters<typeof fx>[1], [number, number]>> = {
  thrust: [27 / 196, 44 / 76], 'sword-slash': [0.44, 0.58], 'hit-spark': [0.32, 0.8], 'heavy-cleave': [0.46, 0.62], 'spin-slash': [110 / 208, 62 / 104], 'chain-lightning': [40 / 248, 60 / 104],
};
/** 시트를 단색으로 채워 1회 재생 (기본 가산블렌딩, add: false면 일반 블렌딩) */
export function glow(s: Battle, name: Parameters<typeof fx>[1], x: number, y: number, color: number, o: BurstOpt = {}) {
  const e = burst(s, name, x, y, { add: true, ...o, tint: color });
  if (!e) return;
  e.setTintMode(Phaser.TintModes.FILL);
  const a = ANCHOR[name];
  if (a) e.setOrigin(a[0], a[1]);
  return e;
}

/** 바늘처럼 뾰족한 다층 섬광. (x, y)는 중앙, layers = [폭, 색, 알파] (바깥 → 백열 코어) */
export function spindle(s: Battle, x: number, y: number, rot: number, len: number, layers: number[][], ms = 120) {
  const g = take(s, 'ult', () => s.add.graphics().setDepth(7.35).setBlendMode('ADD'));
  if (!g) return;
  g.setPosition(x, y).setRotation(rot);
  for (const [w, color, alpha] of layers) g.fillStyle(color, alpha).fillPoints([[-len / 2, 0], [len * 0.2, -w / 2], [len / 2, 0], [len * 0.2, w / 2]].map(([a, b]) => new Phaser.Math.Vector2(a, b)), true);
  g.setScale(0.3, 1);
  s.tweens.add({ targets: g, scaleX: 1, duration: 45, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: g, alpha: 0, scaleY: 0.3, delay: 60, duration: ms, onComplete: () => g.destroy() });
}

/** 회전하며 흩날리는 꽃잎 */
export function petals(s: Battle, x: number, y: number, n: number, r: number, colors = [0xff80b0, 0xffc0d8, 0xff3878], ms = 440) {
  if (culled(s, x, y)) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = r * Phaser.Math.FloatBetween(0.35, 1);
    const p = take(s, 'px', () => s.add.ellipse(x, y, 7, 4, colors[i % colors.length]).setDepth(6.9).setAngle(Phaser.Math.Between(0, 359)));
    if (p) s.tweens.add({ targets: p, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * GROUND_SQUASH + Phaser.Math.Between(4, 18), angle: p.angle + Phaser.Math.Between(120, 320), alpha: 0, scaleY: 0.4, duration: ms, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
  }
}

/** 튀어 올랐다가 떨어지는 돌파편 */
export function debris(s: Battle, x: number, y: number, n: number, r: number, colors = [0x6b4a2e, 0xb08050, 0xffd070]) {
  if (culled(s, x, y)) return;
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n + Math.random() * 0.5, d = r * Phaser.Math.FloatBetween(0.45, 1), ty = y + Math.sin(a) * d * GROUND_SQUASH;
    const p = take(s, 'px', () => s.add.rectangle(x, y, 3 + i % 4, 3 + i % 3, colors[i % colors.length]).setDepth(6.2));
    if (!p) continue;
    s.tweens.add({ targets: p, x: x + Math.cos(a) * d, angle: 270, duration: 360, onComplete: () => p.destroy() });
    s.tweens.chain({ targets: p, tweens: [{ y: ty - Phaser.Math.Between(18, 44), duration: 170, ease: 'Quad.easeOut' }, { y: ty, duration: 190, ease: 'Quad.easeIn' }] });
  }
}

/* ───────── pixelfx 구운 스트립 (NORMAL 블렌딩) ───────── */
/** [프레임 폭, 원점 x, 원점 y] */
const PFX = {
  blade_cleave: [140, 0.3, 0.798],
  ground_slam: [192, 0.5, 0.719],
  tornado_jade: [144, 0.51, 0.919],
  thunder_bolt: [128, 0.5, 0.87],
  plum_slash: [118, 0.35, 0.5],
  plum_thrust: [196, 27 / 196, 44 / 76],
  plum_bloom: [104, 0.49, 0.918],
  mob_slash: [96, 0.5, 0.5],
  qi_dust_crimson: [132, 0.5, 0.646],
  qi_dust_azure: [130, 0.5, 0.646],
  thunder_clap: [226, 0.5, 0.776],
  plum_spin: [183, 0.432, 0.716],
  plum_upper: [102, 0.39, 0.755],
  plum_burst: [97, 0.557, 0.51],
  emperor_burst: [157, 0.389, 0.544],
  thunder_pop: [58, 0.534, 0.485],
  gate_ripple: [190, 0.5, 0.769],
  cheonsal_core: [133, 0.481, 0.522],
  thunder_smash: [139, 0.367, 0.831],
  thunder_quake: [250, 0.476, 0.861],
  vortex_jade: [94, 0.532, 0.96],
  bagua_spike: [112, 0.5, 0.923],
  ice_spike: [78, 0.32, 0.84],
  hw_ripple: [120, 0.5, 0.5],
  hw_landing: [131, 0.504, 0.683],
  hw_meteor: [219, 0.502, 0.852],
  hw_dirt: [213, 0.526, 0.794],
  blood_reap: [129, 59 / 129, 55 / 64],
  blood_sweep: [161, 72 / 161, 60 / 73],
  blood_spin: [184, 80 / 184, 82 / 101],
} satisfies Record<string, [number, number, number]>;
export interface PfxOpt { w: number; ms?: number; h?: number; rot?: number; flip?: boolean; depth?: number; alpha?: number }
/** pfx_* 시트를 표시 폭 w로 ms 동안 재생하고 제거. 반복 시트는 ms 동안 돌다가 흐려짐 */
export function pfx(s: Battle, name: keyof typeof PFX, x: number, y: number, o: PfxOpt) {
  const key = `pfx_${name}`;
  if (!s.textures.exists(key)) return;
  const e = take(s, 'fx', () => s.add.sprite(x, y, key));
  if (!e) return;
  const [fw, ox, oy] = PFX[name], k = o.w / fw, ms = o.ms ?? 500, alpha = o.alpha ?? 0.95;
  // 좌우 반전 시 원점도 뒤집어 발밑 기준을 유지
  e.setOrigin(o.flip ? 1 - ox : ox, oy).setFlipX(!!o.flip).setScale(k, o.h ? o.h / e.height : k).setRotation(o.rot ?? 0).setAlpha(alpha).setDepth(o.depth ?? 6.3);
  safePlay(e, key);
  const anim = e.anims.currentAnim, loop = anim?.repeat === -1;
  if (anim && !loop) e.anims.timeScale = anim.duration / ms;
  s.tweens.add({ targets: e, alpha: 0, delay: ms * 0.75, duration: ms * 0.25, onComplete: () => e.destroy() });
  return e;
}

/* ───────── v1.5.3 일섬·바닥 진·충격 고리 ───────── */
export interface CutOpt { peak?: number; hold?: number; ms?: number; depth?: number }
/** 천하삼십육검식 일섬. (x, y)는 검선 중앙, layers = [두께, 색, 알파] (바깥 → 코어). peak: 가장 굵은 위치(0 시작 ~ 1 끝) */
export function cleaveLine(s: Battle, x: number, y: number, rot: number, len: number, layers: number[][], o: CutOpt = {}) {
  const g = take(s, 'ult', () => s.add.graphics().setDepth(o.depth ?? 7.3));
  if (!g) return;
  const at = -len / 2 + len * (o.peak ?? 0.5);
  g.setPosition(x, y).setRotation(rot);
  for (const [t, color, alpha] of layers) g.fillStyle(color, alpha).fillPoints([[-len / 2, 0], [at, -t / 2], [len / 2, 0], [at, t / 2]].map(([a, b]) => new Phaser.Math.Vector2(a, b)), true);
  g.setScale(0.25, 1);
  s.tweens.add({ targets: g, scaleX: 1, duration: 55, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: g, alpha: 0, scaleY: 0.2, delay: 55 + (o.hold ?? 50), duration: o.ms ?? 150, onComplete: () => g.destroy() });
  return g;
}

/** 바닥에 깔리는 진 문양: 천천히 돌다가 ms 뒤 흐려지며 제거 */
export function groundMark(s: Battle, tex: string, x: number, y: number, diam: number, alpha: number, ms: number, turn = 0.8) {
  if (!s.textures.exists(tex)) return;
  const { c } = groundSeal(s, tex, x, y, diam, alpha, turn, ms + 250);
  c.setAlpha(0);
  s.tweens.add({ targets: c, alpha: 1, duration: 120 });
  s.later(ms / 1000, () => s.tweens.add({ targets: c, alpha: 0, duration: 250, onComplete: () => c.destroy() }));
  return c;
}

/** 발밑에서 한 번 퍼지고 사라지는 얇은 내공 고리 */
export function shockRing(s: Battle, x: number, fy: number, r: number, outer: number, inner: number, ms = 260) {
  for (const [w, color, k] of [[3, outer, 1], [1.2, inner, 0.88]]) {
    const o = s.add.ellipse(x, fy, r * 2 * k, r * 2 * k * GROUND_SQUASH).setStrokeStyle(w, color, 0.95).setDepth(DEPTH_GROUND_FX + 0.3).setScale(0.15);
    s.tweens.add({ targets: o, scaleX: 1, scaleY: 1, duration: ms, ease: 'Cubic.easeOut', onComplete: () => o.destroy() });
    s.tweens.add({ targets: o, alpha: 0, delay: ms * 0.55, duration: ms * 0.45 });
  }
}

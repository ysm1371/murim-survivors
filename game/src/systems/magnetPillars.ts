import Phaser from 'phaser';
import D from '../data/game.json';
import { sfx } from './audio';
import { depthAt, DEPTH_GROUND_FX, GROUND_SQUASH, HERO_FOOT } from './ground';
import type { Obstacle } from './obstacles';
import type { Well } from './wells';
import type Battle from '../scenes/Battle';

const BLOCK = 15, BASE = 62, FADE = 1.2, EDGE = 90;
/** 처음: 시작 지점 450px 이상, 서로 700px 이상. 재등장: 75~90초 뒤 주인공에게서 420~850px */
const START = [450, 850], APART = 700, AGAIN = [420, 850], WAIT = [75, 90];
/** cd > 0 이면 사용되어 사라지는 중 */
export interface Pillar extends Well { shadow: Phaser.GameObjects.Ellipse }

/** (cx, cy)에서 [near, far] 거리의 빈자리. 못 찾으면 undefined */
function findSpot(cx: number, cy: number, [near, far]: number[], taken: Obstacle[], others: Obstacle[]): Obstacle | undefined {
  for (let i = 0; i < 300; i++) {
    const a = Math.random() * Math.PI * 2, r = Phaser.Math.FloatBetween(near, far);
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    if (x < EDGE || y < EDGE || x > D.map - EDGE || y > D.map - EDGE) continue;
    if (others.some(o => Math.hypot(o.x - x, o.y - y) < APART)) continue;
    if (taken.some(o => Math.hypot(o.x - x, o.y - y) < o.r + BLOCK + 50)) continue;
    return { x, y, r: BLOCK };
  }
}

/** o.y = 바닥선(충돌 중심보다 18px 아래), 부유 연출 없음 */
function place(s: Battle, block: Obstacle): Pillar {
  const x = block.x, y = block.y + 18, h = BASE * 0.22;
  const shadow = s.add.ellipse(x, y - 3 - h / 2, BASE * 0.95, h, 0x000000, 0.24).setDepth(depthAt(block.y) - 0.001);
  return { o: s.add.image(x, y, 'magnet_pillar_active').setOrigin(0.5, 1).setDepth(depthAt(block.y)), shadow, cd: 0, block };
}

export function createPillars(s: Battle, wells: Well[]): Pillar[] {
  const c = D.map / 2, out: Pillar[] = [], n = Phaser.Math.Between(1, 2);
  for (let i = 0; i < n; i++) {
    const block = findSpot(c, c, START, wells.map(w => w.block), out.map(p => p.block));
    if (block) out.push(place(s, block));
  }
  return out;
}

export function updatePillars(s: Battle, dt: number) {
  const h = s.hero;
  for (let i = s.pillarWait.length - 1; i >= 0; i--) {
    if ((s.pillarWait[i] -= dt) > 0) continue;
    const block = findSpot(h.x, h.y + HERO_FOOT, AGAIN, s.field.list, s.pillars.map(p => p.block));
    if (!block) { s.pillarWait[i] = 1; continue; }
    s.field.add(block);
    s.pillars.push(place(s, block));
    s.pillarWait.splice(i, 1);
  }
  for (const p of [...s.pillars]) {
    if (p.cd > 0) {
      p.cd -= dt;
      const k = Math.max(0, p.cd / FADE);
      p.o.setAlpha(k); p.shadow.setAlpha(k);
      if (p.cd > 0) continue;
      p.o.destroy(); p.shadow.destroy(); s.field.remove(p.block);
      s.pillars.splice(s.pillars.indexOf(p), 1);
      s.pillarWait.push(Phaser.Math.FloatBetween(WAIT[0], WAIT[1]));
      continue;
    }
    if (s.hp <= 0 || Math.hypot(h.x - p.block.x, h.y + HERO_FOOT - p.block.y) > p.block.r + 18) continue;
    p.cd = FADE; p.o.setTexture('magnet_pillar_empty'); sfx('magnet');
    for (const q of s.pickups) if (q.kind === 'xp' || q.kind === 'silver' || q.kind === 'scroll') q.pull = 1200;
    for (let i = 0; i < 3; i++) {
      const ring = s.add.ellipse(h.x, h.y + HERO_FOOT, 60, 60 * GROUND_SQUASH).setStrokeStyle(1, 0x7ff2e8, 0.9).setDepth(DEPTH_GROUND_FX + 0.2);
      s.tweens.add({ targets: ring, scale: 8, alpha: 0, delay: i * 140, duration: 700, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
    }
  }
}

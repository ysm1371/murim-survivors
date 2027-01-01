import { wellHeal } from './levels';
import { sfx } from './audio';
import Phaser from 'phaser';
import D from '../data/game.json';
import { depthAt, HERO_FOOT } from './ground';
import type { Obstacle } from './obstacles';
import { FONT, view } from './screen';
import type Battle from '../scenes/Battle';

/** 우물 중심부 충돌 반경 */
const BLOCK = 16;

/** 영천 우물. o.y = 바닥선(발밑), cd > 0 이면 고갈 */
export interface Well { o: Phaser.GameObjects.Image; cd: number; block: Obstacle }

/** 지역별 고정 시드로 2~3개. 시작 지점 둘레에 방향을 나눠 놓고, 중심부는 통과 불가 */
export function createWells(s: Battle, stage: string): Well[] {
  const rnd = new Phaser.Math.RandomDataGenerator([`well_${stage}`]), W = D.well;
  const n = rnd.between(W.count[0], W.count[1]), start = rnd.realInRange(0, Math.PI * 2);
  return Array.from({ length: n }, (_, i) => {
    const a = start + i * Math.PI * 2 / n + rnd.realInRange(-0.4, 0.4), r = rnd.between(W.near, W.far);
    const x = Math.round(D.map / 2 + Math.cos(a) * r), y = Math.round(D.map / 2 + Math.sin(a) * r);
    // 접촉 그림자: 아랫변이 바닥선 2px 아래에 오는 납작한 타원
    s.add.ellipse(x, y - 7, 74, 18, 0x000000, 0.45).setDepth(2);
    const block = { x, y: y - 20, r: BLOCK };
    return { o: s.add.image(x, y, 'well_active').setOrigin(0.5, 1).setDepth(depthAt(block.y)), cd: 0, block };
  });
}

export function updateWells(s: Battle, dt: number) {
  const h = s.hero;
  for (const w of s.wells) {
    if (w.cd > 0) {
      if ((w.cd -= dt) <= 0) w.o.setTexture('well_active');
      continue;
    }
    // 테두리에 닿으면 바로 회복
    const d = Math.hypot(h.x - w.block.x, h.y + HERO_FOOT - w.block.y);
    // 체력이 가득하면 물을 아껴 둠
    if (d > w.block.r + 18 || s.hp >= s.stats.hp || s.hp <= 0) continue;
    const gain = Math.min(s.stats.hp - s.hp, s.stats.hp * wellHeal(s.time_));
    s.hp += gain;
    s.tally.well++;
    w.cd = D.well.cooldown;
    w.o.setTexture('well_empty');
    heal(s, Math.round(gain));
    sfx('well');
  }
}

function heal(s: Battle, amount: number) {
  const { x, y } = s.hero;
  for (let i = 0; i < 16; i++) {
    const px = x + Phaser.Math.Between(-16, 16), py = y + Phaser.Math.Between(-4, HERO_FOOT);
    const p = s.add.rectangle(px, py, 2, 2, Phaser.Math.RND.pick([0x6ff0c8, 0xb9ffe6, 0x3fd6b0])).setDepth(6.2).setAlpha(0);
    s.tweens.add({ targets: p, delay: i * 30, alpha: { from: 0.9, to: 0 }, y: py - Phaser.Math.Between(20, 36), scale: 1.6, duration: 560, onComplete: () => p.destroy() });
  }
  const t = s.add.text(x, y - 26, `+${amount} 체력`, { fontFamily: FONT, resolution: view.res, fontSize: '15px', color: '#7dffd2', stroke: '#052a20', strokeThickness: 4 }).setOrigin(0.5).setDepth(10);
  s.tweens.add({ targets: t, y: t.y - 26, alpha: 0, delay: 350, duration: 600, onComplete: () => t.destroy() });
}

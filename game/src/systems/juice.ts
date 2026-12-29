import Phaser from 'phaser';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import { bodyY } from './ground';
import { restoreTint } from './enemies';

const MAX_GHOSTS = 40, MAX_SHARDS = 72, FLASH_MS = 70, IMPACT_GAP = 250;
const COLORS: Record<string, number> = { jiangshi: 0x7fb89a, wraith: 0xb9c6e8, bandit: 0xb0804c, taoist: 0xd8c060, spearman: 0xa89870, blooddemon: 0xc8404a, sorcerer: 0x9470c8 };

export interface Pool { ghosts: Phaser.GameObjects.Image[]; shards: Phaser.GameObjects.Rectangle[] }
export const newPool = (): Pool => ({ ghosts: [], shards: [] });

/** 풀에서 쉬는 객체를 꺼냄. 상한까지 다 쓰는 중이면 이번 연출은 생략 */
function take<T extends { visible: boolean; setVisible(v: boolean): unknown }>(list: T[], max: number, make: () => T) {
  let o = list.find(x => !x.visible);
  if (!o && list.length < max) list.push(o = make());
  o?.setVisible(true);
  return o;
}

/** 70ms 흰 점멸. 끝나면 화상 틴트를 되돌림 */
function flash(s: Battle, f: Sprite) {
  if (f.getData('flashing')) return;
  f.setData('flashing', true);
  f.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
  s.time.delayedCall(FLASH_MS, () => {
    if (!f.active) return;
    f.setData('flashing', false);
    f.setTintMode(Phaser.TintModes.MULTIPLY);
    if (f.getData('burn') > 0) f.setTint(0xff9966); else restoreTint(f);
  });
}

/** 피격 반응: 점멸 + 잡몹은 미세 넉백·스쿼시 */
export function react(s: Battle, f: Sprite, push = 1) {
  flash(s, f);
  if (f.getData('boss') || f.getData('prop') || f.getData('dummy')) return;
  if (!(f.getData('kb') > 0)) {
    const a = Math.atan2(f.y - s.hero.y, f.x - s.hero.x);
    f.setData({ kb: 0.05, kx: Math.cos(a), ky: Math.sin(a), kv: 80 * push });
  }
  if (f.getData('squash')) return;
  const k = f.getData('size') ?? 1;
  f.setData('squash', true);
  s.tweens.add({ targets: f, scaleX: 1.14 * k, scaleY: 0.86 * k, duration: 45, yoyo: true, onComplete: () => { if (f.active) f.setScale(k).setData('squash', false); } });
}

/** 치명타 히트스톱·약한 진동. 실제 시간 250ms에 한 번만 */
export function impact(s: Battle) {
  const now = s.time.now;
  if (now - s.impactAt < IMPACT_GAP) return;
  s.impactAt = now;
  s.stopT = 0.028;
  s.cameras.main.shake(50, 0.0015);
}

/** 사망: 흰 점멸 → 0.16초 수축·소멸 + 도트 파편 4~6개 */
export function deathFx(s: Battle, f: Sprite) {
  const g = take<Phaser.GameObjects.Image>(s.pool.ghosts, MAX_GHOSTS, () => s.add.image(0, 0, f.texture.key));
  if (!g) return;
  const color = COLORS[f.getData('type')] ?? 0xcccccc, x = f.x, y = bodyY(f);
  g.setTexture(f.texture.key, f.frame.name).setPosition(f.x, f.y).setFlipX(f.flipX).setOrigin(f.originX, f.originY)
    .setScale(1).setAlpha(1).setDepth(f.depth).setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
  s.tweens.add({ targets: g, delay: FLASH_MS, scaleX: 0.25, scaleY: 0.25, alpha: 0, duration: 160,
    onStart: () => {
      g.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
      for (let i = Phaser.Math.Between(4, 6); i > 0; i--) {
        const p = take<Phaser.GameObjects.Rectangle>(s.pool.shards, MAX_SHARDS, () => s.add.rectangle(0, 0, 2, 2).setDepth(5.5));
        if (!p) break;
        const size = Phaser.Math.Between(2, 3), side = i % 2 ? 1 : -1;
        p.setPosition(x, y).setSize(size, size).setFillStyle(color).setAlpha(0.75);
        s.tweens.add({ targets: p, x: x + side * Phaser.Math.Between(5, 18), y: y - Phaser.Math.Between(8, 22), alpha: 0, duration: 260, ease: 'Quad.easeOut', onComplete: () => p.setVisible(false) });
      }
    },
    onComplete: () => g.setVisible(false) });
}

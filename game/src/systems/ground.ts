import type Phaser from 'phaser';
import D from '../data/game.json';
import type { Sprite } from '../scenes/Battle';

/** 규칙 A·B 공용 값. 바닥 이펙트는 바닥 장식(0.7) 위, 그림자(2)·캐릭터 아래 */
export const DEPTH_GROUND_FX = 1.2;
export const GROUND_SQUASH = 0.68;
export const FALL_ORIGIN_Y = 0.96;
/** 주인공 중심 → 발밑 거리 */
export const HERO_FOOT = 22;

/** 발밑 y가 아래일수록 앞에 그림. 서 있는 캐릭터·적·지형지물은 3~5 사이 */
export const depthAt = (y: number) => 3 + 2 * Math.min(1, Math.max(0, y / D.map));

/** 바닥에 놓인 오브젝트(origin 0.5,1)는 y가 곧 발밑. 캐릭터·적은 중심 좌표 */
const grounded = (f: Sprite) => !!f.data?.values.grounded;
export const footY = (f: Sprite) => grounded(f) ? f.y : f.y + f.displayHeight * 0.45;
/** 몸통 중앙(피격 판정·타격 이펙트·피해 숫자) */
export const bodyY = (f: Sprite) => grounded(f) ? f.y - f.displayHeight / 2 : f.y;

/** 규칙 B: 바닥 레이어 + 회전 0 + 탑다운 납작화. scale 트윈은 반드시 scaleX·scaleY를 따로 줄 것 */
export function flat<T extends Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.Depth>(o: T, scale = 1, squash = GROUND_SQUASH): T {
  o.setRotation(0).setScale(scale, scale * squash).setDepth(DEPTH_GROUND_FX);
  return o;
}

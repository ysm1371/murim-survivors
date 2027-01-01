// 지역 훅 등록부: Battle은 지역 모듈을 직접 import하지 않고 여기서 찾아 씀
import type Phaser from 'phaser';
import type Battle from '../../scenes/Battle';
import type { Obstacle } from '../obstacles';
import { createIce, drawChill, iceSpeed, onSlick, updateIce, type Ice } from './icePlains';

export type { Ice };

export interface StageHook {
  /** 지형·기믹 배치. 반환값은 Battle의 지역 상태 */
  create(s: Battle, stage: string, reserved: Obstacle[]): Ice | undefined;
  update(s: Battle, dt: number): void;
  /** 걷기 속도 배율 */
  speed(s: Battle): number;
  /** 발밑이 미끄러운 바닥인지 */
  slick(s: Battle): boolean;
  /** 주인공 주변 게이지 */
  draw(g: Phaser.GameObjects.Graphics, s: Battle): void;
}

const HOOKS: Record<string, StageHook> = {
  ice: { create: createIce, update: updateIce, speed: iceSpeed, slick: onSlick, draw: drawChill },
};

/** 훅이 없는 지역은 undefined */
export function getStageHook(stageId: string): StageHook | undefined { return HOOKS[stageId]; }

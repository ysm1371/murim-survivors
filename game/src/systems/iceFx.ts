// 빙궁 공격의 바닥 이펙트 (규칙 A·B: 발밑 좌표, 납작화)
import type Battle from '../scenes/Battle';
import { burst } from './vfx';
import { sfx } from './audio';

/** 반경 r의 빙주 분출. 시트의 보이는 폭은 약 257px */
export function iceSpikes(s: Battle, x: number, y: number, r: number) {
  burst(s, 'ice-spikes', x, y, { scale: r * 2.2 / 257, speed: 1.6 })?.setOrigin(0.5, 0.86);
  sfx('ice_burst');
}

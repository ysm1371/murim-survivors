import { settings, type Orient } from './settings';

/** 고정 방향에 맞는 레이아웃 영역(CSS px). 기기 방향이 달라도 비율을 유지한 채 가운데에 맞춤 */
export function lockedBox(w: number, h: number, mode: Orient = settings.orient): [number, number] {
  if (mode === 'landscape' && h > w) return [w, Math.round(w * 9 / 16)];
  if (mode === 'portrait' && w > h) return [Math.round(h * 9 / 16), h];
  return [w, h];
}

/** OS 방향 잠금을 시도(거부되면 무시). 지원하지 않으면 lockedBox만 적용 */
export function lockScreen() {
  const o = screen.orientation as any;
  try {
    if (settings.orient === 'auto') o?.unlock?.(); else o?.lock?.(settings.orient)?.catch(() => {});
  } catch { /* 미지원 */ }
}

import type Phaser from 'phaser';

export const FONT = 'Galmuri11, sans-serif';
/** 설계 좌표(w×h, 가로 고정·짧은 변 360)와 실제 캔버스 배율(res, DPR 반영) */
export const view = { w: 640, h: 360, res: 1, unit: 1, battle: false, fill: false };

export function computeView(cssW: number, cssH: number) {
  // 메뉴는 가로 구도(세로에서는 여백 포함). 전투·타이틀·거점은 세로를 꽉 채움
  const portrait = cssH > cssW;
  // 전투는 세로에서 360×N 한손 구도
  if (portrait && (view.battle || view.fill)) {
    view.w = 360; view.h = Math.round(cssH / (cssW / 360)); view.unit = cssW / 360;
    view.res = Math.min((cssW / 360) * (window.devicePixelRatio || 1), 3200 / view.h);
    return [Math.round(view.w * view.res), Math.round(view.h * view.res)];
  }
  const unit = Math.min(cssW / 640, cssH / 360);
  view.w = portrait ? 640 : Math.round(cssW / unit);
  view.h = portrait ? 360 : Math.round(cssH / unit);
  const shown = portrait ? cssW : view.w * unit;
  view.unit = shown / view.w;
  view.res = Math.min((shown / view.w) * (window.devicePixelRatio || 1), (view.battle ? 1440 : 1080) / view.h);
  return [Math.round(view.w * view.res), Math.round(view.h * view.res)];
}

/** 레이아웃 DOM 조회 캐시. rev가 바뀌면 다음 조회에서 다시 읽음 */
export const layout = { rev: 0 };
let padding: { l: number; r: number; t: number; b: number } | undefined, gearEl: Element | null = null, gearBox: DOMRect | undefined;
export function invalidateLayout() { layout.rev++; padding = gearBox = undefined; }

// 같은 이벤트의 뒤쪽 리스너가 DOM을 바꿔도 반영되도록 다음 프레임에 한 번 더 비움
const relayout = () => { invalidateLayout(); requestAnimationFrame(invalidateLayout); };
for (const e of ['resize', 'orientationchange', 'fullscreenchange', 'webkitfullscreenchange', 'murim-settings', 'murim-view']) window.addEventListener(e, relayout);
document.addEventListener('fullscreenchange', relayout);
const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(invalidateLayout);
const watched = new WeakSet<Element>();
const watch = (el: Element) => { if (!watched.has(el)) { watched.add(el); observer?.observe(el); } };

/** 우측 상단 설정 버튼의 화면 좌표 */
export function gearRect() {
  if (!gearEl?.isConnected) { gearEl = document.getElementById('gear'); gearBox = undefined; }
  if (!gearEl) return undefined;
  watch(gearEl);
  // ResizeObserver가 없는 환경에서는 캐시하지 않음
  if (!observer) return gearEl.getBoundingClientRect();
  return gearBox ??= gearEl.getBoundingClientRect();
}

function safePadding() {
  if (padding) return padding;
  const probe = document.getElementById('safe');
  const css = probe ? getComputedStyle(probe) : undefined;
  const px = (v?: string) => parseFloat(v ?? '') || 0;
  const read = { l: px(css?.paddingLeft), r: px(css?.paddingRight), t: px(css?.paddingTop), b: px(css?.paddingBottom) };
  if (probe && observer) { watch(probe); padding = read; }
  return read;
}

/** 씬이 켜진 동안 세로 화면을 꽉 채움 */
export function fillPortrait(scene: Phaser.Scene) {
  const turn = (on: boolean) => { view.fill = on; window.dispatchEvent(new Event('murim-view')); };
  // 종료 중(카메라가 이미 파괴된 상태)에는 크기 변경을 바로 알리지 않고 씬 정리가 끝난 뒤로 미룸
  scene.events.once('shutdown', () => { view.fill = false; queueMicrotask(() => window.dispatchEvent(new Event('murim-view'))); });
  turn(true);
}

/** 화면 크기·설정 변경 구독. 씬이 끝나면 해제하고, 비활성 씬이나 파괴된 카메라에는 호출하지 않음 */
export function onResize(scene: Phaser.Scene, fn: () => void) {
  const run = () => { if ((scene.sys.isActive() || scene.sys.isPaused()) && scene.cameras?.main?.scene) fn(); };
  scene.scale.on('resize', run);
  window.addEventListener('murim-settings', run);
  scene.events.once('shutdown', () => { scene.scale.off('resize', run); window.removeEventListener('murim-settings', run); });
}

/** 노치 등 안전 영역 여백(설계 좌표)과 안쪽 크기 */
export function safeArea(scale: Phaser.Scale.ScaleManager) {
  const k = scale.displaySize.width ? view.w / scale.displaySize.width : 1;
  const p = safePadding(), l = p.l * k, r = p.r * k, t = p.t * k, b = p.b * k;
  return { l, r, t, b, w: view.w - l - r, h: view.h - t - b };
}

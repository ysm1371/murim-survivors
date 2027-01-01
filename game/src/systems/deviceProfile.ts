import { layout, view } from './screen';
import { settings } from './settings';

/** 짧은 변(CSS px)이 이 값 이상이면 태블릿 */
const TABLET_SHORT = 580;

let cached: ReturnType<typeof readProfile> | undefined, cachedRev = -1;
export function deviceProfile() {
  if (!cached || cachedRev !== layout.rev) { cachedRev = layout.rev; cached = readProfile(); }
  return cached;
}
function readProfile() {
  const shortSide = Math.min(window.innerWidth, window.innerHeight), longSide = Math.max(window.innerWidth, window.innerHeight);
  const aspect = longSide / Math.max(1, shortSide);
  const auto: 'phone' | 'tablet' = shortSide >= TABLET_SHORT ? 'tablet' : 'phone';
  return { shortSide, longSide, aspect, mode: settings.screenMode === 'auto' ? auto : settings.screenMode };
}
export const isTablet = () => deviceProfile().mode === 'tablet';
/** 태블릿에서 설계 1px이 maxUnit(CSS px)보다 커지지 않게 하는 축소 배율. 휴대폰은 1 */
export const tabletShrink = (maxUnit: number) => isTablet() ? Math.min(1, maxUnit / view.unit) : 1;
/** HUD·조작계 배율: 사용자 UI 크기 × 태블릿 물리 크기 상한 */
export const uiK = () => settings.uiScale * tabletShrink(2.15);
/** 전투 카메라 배율 보정: 태블릿 시야 면적 = 휴대폰(780×360)의 약 1.14배 */
export const cameraFactor = () => isTablet() ? Math.min(1, Math.max(0.75, Math.sqrt(view.w * view.h / 320000))) : 1;

export function initDeviceProfile() {
  const apply = () => document.documentElement.classList.toggle('tablet', isTablet());
  apply();
  addEventListener('resize', apply);
  addEventListener('murim-settings', apply);
}

/** DOM 모달 공통 상태. 모달 위의 터치가 뒤쪽 Phaser 씬으로 새지 않게 함 */
const MODALS = '#settings,#dlg,#rotate,#bosswin', COOLDOWN = 120;
const EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];
let until = 0;

export const isAnyModalOpen = () => performance.now() < until || !!document.querySelector(MODALS);

/** Phaser는 캔버스 밖의 터치도 window에서 받으므로 여기서 전파를 끊음 */
export function blockThrough(el: HTMLElement) {
  el.style.pointerEvents = 'auto';
  for (const t of EVENTS) el.addEventListener(t, e => e.stopPropagation());
}

export function closeModal(el: Element) {
  if (!el.isConnected) return;
  until = performance.now() + COOLDOWN;
  el.remove();
}

import { blockThrough, closeModal } from './modal';
import { settings } from './settings';
import { exportCode, importCode, saveFailed } from './save';

/** 설치 앱 여부는 시작 시점에 한 번 판정 (전체화면 전환 뒤의 display-mode와 구분) */
export const isApp = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
const fsOn = () => !!(document.fullscreenElement ?? (document as any).webkitFullscreenElement);
export function toggleFullscreen(forceOn = false) {
  const doc = document as any, root = document.documentElement as any, on = fsOn();
  if (on && forceOn) return;
  const run = on ? (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc) : (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(root, { navigationUI: 'hide' });
  Promise.resolve(run).catch(() => {});
}
if (isApp) addEventListener('pointerup', e => {
  if (settings.autoFull && !(e.target as Element).closest?.('#settings,#dlg,#gear,#bosswin')) toggleFullscreen(true);
}, true);

/** 우측 상단 전체화면 토글. 미지원 기기(아이폰 사파리 등)에서는 만들지 않음 */
export function fullscreenButton() {
  if (isApp) return;
  const doc = document as any, root = document.documentElement as any;
  const enter = root.requestFullscreen ?? root.webkitRequestFullscreen;
  if (!enter || !(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled)) return;
  const b = document.createElement('button');
  b.id = 'fs';
  blockThrough(b);
  b.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 6V1h5M10 1h5v5M15 10v5h-5M6 15H1v-5"/></svg>'; b.setAttribute('aria-label', '전체화면');
  b.onclick = () => {
    const on = doc.fullscreenElement ?? doc.webkitFullscreenElement;
    // 방향 잠금은 fullscreenchange에서 설정값에 따라 처리 (systems/orient.ts)
    Promise.resolve(on ? (doc.exitFullscreen ?? doc.webkitExitFullscreen).call(doc) : enter.call(root)).catch(() => {});
  };
  document.body.appendChild(b);
}

/** 저장코드 창. 복사·붙여넣기가 필요해 HTML로 구성 */
export function saveDialog(mode: 'export' | 'import', onImported: () => void) {
  const box = document.createElement('div');
  box.id = 'dlg';
  blockThrough(box);
  box.innerHTML = '<div><p></p><textarea spellcheck="false"></textarea><nav><button></button><button></button><button>닫기</button></nav></div>';
  const msg = box.querySelector('p')!, area = box.querySelector('textarea')!, [main, swap, close] = box.querySelectorAll('button');
  let armed = false;
  const show = (m: 'export' | 'import') => {
    mode = m; armed = false;
    msg.textContent = m === 'export' ? (saveFailed ? '이 브라우저는 자동 저장이 안 됩니다. 코드를 꼭 보관하세요.' : '저장코드를 복사해 보관하세요.') : '저장코드를 붙여넣으세요.';
    area.value = m === 'export' ? exportCode() : ''; area.readOnly = m === 'export';
    main.textContent = m === 'export' ? '복사' : '불러오기';
    swap.textContent = m === 'export' ? '불러오기로' : '내보내기로';
  };
  main.onclick = async () => {
    if (mode === 'export') {
      area.select();
      try { await navigator.clipboard.writeText(area.value); msg.textContent = '복사했습니다.'; }
      catch { msg.textContent = document.execCommand('copy') ? '복사했습니다.' : '코드를 길게 눌러 직접 복사하세요.'; }
      return;
    }
    if (!armed) { armed = true; msg.textContent = '현재 진행이 덮어써집니다. 한 번 더 누르세요.'; return; }
    try { importCode(area.value); closeModal(box); onImported(); }
    catch { armed = false; msg.textContent = '올바르지 않은 저장코드입니다.'; }
  };
  swap.onclick = () => show(mode === 'export' ? 'import' : 'export');
  close.onclick = () => closeModal(box);
  show(mode);
  document.body.appendChild(box);
}

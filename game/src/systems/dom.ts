import { blockThrough, closeModal } from './modal';
import { settings } from './settings';
import { decodeCode, exportCode, importCode, saveFailed } from './save';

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
export function saveDialog(mode: 'export' | 'import', onImported: () => void, initial = '') {
  const box = document.createElement('div');
  box.id = 'dlg';
  blockThrough(box);
  box.innerHTML = '<div><p></p><textarea spellcheck="false"></textarea><nav><button></button><button></button><button>닫기</button></nav></div>';
  const msg = box.querySelector('p')!, area = box.querySelector('textarea')!, [main, swap, close] = box.querySelectorAll('button');
  let armed = false;
  const show = (m: 'export' | 'import') => {
    mode = m; armed = false;
    msg.textContent = m === 'export' ? (saveFailed ? '이 브라우저는 자동 저장이 안 됩니다. 코드를 꼭 보관하세요.' : '저장코드를 복사해 보관하세요.') : '저장코드를 붙여넣으세요.';
    area.value = m === 'export' ? exportCode() : initial; area.readOnly = m === 'export';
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
    let next;
    try { next = decodeCode(area.value); }
    catch { armed = false; main.textContent = '불러오기'; msg.textContent = '올바르지 않은 저장코드입니다. 기존 세이브는 그대로입니다.'; return; }
    if (!armed) {
      armed = true; main.textContent = '덮어쓰고 적용';
      msg.textContent = `경지 ${next.realm} · 은자 ${next.silver} 세이브입니다. 현재 진행을 덮어쓸까요?`;
      return;
    }
    try { await importCode(area.value); closeModal(box); onImported(); }
    catch { armed = false; main.textContent = '불러오기'; msg.textContent = '저장 공간에 쓰지 못했습니다. 기존 세이브는 그대로입니다.'; }
  };
  area.oninput = () => { if (armed) { armed = false; main.textContent = '불러오기'; } };
  swap.onclick = () => show(mode === 'export' ? 'import' : 'export');
  close.onclick = () => closeModal(box);
  show(mode);
  document.body.appendChild(box);
}

/** 세이브 코드를 바로 복사. 실패하면 직접 고를 수 있는 창을 띄움 */
export async function copySave() {
  try { await navigator.clipboard.writeText(exportCode()); return true; }
  catch { saveDialog('export', () => location.reload()); return false; }
}

export function downloadSave() {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'murim-survivors', code: exportCode() })], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `murim-save-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickSaveFile() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = async () => {
    const text = await input.files?.[0]?.text();
    if (text === undefined) return;
    let code = text;
    try { code = String(JSON.parse(text).code ?? text); } catch { /* 검증 단계에서 거름 */ }
    saveDialog('import', () => location.reload(), code);
  };
  input.click();
}

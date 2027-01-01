/** 모바일용 긴급 에러 표시. 런타임 에러가 났을 때만 화면 상단에 붉은 상자를 띄움 */
let box: HTMLElement | undefined, text: HTMLElement, count = 0, first = '';

function report(message: string, where: string) {
  const line = `${message}\n${where}`;
  if (!box) {
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;z-index:2147483647;left:8px;right:8px;top:calc(env(safe-area-inset-top) + 8px);background:#7a1010;color:#fff;border:1px solid #ff8a8a;padding:8px;font:12px monospace;touch-action:pan-y';
    text = document.createElement('div');
    text.style.cssText = 'max-height:30vh;overflow:auto;white-space:pre-wrap;word-break:break-all;user-select:text;-webkit-user-select:text';
    const button = (label: string, fn: (b: HTMLButtonElement) => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'margin:6px 6px 0 0;padding:6px 14px';
      b.onclick = () => fn(b);
      box!.appendChild(b);
    };
    box.appendChild(text);
    button('복사', async b => {
      try { await navigator.clipboard.writeText(text.textContent!); b.textContent = '복사됨'; }
      catch {
        getSelection()?.selectAllChildren(text);
        b.textContent = document.execCommand('copy') ? '복사됨' : '길게 눌러 복사';
      }
    });
    button('닫기', () => { box!.remove(); box = undefined; count = 0; });
    document.body.appendChild(box);
  }
  // 처음 난 에러를 유지하고 이후는 횟수만 셈
  if (!count++) first = line;
  text.textContent = count > 1 ? `${first}\n(이후 에러 ${count - 1}건)` : first;
}

const fromStack = (stack?: string) => stack?.split('\n').find(l => /:\d+:\d+/.test(l))?.trim() ?? '위치 정보 없음';

window.onerror = (message, file, line, col, error) => {
  report(String(message), file ? `${file}:${line}:${col}` : fromStack(error?.stack));
};
window.addEventListener('unhandledrejection', e => {
  report(`Promise: ${e.reason?.message ?? e.reason}`, fromStack(e.reason?.stack));
});

let reg: ServiceWorkerRegistration | undefined, prompt: any;
export const canInstall = () => !!prompt;
export async function install() { await prompt?.prompt(); prompt = undefined; }
export const offlineReady = () => !!navigator.serviceWorker?.controller || !!reg?.active;

/** 새 버전은 sw.js가 바로 자리 잡고, 다음 실행 때 화면에 반영됨 (알림 없음) */
export async function initPwa() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; });
  if (!('serviceWorker' in navigator) || !(import.meta as any).env.PROD) return;
  reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  const check = () => { reg?.update().catch(() => {}); };
  addEventListener('online', check); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }); check();
}

/** 에셋 캐시만 비우고 새로고침. 세이브(localStorage·IndexedDB)는 건드리지 않음. 실패하면 사유를 돌려줌 */
export async function applyLatest(): Promise<string> {
  // 오프라인에서 캐시를 지우면 게임이 안 열리므로 먼저 연결을 확인
  try {
    if (!navigator.onLine || !(await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })).ok) throw 0;
  } catch { return '오프라인: 연결 후 다시 누르세요'; }
  try {
    await reg?.update();
    const next = reg?.installing;
    if (next) await new Promise<void>(done => {
      const end = () => { if (['activated', 'redundant'].includes(next.state)) done(); };
      next.addEventListener('statechange', end); setTimeout(done, 20000); end();
    });
    reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
    for (const k of await caches.keys()) if (k.startsWith('murim-cache-')) await caches.delete(k);
  } catch (e) { console.info('[pwa]', e); }
  location.reload();
  return '';
}

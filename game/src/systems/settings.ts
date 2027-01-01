const KEY = 'murim-settings';
export type Orient = 'landscape' | 'portrait' | 'auto';
export interface Settings { orient: Orient; zoom: number; uiScale: number; btnAlpha: number; bgm: number; sfx: number; muted: boolean; minimap: boolean; autoFull: boolean; shake: boolean; screenMode: 'auto' | 'phone' | 'tablet' }
const DEF: Settings = { orient: 'landscape', zoom: 1, uiScale: 1, btnAlpha: 0.9, bgm: 0.6, sfx: 0.8, muted: false, minimap: true, autoFull: true, shake: true, screenMode: 'auto' };
const num = (v: unknown, min: number, max: number, d: number) => typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : d;

function read(): Settings {
  let r: Partial<Settings> = {};
  try { r = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 기본값 */ }
  return { orient: r.orient === 'portrait' || r.orient === 'auto' ? r.orient : DEF.orient, zoom: num(r.zoom, 0.8, 1.5, DEF.zoom), uiScale: num(r.uiScale, 0.85, 1.15, DEF.uiScale),
    btnAlpha: num(r.btnAlpha, 0.3, 1, DEF.btnAlpha), bgm: num(r.bgm ?? (r as any).volume, 0, 1, DEF.bgm), sfx: num(r.sfx ?? (r as any).volume, 0, 1, DEF.sfx), muted: r.muted === true, minimap: r.minimap !== false, autoFull: r.autoFull !== false, shake: r.shake !== false,
    screenMode: r.screenMode === 'phone' || r.screenMode === 'tablet' ? r.screenMode : 'auto' };
}
/** 음량·음소거는 audio.ts에서 사용 */
export const settings = read();
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  settings[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 저장 불가 환경 */ }
  window.dispatchEvent(new Event('murim-settings'));
}

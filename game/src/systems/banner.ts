import Phaser from 'phaser';
import STAGES from '../data/stages.json';
import { safeArea, view } from './screen';
import { settings } from './settings';

const SERIF = '"Noto Serif KR", "Batang", serif';
// 명조 글꼴을 미리 받아 둠. 오프라인이면 기기의 serif로 표시
try {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@500;700&display=swap';
  link.onload = () => { document.fonts?.load('700 26px "Noto Serif KR"', '무림').catch(() => {}); };
  document.head.appendChild(link);
} catch { /* 글꼴 없이 진행 */ }

/** 먹빛 띠와 검기 일섬선은 캔버스로 한 번만 그림 */
function bake(ui: Phaser.Scene) {
  if (!ui.textures.exists('banner_ink')) {
    const tex = ui.textures.createCanvas('banner_ink', 512, 4)!, c = tex.getContext();
    const g = c.createLinearGradient(0, 0, 512, 0);
    ([[0, 0], [0.25, 0.5], [0.5, 0.72], [0.75, 0.5], [1, 0]] as const).forEach(([at, a]) => g.addColorStop(at, `rgba(8,12,20,${a})`));
    c.fillStyle = g; c.fillRect(0, 0, 512, 4); tex.refresh();
  }
  if (!ui.textures.exists('banner_slash')) {
    // 표시 높이 16 = 캔버스 64px(4px/단위). 중앙 2.5 → 양끝 0.5 두께
    const tex = ui.textures.createCanvas('banner_slash', 1024, 64)!, c = tex.getContext();
    const g = c.createLinearGradient(0, 0, 1024, 0);
    g.addColorStop(0, 'rgba(245,242,232,0)'); g.addColorStop(0.5, 'rgba(245,242,232,1)'); g.addColorStop(1, 'rgba(245,242,232,0)');
    c.fillStyle = g;
    for (const [glow, blur] of [['#e6c373', 16], ['#8fd6ff', 9], ['transparent', 0]] as const) {
      c.shadowColor = glow; c.shadowBlur = blur;
      c.beginPath(); c.moveTo(0, 31); c.lineTo(512, 27); c.lineTo(1024, 31); c.lineTo(1024, 33); c.lineTo(512, 37); c.lineTo(0, 33); c.closePath(); c.fill();
    }
    tex.refresh();
  }
}

/** 지역 입장 배너(미니멀 검기형). 입력을 받지 않음: 0.42초 베기 등장 → 1.8초 유지 → 0.7초 소멸 */
export function areaBanner(ui: Phaser.Scene, area: string) {
  const i = STAGES.findIndex(x => x.id === area), st = STAGES[i];
  if (!st) return { layout: () => {} };
  bake(ui);
  const style = { fontFamily: SERIF, resolution: view.res, padding: { x: 6, y: 4 } };
  const sub = ui.add.text(0, -21, `제${i + 1}장 · ${st.hanja}`, { ...style, fontSize: '12px', color: '#d8b978' })
    .setOrigin(0.5).setLetterSpacing(4).setShadow(0, 1, '#000', 3, false, true);
  // 줄바꿈 설정을 주지 않아 항상 한 줄
  const name = ui.add.text(0, 14, st.name, { ...style, fontSize: '25px', fontStyle: 'bold', color: '#f8f5ec', stroke: '#0a0e16', strokeThickness: 4 })
    .setOrigin(0.5).setLetterSpacing(5).setShadow(0, 2, '#000', 5, true, true);
  const size = () => { const a = safeArea(ui.scale), k = settings.uiScale; return { w: a.w / k, h: a.h / k }; };
  const max = size().w * 0.78;
  for (const t of [sub, name]) t.setScale(Math.min(1, max / t.width));
  const width = Math.max(Math.max(sub.displayWidth, name.displayWidth) + 180, 340);
  const ink = ui.add.image(0, 0, 'banner_ink').setDisplaySize(width, 74);
  const fade = ui.add.container(0, -6, [ink, sub, name]).setAlpha(0);
  const slash = ui.add.image(0, -5, 'banner_slash').setDisplaySize(Math.min(width, size().w - 24), 16);
  const full = slash.scaleX;
  slash.scaleX = 0;
  const gem = ui.add.graphics().setPosition(0, -5)
    .fillStyle(0xfff7dc, 1).fillPoints([{ x: 0, y: -3 }, { x: 3, y: 0 }, { x: 0, y: 3 }, { x: -3, y: 0 }] as Phaser.Math.Vector2[], true);
  const box = ui.add.container(0, 0, [fade, slash, gem]).setDepth(900);
  const layout = () => {
    if (!box.active) return;
    const { w, h } = size();
    // 화면 높이의 17%. 낮은 가로 화면에서는 상단 HUD 바(28) 아래로
    box.setPosition(w / 2, Math.max(h * 0.17, 65));
  };
  layout();
  ui.tweens.chain({ targets: slash, tweens: [
    { scaleX: full, duration: 420, ease: 'Expo.easeOut' },
    { scaleX: full * 1.35, delay: 1800, duration: 700, ease: 'Quad.easeIn' },
  ] });
  ui.tweens.add({ targets: fade, alpha: 1, y: 0, duration: 420, ease: 'Quad.easeOut' });
  ui.tweens.add({ targets: gem, scale: 1.9, delay: 1150, duration: 160, yoyo: true });
  ui.tweens.add({ targets: box, alpha: 0, delay: 2220, duration: 700, ease: 'Quad.easeIn', onComplete: () => box.destroy() });
  return { layout };
}

import Phaser from 'phaser';
import STAGES from '../data/stages.json';
import { FONT, safeArea, view } from './screen';
import { settings } from './settings';

/** 지역 입장 배너(미니멀 검기형). 입력을 받지 않음: 0.45초 등장 → 1.8초 유지 → 0.7초 소멸 */
export function areaBanner(ui: Phaser.Scene, area: string) {
  const i = STAGES.findIndex(x => x.id === area), st = STAGES[i];
  if (!st) return { layout: () => {} };
  const style = { fontFamily: FONT, resolution: view.res, stroke: '#000' };
  const sub = ui.add.text(0, -18, `제${i + 1}장 · ${st.hanja}`, { ...style, fontSize: '11px', color: '#9fe8d4', strokeThickness: 3 }).setOrigin(0.5);
  // 줄바꿈 설정을 주지 않아 항상 한 줄. 길면 아래에서 통째로 축소
  const name = ui.add.text(0, 8, st.name, { ...style, fontSize: '26px', color: '#fff8e6', strokeThickness: 5 }).setOrigin(0.5);
  const LEN = 76, gap = Math.max(name.width, sub.width) / 2 + 14;
  /** 글자 쪽에서 바깥으로 뻗는 얇은 검기: 옥청 잔광 + 백금 심 */
  const blade = (side: number) => ui.add.graphics()
    .fillStyle(0x5fd8c0, 0.45).fillTriangle(0, -3, 0, 3, side * LEN, 0)
    .fillStyle(0xf4f0de, 1).fillTriangle(0, -1, 0, 1, side * LEN * 0.9, 0)
    .setPosition(side * gap, 8).setScale(0, 1);
  const blades = [blade(-1), blade(1)];
  const box = ui.add.container(0, 0, [...blades, sub, name]).setDepth(900).setAlpha(0);
  const layout = () => {
    if (!box.active) return;
    const a = safeArea(ui.scale), k = settings.uiScale, w = a.w / k, wide = w > a.h / k;
    // HUD 바로 아래 중앙. 좁은 화면에서는 우측 버튼을 피해 폭을 제한
    box.setPosition(w / 2, wide ? 78 : 122).setScale(Math.min(1, (w - 88) / 2 / (gap + LEN)));
  };
  layout();
  ui.tweens.add({ targets: blades, scaleX: 1, duration: 450, ease: 'Cubic.easeOut' });
  ui.tweens.chain({ targets: box, tweens: [
    { alpha: 1, duration: 450 },
    { alpha: 0, delay: 1800, duration: 700, ease: 'Quad.easeIn' },
  ], onComplete: () => box.destroy() });
  return { layout };
}

import Menu from './Menu';
import STAGES from '../data/stages.json';
import { load } from '../systems/save';

export default class WorldMap extends Menu {
  constructor() { super('map'); }
  sura: Record<string, boolean> = {};
  draw() {
    const { w, h, wide } = this, cleared = load().cleared;
    this.headH = wide ? 56 : 72;
    this.label(w / 2, wide ? 30 : 50, '중원 지도', 22, '#ffe28a');
    STAGES.forEach((st, i) => {
      // req가 있으면 그 지역 정복 시 개방(분기), 없으면 직전 지역
      const req = (st as { req?: string }).req;
      const open = i === 0 || (req ? cleared.includes(req) : cleared.includes(STAGES[i - 1].id));
      // 가로: 2열 격자 / 세로: 한 줄 (넘치면 스크롤, 하단 버튼은 고정 푸터)
      const cw = wide ? Math.min(340, (w - 48) / 2) : 320, ch = wide ? 164 : 136;
      const x = wide ? w / 2 + (i % 2 ? 1 : -1) * (cw / 2 + 8) : w / 2, y = wide ? 152 + Math.floor(i / 2) * 180 : 164 + i * 148;
      this.panel(x, y, cw, ch, 0x101216, open ? 0xc9a45c : 0x3b3f46);
      const sura = cleared.includes(st.id) && !!this.sura[st.id];
      const art = this.cover(`bg_map${i}`, x - cw / 2 + 4, y - ch / 2 + 4, cw - 8, ch - 8).img;
      art.setTint(sura ? 0xaa5555 : open ? 0xaaaaaa : 0x444450);
      if (sura) {
        this.add.rectangle(x, y, cw - 2, ch - 2, 0x5a0008, 0.18).setStrokeStyle(3, 0xe03232);
        this.label(x, y + (wide ? 12 : 6), '☠ 수라 · 7분 보스 · 은자+80%', 12, '#ff6666').setStroke('#000', 4);
      }
      this.label(x, y - ch / 2 + 22, `${i + 1}지역 ${st.name}${cleared.includes(st.id) ? ' [정복]' : ''}`, 15, open ? '#fff' : '#9999a8').setStroke('#000', 4);
      this.label(x, y - (wide ? 18 : 16), st.info, 12, open ? '#eee' : '#8a8a96').setStroke('#000', 3);
      this.button(x, y + ch / 2 - 30, wide ? 160 : 200, 40, open ? (sura ? '[수라 출격]' : '출격') : '잠김',
        () => { if (open) this.scene.start('battle', { stage: st.id, sura: !!this.sura[st.id] }); }, open);
      if (sura) this.add.rectangle(x, y + ch / 2 - 30, (wide ? 160 : 200) - 6, 34, 0xc01020, 0.3).setStrokeStyle(2, 0xe03232);
      if (cleared.includes(st.id)) this.button(x + cw / 2 - 40, y - ch / 2 + 48, 68, 26, this.sura[st.id] ? '수라' : '일반', () => { this.sura[st.id] = !this.sura[st.id]; this.redraw(); }, true, 12);
      if (sura) this.add.rectangle(x + cw / 2 - 40, y - ch / 2 + 48, 62, 22, 0xc01020, 0.4).setStrokeStyle(1.5, 0xe03232);
      if (load().suraCleared.includes(st.id)) this.label(x - cw / 2 + 36, y - ch / 2 + 48, '수라 ✓', 12, '#ff7777').setStroke('#000', 3);
      if (!open) this.icon(x - 50, y + ch / 2 - 30, 'ui_lock', 28);
    });
    this.button(w / 2, h - (wide ? 30 : 46), 180, 40, '동굴로 돌아가기', () => this.scene.start('cave'));
  }
}

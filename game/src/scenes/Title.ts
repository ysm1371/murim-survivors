import Menu from './Menu';
import { toast } from '../systems/toast';
import { hasSave, persist, takeNotice } from '../systems/save';
import { GAME_VERSION } from '../systems/version';

export default class Title extends Menu {
  constructor() { super('title'); this.scroll = false; }
  draw() {
    const note = takeNotice();
    if (note) toast(note, true);
    const { w, h } = this, cam = this.cameras.main;
    // 절벽 위 주인공(화면 왼쪽 중앙)을 가리지 않도록 로고는 상단, 버튼은 우하단
    const tall = !this.wide, lx = w * (tall ? 0.5 : 0.34), ly = tall ? 96 : 74;
    this.cover('bg_title', cam.scrollX, cam.scrollY, this.vw, this.vh, 0.38);
    this.add.image(lx, ly, 'logo').setScale(tall ? 0.5 : 0.48);
    this.label(lx, ly + 60, '우리의 강호는 동굴에서 시작된다', 12, '#ddd').setStroke('#000', 4);
    this.label(36, h - 14, `v${GAME_VERSION}`, 11, '#ddd').setStroke('#000', 3);
    const menu: [string, () => void][] = [
      [`강호 입문 (${hasSave() ? '이어하기' : '시작'})`, () => { persist(); this.scene.start('cave'); }],
      ['수련장 (테스트)', () => this.scene.start('battle', { training: true })],
    ];
    menu.forEach(([t, fn], i) => this.button(tall ? w / 2 : w - 134, h - (tall ? 76 : 52) - (menu.length - 1 - i) * 50, tall ? 250 : 220, 44, t, fn, true, 15));
  }
}

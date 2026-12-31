import META from '../data/meta.json';
import { breakCost } from '../systems/meta';
import { load } from '../systems/save';
import Menu from './Menu';
import { nameOf } from '../systems/growth';
import type { Reward } from '../systems/meta';
import { saveFailed } from '../systems/save';
import { bossOf } from '../systems/boss';
import ITEMS from '../data/items.json';
import { itemName, statText } from '../systems/items';

export interface ResultData { stage: string; wall?: boolean; win: boolean; endless?: boolean; record?: boolean; best?: number; level: number; kills: number; seconds: number; sura?: boolean; damage: Record<string, number>; reward: Reward }

export default class Result extends Menu {
  result!: ResultData;
  constructor() { super('result'); }
  init(data: ResultData) { this.result = data; }

  draw() {
    const { w, h, wide, result: r } = this, sec = Math.floor(r.seconds);
    this.headH = wide ? 56 : 70;
    const title = this.label(w / 2, wide ? 20 : 30, (r.sura ? '[수라 보너스] ' : '') + (r.wall ? '벽에 가로막힘 — 매화검존 백청의 ???? (보상 전액 정산)' : r.endless ? '무한 생존 종료' : r.win ? `승리! ${bossOf(r.stage).name} 처치` : '쓰러졌다'), 22, r.win ? '#ffe28a' : r.wall ? '#ff8ac0' : '#ff8080');
    if (r.wall) this.fit(title, w - 20);
    this.label(w / 2, wide ? 44 : 58, `레벨 ${r.level} · 처치 ${r.kills} · ${Math.floor(sec / 60)}분 ${sec % 60}초${r.endless ? (r.record ? ' · 최고 기록!' : ` · 최고 ${Math.floor(r.best! / 60)}분 ${r.best! % 60}초`) : ''}`, 13);

    const total = Object.values(r.damage).reduce((a, b) => a + b, 0) || 1;
    const rows = Object.entries(r.damage).sort((a, b) => b[1] - a[1]);
    const ox = (w - (wide ? 640 : 360)) / 2, bw = wide ? 290 : 320, x = ox + (wide ? 16 : 20), top = wide ? 74 : 92;
    const step = Math.min(34, ((wide ? 220 : 250)) / Math.max(1, rows.length));
    const iconOf = (id: string) => id === 'gear_dragon' ? 'relic_dragon_armor' : id === 'gear_flame' ? 'relic_flame_gauntlet' : id.startsWith('gear_') ? `eq_${id.slice(5)}` : id === 'beacon' ? 'prop_beacon' : id;
    rows.forEach(([id, v], i) => {
      const y = top + i * step, size = Math.min(24, step - 2);
      this.icon(x - 4 + size / 2, y + 2, iconOf(id), size);
      this.add.rectangle(x + 26, y + 9, (bw - 26) * v / total, 4, 0xd8b45a).setOrigin(0, 0.5);
      this.label(x + 26, y, nameOf(id), 11).setOrigin(0, 0.5);
      this.label(x + bw, y, `${Math.round(v).toLocaleString()} (${(v / total * 100).toFixed(1)}%)`, 11, '#ccc').setOrigin(1, 0.5);
    });

    const cx = wide ? ox + 478 : w / 2, ry = wide ? 68 : 360, rw = wide ? 300 : 336, rh = wide ? 228 : 205;
    this.panel(cx, ry + rh / 2, rw, rh);
    this.label(cx, ry + 16, '이번 판 정산', 14, '#ffe28a');
    this.label(cx, ry + 40, `내공 +${r.reward.neigong} · 은자 +${r.reward.silver} · 강화석 +${r.reward.stones}`, 13);
    const s = load();
    if (s.reincarnations) { this.icon(cx - 82, ry - 12, 'ui_reincarnation', 18, '#c9a45c'); this.label(cx + 8, ry - 12, `윤회 ${s.reincarnations}회 (원기 ${s.karma})`, 11, '#ffe28a'); }
    this.label(cx, ry + 66, '무공 숙련도', 12, '#8fe3a0');
    Object.entries(r.reward.mastery).forEach(([id, n], i) =>
      this.label(cx + (i % 2 ? 75 : -75), ry + 88 + Math.floor(i / 2) * 20, `${nameOf(id)} +${n}`, 11));
    const it = r.reward.item;
    if (it) this.icon(cx, ry + rh - 56, it.tpl ?? ITEMS.slots.find(s => s.id === it.slot)!.icon, 28, ITEMS.grades[it.grade].color);
    if (it) this.label(cx, ry + rh - 28, `획득 장비: [${ITEMS.grades[it.grade].name}] ${itemName(it)} (${statText(it)})`, 11, ITEMS.grades[it.grade].color);
    if (saveFailed) this.label(cx, ry + rh - 10, '저장 실패: 설정에서 저장코드를 복사하세요', 11, '#ff8080');
    const sv = load();
    if (sv.realm < META.realm.max) {
      const need = breakCost(sv.realm), gy = ry + rh + 9;
      this.label(cx, gy, `${sv.neigong >= need ? '돌파 가능! ' : ''}내공 ${sv.neigong} / ${need}`, 11, sv.neigong >= need ? '#ffe28a' : '#bbc');
      this.add.rectangle(cx - 70, gy + 9, 140, 3, 0x333333).setOrigin(0, 0.5);
      this.add.rectangle(cx - 70, gy + 9, 140 * Math.min(1, sv.neigong / need), 3, 0xffd75a).setOrigin(0, 0.5);
    }
    this.button(w / 2, h - (wide ? 28 : 36), 220, wide ? 40 : 48, '동굴로 돌아가기', () => this.scene.start('cave'), true, 16);
  }
}

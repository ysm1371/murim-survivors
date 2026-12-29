import Phaser from 'phaser';
import type Battle from './Battle';
import MERGES from '../data/merges.json';
import SKILLS from '../data/skills.json';
import { cooldownOf } from '../systems/weapons';
import { createHud } from '../systems/hud';
import { createRadar } from '../systems/radar';
import { createInput } from '../systems/input';
import { FONT, onResize, safeArea, view } from '../systems/screen';
import { settings } from '../systems/settings';
import { createAtmosphere } from '../systems/atmosphere';
import { stormPower } from '../systems/stages/icePlains';
import { lvText, hitPower, hitsOf, totalPower, venomRate } from '../systems/levels';

/** 선택창이 열린 직후 카드·다시 뽑기 입력을 잠그는 시간(ms) */
const LOCK = 450;
import { applyChoice, describe, mergeNumbers, rollChoices, nameOf, type Choice } from '../systems/growth';
import { isAnyModalOpen } from '../systems/modal';

/** HUD·카드. 전투 카메라 줌과 무관하게 항상 최상단 */
export default class UI extends Phaser.Scene {
  s!: Battle; modal?: Phaser.GameObjects.Container; choices?: Choice[]; refresh!: () => void; release!: () => void;
  unlockAt = 0; private lock?: { picks: Phaser.GameObjects.Container; bar: Phaser.GameObjects.Rectangle };
  constructor() { super('ui'); }

  create() {
    this.s = this.scene.get('battle') as Battle;
    this.modal = undefined; this.choices = undefined;
    // UI 카메라: 캔버스 배율 × 사용자 UI 크기
    const fit = () => {
      const a = safeArea(this.scale), k = settings.uiScale;
      this.cameras.main.setSize(this.scale.width, this.scale.height).setOrigin(0).setZoom(view.res * k).setScroll(-a.l / k, -a.t / k);
    };
    fit();
    const hud = createHud(this, this.s);
    const radar = createRadar(this, this.s);
    const air = createAtmosphere(this, this.s.stage, () => ({ w: view.w / settings.uiScale, h: view.h / settings.uiScale }), () => stormPower(this.s));
    const input = createInput(this, this.s, () => !!this.modal);
    this.release = input.release;
    this.refresh = () => { input.poll(); hud.draw(); radar(); if (!this.s.paused && !this.s.over) air.update(Math.min(this.game.loop.delta, 50) / 1000); };
    const resize = () => { this.release(); fit(); hud.layout(); air.layout(); if (this.modal) { if (this.choices) this.render(); else { this.close(); this.s.setPaused(false); } } };
    onResize(this, resize);
  }

  update() {
    if (!this.s.sys.isActive() || !this.s.cameras?.main) return;
    this.refresh();
    if (this.lock) {
      const left = this.unlockAt - performance.now();
      if (left > 0) this.lock.bar.setScale(left / LOCK, 1);
      else { this.lock.picks.setAlpha(1); this.lock.bar.setVisible(false); this.lock = undefined; }
    }
    if (this.modal) return;
    if (this.s.over) this.release();
    else if (this.s.pending > 0 && !this.s.choosing) { this.release(); this.choices = rollChoices(this.s); this.render(); }
  }

  close() { this.modal?.destroy(); this.modal = undefined; this.lock = undefined; }

  /** 잠금이 풀린 뒤 새로 누르고 같은 대상 위에서 뗄 때만 실행 */
  private tap(o: Phaser.GameObjects.NineSlice, fn: () => void) {
    let armed: number | undefined;
    const ready = () => performance.now() >= this.unlockAt && !isAnyModalOpen();
    o.setInteractive()
      .on('pointerdown', (p: Phaser.Input.Pointer) => { armed = ready() ? p.id : undefined; })
      .on('pointerout', () => { armed = undefined; })
      .on('pointerup', (p: Phaser.Input.Pointer) => { if (armed === p.id && ready()) { armed = undefined; fn(); } });
  }

  /** 보유 무공 상세: 열려 있는 동안 전투 정지 */
  showSkills() {
    if (this.modal || this.s.over || this.s.paused) return;
    this.release(); this.s.setPaused(true);
    const k = settings.uiScale, w = view.w / k, h = view.h / k;
    const c = this.modal = this.add.container(0, 0).setDepth(1000);
    const bg = this.add.rectangle(w / 2, h / 2, w * 2, h * 2, 0x07080a, 0.94).setInteractive().once('pointerdown', () => { this.close(); this.s.setPaused(false); });
    c.add(bg);
    const line = (y: number, t: string, color: string) => c.add(this.add.text(w / 2, y, t, { fontFamily: FONT, resolution: view.res, fontSize: '12px', color, align: 'center', wordWrap: { width: w - 24 } }).setOrigin(0.5, 0));
    line(16, '보유 무공 (화면을 누르면 계속)', '#ffe28a');
    let y = 44;
    const isP = (id: string) => SKILLS.some(x => x.id === id && !x.act);
    let group = '';
    for (const o of [...this.s.owned].sort((a, b) => +isP(a.id) - +isP(b.id))) {
      const g = isP(o.id) ? '[심법 4칸]' : '[무공 5칸]';
      if (g !== group) { group = g; line(y, g, isP(o.id) ? '#8fd8c8' : '#ffe28a'); y += 20; }
      const m = MERGES.find(m => m.id === o.id), sk = SKILLS.find(x => x.id === o.id);
      // 누적 위력을 등급 색으로 표시
      const color = m ? '#ff9f43' : totalPower(o) >= 5 ? '#ffd35a' : totalPower(o) >= 3.5 ? '#c98bff' : totalPower(o) >= 2 ? '#6fb8ff' : '#dddddd';
      let head = `${nameOf(o.id)}  ${lvText(o.id, o.level, this.s.plus)} · 위력 ${Math.round(totalPower(o) * 100)}%`;
      let desc = !sk ? '' : !sk.act ? '상시 적용 패시브' : `피해 ${Math.round(sk.damage! * hitPower(o) * this.s.stats.dmg * this.s.mastery[o.id].dmg)}×${hitsOf(o.level) + this.s.mastery[o.id].hits} · 재사용 ${cooldownOf(this.s, o.id).toFixed(2)}초`;
      if (m) {
        const n = mergeNumbers(this.s, m.id, o);
        head = `${m.name}  ★合 ${lvText(m.id, o.level, this.s.plus)}`;
        desc = `${m.desc}\n피해 ${n.damage} · ${m.id === 'meteor_flash' ? '대시 ' : ''}${m.id === 'samjae_array' ? '영검' : '재사용'} ${m.id === 'samjae_array' ? `${n.st.count}자루` : `${n.cd.toFixed(2)}초 · ${m.countName} ${n.st.count}${m.unit}`}`;
        if (m.id === 'venom_rain') desc += `\n중독 초당 ${Math.round(venomRate(o.level) * 100)}% · 4초`;
      }
      line(y, `${head}\n${desc}`, color);
      y += (c.list[c.list.length - 1] as Phaser.GameObjects.Text).height + 10;
    }
  }

  render() {
    this.close();
    const s = this.s, a = safeArea(this.scale), ui = settings.uiScale;
    // 카드는 설계 크기 그대로 (UI 크기 설정과 무관). 좌표는 안전 영역 기준
    const wide = a.w > a.h;
    // 태블릿 세로처럼 높이가 모자라면 창 전체를 비율대로 줄임
    const fit = Math.min(1, a.h / (wide ? 340 : 600)), w = a.w / fit, h = a.h / fit;
    const c = this.modal = this.add.container(0, 0).setScale(fit / ui).setDepth(1000);
    const picks = this.add.container(0, 0);
    const rect = (into: Phaser.GameObjects.Container, x: number, y: number, rw: number, rh: number, color: number, alpha = 1) => { const r = this.add.rectangle(x, y, rw, rh, color, alpha); into.add(r); return r; };
    const skin = (x: number, y: number, rw: number, rh: number) => {
      const big = rh >= 80, m = big ? 44 : 20;
      const r = this.add.nineslice(x, y, big ? 'ui_panel' : 'ui_button', 0, rw * 2, rh * 2, m, m, m, m).setScale(0.5); picks.add(r); return r;
    };
    rect(c, w / 2, h / 2, view.w * 2, view.h * 2, 0x07080a, 0.92).setInteractive();

    const n = this.choices!.length, gap = 8;
    const titleH = wide ? 42 : 40, rerollH = s.rerolls > 0 ? 48 : 0;
    const cw = wide ? Math.min(200, Math.floor((w - 16 - gap * (n - 1)) / n)) : Math.min(320, w - 20);
    const maxH = wide ? h - titleH - rerollH - 16 : Math.floor((h - titleH - rerollH - 24 - gap * (n - 1)) / n);
    // 1) 카드 내용을 먼저 만들어 높이를 재고, 넘치면 글자를 줄여 다시 만듦
    const bodies = this.choices!.map(choice => {
      let body = this.cardBody(choice, cw, wide, 1);
      for (let f = 0.92; body.height + 20 > maxH && f > 0.65; f -= 0.08) { body.box.destroy(); body = this.cardBody(choice, cw, wide, f); }
      return body;
    });
    const ch = Math.min(maxH, Math.max(wide ? 200 : 104, ...bodies.map(b => b.height + 20)));
    const total = titleH + (wide ? ch : n * ch + (n - 1) * gap) + rerollH;
    const top = Math.max(4, (h - total) / 2);
    const title = this.add.text(w / 2, top + titleH / 2 - 4, `레벨 ${s.level} · 무공 선택`, { fontFamily: FONT, resolution: view.res, fontSize: '19px', color: '#ffe28a' }).setOrigin(0.5);
    c.add(title);
    const bar = rect(c, w / 2, top + titleH - 5, 120, 3, 0xc9a45c);

    this.choices!.forEach((choice, i) => {
      const x = wide ? w / 2 + (i - (n - 1) / 2) * (cw + gap) : w / 2;
      const y = top + titleH + (wide ? ch / 2 : i * (ch + gap) + ch / 2);
      const merge = choice.kind === 'merge';
      const card = skin(x, y, cw, ch).setTint(merge || choice.kind === 'up' ? 0xffd9a0 : 0xffffff);
      rect(picks, x, y, cw - 8, ch - 8, 0, 0).setStrokeStyle(merge ? 3 : 2, Phaser.Display.Color.HexStringToColor(choice.color).color);
      this.tap(card, () => {
        applyChoice(s, choice);
        s.pending--; this.close(); this.choices = undefined;
        if (s.pending <= 0) s.setPaused(false);
      });
      const { box, height } = bodies[i];
      picks.add(box.setPosition(x - cw / 2, y - height / 2).setName('body'));
      card.setName('card');
    });
    if (rerollH) {
      const y = top + total - 22;
      this.tap(skin(w / 2, y, 160, 40), () => { s.rerolls--; this.choices = rollChoices(s); this.render(); });
      picks.add(this.add.text(w / 2, y, `다시 뽑기 (${s.rerolls})`, { fontFamily: FONT, resolution: view.res, fontSize: '14px', color: '#fff' }).setOrigin(0.5));
    }
    c.add(picks.setAlpha(0.45));
    this.unlockAt = performance.now() + LOCK;
    this.lock = { picks, bar };
  }

  /** 카드 안쪽 글·아이콘. 왼쪽 위가 (0,0)이고 위에서 아래로 쌓아 서로 겹치지 않음 */
  private cardBody(choice: Choice, cw: number, wide: boolean, f: number) {
    const d = describe(this.s, choice), box = this.add.container(0, 0);
    const pad = 12, iconW = wide ? 0 : 44;
    const left = pad + iconW, width = cw - pad - left;
    const size = (v: number) => Math.max(9, Math.round(v * f));
    const make = (t: string, px: number, color: string, wrap = width) => {
      const o = this.add.text(0, 0, t, { fontFamily: FONT, resolution: view.res, fontSize: `${size(px)}px`, color, align: wide ? 'center' : 'left', lineSpacing: 2,
        wordWrap: { width: wrap, useAdvancedWrap: true } });
      box.add(o); return o;
    };
    let y = 0;
    const place = (o: Phaser.GameObjects.Text, gap = 4) => { o.setOrigin(wide ? 0.5 : 0, 0).setPosition(wide ? cw / 2 : left, y); y += o.height + gap; };

    if (choice.kind === 'merge') {
      const badge = make(MERGES.some(m => m.id === choice.id && m.ultimate) ? '궁극 · 비급 1 소모' : MERGES.some(m => m.id === choice.id && m.scrollCost) ? '합성 · 비급 1 소모' : '합성 가능', 11, '#1d1200');
      const bw = badge.width + 12, bh = badge.height + 4;
      const back = this.add.rectangle(wide ? cw / 2 : left + bw / 2, y + bh / 2, bw, bh, MERGES.some(m => m.id === choice.id && 'ultimate' in m) ? 0xffb03a : 0xff9f43).setStrokeStyle(MERGES.some(m => m.id === choice.id && 'ultimate' in m) ? 2 : 0, 0xc02020);
      box.addAt(back, 0);
      badge.setOrigin(0.5).setPosition(back.x, back.y); y += bh + 5;
    }
    const icon = this.add.image(0, 0, choice.kind === 'heal' ? 'item_gourd' : choice.id).setDisplaySize(32, 32);
    box.add(icon);
    if (wide) { icon.setPosition(cw / 2, y + 16); y += 40; } else icon.setPosition(pad + 17, y + 18);

    place(make(d.title, wide ? 14 : 16, choice.color));
    if (d.sub) place(make(d.sub, wide ? 11 : 12, '#ffffff'));
    if (d.desc) place(make(d.desc, wide ? 11 : 12, '#bbbbbb'));
    if (d.recipes.length) {
      y += 2;
      // 합성명마다 색이 달라 조각 글자를 줄바꿈하며 배치
      const parts = [make('합성:', 10, '#8b8f98'), ...d.recipes.map((r, i) => make(i < d.recipes.length - 1 ? `${r.text} ·` : r.text, 10, r.color))];
      const rows: Phaser.GameObjects.Text[][] = [[]];
      let used = 0;
      for (const p of parts) {
        if (used && used + 4 + p.width > width) { rows.push([]); used = 0; }
        rows[rows.length - 1].push(p); used += (used ? 4 : 0) + p.width;
      }
      for (const row of rows) {
        let x = wide ? (cw - row.reduce((sum, p) => sum + p.width + 4, -4)) / 2 : left;
        for (const p of row) { p.setOrigin(0, 0).setPosition(x, y); x += p.width + 4; }
        y += row[0].height + 2;
      }
    }
    return { box, height: Math.max(y, wide ? 0 : 36) };
  }
}

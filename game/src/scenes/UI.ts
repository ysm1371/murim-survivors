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
import { applyChoice, describe, mergeNumbers, rollChoices, rollReplacement, nameOf, type Choice } from '../systems/growth';
import { isAnyModalOpen } from '../systems/modal';
import { toast } from '../systems/toast';

/** HUD·카드. 전투 카메라 줌과 무관하게 항상 최상단 */
export default class UI extends Phaser.Scene {
  s!: Battle; modal?: Phaser.GameObjects.Container; choices?: Choice[]; refresh!: () => void; release!: () => void;
  banMode = false;
  unlockAt = 0; private lock?: { picks: Phaser.GameObjects.Container; bar: Phaser.GameObjects.Rectangle };
  constructor() { super('ui'); }

  create() {
    this.s = this.scene.get('battle') as Battle;
    this.modal = undefined; this.choices = undefined; this.banMode = false;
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

  close() { this.clear(); this.banMode = false; }

  /** 창만 지움. 다시 그릴 때는 밴 모드를 유지해야 하므로 close()와 분리 */
  private clear() { this.modal?.destroy(); this.modal = undefined; this.lock = undefined; }

  /** 현재 모달 위에 확인창. 뒤쪽 입력은 가림막이 막음 */
  private confirm(message: string, yes: string, onYes: () => void, cw?: number, ch?: number) {
    const k = this.modal!.scaleX, w = cw ?? view.w / settings.uiScale / k, h = ch ?? view.h / settings.uiScale / k;
    const box = this.add.container(0, 0);
    const text = (x: number, y: number, t: string, px: number, color = '#ffffff') =>
      this.add.text(x, y, t, { fontFamily: FONT, resolution: view.res, fontSize: `${px}px`, color, align: 'center', wordWrap: { width: 260, useAdvancedWrap: true } }).setOrigin(0.5);
    const button = (x: number, label: string, fn: () => void) => {
      const b = this.add.nineslice(x, h / 2 + 34, 'ui_button', 0, 220, 80, 20, 20, 20, 20).setScale(0.5);
      this.tap(b, fn);
      box.add([b, text(x, h / 2 + 34, label, 14)]);
    };
    box.add([this.add.rectangle(w / 2, h / 2, w * 3, h * 3, 0x000000, 0.75).setInteractive(),
      this.add.rectangle(w / 2, h / 2, 290, 140, 0x171a1f).setStrokeStyle(2, 0xc9a45c),
      text(w / 2, h / 2 - 28, message, 14, '#ffe28a')]);
    button(w / 2 - 62, yes, () => { box.destroy(); onYes(); });
    button(w / 2 + 62, '취소', () => box.destroy());
    this.modal!.add(box);
  }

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
    this.drawSkills();
  }

  private drawSkills() {
    const k = settings.uiScale, w = view.w / k, h = view.h / k;
    const c = this.modal = this.add.container(0, 0).setDepth(1000);
    const bg = this.add.rectangle(w / 2, h / 2, w * 2, h * 2, 0x07080a, 0.94).setInteractive().once('pointerdown', () => { this.close(); this.s.setPaused(false); });
    c.add(bg);
    // 목록이 화면보다 길면 내용만 줄여 해제 버튼이 잘리지 않게 함
    const body = this.add.container(0, 0); c.add(body);
    const line = (y: number, t: string, color: string) => body.add(this.add.text(w / 2, y, t, { fontFamily: FONT, resolution: view.res, fontSize: '12px', color, align: 'center', wordWrap: { width: w - 24 } }).setOrigin(0.5, 0));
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
      y += (body.list[body.list.length - 1] as Phaser.GameObjects.Text).height + 10;
    }
    if (this.s.runBanned.size) {
      line(y, '[이번 판 비급 금지 — 눌러서 비급 1개로 해제]', '#ff8080'); y += 22;
      [...this.s.runBanned].forEach((id, i, all) => {
        const x = w / 2 + (i % 2 ? 78 : i === all.length - 1 ? 0 : -78), by = y + Math.floor(i / 2) * 38 + 16;
        const b = this.add.nineslice(x, by, 'ui_button', 0, 296, 64, 20, 20, 20, 20).setScale(0.5);
        this.tap(b, () => {
          if (this.s.scrolls < 1) { toast('비급이 부족합니다'); return; }
          this.confirm(`「${nameOf(id)}」 금지를 비급 1개로 해제할까요?`, '해제', () => {
            this.s.scrolls -= 1; this.s.scrollsUsed += 1; this.s.runBanned.delete(id);
            this.clear(); this.drawSkills();
          }, w, h);
        });
        body.add([b, this.add.text(x, by, `✕ ${nameOf(id)}`, { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#fff' }).setOrigin(0.5)]);
      });
      y += Math.ceil(this.s.runBanned.size / 2) * 38;
    }
    const f = Math.min(1, (h - 8) / y);
    body.setScale(f).setX(w / 2 * (1 - f));
  }

  render() {
    this.clear();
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
    const titleH = wide ? 42 : 40, cost = s.runBanCount + 1;
    const canBan = s.scrolls >= cost && this.choices!.some(x => x.kind === 'skill');
    if (!canBan) this.banMode = false;
    const hasBans = s.runBanned.size > 0;
    const rerollH = s.rerolls > 0 || canBan || hasBans ? 48 : 0;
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
    const title = this.add.text(w / 2, top + titleH / 2 - 4, this.banMode ? `금지할 무공 선택 (비급 ${cost} 소모 · 보유 ${s.scrolls})` : `레벨 ${s.level} · 무공 선택  (비급 ${s.scrolls})`, { fontFamily: FONT, resolution: view.res, fontSize: '19px', color: this.banMode ? '#ff8080' : '#ffe28a' }).setOrigin(0.5);
    title.setScale(Math.min(1, (w - 12) / title.width));
    c.add(title);
    const bar = rect(c, w / 2, top + titleH - 5, 120, 3, 0xc9a45c);

    this.choices!.forEach((choice, i) => {
      const x = wide ? w / 2 + (i - (n - 1) / 2) * (cw + gap) : w / 2;
      const y = top + titleH + (wide ? ch / 2 : i * (ch + gap) + ch / 2);
      const merge = choice.kind === 'merge';
      const card = skin(x, y, cw, ch).setTint(merge || choice.kind === 'up' ? 0xffd9a0 : 0xffffff);
      const bannable = this.banMode && choice.kind === 'skill';
      const edge = rect(picks, x, y, cw - 8, ch - 8, 0, 0).setStrokeStyle(merge || bannable ? 3 : 2, bannable ? 0xff4455 : Phaser.Display.Color.HexStringToColor(choice.color).color);
      // 밴에 비급을 써서 합성 비용이 모자라게 된 카드는 선택 불가
      const short = merge && (MERGES.find(m => m.id === choice.id)!.scrollCost ?? 0) > s.scrolls;
      this.tap(card, () => {
        if (this.banMode) {
          if (choice.kind !== 'skill') return;
          this.confirm(`「${nameOf(choice.id)}」을(를) 비급 ${cost}개로 이번 판 금지할까요?`, '금지', () => {
            s.scrolls -= cost; s.scrollsUsed += cost; s.runBanned.add(choice.id); s.runBanCount++;
            this.banMode = false;
            this.choices![i] = rollReplacement(s, new Set(this.choices!.map(x => x.id)));
            this.render();
          }, w, h);
          return;
        }
        if (short) { toast('비급이 부족합니다'); return; }
        applyChoice(s, choice);
        s.pending--; this.close(); this.choices = undefined;
        if (s.pending <= 0) s.setPaused(false);
      });
      const { box, height } = bodies[i];
      picks.add(box.setPosition(x - cw / 2, y - height / 2).setName('body'));
      card.setName('card');
      if (this.banMode ? !bannable : short) for (const o of [card, edge, box]) o.setAlpha(0.35);
    });
    if (rerollH) {
      const y = top + total - 22;
      const button = (x: number, label: string, on: boolean, fn: () => void, tint = 0xffffff) => {
        const b = skin(x, y, hasBans ? 98 : 150, 40).setTint(tint);
        const t = this.add.text(x, y, label, { fontFamily: FONT, resolution: view.res, fontSize: hasBans ? '12px' : '14px', color: '#fff' }).setOrigin(0.5);
        picks.add(t);
        if (on) this.tap(b, fn); else { b.setAlpha(0.4); t.setAlpha(0.4); }
      };
      button(w / 2 - (hasBans ? 104 : 79), `다시 뽑기 (${s.rerolls})`, s.rerolls > 0, () => { s.rerolls--; this.banMode = false; this.choices = rollChoices(s); this.render(); });
      button(w / 2 + (hasBans ? 0 : 79), `비급 밴 (${cost}개)`, canBan, () => { this.banMode = !this.banMode; this.render(); }, this.banMode ? 0xff8080 : 0xffffff);
      if (hasBans) button(w / 2 + 104, `금지 목록 (${s.runBanned.size})`, true, () => this.showRunBans(w, h));
    }
    c.add(picks.setAlpha(0.45));
    this.unlockAt = performance.now() + LOCK;
    this.lock = { picks, bar };
  }

  /** 레벨업 창 위: 이번 판 비급 금지 목록과 해제 (서가 영구 밴은 제외) */
  private showRunBans(w: number, h: number) {
    const s = this.s, ids = [...s.runBanned];
    const box = this.add.container(0, 0), panel = this.add.container(w / 2, h / 2);
    const pw = Math.min(310, w - 16), ph = 100 + ids.length * 40;
    const text = (x: number, y: number, t: string, px: number, color = '#ffffff') =>
      this.add.text(x, y, t, { fontFamily: FONT, resolution: view.res, fontSize: `${px}px`, color }).setOrigin(0.5);
    const button = (x: number, y: number, bw: number, label: string, fn: () => void) => {
      const b = this.add.nineslice(x, y, 'ui_button', 0, bw * 2, 64, 20, 20, 20, 20).setScale(0.5);
      this.tap(b, fn);
      panel.add([b, text(x, y, label, 12)]);
    };
    panel.add([this.add.rectangle(0, 0, pw, ph, 0x171a1f).setStrokeStyle(2, 0xc9a45c),
      text(0, -ph / 2 + 22, `이번 판 비급 금지 목록 (보유 비급 ${s.scrolls})`, 13, '#ffe28a')]);
    ids.forEach((id, i) => {
      const y = -ph / 2 + 60 + i * 40;
      panel.add([this.add.image(-pw / 2 + 24, y, id).setDisplaySize(22, 22),
        text(-pw / 2 + 42, y, nameOf(id), 12).setOrigin(0, 0.5)]);
      button(pw / 2 - 54, y, 90, '해제 (1개)', () => {
        if (s.scrolls < 1) { toast('비급이 부족합니다'); return; }
        this.confirm(`「${nameOf(id)}」 금지를 비급 1개로 해제할까요?`, '해제', () => {
          s.scrolls -= 1; s.scrollsUsed += 1; s.runBanned.delete(id); this.render();
        }, w, h);
      });
    });
    button(0, ph / 2 - 26, 120, '닫기', () => box.destroy());
    // 목록이 길면 패널만 줄여 닫기 버튼이 잘리지 않게 함
    panel.setScale(Math.min(1, (h - 16) / ph));
    box.add([this.add.rectangle(w / 2, h / 2, w * 3, h * 3, 0x000000, 0.75).setInteractive(), panel]);
    this.modal!.add(box);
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

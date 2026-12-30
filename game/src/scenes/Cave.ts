import { heroPortraitKey } from '../systems/costumes';
import { reincView } from './ReincView';
import { isAnyModalOpen } from '../systems/modal';
import Menu, { GOLD } from './Menu';
import TALK from '../data/dialogues.json';
import STAGES from '../data/stages.json';
import META from '../data/meta.json';
import SKILLS from '../data/skills.json';
import { banLimit, load, persist } from '../systems/save';
import { breakCost, breakthrough, breakPoints, freePoints, invest, realmName, resetTraits, tierOf } from '../systems/meta';
import { safeArea, view } from '../systems/screen';
import { gearView } from './GearView';
import { archiveView } from './ArchiveView';
import { syncQuests } from '../systems/quests';
import { toast } from '../systems/toast';
import { activeMaxLevel, mergeLevelOf, realmLuck, realmPlus } from '../systems/levels';
import D from '../data/game.json';

export default class Cave extends Menu {
  view: 'home' | 'realm' | 'mastery' | 'gear' | 'archive' = 'home';
  tab: 'gear' | 'shop' | 'mastery' | 'codex' | 'ban' | 'quest' = 'gear'; pick = ''; page = 0; confirm = ''; note = ''; qt: 'repeat' | 'grow' = 'repeat';
  constructor() { super('panel'); }
  talks: { lines: string[]; done: () => void }[] = []; line = 0;
  init(data: { view?: Cave['view']; tab?: Cave['tab']; chat?: boolean }) {
    Object.assign(this, { view: data.view ?? 'home', tab: data.tab ?? 'gear', pick: '', page: 0, confirm: '', note: '' }); syncQuests();
    const s = load(); this.talks = []; this.line = 0;
    if (!s.prologueSeen) this.talks.push({ lines: TALK.prologue, done: () => { s.prologueSeen = true; } });
    for (const st of STAGES) if (s.cleared.includes(st.id) && !s.talked.includes(st.id))
      this.talks.push({ lines: [TALK.bossClear[st.talk as keyof typeof TALK.bossClear]], done: () => { s.talked.push(st.id); } });
    if (data.chat && !this.talks.length) this.talks.push({ lines: [TALK.caveIdle[Math.floor(Math.random() * TALK.caveIdle.length)]], done: () => {} });
  }

  scrollKey() { return `${this.view}|${this.tab}`; }

  /** 대화창이 떠 있는 동안에는 메뉴를 그리지 않음(겹침 방지). 대화가 끝나면 원래 열려던 메뉴가 열림 */
  draw() {
    if (!this.talks.length) return this[this.view]();
    this.home();
    this.dialogue();
  }

  /** 하단 대화창: 터치로 넘기고, 건너뛰기 가능. 다 보면 저장 */
  dialogue() {
    const tall = this.portrait, a = safeArea(this.scale), from = this.children.length, talk = this.talks[0], cam = this.cameras.main;
    // 세로: 화면 좌표(92vw)로 하단에 배치
    const w = tall ? view.w : this.w, h = tall ? view.h - a.b : this.h, half = tall ? 88 : 64;
    const next = (skip: boolean) => {
      if (!skip && ++this.line < talk.lines.length) return this.redraw();
      talk.done(); persist(); this.talks.shift(); this.line = 0; this.redraw();
    };
    const shade = this.add.rectangle(tall ? 0 : cam.scrollX, tall ? 0 : cam.scrollY, view.w, view.h, 0x000000, 0.35).setOrigin(0).setInteractive();
    let armed = false;
    shade.on('pointerdown', () => { armed = !isAnyModalOpen(); }).on('pointerup', () => { if (armed && !isAnyModalOpen()) next(false); });
    const bw = tall ? w * 0.92 : Math.min(w - 20, 520), y = h - half - 12, up = half - 18;
    this.add.image(w / 2 - bw / 2 + 52, y - half - 48, 'portrait_immortal').setDisplaySize(96, 96);
    this.panel(w / 2, y, bw, half * 2, 0x14100c, 0xc9a45c);
    this.label(w / 2 - bw / 2 + 14, y - up, '무명 선인', 13, '#ffe28a').setOrigin(0, 0.5);
    this.label(w / 2, y, talk.lines[this.line], 14).setWordWrapWidth(bw - 30, true);
    this.label(w / 2, y + up, '▼ 터치해서 계속', 10, '#999');
    this.button(w / 2 + bw / 2 - 48, y - up, 76, 28, '건너뛰기', () => next(true), true, 11);
    if (tall) this.overlay = (this.children.list as Phaser.GameObjects.GameObject[]).slice(from);
  }
  open(view: Cave['view']) {
    if (view === 'home') return void this.scene.start('cave');
    this.talks = []; this.line = 0; // 메뉴를 열면 대화창은 닫음
    Object.assign(this, { view, tab: view === 'archive' ? 'codex' : 'gear', pick: '', page: 0, confirm: '', note: '' });
    this.redraw();
  }
  gear() { gearView(this); }
  archive() { archiveView(this); }

  home() {
    const cam = this.cameras.main;
    if (!this.talks.length) return void this.scene.start('cave');
    const { img } = this.cover('bg_cave', cam.scrollX, cam.scrollY, view.w, view.h);
    if (this.portrait) this.bg.push(img);
  }

  realm() {
    if (this.confirm.startsWith('reinc')) return reincView(this);
    const { w, h, wide } = this, s = load(), max = s.realm >= META.realm.max, cost = breakCost(s.realm), points = freePoints();
    const left = wide ? 14 : 12;
    this.headH = wide ? 82 : 90;
    this.label(w / 2, wide ? 75 : 82, '경지 돌파 · 보스 첫 격파 · 성장 의뢰 · 무공 숙련도로 포인트 획득', 10, '#c9a45c');
    this.icon(wide ? w / 2 : 214, wide ? 36 : 40, heroPortraitKey(), 48, '#c9a45c');
    this.label(left, 20, `경지 ${s.realm}/${META.realm.max}  ${realmName(s.realm)}`, 16, '#ffe28a').setOrigin(0, 0.5);
    this.label(left, 44, max ? `내공 ${s.neigong} · 최고 경지` : `내공 ${s.neigong} / ${cost}`, 12).setOrigin(0, 0.5);
    this.label(left, 62, `남은 특성 포인트 ${points}`, 12, '#8fe3a0').setOrigin(0, 0.5);
    this.button(wide ? w / 2 + 96 : w - 66, wide ? 40 : 56, 110, 36, max ? '최고 경지' : `경지 돌파 (+${breakPoints(s.realm)}P)`, () => {
      if (!breakthrough()) return toast(max ? '이미 최고 경지입니다' : '내공이 부족합니다');
      this.redraw(); toast(`돌파! ${realmName(s.realm)}`, true);
    }, !max && s.neigong >= cost, 13);
    if (!max && s.neigong >= cost) this.add.rectangle(wide ? w / 2 + 96 : w - 66, wide ? 40 : 56, 114, 40).setStrokeStyle(2, 0xffd75a);

    const cw = wide ? 300 : 336;
    // 경지 해방 효과 (특성 포인트 불필요)
    const top = wide ? 84 : 94, U = META.unlock, plus = realmPlus(s.realm);
    const gates = [...U.plus.map(r => [r, '보유 스킬 레벨 +1']), ...META.ban.realms.map(r => [r, '벤 슬롯 +1']), ...U.mergeDown.map(r => [r, '합성 필요 Lv -1']), ...U.maxUp.map(r => [r, '공격 무공 만렙 +1']), ...U.luckUp.map(r => [r, '운 +20%'])] as [number, string][];
    const nextAt = Math.min(...gates.map(g => g[0]).filter(r => r > s.realm));
    const next = Number.isFinite(nextAt) ? `다음 해방: 경지 ${nextAt} (${gates.filter(g => g[0] === nextAt).map(g => g[1]).join(', ')})` : '모든 경지 해방 완료';
    const bw = wide ? 612 : 336;
    this.panel(w / 2, top + 40, bw, 80, 0x171a1f, GOLD);
    this.label(w / 2, top + 12, '경지 해방 효과', 12, '#ffe28a');
    this.label(w / 2, top + 30, `보유 스킬 레벨 +${plus} (무공 만렙 ${activeMaxLevel(s.realm)} · 심법 만렙 5 · 합성 조건 Lv.${mergeLevelOf(s.realm)})${realmLuck(s.realm) > 0 ? ` · 운 +${Math.round(realmLuck(s.realm) * 100)}%` : ''}`, 11);
    this.label(w / 2, top + 47, `비급 벤 슬롯: 사용 ${s.banned.length} / 최대 ${banLimit(s.realm)} (경지 해방 +${banLimit(s.realm) - META.ban.max})`, 11);
    this.label(w / 2, top + 64, next, 10, '#8fe3a0');
    let y = top + 86;
    META.traits.forEach((branch, b) => {
      if (wide && b === 2) y = top + 86;
      const x = wide ? (b < 2 ? w / 2 - 156 : w / 2 + 156) : w / 2;
      this.label(x - cw / 2, y + 7, `◆ ${branch.name}`, 13, '#ffcf6b').setOrigin(0, 0.5);
      y += 18;
      for (const stat of branch.stats) {
        const n = s.traits[stat.id] ?? 0;
        this.panel(x, y + 13, cw, 27);
        this.label(x - cw / 2 + 8, y + 13, `${stat.name} +${+(n * stat.per).toFixed(1)}${stat.unit}  (${n}/${stat.max})`, 12).setOrigin(0, 0.5);
        this.button(x + cw / 2 - 26, y + 13, 48, 25, '+', () => { invest(stat.id); this.redraw(); }, points > 0 && n < stat.max, 18);
        y += 29;
      }
    });
    const by = h - (wide ? 20 : 30);
    this.button(w / 2 - 115, by, 110, wide ? 34 : 42, '특성 초기화(무료)', () => { resetTraits(); this.redraw(); }, true, 13);
    this.button(w / 2, by, 110, wide ? 34 : 42, '윤회 환생', () => { this.confirm = 'reinc'; this.redraw(); }, true, 13);
    this.button(w / 2 + 115, by, 110, wide ? 34 : 42, '닫기', () => this.open('home'));
  }

  mastery(embedded = false) {
    const { w, h, wide } = this, s = load(), M = META.mastery;
    if (!embedded) this.label(w / 2, 18, '무공 숙련도', 17, '#ffe28a');
    const top = embedded ? this.headH + 36 : 80, step = 70, cw = wide ? 306 : (w - 16) / 2;
    SKILLS.forEach((k, i) => {
      const x = w / 2 + (i % 2 ? 1 : -1) * (cw / 2 + 3), y = top + Math.floor(i / 2) * step;
      const pts = s.mastery[k.id] ?? 0, tier = tierOf(pts), next = M.tiers[tier + 1];
      const bonus = !k.act ? (tier ? `효과 +${Math.round((M.passive[tier] - 1) * 100)}%` : '보너스 없음')
        : ['보너스 없음', '피해 +10%', '피해 +10% · 재사용 -10%', '피해 +10% · 재사용 -10% · 타수 +1'][tier];
      const color = [0x9aa0a6, 0x4ecdc4, 0xb57cff, 0xffd166][tier], hex = `#${color.toString(16)}`, left = x - cw / 2 + 28, right = x + cw / 2 - 6;
      this.panel(x, y, cw, step - 6);
      if (tier === 3) this.add.rectangle(x, y, cw - 2, step - 8).setStrokeStyle(2, color);
      this.icon(x - cw / 2 + 14, y - 8, k.id, 22);
      this.fit(this.label(left, y - 20, k.name, 12, '#f4f1ff').setOrigin(0, 0.5), cw - 76);
      this.add.rectangle(right - 17, y - 20, 34, 15, 0x14151a).setStrokeStyle(1.5, color);
      this.label(right - 17, y - 20, M.tiers[tier].name, 10, hex).setOrigin(0.5);
      this.fit(this.label(left, y - 5, k.brief, 10, '#c8c0b0').setOrigin(0, 0.5), cw - 36);
      this.fit(this.label(left, y + 9, bonus, 10, tier === 3 ? '#ffd166' : tier ? '#4ecdc4' : '#8a8d94').setOrigin(0, 0.5), cw - 36);
      const from = M.tiers[tier].at, ratio = next ? Math.min(1, (pts - from) / (next.at - from)) : 1;
      const count = this.label(right, y + 22, next ? `${pts.toLocaleString()} / ${next.at.toLocaleString()}` : 'MAX', 9, next ? '#ffffff' : '#ffd166').setOrigin(1, 0.5);
      const bx = x - cw / 2 + 8, bw = right - count.displayWidth - 6 - bx;
      this.add.rectangle(bx, y + 22, bw, 6, 0x0b0c10).setOrigin(0, 0.5);
      if (ratio > 0) this.add.rectangle(bx, y + 22, bw * ratio, 6, next ? [0x9aa0a6, 0x4ecdc4, 0xb57cff][tier] : 0xffd166).setOrigin(0, 0.5);
    });
    if (!embedded) this.button(w / 2, h - (wide ? 22 : 40), 160, wide ? 34 : 44, '닫기', () => this.open('home'));
  }
}


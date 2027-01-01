import { badge } from '../systems/growth';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import type Cave from './Cave';
import { GOLD, INK } from './Menu';
import { banLimit, load, persist } from '../systems/save';
import { bountyRows, chainRows, claim } from '../systems/quests';
import { nameOf } from '../systems/growth';
import { mergeLevelOf } from '../systems/levels';

export function archiveView(c: Cave) {
  const { w, wide } = c, s = load(), cx = w / 2;
  c.headH = wide ? 62 : 74;
  c.label(cx, wide ? 18 : 24, c.tab === 'quest' ? '의뢰 게시판' : '비급 서가', 18, '#ffe28a');
  c.icon(cx - 78, wide ? 18 : 24, c.tab === 'quest' ? 'ui_scroll' : c.tab === 'ban' ? 'ui_seal' : 'ui_book', 26);
  const tabs = c.tab === 'quest' ? [] : [['mastery', '숙련도'], ['codex', '조합 도감'], ['ban', '비급 벤']] as const;
  tabs.forEach(([id, t], i) => c.button(cx + (i - 1) * 110, wide ? 46 : 58, 104, 30, t, () => { c.tab = id; c.redraw(); }, c.tab === id, 13));
  if (c.tab === 'mastery') c.mastery(true);
  else if (c.tab === 'ban') {
    c.label(cx, wide ? 72 : 90, `벤한 무공은 레벨업 카드에서 제외 · 벤 슬롯 ${s.banned.length}/${banLimit(s.realm, s.reincarnations)}`, 12);
    const top = wide ? 118 : 134, step = 70, cw = wide ? 306 : (w - 16) / 2;
    SKILLS.forEach((k, i) => {
      const x = cx + (i % 2 ? 1 : -1) * (cw / 2 + 3), y = top + Math.floor(i / 2) * step, on = s.banned.includes(k.id), locked = k.id === 'samjae';
      c.button(x, y, cw, step - 6, '', () => {
        if (on) s.banned = s.banned.filter(id => id !== k.id);
        else if (s.banned.length < banLimit(s.realm, s.reincarnations)) s.banned.push(k.id);
        persist(); c.redraw();
      }, !locked && (on || s.banned.length < banLimit(s.realm, s.reincarnations)), 11);
      const left = x - cw / 2 + 32;
      if (on) c.add.rectangle(x, y, cw - 2, step - 8, 0x1c0b0e, 0.94).setStrokeStyle(2.5, 0xb82e2e);
      c.icon(x - cw / 2 + 16, y, k.id, 24);
      if (on) {
        c.add.rectangle(x - cw / 2 + 16, y, 26, 26, 0x0a0506, 0.65);
        c.add.line(0, 0, x - cw / 2 + 4, y + 12, x - cw / 2 + 28, y - 12, 0xff3b3b).setOrigin(0, 0).setLineWidth(2);
      }
      c.fit(c.label(left, y - 15, k.name, 11, on ? '#8d7479' : '#f4f1ff').setOrigin(0, 0.5), cw - 76);
      c.fit(c.label(left, y + 6, `${badge(k)} ${k.brief}`, 10, on ? '#75636a' : '#c8c0b0').setOrigin(0, 0.5), cw - 40);
      const tag = locked ? '기본' : on ? '금지' : '등장 중';
      if (on) c.add.rectangle(x + cw / 2 - 22, y - 17, 34, 17, 0xb82e2e).setAngle(-8);
      c.label(x + cw / 2 - (on ? 22 : 6), on ? y - 17 : y + 20, tag, on ? 11 : 9, on ? '#fff0e8' : '#8fe3a0').setOrigin(on ? 0.5 : 1, 0.5).setAngle(on ? -8 : 0);
    });
  } else if (c.tab === 'quest') {
    const rep = c.qt === 'repeat';
    ([['repeat', '반복 의뢰'], ['grow', '성장 의뢰']] as const).forEach(([id, t], i) => {
      const n = (id === 'repeat' ? bountyRows() : chainRows()).filter(r => r.ready).length;
      c.button(cx + (i ? 66 : -66), wide ? 46 : 58, 124, 30, n ? `${t} (${n})` : t, () => { c.qt = id; c.redraw(); }, c.qt === id || n > 0, 13);
    });
    const rows = rep ? bountyRows() : chainRows();
    rows.forEach((q, i) => {
      const x = wide ? cx + (i % 2 ? 158 : -158) : cx, y = (wide ? 100 : 124) + (wide ? Math.floor(i / 2) : i) * (wide ? 70 : 74);
      c.panel(x, y, 310, wide ? 64 : 68, 0x171a1f, q.ready ? GOLD : INK);
      c.label(x - 145, y - 20, q.name, 13, '#ffe28a').setOrigin(0, 0.5);
      if (q.reinc) c.label(x + 145, y - 20, '[환생]', 11, '#d4b8ff').setOrigin(1, 0.5);
      c.label(x - 145, y, `${q.info} · ${q.n}/${q.goal}`, 11).setOrigin(0, 0.5);
      c.label(x - 145, y + 19, `은자 ${q.silver} · 강화석 ${q.stones} · 내공 ${q.neigong}`, 11, '#8fe3a0').setOrigin(0, 0.5);
      c.button(x + 112, y + 2, 68, 34, q.claimed ? '완료' : q.ready ? '수령' : '진행', () => { claim(q.key, rep); c.redraw(); }, q.ready, 12);
    });
  } else {
    // 11종 전체를 2열 그리드로 표시 (스크롤). 행 높이는 두 카드 중 긴 쪽에 맞춤
    const cw = wide ? 306 : (w - 16) / 2, tw = cw - 16;
    let top = wide ? 74 : 92, tall = 0, row: { x: number; done: boolean; parts: Phaser.GameObjects.Text[] }[] = [];
    MERGES.forEach((m, i) => {
      const col = i % 2, x = cx + (col ? 1 : -1) * (cw / 2 + 3), left = x - cw / 2 + 8, done = s.codex.includes(m.id);
      const inner = m.mats.filter(id => !SKILLS.find(k => k.id === id)!.act).map(nameOf);
      const parts: Phaser.GameObjects.Text[] = [];
      let dy = 44;
      const add = (text: string, size: number, color: string) => {
        const o = c.label(left, top + dy, text, size, color).setOrigin(0).setAlign('left').setWordWrapWidth(tw, true);
        parts.push(o); dy += o.height + 3;
      };
      parts.push(c.fit(c.label(left + 34, top + 16, m.name, 13, done ? '#ffe28a' : '#ddd').setOrigin(0, 0.5), tw - 34));
      parts.push(c.label(left + 34, top + 31, done ? '달성' : '미달성', 10, done ? '#8fe3a0' : '#777b85').setOrigin(0, 0.5));
      add(`${m.mats.map(nameOf).join(' + ')} (각 Lv.${mergeLevelOf(s.realm)})${m.ultimate ? ' · 궁극기(판당 2종) · 비급 1 필요' : m.scrollCost ? ' · 비급 1 필요' : ''}`, 10, '#bbc');
      add(`${badge(m)} ${m.desc}`, 10, '#eee8da');
      if (inner.length) add(`${inner.join('·')} 효과 내장`, 10, '#8fe3a0');
      tall = Math.max(tall, dy + 5); row.push({ x, done, parts });
      if (col || i === MERGES.length - 1) {
        row.forEach((card, j) => {
          c.panel(card.x, top + tall / 2, cw, tall, 0x171a1f, card.done ? GOLD : INK);
          card.parts.forEach(o => c.children.bringToTop(o));
          c.icon(card.x - cw / 2 + 24, top + 22, MERGES[i - row.length + 1 + j].id, 28);
        });
        top += tall + 6; tall = 0; row = [];
      }
    });
  }
  c.button(cx, c.h - 28, 160, 36, '닫기', () => c.open('home'));
}

import { heroPortraitKey } from '../systems/costumes';
import { canUnlock, COSTUMES, owned, wear } from '../systems/costumes';
import { isAnyModalOpen } from '../systems/modal';
import I from '../data/items.json';
import { isTablet } from '../systems/deviceProfile';
import type Cave from './Cave';
import { GOLD, INK } from './Menu';
import { sfx } from '../systems/audio';
import { toast } from '../systems/toast';
import { load, type Item, type SlotId } from '../systems/save';
import { bulkTargets, buyBox, buyElixir, elixirPrice, ELIXIR_GROWTH, buyHonwondan, buyStone, enhance, enhanceCost, enhanceRate, equippedItem, isEquipped, itemName, salvage, salvageLow, slotOf, iconOfItem, templateOf, statText, toggleEquip } from '../systems/items';

const colorOf = (it: Item) => I.grades[it.grade].color;
const hex = (c: string) => parseInt(c.slice(1), 16);

export function gearView(c: Cave) {
  // 태블릿은 세로 공간이 넓어 한 쪽에 더 많이 표시
  const PAGE = isTablet() ? 8 : 5;
  const { w, wide } = c, s = load(), cx = w / 2;
  c.headH = wide ? 82 : 96;
  c.icon(wide ? 40 : 36, 40, heroPortraitKey(), 48, '#c9a45c');
  c.label(cx, wide ? 18 : 24, '장비·상점', 18, '#ffe28a');
  c.label(cx, wide ? 38 : 48, `은자 ${s.silver} · 강화석 ${s.stones}`, 12);
  const tabs: [string, 'gear' | 'shop'][] = [['장비', 'gear'], ['상점', 'shop'], ['의복', 'costume' as any]];
  tabs.forEach(([t, id], i) => c.button(cx + (i - 1) * 110, wide ? 64 : 78, 104, 30, t, () => { c.tab = id; c.note = ''; c.redraw(); }, c.tab === id, 13));
  if (c.tab === 'shop') return shop(c);
  if (c.tab === ('costume' as any)) {
    const top = wide ? 100 : 130, step = Math.min(82, (c.h - 56 - top) / 5);
    COSTUMES.forEach((k, i) => {
      const y = top + i * step, has = owned(k.id), on = s.costumes.equipped === k.id;
      c.panel(cx, y, 340, step - 4);
      c.icon(cx - 148, y, k.id === 'default' ? 'portrait_hero' : `portrait_${k.id}`, Math.min(40, step - 8));
      c.label(cx - 122, y - 8, `${k.name}${s.costumes.look === k.id ? ' [외형]' : ''}`, 12).setOrigin(0, 0.5);
      c.label(cx - 122, y + 8, has ? k.desc : `${k.need}${k.price ? ` · ${k.price}은` : ''}`, 9, '#8fe3a0').setOrigin(0, 0.5);
      c.button(cx + 92, y, 60, 30, on ? '착용' : has ? '장착' : '해금', () => { wear(k.id); c.redraw(); }, !on && (has || canUnlock(k.id)), 11);
      c.button(cx + 142, y, 36, 30, '외형', () => { wear(k.id, true); c.redraw(); }, has, 10);
    });
    c.button(cx, c.h - 28, 160, 36, '닫기', () => c.open('home'));
    return;
  }

  // 왼쪽(세로 화면에선 위): 장착 4칸 + 선택 장비
  const L = wide ? w / 2 - 160 : cx, top = wide ? 108 : 124, gap = wide ? 46 : 52;
  I.slots.forEach((slot, i) => {
    const x = L + (i % 2 - 0.5) * 156, y = top + Math.floor(i / 2) * gap, it = equippedItem(slot.id as SlotId);
    const r = c.panel(x, y, 150, gap - 4, 0x171a1f, it ? hex(colorOf(it)) : INK);
    c.icon(x - 56, y, it ? iconOfItem(it) : slot.icon, 28, it ? colorOf(it) : '#3b3f46');
    c.label(x - 38, y - 10, `${slot.label} · ${slot.statName}`, 12).setOrigin(0, 0.5);
    c.label(x - 38, y + 9, it ? statText(it) : '비어 있음', 11, it ? colorOf(it) : '#777b85').setOrigin(0, 0.5);
    if (it) r.setInteractive().on('pointerup', () => { if (c.dragged || isAnyModalOpen()) return; c.pick = it.uid; c.redraw(); });
  });

  const dy = wide ? 232 : 272, it = s.equipment.find(i => i.uid === c.pick);
  c.panel(L, dy, 310, wide ? 110 : 116);
  if (!it) c.label(L, dy, c.note || '장비를 눌러 선택하세요\n보스를 처치하거나 상점에서 얻습니다', 12, '#aab');
  else {
    const slot = slotOf(it.slot), unique = it.grade >= I.uniqueGrade;
    c.fit(c.label(L, dy - 40, `[${I.grades[it.grade].name}] ${itemName(it)}`, 13, colorOf(it)), 298);
    c.label(L, dy - 20, `${slot.label} · ${statText(it)}`, 12);
    c.label(L, dy, unique ? `고유: ${templateOf(it.slot, it.grade, it.tpl).uniqueDesc}` : '고유 효과 없음 (귀물 이상)', 11, unique ? '#c9a6ff' : '#777b85');
    const max = it.level >= I.enhance.max, on = isEquipped(it);
    c.button(L - 102, dy + 32, 96, 34, on ? '해제' : '장착', () => { toggleEquip(it); c.redraw(); }, true, 12);
    c.button(L, dy + 32, 96, 34, max ? '최대 강화' : `강화 ${enhanceRate(it)}%\n강화석 ${enhanceCost(it)}`, () => {
      const result = enhance(it);
      c.redraw();
      if (result === 'fail') { sfx('fail'); toast('강화에 실패했습니다 (장비 유지)'); }
      else if (result === 'ok') { sfx('level'); toast(`강화 성공! +${it.level}`, true); }
    }, !max && s.stones >= enhanceCost(it), 11);
    const risky = it.level > 0 || unique;
    c.button(L + 102, dy + 32, 96, 34, c.confirm === it.uid ? '한 번 더' : `분해 +${I.grades[it.grade].salvage}`, () => {
      if (risky && c.confirm !== it.uid) { c.confirm = it.uid; c.redraw(); return; }
      salvage(it); c.pick = ''; c.confirm = ''; c.redraw();
    }, !on, 12);
  }

  // 오른쪽(세로 화면에선 아래): 보유 목록
  const R = wide ? w / 2 + 160 : cx, ly = wide ? 100 : 358, row = wide ? 34 : 36;
  const list = [...s.equipment].sort((a, b) => b.grade - a.grade || b.level - a.level);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  c.page = Math.min(c.page, pages - 1);
  if (!list.length) c.label(R, ly + row * 2, '보유한 장비가 없습니다', 12, '#777b85');
  list.slice(c.page * PAGE, (c.page + 1) * PAGE).forEach((e, i) => {
    const y = ly + i * row, slot = slotOf(e.slot);
    const r = c.panel(R, y, 310, row - 3, c.pick === e.uid ? 0x2a2414 : 0x171a1f, c.pick === e.uid ? GOLD : INK).setInteractive();
    c.icon(R - 138, y, iconOfItem(e), 26, colorOf(e));
    c.fit(c.label(R - 120, y, `${isEquipped(e) ? '[착] ' : ''}${itemName(e)}`, 12, colorOf(e)).setOrigin(0, 0.5), 180);
    c.label(R + 145, y, statText(e), 11).setOrigin(1, 0.5);
    r.on('pointerup', () => { if (c.dragged || isAnyModalOpen()) return; c.pick = e.uid; c.confirm = ''; c.redraw(); });
  });
  const py = ly + PAGE * row - (wide ? 4 : 0);
  c.button(R - 110, py, 76, 28, '이전', () => { c.page--; c.redraw(); }, c.page > 0, 12);
  c.label(R, py, `${c.page + 1} / ${pages} (${list.length}개)`, 11);
  c.button(R + 110, py, 76, 28, '다음', () => { c.page++; c.redraw(); }, c.page < pages - 1, 12);

  // 일괄 분해는 목록 아래(스크롤 본문)에 두어 닫기와 겹치지 않게 함
  const n = bulkTargets().length, by = py + 38;
  c.button(wide ? R : cx, by, 260, 36, c.confirm === 'bulk' ? `${n}개 분해: 한 번 더 누르기` : `범품·명품 일괄 분해 (${n})`, () => {
    if (c.confirm !== 'bulk') { c.confirm = 'bulk'; c.redraw(); return; }
    salvageLow(); c.confirm = ''; c.pick = ''; c.redraw();
  }, n > 0, 13);
  c.button(cx, c.h - 28, 160, 36, '닫기', () => c.open('home'));
}

function shop(c: Cave) {
  const { w, wide } = c, s = load(), cx = w / 2;
  const offer = (x: number, y: number, title: string, desc: string, price: number, buy: () => void, ok = true) => {
    c.panel(x, y, 300, 120);
    c.icon(x - 120, y - 30, title === '강화석' ? 'ui_stone' : title.startsWith('혼원단') ? 'item_honwondan' : 'ui_box', 32);
    c.label(x, y - 36, title, 15, '#ffe28a');
    c.label(x, y - 10, desc, 11, '#bbc');
    c.button(x, y + 30, 180, 36, `은자 ${price}`, () => { buy(); c.redraw(); }, ok && s.silver >= price, 13);
  };
  offer(wide ? cx - 158 : cx, wide ? 160 : 180, '장비 상자', '무작위 부위·등급의 장비 1개', I.shop.box, () => {
    const it = buyBox();
    if (it) c.note = `획득: [${I.grades[it.grade].name}] ${itemName(it)} (${statText(it)})`;
  });
  offer(wide ? cx + 158 : cx, wide ? 160 : 316, '강화석', '장비 강화에 사용 (1개)', I.shop.stone, () => { if (buyStone()) c.note = '강화석 1개를 얻었습니다'; });
  const hw = I.honwondan;
  offer(cx, wide ? 290 : 452, '혼원단 (부활 영약)', `쓰러지면 체력 55%로 부활 (1판 1회)\n보유 ${s.honwondan} / ${hw.max}`, hw.price, () => { if (buyHonwondan()) c.note = '혼원단을 얻었습니다'; }, s.honwondan < hw.max);
  c.label(cx, wide ? 365 : 530, c.note, 12, '#8fe3a0').setWordWrapWidth(320);
  const top = wide ? 400 : 575;
  c.label(cx, top, '영단 — 내공 단약', 15, '#e8c478');
  I.elixirs.forEach((e, i) => {
    const x = wide ? cx + [-158, 158, 0][i] : cx, y = top + 75 + (wide ? (i > 1 ? 130 : 0) : i * 128);
    const n = s.elixirBought[e.id] ?? 0, price = elixirPrice(e, n), open = s.reincarnations >= e.reinc;
    c.panel(x, y, 300, 120);
    c.icon(x - 120, y - 30, `item_${e.id}`, 32);
    c.label(x, y - 36, e.name, 15, '#ffe28a');
    c.label(x, y - 14, `내공 +${e.neigong}`, 12, '#bbc');
    c.label(x, y + 4, `약독 ${n}중첩 (+${Math.round((Math.pow(ELIXIR_GROWTH, n) - 1) * 100)}%)`, 11, '#c99');
    c.button(x, y + 34, 200, 32, open ? `은자 ${price}` : `환생 ${e.reinc}회 필요`, () => {
      if (buyElixir(e.id)) { sfx('level'); toast(`내공 +${e.neigong} 획득!`); }
      c.redraw();
    }, open && s.silver >= price, 13);
  });
  c.button(cx, c.h - 28, 160, 36, '닫기', () => c.open('home'));
}

import type Cave from './Cave';
import { load } from '../systems/save';
import { karmaFor, reincarnate, REINC_REALM } from '../systems/meta';
import { sfx } from '../systems/audio';
import { toast } from '../systems/toast';

/** 윤회 환생: 안내 → [환생하기] → [정말 윤회] 2단계 확인 */
export function reincView(c: Cave) {
  const { w, h } = c, s = load(), cx = w / 2, g = karmaFor(s.realm), k = s.karma + g, sure = c.confirm === 'reinc2';
  c.headH = 90;
  c.icon(cx, 36, 'ui_reincarnation', 48, '#c9a45c');
  c.label(cx, 74, `윤회 환생 · ${s.reincarnations}회 (원기 ${s.karma})`, 15, '#ffe28a');
  const text = !g ? `경지 ${REINC_REALM}단계(절정 원만) 도달 시 해금` :
    `[유지] 장비·강화, 은자, 강화석, 혼원단,\n숙련도, 의뢰, 지역, 비급 벤\n\n[초기화] 경지(삼류 초입), 내공, 특성,\n영단 약독(가격 원상 복구)\n\n[획득] 윤회 원기 +${g} → 총 ${k}\n모든 피해 +${k * 8}% · 내공 +${k * 20}%\n은자 +${k * 15}% · 시작 특성 ${Math.min(30, k * 2)}P`;
  c.label(cx, 180, text, 12).setWordWrapWidth(320);
  if (g) c.button(cx, 290, 250, 42, sure ? '정말 윤회하시겠습니까?' : '환생하기', () => {
    if (!sure) { c.confirm = 'reinc2'; c.redraw(); return; }
    if (!reincarnate()) return;
    c.confirm = ''; sfx('revive'); c.cameras.main.flash(1200, 255, 220, 120); c.cameras.main.shake(700, 0.008);
    toast('윤회! 삼류 초입에서 다시 시작합니다', true); c.redraw();
  }, true, 14);
  c.button(cx, h - 28, 160, 36, '닫기', () => { c.confirm = ''; c.redraw(); });
}

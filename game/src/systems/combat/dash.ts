// 대시와 대시 진화(비영검무): Battle.dash()가 위임
import Phaser from 'phaser';
import D from '../../data/game.json';
import MERGES from '../../data/merges.json';
import type Battle from '../../scenes/Battle';
import type { Sprite } from '../../scenes/Battle';
import type { Owned } from '../growth';
import { playMeteorFlash, sfx } from '../audio';
import { dashCooldown } from '../cooldown';
import { lookTint, skin } from '../costumes';
import { fx, hit } from '../damage';
import { onCast } from '../gear';
import { bodyY } from '../ground';
import { mergeStats } from '../levels';
import { relicMove } from '../relics';

/** 비영검무 검기 이펙트 확대 비율 (판정 확대에 맞춤) */
const FLASH_FX = 1.28;
/** 비영검무 칼날 모양(표시 전용, 판정과 무관): 전체 크기, 두께 축, 투명도 */
const BLADE = { size: 0.78, thin: 0.72, alpha: 0.74 };

export function dash(s: Battle) {
  if (s.dashCd > 0) { if (s.dashCd <= 0.15) s.dashBuf = 0.15; return; }
  sfx('move');
  relicMove(s);
  const flash = s.owned.find(o => o.id === 'meteor_flash');
  s.dashMax = dashCooldown(s);
  s.tally.move++; s.dashCd = s.dashMax; s.ghost = D.player.dashInvuln; s.dashT = 0.15; s.dashBuf = 0;
  s.invuln = Math.max(s.invuln, D.player.dashInvuln);
  if (flash) { flashSlash(s, flash); onCast(s); }
  for (let i = 0; i < (flash ? 0 : 3); i++) s.later(i * 0.05, () => {
    const g = s.add.image(s.hero.x, s.hero.y, s.hero.texture.key, s.hero.frame.name)
      .setFlipX(s.hero.flipX).setAlpha(0.35).setTint(lookTint()).setDepth(s.hero.depth - 0.001);
    s.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() });
  });
}
/** 유성일섬: 대시 경로와 주변에 광역 피해 + 출혈·경직 */
function flashSlash(s: Battle, o: Owned) {
  playMeteorFlash();
  const m = MERGES.find(m => m.id === 'meteor_flash')!, st = mergeStats(m, o, s.mastery[m.id].hits), len = D.player.dashDistance * 1.45, a = s.face.angle(), x0 = s.hero.x, y0 = s.hero.y;
  const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
  slashCombo(s, a, st.damage, st.area);
  // 쾌검 잔선: 판정 폭(반폭 62px) 안쪽에 얇은 3줄
  const half = 62 * st.area * s.stats.area;
  for (const [side, w, color] of [[-0.8, 1.5, 0x9fe4ff], [0, 2, 0xffffff], [0.8, 1.5, 0x9fe4ff]]) {
    const line = s.add.rectangle(x0 - Math.sin(a) * half * side, y0 + Math.cos(a) * half * side, len, w, color)
      .setOrigin(0, 0.5).setRotation(a).setBlendMode('ADD').setDepth(6).setAlpha(0.8);
    s.tweens.add({ targets: line, alpha: 0, duration: 160, onComplete: () => line.destroy() });
  }
  for (const f of [...s.foes.getChildren()] as Sprite[]) {
    const k = Phaser.Math.Clamp(((f.x - x0) * dx + (bodyY(f) - y0) * dy) / (len * len), 0, 1);
    if (Phaser.Math.Distance.Between(x0 + dx * k, y0 + dy * k, f.x, bodyY(f)) > 62 * st.area * s.stats.area) continue;
    if (!f.getData('boss') && !f.getData('prop') && !f.getData('dummy')) f.setData({ kb: 0.12, kx: Math.cos(a), ky: Math.sin(a), kv: 200 });
    f.setData({ burn: 2, burnDps: st.damage * 0.2, burnSrc: m.id });
    hit(s, f, st.damage, m.id);
  }
  // 추가 검기: 경로를 따라 시간차로 다시 베기 (피해는 extra 배)
  for (let i = 1; i < st.count; i++) s.later(0.16 + i * 0.1, () => {
    const t = i / st.count, x = x0 + dx * t, y = y0 + dy * t;
    const k = 0.9 * FLASH_FX * st.area * s.stats.area * BLADE.size;
    fx(s, 'double-slash', x, y).setOrigin(0.46, 0.56).setRotation(a + (i % 2 ? 0.5 : -0.5)).setScale(k, k * BLADE.thin).setDepth(6).setAlpha(BLADE.alpha);
    for (const f of [...s.foes.getChildren()] as Sprite[])
      if (Phaser.Math.Distance.Between(x, y, f.x, bodyY(f)) <= 74 * st.area * s.stats.area + 12) hit(s, f, st.damage * m.extra!, m.id);
  });
}
/** 잔상 3개가 순서대로 베고, 대시 끝에서 청·홍 교차베기 + 광역 마무리 */
function slashCombo(s: Battle, a: number, damage: number, grow: number) {
  const flip = Math.cos(a) < 0;
  const cut = (name: 'sword-slash' | 'double-slash', x: number, y: number, rot: number, size: number, ox: number, oy: number) => {
    const k = size * FLASH_FX * s.stats.area * BLADE.size;
    fx(s, name, x, y).setOrigin(ox, oy).setRotation(rot).setScale(k, k * BLADE.thin).setFlipX(flip).setDepth(6).setAlpha(BLADE.alpha);
  };
  const poses: [string, number][] = [[skin('hero_dash'), 1], [skin('hero_run'), 0], [skin('hero_jump'), 2]];
  poses.forEach(([tex, frame], i) => s.later(i * 0.04, () => {
    const { x, y } = s.hero;
    const g = s.add.image(x, y, tex, frame).setFlipX(flip).setAngle((i - 1) * 14).setAlpha(0.55).setTint(lookTint()).setDepth(s.hero.depth - 0.001);
    s.tweens.add({ targets: g, alpha: 0, delay: 80, duration: 220, onComplete: () => g.destroy() });
    cut('sword-slash', x, y, a * 0.25 + [-0.6, 0.7, -0.15][i], 0.8, 0.48, 0.53);
  }));
  s.later(0.16, () => {
    const { x, y } = s.hero;
    s.swing(a);
    cut('sword-slash', x, y, 0.75, 1.15, 0.48, 0.53);
    cut('double-slash', x, y, 0, 1.25, 0.46, 0.56);
    s.cameras.main.shake(60, 0.0018);
    for (const f of [...s.foes.getChildren()] as Sprite[])
      if (Phaser.Math.Distance.Between(x, y, f.x, bodyY(f)) <= 84 * grow * s.stats.area + 12) hit(s, f, damage * 0.6, 'meteor_flash');
  });
}

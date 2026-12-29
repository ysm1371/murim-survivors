import { maxLv } from './levels';
import { SCROLL_MAX } from './scroll';
import { mode } from './levels';
import { load } from './save';
import { isAnyModalOpen } from './modal';
import Phaser from 'phaser';
import D from '../data/game.json';
import STAGES from '../data/stages.json';
import { bossOf } from './boss';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import type Battle from '../scenes/Battle';
import { FONT, safeArea, view } from './screen';
import { settings } from './settings';
import { needXp } from './growth';
import { cooldownOf } from './weapons';
import { iceStatus } from './stages/icePlains';

export function createHud(ui: Phaser.Scene, s: Battle) {
  const band = ui.add.rectangle(0, 0, 10, 28, 0x000000, 0.45).setOrigin(0);
  const top = ui.add.text(8, 10, '', { fontFamily: FONT, resolution: view.res, fontSize: '13px', color: '#fff', stroke: '#000', strokeThickness: 3 });
  const bossName = ui.add.text(0, 0, bossOf(s.stage).name, { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ff8080' }).setOrigin(0.5).setVisible(false);
  const buff = ui.add.text(8, 116, '', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ff6070', stroke: '#000', strokeThickness: 3 });
  const g = ui.add.graphics().setDepth(2);
  const badge = ui.add.text(0, 0, '무한 생존', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ffe28a', backgroundColor: '#7a1f2bee', padding: { x: 6, y: 2 } }).setOrigin(0.5).setDepth(3).setVisible(false);
  const wave = ui.add.text(0, 0, '압박 웨이브', { fontFamily: FONT, resolution: view.res, fontSize: '15px', color: '#ffb060', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setVisible(false);
  const raid = ui.add.text(0, 0, '적 대군 습격!', { fontFamily: FONT, resolution: view.res, fontSize: '20px', color: '#ffe28a', backgroundColor: '#7a1f2bee', padding: { x: 14, y: 5 } }).setOrigin(0.5).setDepth(4).setVisible(false);
  const slots = Array.from({ length: D.growth.slots + D.growth.passiveSlots }, (_, i) => {
    const p = i >= D.growth.slots, x = 26 + (p ? i - D.growth.slots : i) * 42, y = p ? 92 : 50;
    ui.add.nineslice(x, y, 'ui_button', 0, 80, 80, 20, 20, 20, 20).setScale(0.5).setInteractive().on('pointerdown', () => { if (!isAnyModalOpen()) (ui as any).showSkills(); });
    return {
      x, y,
      icon: ui.add.image(x, y, 'samjae').setDepth(1).setVisible(false),
      label: ui.add.text(x + 17, y + 17, '', { fontFamily: FONT, resolution: view.res, fontSize: '9px', color: '#fff', backgroundColor: '#000c', padding: { x: 2, y: 0 } }).setOrigin(1).setDepth(3),
    };
  });
  const button = (r: number, label: string, fn: () => void) => {
    const c = ui.add.image(0, 0, 'ui_circle').setDisplaySize(r * 2 + 6, r * 2 + 6).setInteractive();
    const t = ui.add.text(0, 0, label, { fontFamily: FONT, resolution: view.res, fontSize: `${r > 24 ? 16 : 13}px`, color: '#fff' }).setOrigin(0.5);
    c.on('pointerdown', () => { if (!s.paused && !s.over && !isAnyModalOpen()) fn(); });
    return { c, t, at: (x: number, y: number) => { c.setPosition(x, y).setAlpha(settings.btnAlpha); t.setPosition(x, y).setAlpha(Math.max(0.6, settings.btnAlpha)); } };
  };
  const dash = button(28, '대시', () => s.dash()), jump = button(28, '점프', () => s.jump());
  const speed = button(20, '1x', () => { s.cycleSpeed(); speed.t.setText(`${s.speed}x`); });
  const aim = button(20, '자동', () => { s.controls.manual = !s.controls.manual; aim.t.setText(s.controls.manual ? '수동' : '자동'); });

  const warnIcon = ui.add.image(0, 0, 'ui_oni').setScale(2).setVisible(false);
  const warnText = ui.add.text(0, 0, '보스 출현', { fontFamily: FONT, resolution: view.res, fontSize: '18px', color: '#ff5a5a', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setVisible(false);
  const despText = ui.add.text(0, 0, '백야가 절대영도 서리폭풍을 일으킵니다!\n화로로 피하십시오!', { fontFamily: FONT, resolution: view.res, fontSize: '15px', align: 'center', color: '#dff6ff', backgroundColor: '#06223fcc', padding: { x: 10, y: 8 }, stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(5).setVisible(false);
  const seaText = ui.add.text(0, 0, '혈전 마장이 혈해 대폭발을 일으킵니다!', { fontFamily: FONT, resolution: view.res, fontSize: '14px', align: 'center', color: '#ffd0d0', backgroundColor: '#3f060ccc', padding: { x: 10, y: 8 }, stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(5).setVisible(false);
  const bossFrame = ui.add.nineslice(0, 0, 'ui_bar', 0, 420, 32, 16, 16, 16, 16).setScale(0.5).setVisible(false).setDepth(1);
  g.setDepth(2);
  const area = () => { const a = safeArea(ui.scale), k = settings.uiScale; return { w: a.w / k, h: a.h / k }; };
  const layout = () => {
    const { w, h } = area(), wide = w > h;
    dash.at(w - 55, h - 75); jump.at(w - 122, h - 42);
    const top = wide ? (s.training ? 180 : 110) : 140;
    speed.at(w - 28, top); aim.at(w - 28, top + 46);
    const a = safeArea(ui.scale), k = settings.uiScale;
    band.setPosition(-a.l / k, -a.t / k).setSize(view.w / k, a.t / k + 28);
    bossName.setPosition(w / 2, wide ? 46 : 124);
    badge.setPosition(w / 2, wide ? 52 : 90);
    bossFrame.setPosition(w / 2, bossName.y + 13);
  };
  const pill = ui.add.image(0, 19, 'item_honwondan').setDisplaySize(22, 22).setDepth(1);
  const scIcon = ui.add.image(0, 0, 'item_secret_scroll').setDisplaySize(18, 18).setDepth(1);
  const scText = ui.add.text(0, 0, '', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ffd35a', stroke: '#000', strokeThickness: 3 }).setDepth(1);
  const draw = () => {
    const { w, h } = area(), sec = Math.floor(s.time_);
    top.setText(`Lv.${s.level}${s.level >= maxLv() ? ' (MAX)' : ''}  ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}  처치 ${s.kills}  은자 ${Math.floor(s.silver)}${s.boss ? '  · 보스전' : ''}${mode.sura ? '  [수라]' : ''}`);
    pill.setVisible(!s.honwonUsed && load().honwondan > 0);
    // 비급은 상단 바에서 혼원단(없으면 상태 글자) 오른쪽. 우측 상단 DOM 버튼을 피해 자리가 모자라면 글자를 줄임
    const sa = safeArea(ui.scale), us = settings.uiScale, gear = document.getElementById('gear')?.getBoundingClientRect();
    const limit = gear?.width ? Math.min(w - 4, (gear.left * view.w / window.innerWidth - sa.l) / us - 4) : w - 4;
    const room = () => limit - top.x - (pill.visible ? 28 : 8) - 21 - scText.width;
    scText.setText(`비급 ${s.scrolls}/${SCROLL_MAX}`);
    if (room() < top.width * 0.85) scText.setText(`${s.scrolls}/${SCROLL_MAX}`);
    top.setScale(Math.min(1, room() / top.width));
    const y = 19;
    pill.setPosition(top.x + top.displayWidth + 14, y);
    const sx = pill.visible ? pill.x + 15 : top.x + top.displayWidth + 8;
    scIcon.setPosition(sx + 9, y); scText.setPosition(sx + 21, y - scText.height / 2);
    const orb = STAGES.find(x => x.id === s.stage)!.orb;
    buff.setColor(s.ice ? '#9fe0ff' : '#ff6070').setText(s.ice ? iceStatus(s) : s.buff > 0 && orb ? `혈기 ${Math.ceil(s.buff)}초 (피해+${Math.round(orb.dmg * 100)}%·공속+${Math.round(orb.atkSpeed * 100)}%)` : '');
    raid.setVisible(s.time_ < s.raidWarn).setPosition(w / 2, h * (w > h ? 0.2 : 0.23));
    const a = safeArea(ui.scale), k = settings.uiScale, full = view.w / k, x0 = -a.l / k;
    g.clear().fillStyle(0x222233).fillRect(x0, -a.t / k, full, 6).fillStyle(s.level >= maxLv() ? 0xffd35a : 0x5ad1ff).fillRect(x0, -a.t / k, full * s.xp / needXp(s.level), 6);
    const pie = (x: number, y: number, r: number, ratio: number) => {
      if (ratio <= 0) return;
      g.fillStyle(0x000000, 0.65).slice(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(ratio, 0.999), false).fillPath();
    };
    slots.forEach((u, i) => {
      const p = i >= D.growth.slots, o = s.owned.filter(o => (SKILLS.some(k => k.id === o.id && !k.act)) === p)[p ? i - D.growth.slots : i];
      u.icon.setVisible(!!o);
      u.label.setVisible(!!o);
      if (!o) return;
      const m = MERGES.find(m => m.id === o.id), k = m ?? SKILLS.find(k => k.id === o.id)!;
      u.icon.setTexture(o.id, 0);
      u.label.setText(m ? `★${o.level}` : `Lv.${o.level}`).setColor(m ? '#ffd35a' : '#fff');
      if (m) g.lineStyle(2, 0xffd35a).strokeRect(u.x - 19, u.y - 19, 38, 38);
      if (k.cooldown && o.id !== 'meteor_flash' && o.id !== 'samjae_array') pie(u.x, u.y, 17, o.cd / cooldownOf(s, o.id));
    });
    pie(w - 55, h - 75, 28, s.dashCd / s.dashMax);
    pie(w - 122, h - 42, 28, s.jumpCd / (D.player.jumpCooldown * s.cdMult));
    const warn = s.time_ < s.bossWarn && Math.floor(s.time_ * 6) % 3 !== 0;
    warnIcon.setVisible(warn).setPosition(w / 2, h * 0.3); warnText.setVisible(warn).setPosition(w / 2, h * 0.3 + 46);
    // 예고 1.2초 + 폭풍 초반까지 배너 유지
    despText.setVisible(!!s.ice && (s.ice.despWait > 0 || s.ice.desp > 2.2)).setPosition(w / 2, h * 0.42);
    const b = s.boss;
    // 화면 중앙은 주인공 자리라 백야 배너와 같은 높이에 띄움
    seaText.setVisible(!!b?.active && s.time_ < (b.getData('bannerTill') ?? 0)).setPosition(w / 2, h * 0.42);
    // 가로 화면에서 보스가 있으면 이름·체력바(y 39~67) 아래로 내림
    badge.setVisible(s.endless);
    if (w > h) badge.y = b?.active ? 80 : 52;
    wave.setVisible(s.time_ < s.waveWarn && !raid.visible).setPosition(w / 2, h * (w > h ? 0.2 : 0.23));
    bossName.setText(b?.getData('name') ?? bossOf(s.stage).name).setVisible(!!b?.active);
    bossFrame.setVisible(!!b?.active);
    if (b?.active) g.fillStyle(0x000000, 0.7).fillRect(w / 2 - 100, bossName.y + 9, 200, 8)
      .fillStyle(0xd92b3a).fillRect(w / 2 - 99, bossName.y + 10, 198 * Math.max(0, b.getData('hp')) / b.getData('maxHp'), 6);
  };
  layout();
  return { draw, layout };
}

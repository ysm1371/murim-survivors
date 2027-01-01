import { isTablet, uiK } from './deviceProfile';
import { maxLv } from './levels';
import { mode } from './levels';
import { load } from './save';
import { isAnyModalOpen } from './modal';
import Phaser from 'phaser';
import D from '../data/game.json';
import STAGES from '../data/stages.json';
import { bossOf } from './boss';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import { buffStatus } from './combat/buffs';
import type Battle from '../scenes/Battle';
import { FONT, gearRect, invalidateLayout, safeArea, view } from './screen';
import { settings } from './settings';
import { needXp } from './growth';
import { cooldownOf } from './weapons';
import { iceStatus } from './stages/icePlains';

export function createHud(ui: Phaser.Scene, s: Battle) {
  const band = ui.add.rectangle(0, 0, 10, 28, 0x000000, 0.45).setOrigin(0);
  const top = ui.add.text(8, 10, '', { fontFamily: FONT, resolution: view.res, fontSize: '13px', color: '#fff', stroke: '#000', strokeThickness: 3 });
  const bossName = ui.add.text(0, 0, bossOf(s.stage).name, { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ff8080' }).setOrigin(0.5).setVisible(false);
  const buff = ui.add.text(8, 96, '', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ff6070', stroke: '#000', strokeThickness: 3 });
  const g = ui.add.graphics().setDepth(2);
  const badge = ui.add.text(0, 0, '무한 생존', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ffe28a', backgroundColor: '#7a1f2bee', padding: { x: 6, y: 2 } }).setOrigin(0.5).setDepth(3).setVisible(false);
  const wave = ui.add.text(0, 0, '압박 웨이브', { fontFamily: FONT, resolution: view.res, fontSize: '15px', color: '#ffb060', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setVisible(false);
  const raid = ui.add.text(0, 0, '적 대군 습격!', { fontFamily: FONT, resolution: view.res, fontSize: '20px', color: '#ffe28a', backgroundColor: '#7a1f2bee', padding: { x: 14, y: 5 } }).setOrigin(0.5).setDepth(4).setVisible(false);
  // 마지막 칸(아랫줄 5번째)은 합성 예비 칸
  const reserveSlot = D.growth.slots + D.growth.passiveSlots;
  const slots = Array.from({ length: reserveSlot + 1 }, (_, i) => {
    const p = i >= D.growth.slots, x = 22 + (i === reserveSlot ? 4 : p ? i - D.growth.slots : i) * 31, y = p ? 77 : 46;
    const back = ui.add.nineslice(x, y, 'ui_button', 0, 56, 56, 20, 20, 20, 20).setScale(0.5).setInteractive().on('pointerdown', () => { if (!isAnyModalOpen()) (ui as any).showSkills(); });
    if (i === reserveSlot) back.setTint(0xd4b8ff);
    return {
      x, y, back,
      col: i === reserveSlot ? 4 : p ? i - D.growth.slots : i, row: p ? 1 : 0,
      icon: ui.add.image(x, y, 'samjae').setDepth(1).setVisible(false),
      label: ui.add.text(x + 14, y + 14, '', { fontFamily: FONT, resolution: view.res, fontSize: '9px', color: '#fff', backgroundColor: '#000c', padding: { x: 2, y: 0 } }).setOrigin(1).setDepth(3),
      /** 직전에 적용한 아이콘 키·크기 */
      key: '', size: 0,
    };
  });
  const button = (r: number, label: string, fn: () => void) => {
    const c = ui.add.image(0, 0, 'ui_circle').setDisplaySize(r * 2 + 6, r * 2 + 6).setInteractive();
    const t = ui.add.text(0, 0, label, { fontFamily: FONT, resolution: view.res, fontSize: `${r > 24 ? 16 : 13}px`, color: '#fff' }).setOrigin(0.5);
    c.on('pointerdown', () => { if (!s.paused && !s.over && !isAnyModalOpen()) fn(); });
    const size = (v: number) => { c.setDisplaySize(v * 2 + 6, v * 2 + 6); t.setFontSize(Math.round((r > 24 ? 16 : 13) * v / r)); };
    return { c, t, size, at: (x: number, y: number) => { c.setPosition(x, y).setAlpha(settings.btnAlpha); t.setPosition(x, y).setAlpha(Math.max(0.6, settings.btnAlpha)); } };
  };
  const dash = button(28, '대시', () => s.dash()), jump = button(28, '점프', () => s.jump());
  const speed = button(20, '1x', () => { s.cycleSpeed(); speed.t.setText(`${s.speed}x`); });
  const aim = button(20, '자동', () => { s.controls.manual = !s.controls.manual; aim.t.setText(s.controls.manual ? '수동' : '자동'); });

  const despText = ui.add.text(0, 0, '백야가 절대영도 서리폭풍을 일으킵니다!\n화로로 피하십시오!', { fontFamily: FONT, resolution: view.res, fontSize: '15px', align: 'center', color: '#dff6ff', backgroundColor: '#06223fcc', padding: { x: 10, y: 8 }, stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(5).setVisible(false);
  const seaText = ui.add.text(0, 0, '혈전 마장이 혈해 대폭발을 일으킵니다!', { fontFamily: FONT, resolution: view.res, fontSize: '14px', align: 'center', color: '#ffd0d0', backgroundColor: '#3f060ccc', padding: { x: 10, y: 8 }, stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(5).setVisible(false);
  const bossFrame = ui.add.nineslice(0, 0, 'ui_bar', 0, 420, 32, 16, 16, 16, 16).setScale(0.5).setVisible(false).setDepth(1);
  g.setDepth(2);
  const area = () => { const a = safeArea(ui.scale), k = uiK(); return { w: a.w / k, h: a.h / k }; };
  // 태블릿은 모서리에서 여백을 더 둠
  const pad = () => isTablet() ? 14 : 0;
  // 휴대폰 값은 기존 그대로, 태블릿만 확대
  const dims = () => isTablet()
    ? { x0: 26, y0: 54, gapX: 39, gapY: 41, k: 4 / 3, icon: 32, font: 12, pie: 16, r: 38, jx: 155, jy: 52 }
    : { x0: 22, y0: 46, gapX: 31, gapY: 31, k: 1, icon: 24, font: 9, pie: 12, r: 28, jx: 122, jy: 42 };
  const actionAt = () => {
    const { w, h } = area(), d = dims();
    return { dx: w - d.r - 27 - pad(), dy: h - d.r - 47 - pad(), jx: w - d.jx - pad(), jy: h - d.jy - pad(), r: d.r };
  };
  let badgeY = 52;
  const layout = () => {
    const { w, h } = area(), wide = w > h, d = dims(), at = actionAt(), tab = isTablet();
    for (const u of slots) {
      u.x = d.x0 + u.col * d.gapX; u.y = d.y0 + u.row * d.gapY;
      u.back.setPosition(u.x, u.y).setScale(0.5 * d.k);
      u.icon.setPosition(u.x, u.y);
      u.label.setPosition(u.x + 14 * d.k, u.y + 14 * d.k).setFontSize(d.font);
    }
    buff.setY(tab ? 118 : 96);
    dash.size(d.r); jump.size(d.r);
    dash.at(at.dx, at.dy); jump.at(at.jx, at.jy);
    const top = wide ? (s.training ? 180 : 110) : 140;
    speed.at(w - 28 - pad(), top); aim.at(w - 28 - pad(), top + 46);
    const a = safeArea(ui.scale), k = uiK();
    band.setPosition(-a.l / k, -a.t / k).setSize(view.w / k, a.t / k + 28);
    // 태블릿에서 보스 표시가 확대된 슬롯과 겹칠 폭이면 슬롯 아래로 내림
    const low = tab && w / 2 - 108 < 204;
    bossName.setPosition(w / 2, low ? 150 : wide ? 46 : 124);
    badgeY = low ? 134 : wide ? 52 : 90;
    badge.setPosition(w / 2, badgeY);
    bossFrame.setPosition(w / 2, bossName.y + 13);
  };
  const pill = ui.add.image(0, 19, 'item_honwondan').setDisplaySize(22, 22).setDepth(1);
  const scIcon = ui.add.image(0, 0, 'item_secret_scroll').setDisplaySize(18, 18).setDepth(1);
  const scText = ui.add.text(0, 0, '', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ffd35a', stroke: '#000', strokeThickness: 3 }).setDepth(1);
  // 긴 비급 문구의 폭은 보이지 않는 글자로 재고, 비급 수·사용 가능 폭이 바뀔 때만 다시 잼
  const scMeasure = ui.add.text(0, 0, '', { fontFamily: FONT, resolution: view.res, fontSize: '12px', color: '#ffd35a', stroke: '#000', strokeThickness: 3 }).setVisible(false);
  let scCount = -1, scLimit = NaN, scLong = 0;
  const recolor = (t: Phaser.GameObjects.Text, color: string) => { if (t.style.color !== color) t.setColor(color); return t; };
  invalidateLayout();
  ui.events.on('wake', invalidateLayout);
  ui.events.once('shutdown', () => ui.events.off('wake', invalidateLayout));
  // 보스 출몰 컷인: 입력을 받지 않는 오버레이라 게임과 조작은 그대로 진행
  let cutin: Phaser.GameObjects.Container | undefined;
  const clearCutin = () => {
    if (!cutin) return;
    ui.tweens.killTweensOf(cutin);
    cutin.destroy();
    cutin = undefined;
  };
  const showCutin = (info: { key: string; name: string; line: string; stage: string; tier: number }) => {
    clearCutin();
    const { w, h } = area(), a = safeArea(ui.scale), k = uiK(), full = view.w / k, x0 = -a.l / k;
    const color = ({ bamboo: 0x48d8b0, canyon: 0xffa030, battlefield: 0xe02838, ice: 0x70d8ff } as Record<string, number>)[info.stage] ?? 0x48d8b0;
    // 넓은 화면에서는 가운데 520px 안에 배치. 글자는 포트레이트(폭 141px) 바깥에서 시작
    const block = Math.min(w, 520), left = (w - block) / 2, cx = left + 74, tx = left + 148, tw = block - 156;
    // 좌우 24px 여유: 드리프트 중에도 배너 끝이 드러나지 않음
    const bx = x0 - 24, bw = full + 48;
    const g = ui.add.graphics().fillStyle(0x0b0c12, 0.86).fillRect(bx, -42, bw, 84)
      .fillStyle(color).fillRect(bx, -42, bw, 2).fillRect(bx, 40, bw, 2);
    for (let i = 0; i < 7; i++) {
      const x = bx + bw * (i + 0.5) / 7;
      g.lineStyle(i % 2 ? 1 : 2, color, i % 2 ? 0.35 : 0.2).lineBetween(x, 38, x + 46, -38);
    }
    g.fillStyle(color, 0.22).fillCircle(cx, 0, 39)
      .fillStyle(color, 0.16).fillPoints([{ x: cx - 62, y: 40 }, { x: cx - 8, y: -40 }, { x: cx + 40, y: -40 }, { x: cx - 14, y: 40 }] as Phaser.Math.Vector2[], true);
    const parts: Phaser.GameObjects.GameObject[] = [g];
    // 64×64 시트의 위 44px만 잘라 확대. 잘린 밑면을 배너 아래선에 맞춤
    if (ui.textures.exists(info.key)) parts.push(ui.add.image(cx, 40, info.key, 0).setCrop(0, 0, 64, 44).setOrigin(0.5, 44 / 64).setScale(2.2));
    const text = (y: number, str: string, size: number, fill: string, extra: Phaser.Types.GameObjects.Text.TextStyle = {}) =>
      ui.add.text(tx, y, str, { fontFamily: FONT, resolution: view.res, fontSize: `${size}px`, color: fill, ...extra });
    const sub = text(-36, info.tier ? '강화 보스 출현' : '강적 출현', 10, `#${color.toString(16).padStart(6, '0')}`);
    const name = text(-23, info.name, 17, '#ffe28a', { fontStyle: 'bold', stroke: '#000', strokeThickness: 4 });
    name.setScale(Math.min(1, tw / name.width));
    parts.push(sub, name);
    if (info.line) parts.push(text(4, `"${info.line}"`, 11, '#eef4ff', { stroke: '#000', strokeThickness: 3, wordWrap: { width: tw } }));
    cutin = ui.add.container(-full, h * 0.34, parts).setDepth(20);
    ui.tweens.chain({ targets: cutin, tweens: [
      { x: 0, duration: 170, ease: 'Cubic.easeOut' },
      { x: 12, duration: 1250, ease: 'Linear' },
      { x: full, alpha: 0, duration: 260, ease: 'Cubic.easeIn' },
    ], onComplete: () => clearCutin() });
  };
  s.events.on('boss-cutin', showCutin);
  ui.events.once('shutdown', () => s.events.off('boss-cutin', showCutin));

  const draw = () => {
    const sp = `${s.speed}x`;
    if (speed.t.text !== sp) speed.t.setText(sp);
    const { w, h } = area(), sec = Math.floor(s.time_);
    top.setText(`Lv.${s.level}${s.level >= maxLv() ? ' (MAX)' : ''}  ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}  처치 ${s.kills}  은자 ${Math.floor(s.silver)}${s.boss ? '  · 보스전' : ''}${mode.sura ? '  [수라]' : ''}`);
    pill.setVisible(!s.honwonUsed && load().honwondan > 0);
    // 비급은 상단 바에서 혼원단(없으면 상태 글자) 오른쪽. 우측 상단 DOM 버튼을 피해 자리가 모자라면 글자를 줄임
    const sa = safeArea(ui.scale), us = uiK(), gear = gearRect();
    const limit = gear?.width ? Math.min(w - 4, (gear.left * view.w / window.innerWidth - sa.l) / us - 4) : w - 4;
    const room = () => limit - top.x - (pill.visible ? 28 : 8) - 21 - scText.width;
    if (s.scrolls !== scCount || limit !== scLimit) {
      scCount = s.scrolls; scLimit = limit;
      scLong = scMeasure.setText(`비급 ${s.scrolls}`).width;
    }
    const short = limit - top.x - (pill.visible ? 28 : 8) - 21 - scLong < top.width * 0.85;
    scText.setText(short ? `${s.scrolls}` : `비급 ${s.scrolls}`);
    top.setScale(Math.min(1, room() / top.width));
    const y = 19;
    pill.setPosition(top.x + top.displayWidth + 14, y);
    const sx = pill.visible ? pill.x + 15 : top.x + top.displayWidth + 8;
    scIcon.setPosition(sx + 9, y); scText.setPosition(sx + 21, y - scText.height / 2);
    const orb = STAGES.find(x => x.id === s.stage)!.orb;
    const stageText = s.ice ? iceStatus(s) : s.buff > 0 && orb ? `혈기 ${Math.ceil(s.buff)}초 (피해+${Math.round(orb.dmg * 100)}%·공속+${Math.round(orb.atkSpeed * 100)}%)` : '';
    recolor(buff, s.ice ? '#9fe0ff' : '#ff6070').setText([stageText, buffStatus(s)].filter(Boolean).join(' · '));
    raid.setVisible(s.time_ < s.raidWarn).setPosition(w / 2, h * (w > h ? 0.2 : 0.23));
    const a = safeArea(ui.scale), k = uiK(), full = view.w / k, x0 = -a.l / k;
    g.clear().fillStyle(0x222233).fillRect(x0, -a.t / k, full, 6).fillStyle(s.level >= maxLv() ? 0xffd35a : 0x5ad1ff).fillRect(x0, -a.t / k, full * s.xp / needXp(s.level), 6);
    const pie = (x: number, y: number, r: number, ratio: number) => {
      if (ratio <= 0) return;
      g.fillStyle(0x000000, 0.65).slice(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(ratio, 0.999), false).fillPath();
    };
    slots.forEach((u, i) => {
      const res = i === reserveSlot, p = i >= D.growth.slots;
      const o = res ? s.owned.find(o => o.reserve)
        : s.owned.filter(o => !o.reserve && SKILLS.some(k => k.id === o.id && !k.act) === p)[p ? i - D.growth.slots : i];
      u.icon.setVisible(!!o);
      u.label.setVisible(!!o);
      if (!o) return;
      const m = MERGES.find(m => m.id === o.id), k = m ?? SKILLS.find(k => k.id === o.id)!;
      const d = dims(), q = d.k;
      if (u.key !== o.id || u.size !== d.icon) { u.key = o.id; u.size = d.icon; u.icon.setTexture(o.id, 0).setDisplaySize(d.icon, d.icon); }
      u.icon.setAlpha(res ? 0.82 : 1);
      if (res) {
        recolor(u.label.setText(`예${o.level}`), '#d4b8ff');
        g.lineStyle(2, 0xb06cff).strokeRect(u.x - 13 * q, u.y - 13 * q, 26 * q, 26 * q);
        return;
      }
      recolor(u.label.setText(m ? `★${o.level}` : `${o.level}`), m ? '#ffd35a' : '#fff');
      if (m) g.lineStyle(2, 0xffd35a).strokeRect(u.x - 13 * q, u.y - 13 * q, 26 * q, 26 * q);
      if ((s.skillBuffs[o.id]?.on ?? 0) > 0) g.lineStyle(3, o.id === 'cheonsal_aura' ? 0xff4060 : 0x40f0ff).strokeRect(u.x - 14 * q, u.y - 14 * q, 28 * q, 28 * q);
      if (k.cooldown && o.id !== 'meteor_flash' && o.id !== 'samjae_array') pie(u.x, u.y, d.pie, o.cd / cooldownOf(s, o.id));
    });
    const at = actionAt();
    pie(at.dx, at.dy, at.r, s.dashCd / s.dashMax);
    pie(at.jx, at.jy, at.r, s.jumpCd / (D.player.jumpCooldown * s.cdMult));
    // 예고 1.2초 + 폭풍 초반까지 배너 유지
    despText.setVisible(!!s.ice && (s.ice.despWait > 0 || s.ice.desp > 2.2)).setPosition(w / 2, h * 0.42);
    const b = s.boss;
    // 화면 중앙은 주인공 자리라 백야 배너와 같은 높이에 띄움
    seaText.setVisible(!!b?.active && s.time_ < (b.getData('bannerTill') ?? 0)).setPosition(w / 2, h * 0.42);
    // 가로 화면에서 보스가 있으면 이름·체력바(y 39~67) 아래로 내림
    badge.setVisible(s.endless);
    if (w > h) badge.y = b?.active && badgeY === 52 ? 80 : badgeY;
    wave.setVisible(s.time_ < s.waveWarn && !raid.visible).setPosition(w / 2, h * (w > h ? 0.2 : 0.23));
    bossName.setText(b?.getData('name') ?? bossOf(s.stage).name).setVisible(!!b?.active);
    bossFrame.setVisible(!!b?.active);
    if (b?.active) g.fillStyle(0x000000, 0.7).fillRect(w / 2 - 100, bossName.y + 9, 200, 8)
      .fillStyle(0xd92b3a).fillRect(w / 2 - 99, bossName.y + 10, 198 * Math.max(0, b.getData('hp')) / b.getData('maxHp'), 6);
  };
  layout();
  return { draw, layout };
}

import { uiK } from './deviceProfile';
import Phaser from 'phaser';
import D from '../data/game.json';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import { safeArea, view } from './screen';
import { settings } from './settings';

const WELL = 0x3fe0c5, PILLAR = 0x3a6ff0, FIRE = 0xff8a1f;
interface Mark { x: number; y: number; icon: string; color: number; boss: boolean; d: number }
const ITEM_ICON = { magnet: 'item_magnet', gourd: 'item_gourd', orb: 'item_orb' };
const order = (p: Mark, q: Mark) => Number(q.boss) - Number(p.boss) || Number(q.color === WELL) - Number(p.color === WELL) || p.d - q.d;

/** 화면 밖 방향 표시 + 미니맵 */
export function createRadar(ui: Phaser.Scene, s: Battle) {
  const g = ui.add.graphics().setDepth(1.5);
  const pool = Array.from({ length: 9 }, () => ui.add.image(0, 0, 'ui_oni').setDepth(1.6).setVisible(false));
  // 프레임마다 재사용하는 버퍼
  const store: Mark[] = [], marks: Mark[] = [], dots: Sprite[] = [], count = new Map<string, number>();
  let hero: Sprite;
  const mark = (x: number, y: number, icon: string, color: number, boss = false) => {
    const m = store[marks.length] ??= { x: 0, y: 0, icon: '', color: 0, boss: false, d: 0 };
    m.x = x; m.y = y; m.icon = icon; m.color = color; m.boss = boss; m.d = Phaser.Math.Distance.Between(hero.x, hero.y, x, y);
    marks.push(m);
  };
  return () => {
    g.clear();
    const a = safeArea(ui.scale), k = uiK(), w = a.w / k, h = a.h / k;
    hero = s.hero;
    marks.length = dots.length = 0;
    const foes = s.foes.getChildren() as Sprite[];
    if (s.boss?.active) mark(s.boss.x, s.boss.y, 'ui_oni', 0xff3b3b, true);
    for (const f of foes) {
      const prop = f.getData('prop');
      if (prop) mark(f.x, f.y, prop === 'beacon' ? 'prop_beacon' : 'prop_box', 0xffd35a);
      else if (dots.length < 50 && f !== s.boss) dots.push(f);
    }
    for (const w of s.wells) if (w.cd <= 0) mark(w.o.x, w.o.y, 'well_active', WELL);
    for (const b of s.ice?.braziers ?? []) if (b.dim <= 0) mark(b.o.x, b.o.y, 'brazier_lit', FIRE);
    for (const m of s.pillars) if (m.cd <= 0) mark(m.o.x, m.o.y, 'magnet_pillar_active', PILLAR);
    for (const p of s.pickups) if (p.kind === 'magnet' || p.kind === 'gourd' || p.kind === 'orb')
      mark(p.o.x, p.o.y, ITEM_ICON[p.kind], p.kind === 'magnet' ? 0x5ab4ff : p.kind === 'gourd' ? 0x7fe08a : 0xff6070);
    marks.sort(order);

    // 가장자리 화살표: 종류별 2개, 모두 합쳐 pool 개수까지
    const cam = s.cameras.main, wv = cam.worldView;
    count.clear();
    const left = 22, right = w - 22, top = 86, bottom = h - 118, cx = w / 2, cy = (top + bottom) / 2;
    let n = 0;
    for (const m of marks) {
      if (wv.contains(m.x, m.y) || n >= pool.length) continue;
      const seen = (count.get(m.icon) ?? 0) + 1;
      count.set(m.icon, seen);
      if (seen > 2) continue;
      const dx = (m.x - wv.x) * cam.zoom / (view.res * k) - a.l / k - cx, dy = (m.y - wv.y) * cam.zoom / (view.res * k) - a.t / k - cy;
      const t = Math.min((right - cx) / Math.max(1, Math.abs(dx)), (bottom - cy) / Math.max(1, Math.abs(dy)));
      const x = cx + dx * t, y = cy + dy * t, ang = Math.atan2(dy, dx), c = Math.cos(ang), sn = Math.sin(ang);
      const z = m.boss ? 1 + 0.35 * Phaser.Math.Clamp(1 - (m.d - 200) / 600, 0, 1) : 0.8;
      g.fillStyle(m.color, 0.95).lineStyle(1.5, 0x000000, 0.8).beginPath();
      g.moveTo(x + c * 11 * z, y + sn * 11 * z); g.lineTo(x - c * 3 * z - sn * 7 * z, y - sn * 3 * z + c * 7 * z); g.lineTo(x - c * 3 * z + sn * 7 * z, y - sn * 3 * z - c * 7 * z);
      g.closePath(); g.fillPath(); g.strokePath();
      pool[n++].setTexture(m.icon, 0).setDisplaySize(18 * z, 18 * z).setPosition(x - c * 16 * z, y - sn * 16 * z).setVisible(true);
    }
    for (; n < pool.length; n++) pool[n].setVisible(false);

    if (!settings.minimap) return;
    // 가로: 우측 배속·자동 버튼 왼쪽 / 세로: 좌측 무공 칸 아래
    const wide = w > h, size = wide ? 76 : 80, mx = wide ? w - 56 - size : 8, my = wide ? 48 : 128, q = size / D.map;
    g.fillStyle(0x0f1114, 0.55).fillRect(mx, my, size, size).lineStyle(2, 0xc9a45c, 0.75).strokeRect(mx, my, size, size)
      .lineStyle(1, 0x3b3f46, 0.9).strokeRect(mx + 3, my + 3, size - 6, size - 6);
    const dot = (x: number, y: number, r: number, color: number, alpha = 1) => g.fillStyle(color, alpha).fillRect(mx + x * q - r, my + y * q - r, r * 2, r * 2);
    for (const f of dots) dot(f.x, f.y, 0.75, 0xff5555, 0.55);
    for (const m of marks) if (!m.boss) dot(m.x, m.y, m.color === WELL || m.color === PILLAR || m.color === FIRE ? 2 : 1.5, m.color === WELL || m.color === PILLAR || m.color === FIRE || m.color === 0x7fe08a ? m.color : 0xffd35a);
    if (s.boss?.active) dot(s.boss.x, s.boss.y, 3, 0xff2a2a);
    dot(hero.x, hero.y, 2, 0xcfeaff);
  };
}

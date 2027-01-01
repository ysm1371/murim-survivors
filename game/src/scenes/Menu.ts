import { isAnyModalOpen } from '../systems/modal';
import { sfx } from '../systems/audio';
import Phaser from 'phaser';
import { tabletShrink } from '../systems/deviceProfile';
import { FONT, fillPortrait, onResize, safeArea, view } from '../systems/screen';

export const GOLD = 0xc9a45c, INK = 0x3b3f46;

/** 메뉴 씬 공통: 화면 크기 변화 시 다시 그림 + 버튼·글자 도우미 */
export default abstract class Menu extends Phaser.Scene {
  w = 360; h = 640; wide = false;
  /** 태블릿 축소 배율과 그에 따른 설계 화면 크기·캔버스 배율 */
  m = 1; vw = 360; vh = 640; R = 1;
  area() { const a = safeArea(this.scale), m = this.m; return { l: a.l / m, r: a.r / m, t: a.t / m, b: a.b / m, w: a.w / m, h: a.h / m }; }
  abstract draw(): void;
  /** 고정 헤더 + 스크롤 본문 + 고정 푸터 (Title은 끔). headH: 헤더 아래선(설계 좌표) */
  headH = 0;
  scroll = true; dragged = false; sy = 0; drawBar?: () => void;
  protected bg: Phaser.GameObjects.GameObject[] = []; protected overlay: Phaser.GameObjects.GameObject[] = [];
  private foot: any[] = []; private extra: Phaser.Cameras.Scene2D.Camera[] = []; private max = 0; private base = 0; private lastKey = '';
  get portrait() { return this.scroll && view.h > view.w; }
  scrollKey() { return ''; }

  create() {
    this.anims.resumeAll(); this.anims.globalTimeScale = 1;
    const redraw = () => this.redraw();
    // 메뉴는 설정 변경 때도 다시 그림
    onResize(this, redraw);
    // Title도 그리기 전에 화면을 채워야 함: create 중에는 resize 알림이 무시됨(씬이 아직 active가 아님)
    fillPortrait(this);
    if (this.scroll) { this.lastKey = ''; this.bindScroll(); }
    redraw();
  }
  private bindScroll() {
    let from = 0, start = 0;
    const move = (to: number) => {
      const c = this.extra[0]; if (!c) return;
      this.sy = Phaser.Math.Clamp(to, 0, this.max); c.scrollY = this.base + this.sy; this.drawBar?.();
    };
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { if (isAnyModalOpen()) return; from = p.y; start = this.sy; this.dragged = false; });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const c = this.extra[0]; if (!c || !p.isDown || isAnyModalOpen()) return;
      if (Math.abs(from - p.y) > 8 * view.res) this.dragged = true;
      if (this.dragged) move(start + (from - p.y) / c.zoom);
    });
    this.input.on('wheel', (_p: unknown, _o: unknown, _x: number, dy: number) => { if (!isAnyModalOpen()) move(this.sy + dy * 0.5); });
  }
  /** 헤더·본문·푸터를 카메라 3개로 나눠 서로 겹치지 않게 함 */
  private split(nBg: number) {
    const a = this.area(), R = this.R, all = this.children.list as any[];
    const bg = [...all.slice(0, nBg), ...this.bg], fixed = new Set<unknown>([...bg, ...this.foot, ...this.overlay]);
    const rest = all.filter(o => !fixed.has(o));
    const head = rest.filter(o => { const b = o.getBounds?.(); return b && b.bottom <= this.headH + 1; });
    const body = rest.filter(o => !head.includes(o));
    let end = this.headH;
    for (const o of body) { const b = o.getBounds?.(); if (b) end = Math.max(end, b.bottom); }
    const tall = this.portrait, k = tall ? Math.min(1, this.vw * 0.92 / 344) : 1, zoom = R * k;
    // 세로는 우측 상단 설정 버튼 아래에서 시작
    const top = a.t + (tall ? 46 : 0), footH = this.foot.length ? (tall ? 52 : 44) : 0, headPx = this.headH * k;
    const vh = Math.max(1, this.vh - a.b - footH - top - headPx);
    const pw = this.scale.width, scrollX = this.w / 2 - pw / zoom / 2;
    const cam = (y: number, h: number) => this.cameras.add(0, Math.round(y * R), pw, Math.max(1, Math.round(h * R))).setOrigin(0).setZoom(zoom);
    const mid = cam(top + headPx, vh), up = cam(top, headPx).setScroll(scrollX, 0);
    const pad = this.headH ? 10 : 0; // 첫 카드와 상단 경계선 사이 여백
    this.max = Math.max(0, (end - this.headH + pad + 18) - vh / k); this.sy = Math.min(this.sy, this.max); this.base = this.headH - pad;
    mid.setScroll(scrollX, this.base + this.sy);
    const ui = this.cameras.add(0, 0, this.scale.width, this.scale.height).setOrigin(0).setZoom(R);
    for (const o of this.foot) { o.x += a.l + (a.w - this.w) / 2; o.y = this.vh - a.b - footH / 2; }
    this.cameras.main.ignore([...body, ...head, ...this.foot, ...this.overlay]);
    mid.ignore([...bg, ...head, ...this.foot, ...this.overlay]);
    up.ignore([...bg, ...body, ...this.foot, ...this.overlay]);
    if (!this.headH) up.setVisible(false);
    ui.ignore([...bg, ...body, ...head]);
    this.extra = [mid, up, ui];
    this.drawBar = undefined;
    if (!this.scroll || !this.headH) return;
    // 경계선 · 스크롤바 · 페이드 (ui 카메라에만 표시)
    const y0 = top + headPx, y1 = y0 + vh, g = this.add.graphics();
    const hint = this.add.text(this.vw / 2, y1 - 10, '▼ 스크롤', { fontFamily: 'Galmuri11', fontSize: '10px', color: '#ffd35a', padding: { y: 2 } }).setOrigin(0.5).setResolution(R);
    for (const c of [this.cameras.main, mid, up]) c.ignore([g, hint]);
    this.drawBar = () => {
      const more = this.sy < this.max - 2;
      g.clear();
      if (this.sy > 2) g.fillGradientStyle(0, 0, 0, 0, 0.6, 0.6, 0, 0).fillRect(0, y0, this.vw, 16);
      if (more) g.fillGradientStyle(0, 0, 0, 0, 0, 0, 0.7, 0.7).fillRect(0, y1 - 22, this.vw, 22);
      g.lineStyle(1, 0xc9a45c, 0.8).lineBetween(0, y0, this.vw, y0).lineBetween(0, y1, this.vw, y1);
      if (this.max > 0) {
        const h = vh - 8, th = Math.max(24, h * vh / (vh + this.max * k));
        g.fillStyle(0x000000, 0.5).fillRect(this.vw - 6, y0 + 4, 3, h).fillStyle(0xc9a45c).fillRect(this.vw - 6, y0 + 4 + (h - th) * this.sy / this.max, 3, th);
      }
      hint.setVisible(more);
    };
    this.drawBar();
  }
  /** 설계 영역(w×h)은 안전 영역 가운데에 두고, 배경은 화면 전체를 채움 */
  redraw() {
    this.tweens.killAll(); for (const o of [...this.children.list]) o.destroy();
    for (const c of this.extra) this.cameras.remove(c);
    this.extra = []; this.foot = []; this.bg = []; this.overlay = []; this.headH = 0;
    if (this.scrollKey() !== this.lastKey) { this.lastKey = this.scrollKey(); this.sy = 0; }
    this.m = tabletShrink(1.6); this.vw = view.w / this.m; this.vh = view.h / this.m; this.R = view.res * this.m;
    const a = this.area(), W = this.vw, H = this.vh;
    this.wide = W > H;
    this.w = this.wide ? Math.min(a.w, 800) : Math.min(a.w, 600);
    this.h = this.wide ? a.h : Math.min(a.h, 720);
    const cam = this.cameras.main;
    cam.setSize(this.scale.width, this.scale.height).setOrigin(0).setZoom(this.R).setScroll(-(a.l + (a.w - this.w) / 2), -(a.t + (a.h - this.h) / 2));
    this.add.rectangle(cam.scrollX, cam.scrollY, W, H, 0x0f1114).setOrigin(0);
    // 수묵 번짐
    for (const [x, y, r] of [[0.1, 0.15, 190], [0.95, 0.45, 160], [0.3, 0.92, 230]])
      for (let i = 0; i < 3; i++) this.add.circle(this.w * x, this.h * y, r * (1 - i * 0.25), 0x2b3138, 0.16);
    const nBg = this.children.length;
    this.draw();
    if (this.portrait || this.headH) this.split(nBg);
  }

  /** 비율을 유지하며 영역을 채우고 넘치는 부분은 잘라냄. fx·fy는 남길 중심(0~1) */
  cover(key: string, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.5) {
    const img = this.add.image(0, 0, key), k = Math.max(w / img.width, h / img.height);
    const cw = w / k, ch = h / k, cx = Phaser.Math.Clamp(img.width * fx - cw / 2, 0, img.width - cw), cy = Phaser.Math.Clamp(img.height * fy - ch / 2, 0, img.height - ch);
    img.setOrigin(0).setScale(k).setCrop(cx, cy, cw, ch).setPosition(x - cx * k, y - cy * k);
    /** 원본 비율 좌표 → 화면 좌표 */
    return { img, k, at: (u: number, v: number) => ({ x: img.x + u * img.width * k, y: img.y + v * img.height * k }) };
  }
  /** 아이콘 + 등급색 테두리(장비) */
  icon(x: number, y: number, key: string, size = 32, line?: string) {
    if (line) this.add.rectangle(x, y, size + 2, size + 2, 0x0b0c0f).setStrokeStyle(2, parseInt(line.slice(1), 16));
    return this.add.image(x, y, key).setDisplaySize(size, size);
  }

  label(x: number, y: number, t: string, size = 14, color = '#eee8da') {
    return this.add.text(x, y, t, { fontFamily: FONT, resolution: this.R, padding: { y: 1 }, fontSize: `${size}px`, color, align: 'center' }).setOrigin(0.5);
  }
  /** 한 줄에 맞게 글자를 줄이고, 8px로도 넘치면 줄바꿈 */
  fit(t: Phaser.GameObjects.Text, maxW: number) {
    for (let px = parseFloat(String(t.style.fontSize)); t.width > maxW && px > 8;) t.setFontSize(--px);
    if (t.width > maxW) t.setWordWrapWidth(maxW, true);
    return t;
  }
  /** 9-slice 수묵·청동 틀. 텍스처는 2배 해상도라 절반 크기로 표시 */
  skin(x: number, y: number, w: number, h: number, big = w >= 80 && h >= 80) {
    const c = big ? 44 : Math.min(20, Math.floor(Math.min(w, h)) - 1);
    return this.add.nineslice(x, y, big ? 'ui_panel' : 'ui_button', 0, w * 2, h * 2, c, c, c, c).setScale(0.5);
  }
  /** line이 기본색이 아니면 안쪽에 상태색 테두리를 덧그림 */
  panel(x: number, y: number, w: number, h: number, _color = 0x171a1f, line = INK, alpha = 0.96) {
    const r = this.skin(x, y, w, h).setAlpha(alpha);
    if (line !== INK) this.add.rectangle(x, y, w - 6, h - 6).setStrokeStyle(1.5, line, 0.9);
    return r;
  }
  /** 같은 버튼에서 눌렀다 떼야 실행 (씬 전환 시 오작동 방지) */
  button(x: number, y: number, w: number, h: number, t: string, fn: () => void, enabled = true, size = 15) {
    const r = this.skin(x, y, w, h, false).setTint(enabled ? 0xffffff : 0x6a6a72).setInteractive();
    const label = this.label(x, y, t, size, enabled ? '#fff6dd' : '#777b85');
    if ((this.portrait || this.headH) && ['닫기', '동굴로 돌아가기', '특성 초기화(무료)', '윤회 환생'].includes(t)) this.foot.push(r, label);
    let armed = false;
    r.on('pointerdown', () => { armed = !isAnyModalOpen(); }).on('pointerout', () => { armed = false; })
      .on('pointerup', () => { if (armed && !this.dragged && !isAnyModalOpen()) { armed = false; sfx('ui'); fn(); } });
    return r;
  }
}

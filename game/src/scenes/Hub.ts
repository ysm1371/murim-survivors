import { uiK } from '../systems/deviceProfile';
import { skin } from '../systems/costumes';
import { isAnyModalOpen } from '../systems/modal';
import { safePlay } from '../systems/anim';
import Phaser from 'phaser';
import STAGES from '../data/stages.json';
import { radial } from '../systems/atmosphere';
import { createInput } from '../systems/input';
import { uniques } from '../systems/items';
import META from '../data/meta.json';
import { breakCost, realmName } from '../systems/meta';
import { readyCount, syncQuests } from '../systems/quests';
import { load, saveFailed } from '../systems/save';
import { FONT, fillPortrait, onResize, safeArea, view } from '../systems/screen';
import { settings } from '../systems/settings';

const W = 640, H = 400, NEAR = 30, SPEED = 170, FOOT = 22;
/** x, y = 발밑 좌표 / bw, bh = 발밑 충돌 박스 */
interface Spot { name: string; action: string; x: number; y: number; key: string; scale: number; bw: number; bh: number; go: () => void }
type Box = Phaser.Geom.Rectangle;
const box = (x: number, y: number, w: number, h: number) => new Phaser.Geom.Rectangle(x - w / 2, y - h, w, h);
/** 북쪽 암벽. 아치 입구 앞(x 392~462)만 조금 더 들어갈 수 있음 */
const WALL = [new Phaser.Geom.Rectangle(0, 0, 392, 184), new Phaser.Geom.Rectangle(392, 0, 70, 164), new Phaser.Geom.Rectangle(462, 0, 178, 184)];
/** 창을 열고 돌아와도 서 있던 자리 유지 */
const last = { x: 320, y: 255 };

/** 걸어 다니는 무명 동굴 거점 */
export default class Hub extends Phaser.Scene {
  hero!: Phaser.GameObjects.Sprite; shade!: Phaser.GameObjects.Graphics; bubble!: Phaser.GameObjects.Container; tag!: Phaser.GameObjects.Text;
  controls = { move: new Phaser.Math.Vector2(), aim: new Phaser.Math.Vector2(1, 0), manual: false, aiming: false };
  spots: Spot[] = []; solids: Box[] = []; plates: Phaser.GameObjects.Text[] = []; near?: Spot; idle = 'hero_eq_0';
  constructor() { super('cave'); }

  create() {
    syncQuests();
    const s = load();
    // 서장·보스 처치 대화가 남아 있으면 먼저 보여줌
    if (!s.prologueSeen || STAGES.some(t => s.cleared.includes(t.id) && !s.talked.includes(t.id))) { this.scene.start('panel'); return; }
    this.anims.resumeAll(); this.anims.globalTimeScale = 1;
    this.controls.move.set(0, 0); this.near = undefined;
    const open = (view: string, tab?: string, chat?: boolean) => () => this.scene.start('panel', { view, tab, chat });
    const ready = readyCount();
    this.spots = [
      { name: s.realm < META.realm.max && s.neigong >= breakCost(s.realm) ? '무명 선인 (돌파 가능!)' : '무명 선인', action: '선인 대화', x: 300, y: 222, key: 'npc_immortal', scale: 1.3, bw: 30, bh: 14, go: open('realm', undefined, true) },
      { name: '병기대', action: '장비·상점', x: 70, y: 242, key: 'prop_rack', scale: 1, bw: 80, bh: 22, go: open('gear') },
      { name: '비급 서가', action: '비급 서가', x: 70, y: 345, key: 'prop_shelf', scale: 1, bw: 80, bh: 22, go: open('archive', 'mastery') },
      { name: ready ? `의뢰 게시판 (보상 ${ready})` : '의뢰 게시판', action: '의뢰 확인', x: 570, y: 280, key: 'prop_board', scale: 1, bw: 76, bh: 18, go: open('archive', 'quest') },
      { name: '목인장 · 수련장', action: '수련장', x: 320, y: 362, key: 'prop_dummy', scale: 1, bw: 34, bh: 16, go: () => this.scene.start('battle', { training: true }) },
      { name: '태극 팔괘 축지진', action: '강호 출격', x: 427, y: 216, key: 'array_gate', scale: 1.4, bw: 0, bh: 0, go: () => this.scene.start('map') },
    ];
    this.add.image(0, 0, 'bg_cave_wall').setOrigin(0).setDisplaySize(W, H).setDepth(-20);
    // 좌우·하단 어두운 암벽 비네팅
    const edge = this.add.graphics().setDepth(-10), d = 0x0b0a0a;
    edge.fillGradientStyle(d, d, d, d, 1, 0, 1, 0).fillRect(0, 0, 40, H);
    edge.fillGradientStyle(d, d, d, d, 0, 1, 0, 1).fillRect(W - 40, 0, 40, H);
    edge.fillGradientStyle(d, d, d, d, 0, 0, 1, 1).fillRect(0, H - 36, W, 36);
    this.solids = [...WALL];
    const glow = radial(this, 'glow', [[0, 'rgba(255,150,50,0.55)'], [1, 'rgba(255,120,30,0)']]);
    for (const x of [365, 489]) {
      const g = this.add.image(x, 205, glow).setDisplaySize(150, 110).setBlendMode('ADD').setAlpha(0.5).setDepth(-5);
      this.tweens.add({ targets: g, alpha: 0.85, scaleX: g.scaleX * 1.08, scaleY: g.scaleY * 1.06, duration: 620 + x / 4, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.add.ellipse(x, 214, 30, 7, 0x000000, 0.45).setDepth(-4);
      const b = this.add.sprite(x, 216, 'brazier').setOrigin(0.5, 1).setDepth(216);
      safePlay(b, 'brazier');
      this.solids.push(box(x, 216, 28, 14));
    }
    this.plates = this.spots.map(p => {
      const flat = p.key === 'array_gate';
      const o = this.add.sprite(p.x, p.y, p.key).setOrigin(0.5, flat ? 0.75 : 1).setScale(p.scale).setDepth(flat ? -3 : p.y);
      safePlay(o, p.key);
      if (!flat) { this.add.ellipse(p.x, p.y - 2, o.displayWidth * 0.8, 8, 0x000000, 0.45).setDepth(-4); this.solids.push(box(p.x, p.y, p.bw, p.bh)); }
      // 끌기(조이스틱)가 아닌 짧은 터치만 실행
      o.setInteractive().on('pointerup', (q: Phaser.Input.Pointer) => { if (!isAnyModalOpen() && q.getDistance() < 10) p.go(); });
      return this.add.text(p.x, flat ? p.y - 44 : p.y - o.displayHeight - 8, p.name, { fontFamily: FONT, resolution: view.res, fontSize: '11px', color: '#fff6dd', backgroundColor: '#14100cdd', padding: { x: 5, y: 2 } }).setOrigin(0.5).setDepth(1500);
    });
    const e = uniques();
    this.idle = skin(`hero_eq_${(['weapon', 'armor', 'glove', 'boots'] as const).reduce((m, k, i) => m | (e[k] ? 1 << i : 0), 0)}`);
    this.shade = this.add.graphics().setDepth(-2);
    this.hero = this.add.sprite(last.x, last.y, this.idle);
    this.tag = this.add.text(0, -8, '▼', { fontFamily: FONT, resolution: view.res, fontSize: '14px', color: '#ffe28a', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5);
    this.bubble = this.add.container(0, 0, [this.tag]).setDepth(2000).setVisible(false);
    this.tweens.add({ targets: this.tag, y: -3, duration: 420, yoyo: true, repeat: -1 });
    fillPortrait(this);
    const cam = this.cameras.main;
    const fit = () => {
      // 세로: 동굴 높이를 화면에 맞추고 좌우는 주인공을 따라감
      const tall = this.scale.height > this.scale.width;
      const k = tall ? this.scale.height / H * Math.max(1, settings.zoom) : view.res * settings.zoom, vw = this.scale.width / k, vh = this.scale.height / k;
      cam.setSize(this.scale.width, this.scale.height).setZoom(k).setBounds(Math.min(0, (W - vw) / 2), Math.min(0, (H - vh) / 2), Math.max(W, vw), Math.max(H, vh));
    };
    fit();
    cam.setBackgroundColor('#0b0a0a').startFollow(this.hero, false, 0.15, 0.15);
    onResize(this, fit);
    this.events.once('shutdown', () => this.scene.stop('hubui'));
    this.scene.launch('hubui');
  }

  interact() { if (isAnyModalOpen()) return; this.near?.go(); }
  jump() { this.interact(); } // Space
  dash() {}

  update(_: number, ms: number) {
    if (!this.hero?.active) return;
    const dt = Math.min(ms, 50) / 1000, m = this.controls.move, h = this.hero;
    // 축별로 이동해 벽을 따라 미끄러지게 함 (발밑 18×8 박스)
    const free = (x: number, y: number) => { const f = new Phaser.Geom.Rectangle(x - 9, y + FOOT - 8, 18, 8); return !this.solids.some(r => Phaser.Geom.Intersects.RectangleToRectangle(r, f)); };
    const nx = Phaser.Math.Clamp(h.x + m.x * SPEED * dt, 22, W - 22);
    if (free(nx, h.y)) h.x = nx;
    const ny = Phaser.Math.Clamp(h.y + m.y * SPEED * dt, 100, H - 12 - FOOT);
    if (free(h.x, ny)) h.y = ny;
    last.x = h.x; last.y = h.y;
    if (Math.abs(m.x) > 0.01) h.setFlipX(m.x < 0);
    if (!(m.lengthSq() > 0.01 && safePlay(h, skin('hero_run'), true))) { h.anims.stop(); h.setTexture(this.idle); }
    h.setDepth(h.y + FOOT);
    this.shade.clear().fillStyle(0x000000, 0.45).fillEllipse(h.x, h.y + FOOT, 24, 8);
    // 충돌 박스 가장자리까지의 거리로 판정
    const d = (p: Spot) => Math.hypot(Math.max(0, Math.abs(h.x - p.x) - p.bw / 2), Math.max(0, p.y - p.bh - h.y - FOOT, h.y + FOOT - p.y));
    this.near = this.spots.filter(p => d(p) < NEAR).sort((a, b) => d(a) - d(b))[0];
    this.plates.forEach((t, i) => { const on = this.spots[i] === this.near; t.setColor(on ? '#1a1208' : '#fff6dd').setBackgroundColor(on ? '#ffd75a' : '#14100cdd'); });
    const i = this.near ? this.spots.indexOf(this.near) : -1;
    this.bubble.setVisible(i >= 0);
    if (i >= 0) this.bubble.setPosition(this.plates[i].x, this.plates[i].y - 10);
  }
}

/** 거점 상단 정보·조이스틱·상호작용 버튼 (카메라 이동과 무관) */
export class HubUI extends Phaser.Scene {
  private tick = () => {};
  constructor() { super('hubui'); }
  create() {
    const hub = this.scene.get('cave') as Hub, s = load(), a = safeArea(this.scale), k = uiK(), w = a.w / k, h = a.h / k;
    this.cameras.main.setSize(this.scale.width, this.scale.height).setOrigin(0).setZoom(view.res * k).setScroll(-a.l / k, -a.t / k);
    const text = (x: number, y: number, t: string, size: number, color = '#eee8da') =>
      this.add.text(x, y, t, { fontFamily: FONT, resolution: view.res, fontSize: `${size}px`, color, stroke: '#000', strokeThickness: 3 }).setOrigin(0, 0.5);
    // 9-slice 상단 바: 경지 뱃지 + 아이콘 + 수치
    const frame = this.add.nineslice(6, 6, 'ui_button', 0, 100, 60, 20, 20, 20, 20).setOrigin(0).setScale(0.5);
    const realm = text(24, 21, realmName(s.realm), 12, '#1a1208').setStroke('#000', 0).setDepth(2);
    this.add.rectangle(18, 21, realm.width + 12, 18, 0xd8a84a).setOrigin(0, 0.5).setDepth(1);
    // 세로: 2줄(경지 / 재화)로 두고 우측 설정·전체화면 버튼 폭(약 100)은 비움
    const tall = view.h > view.w, ry = tall ? 46 : 21, from = this.children.length;
    let x = tall ? 16 : 18 + realm.width + 20;
    for (const [icon, value] of [['ui_neigong', s.realm < META.realm.max ? `내공 ${s.neigong}/${breakCost(s.realm)}` : `내공 ${s.neigong}`], ['item_silver', `은자 ${s.silver}`], ['ui_stone', `강화석 ${s.stones}`]]) {
      this.add.image(x + 8, ry, icon).setDisplaySize(16, icon === 'item_silver' ? 11 : 16);
      x += text(x + 19, ry, value, tall ? 11 : 12, '#ffe28a').width + (tall ? 25 : 29);
    }
    if (s.reincarnations) { this.add.image(24, ry + 30, 'ui_reincarnation').setDisplaySize(18, 18); text(36, ry + 30, `윤회 ${s.reincarnations}회 (원기 ${s.karma})`, 11, '#ffe28a'); }
    if (s.realm < META.realm.max) {
      const gx = tall ? 16 : 18 + realm.width + 20;
      this.add.rectangle(gx, ry + 10, 70, 3, 0x333333).setOrigin(0, 0.5);
      this.add.rectangle(gx, ry + 10, 70 * Math.min(1, s.neigong / breakCost(s.realm)), 3, 0xffd75a).setOrigin(0, 0.5);
    }
    if (tall) {
      const max = w - 108, f = Math.min(1, max / (x - 16));
      for (const o of this.children.list.slice(from) as Phaser.GameObjects.Image[]) { o.x = 16 + (o.x - 16) * f; o.setScale(o.scaleX * f, o.scaleY * f); }
      frame.setSize(Math.max(realm.width + 36, Math.min(max, x - 16) + 14) * 2, 112);
    } else frame.setSize((x + 2) * 2, 60);
    if (saveFailed) text(10, tall ? 74 : 46, '자동 저장 불가: 설정에서 저장코드를 복사하세요', 11, '#ff8080');
    const bx = w - 60, by = h - 62;
    const halo = this.add.circle(bx, by, 44).setStrokeStyle(5, 0xffd75a, 0.9);
    this.tweens.add({ targets: halo, scale: 1.16, alpha: 0.25, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const ring = this.add.circle(bx, by, 39, 0x3a2a12, 1).setStrokeStyle(3, 0xffe28a);
    const btn = this.add.image(bx, by, 'ui_circle').setDisplaySize(72, 72).setInteractive().on('pointerdown', () => hub.interact());
    const label = text(bx, by, '', 13, '#fff6dd').setOrigin(0.5);
    const input = createInput(this, hub as never, () => false);
    this.input.keyboard?.on('keydown-E', () => hub.interact());
    this.tick = () => {
      input.poll();
      for (const o of [halo, ring, btn, label]) o.setVisible(!!hub.near);
      if (hub.near) label.setText(hub.near.action);
    };
    const again = () => { if (view.fill && this.scene.isActive('cave')) this.scene.restart(); }; // 거점을 나갈 때의 크기 변경에는 재시작하지 않음
    onResize(this, again);
    this.events.once('shutdown', () => input.release());
  }
  update() { this.tick(); }
}

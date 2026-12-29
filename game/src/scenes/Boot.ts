import Phaser from 'phaser';
import { ANIMS, ASSETS } from '../config/assetManifest';
import FX from '../data/fx.json';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import ITEMS from '../data/items.json';
import { load } from '../systems/save';
import { FONT } from '../systems/screen';

/** 타이틀 뒤에 불러도 되는 에셋: 2~4지역, 그 보스, 미장착 코스튬 */
const later = (key: string) => /^(tile_(blood|canyon|ice)|deco_(blood|canyon|ice)|brazier_|boss_(blood|nokrim|ice)|frost_wolf$|ice_(guard|lancer|sorcerer)$)/.test(key)
  || ['demonic', 'orthodox', 'assassin', 'hermit'].some(c => c !== load().costumes.equipped && key.startsWith(`hero_${c}_`));

export default class Boot extends Phaser.Scene {
  constructor() { super('boot'); }
  preload() {
    this.load.on('progress', (v: number) => document.getElementById('bar')?.style.setProperty('width', `${v * 100}%`));
    this.load.on('loaderror', (f: Phaser.Loader.File) => console.info(`[asset] 임시 도형 사용: ${f.key}`));
    this.queue(ASSETS.filter(a => !later(a.key)));
    for (const [k, f] of Object.entries(FX)) this.load.spritesheet(`fx_${k}`, `assets/fx/${k}.png`, { frameWidth: f.w, frameHeight: f.h });
  }
  queue(list: typeof ASSETS) {
    for (const a of list) this.load.spritesheet(a.key, `assets/${a.path}`, { frameWidth: a.w, frameHeight: a.h });
  }
  create() {
    // 글꼴은 300ms만 기다리고, 늦게 오면 화면의 글자를 다시 그림
    let late = false;
    const font = Promise.resolve(document.fonts?.load(`12px Galmuri11`, '무림')).catch(() => {});
    Promise.race([font, new Promise(r => setTimeout(() => { late = true; r(0); }, 300))]).then(() => {
      this.build();
      (window as any).hideSplash?.();
      if (!late) return;
      const redraw = (o: any) => { o.updateText?.(); o.list?.forEach(redraw); };
      const game = this.game;
      font.then(() => document.fonts?.ready).then(() => game.scene.getScenes(true).forEach(sc => sc.children.list.forEach(redraw)));
    });
  }
  /** 프레임 바깥 1px에 빙청색 윤곽선을 덧그려 시트를 다시 등록 (본체 픽셀은 그대로) */
  addFrostRim(key: string, fw: number, fh: number) {
    const img = this.textures.get(key).getSourceImage() as HTMLImageElement, w = img.width, h = img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0);
    const src = c.getImageData(0, 0, w, h).data, out = c.getImageData(0, 0, w, h);
    const cols = Math.floor(w / fw);
    for (let i = 0; i < cols; i++) {
      // 이웃 검사는 프레임 안에서만 해서 옆 프레임으로 번지지 않게 함
      const solid = (x: number, y: number) => x >= 0 && x < fw && y >= 0 && y < fh && src[(y * w + i * fw + x) * 4 + 3] > 128;
      for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        const p = (y * w + i * fw + x) * 4;
        if (src[p + 3] === 0 && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) out.data.set([170, 224, 255, 130], p);
      }
    }
    c.putImageData(out, 0, 0);
    this.textures.remove(key);
    const t = this.textures.createCanvas(key, w, h)!;
    t.getContext().drawImage(canvas, 0, 0);
    for (let i = 0; i < cols; i++) t.add(i, 0, i * fw, 0, fw, fh);
    t.refresh();
  }
  build(list = ASSETS.filter(a => !later(a.key)), first = true) {
    if (first)
    for (const [k, f] of Object.entries(FX)) {
      const key = `fx_${k}`;
      if (this.textures.exists(key)) {
        // fx.json의 from·to·fps: 시트의 일부 구간만 빠르게 재생
        const { from, to, fps } = f as { from?: number; to?: number; fps?: number };
        // start·end에 undefined를 넘기면 Phaser가 기본값을 쓰지 않아 0프레임이 되므로 반드시 채워서 넘김
        const frames = this.anims.generateFrameNumbers(key, { start: from ?? 0, end: to ?? -1 });
        if (frames.length) this.anims.create({ key, frames, frameRate: fps ?? 15, repeat: f.loop ? -1 : 0 });
        else console.error(`[asset] ${key}: 애니메이션 프레임 0개`);
      }
    }
    for (const a of list) {
      if (!this.textures.exists(a.key)) {
        const t = this.textures.createCanvas(a.key, a.w, a.h)!, c = t.getContext();
        c.fillStyle = a.color;
        const tile = a.key.startsWith('tile_');
        if (tile) { c.fillRect(0, 0, a.w, a.h); c.fillStyle = '#ffffff10'; c.fillRect(0, 0, a.w, 1); c.fillRect(0, 0, 1, a.h); }
        else if (a.w <= 16) { c.beginPath(); c.arc(a.w / 2, a.h / 2, a.w * 0.35, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#000'; c.stroke(); }
        else {
          c.fillRect(a.w * 0.2, a.h * 0.15, a.w * 0.6, a.h * 0.8);
          c.fillStyle = '#fff'; c.textAlign = 'center';
          // 아이콘 임시 도형에는 한글 한 글자
          const name = [...SKILLS, ...MERGES].find(k => k.id === a.key)?.name ?? ITEMS.slots.find(x => x.icon === a.key)?.label;
          c.font = name ? `12px ${FONT}` : `8px ${FONT}`;
          c.fillText(name ? name[0] : a.key.slice(0, 6), a.w / 2, a.h * 0.7);
        }
        t.refresh();
      } else if (!ANIMS.some(x => x[1] === a.key) && this.textures.get(a.key).frameTotal > 2) {
        this.anims.create({ key: a.key, frames: this.anims.generateFrameNumbers(a.key, {}), frameRate: 8, repeat: -1 });
      }
    }
    // 서리 늑대는 4지역 바닥에 묻히므로 애니메이션을 만들기 전에 윤곽선을 한 번 입힘
    if (list.some(a => a.key === 'frost_wolf') && this.textures.exists('frost_wolf')) {
      const img = this.textures.get('frost_wolf').getSourceImage();
      if (img.width >= 192 && img.height >= 48) this.addFrostRim('frost_wolf', 48, 48);
    }
    for (const [key, tex, start, end, frameRate, repeat] of ANIMS) {
      // 파일이 없거나 프레임이 모자라면 건너뜀(임시 도형 사용)
      // 화염막 고리는 fx 시트(ASSETS 밖)를 쓰므로 첫 빌드에서 따로 통과시킴
      if (!list.some(a => a.key === tex) && !(first && (key === 'aura_loop' || key === 'slam_fast') && this.textures.exists(tex))) continue;
      const n = this.textures.get(tex).frameTotal - 1;
      if (n > end) this.anims.create({ key, frames: this.anims.generateFrameNumbers(tex, { start, end }), frameRate, repeat });
      else if (n > 1) console.warn(`[asset] ${tex}: 프레임 ${n}개, ${end + 1}개 필요`);
    }
    // 그림·UI·발광 이펙트는 부드럽게, 도트 캐릭터는 nearest 유지
    for (const a of list) if (/^(bg_|ui_panel|ui_button|ui_bar|ui_circle|vfx_slash|logo|portrait_)/.test(a.key)) this.textures.get(a.key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    if (!first) return;
    // 타이틀을 띄운 채 전투 전용 에셋을 이어서 로드
    this.scene.launch('title');
    const rest = ASSETS.filter(a => later(a.key));
    this.load.once('complete', () => { this.build(rest, false); this.load.off('loaderror'); this.game.registry.set('lazy', true); this.game.events.emit('lazy'); });
    this.queue(rest);
    this.load.start();
  }
}

import Phaser from 'phaser';
import D from '../data/game.json';
import { depthAt, DEPTH_GROUND_FX } from './ground';
import { Field, type Obstacle } from './obstacles';

/** 밑동 원: [그림 속 x(px), 반경] . foot: 그림 속 바닥선 y */
interface Base { foot: number; circles: [number, number][] }
const BASE: Record<string, Base> = {
  deco_tomb: { foot: 57, circles: [[27, 16]] },
  deco_grove: { foot: 98, circles: [[45, 17]] },
};
interface Deco { key: string; chance: number; alpha: number; depth: number; min: number; max: number; rotate?: boolean }
const SETS: Record<string, Deco[]> = {
  bamboo: [
    { key: 'deco_dirt', chance: 0.55, alpha: 0.85, depth: 0.2, min: 0.6, max: 1.3, rotate: true },
    { key: 'deco_tomb', chance: 0.2, alpha: 0.9, depth: 0, min: 0.8, max: 1 },
    { key: 'deco_grove', chance: 0.28, alpha: 0.95, depth: 0, min: 0.75, max: 1.1 },
  ],
};
/** 2·3지역: 밑동 원 [폭 대비 x, 반경]. 긴 목책은 3개를 이어 캡슐로 */
const LONG: [number, number][] = [[0.2, 15], [0.5, 15], [0.8, 15]];
const SOLID: Record<string, [string, number, [number, number][]][]> = {
  ice: [['deco_ice_pine', 20, [[0.5, 14]]], ['deco_ice_crystal', 14, [[0.36, 15], [0.64, 15]]], ['deco_ice_stele', 8, [[0.5, 16]]]],
  canyon: [['deco_canyon_wall', 15, LONG], ['deco_canyon_barricade', 15, LONG], ['deco_canyon_spikes', 15, LONG], ['deco_canyon_outpost', 15, LONG],
    ['deco_canyon_rock', 20, [[0.35, 17], [0.65, 17]]], ['deco_canyon_pine', 20, [[0.45, 14]]]],
  battlefield: [['deco_blood_palisade', 1, LONG], ['deco_blood_barricade_guard', 1, LONG], ['deco_blood_stele', 1, [[0.3, 16], [0.55, 15]]], ['deco_blood_tree', 1, [[0.62, 15]]]],
};
/** 2지역 그림자 [폭 대비 x, 밑에서 올린 높이 비율, 폭 비율]. 지면이 그려진 프롭(3지역)은 없고, 5·6지역은 bake()가 그림 윤곽대로 만듦 */
const SHADE: Record<string, [number, number, number][]> = {
  deco_canyon_wall: [[0.5, 0.12, 0.72]], deco_canyon_barricade: [[0.5, 0.14, 0.62]], deco_canyon_outpost: [[0.5, 0.13, 0.68]], deco_canyon_rock: [[0.5, 0.15, 0.66]],
  deco_canyon_spikes: [[0.12, 0.17, 0.2], [0.36, 0.1, 0.22], [0.55, 0.15, 0.2], [0.72, 0.23, 0.2], [0.88, 0.31, 0.18]],
  deco_canyon_pine: [[0.41, 0.14, 0.3], [0.67, 0.1, 0.18], [0.86, 0.18, 0.16]],
};
const FLAT: Record<string, [string, number, number][]> = {
  ice: [['deco_ice_patch', 0.4, 0.2]],
  canyon: [['deco_canyon_patch', 0.4, 0.2]],
  battlefield: [['deco_blood_patch', 0.4, 0.2], ['deco_blood_fallen_orthodox', 0.12, DEPTH_GROUND_FX + 0.01], ['deco_blood_fallen_factions', 0.12, DEPTH_GROUND_FX + 0.01]],
};

/** 점프·대시 돌파 지형: 그림 중심 기준 충돌 원 [dx, dy, r]. crack은 바닥에 깔림 */
type Circles = [number, number, number][];
const row = (r: number): Circles => [[-48, 0, r], [-16, 0, r], [16, 0, r], [48, 0, r]];
type Vault = { key: string; crack?: boolean; circles: Circles };
const diag: Circles = [[-34, -12, 18], [0, 4, 18], [34, 20, 18]];
const VAULTS: Record<string, Vault[]> = {
  hwasan: [
    { key: 'deco_hs_rock_h', circles: row(15) },
    { key: 'deco_hs_rail_h', circles: row(13) },
    { key: 'deco_hs_rock_d', circles: diag },
    { key: 'deco_hs_rail_d', circles: diag },
  ],
  namgung: [
    { key: 'deco_ng_wall_h', circles: row(15) },
    { key: 'deco_ng_rail_h', circles: row(13) },
    { key: 'deco_ng_wall_d', circles: diag },
    { key: 'deco_ng_rail_d', circles: diag },
  ],
  ice: [
  { key: 'deco_ice_cliff_h', circles: row(15) },
  { key: 'deco_ice_crack_h', crack: true, circles: row(13) },
  { key: 'deco_ice_cliff_d', circles: [[-34, -12, 18], [0, 4, 18], [34, 20, 18]] },
  { key: 'deco_ice_crack_d', crack: true, circles: [[-32, 19, 15], [0, 0, 15], [32, -19, 15]] },
  ],
};
/** 5·6지역 프롭·장애물 표시 배율 (충돌 반경도 같이 줄임) */
const SMALL = 0.79;
/** 어두운 청석 바닥에서 뜨지 않게 곱하는 남회색 */
const TINT: Record<string, number> = { deco_ng_rail_h: 0x7c889a, deco_ng_rail_d: 0x7c889a };

/** 접지 그림자 색 [r, g, b] */
const AO_RGB: Record<string, [number, number, number]> = { namgung: [0x09, 0x10, 0x1a], hwasan: [0x16, 0x19, 0x22] };
/** 그림자용으로 아래에 더하는 여백(px), 바닥선으로 보는 하단 높이 비율, 수직 압축 */
const PAD = 6, BAND = 0.21, SQUASH = 0.38;

function boxBlur(a: Float32Array, w: number, h: number, r: number) {
  const out = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (x + i >= 0 && x + i < w) sum += a[(y + j) * w + x + i] || 0;
    out[y * w + x] = sum / (2 * r + 1) ** 2;
  }
  return out;
}

/** 열별 최하단 윤곽을 눌러 만든 접지 그림자를 원본 뒤에 합성한 텍스처 키. 원본 픽셀은 그대로 */
function bake(s: Phaser.Scene, stage: string, key: string) {
  const id = `${key}__ao`;
  if (s.textures.exists(id)) return id;
  const img = s.textures.get(key).getSourceImage() as HTMLImageElement, w = img.width, h = img.height;
  const tex = s.textures.createCanvas(id, w, h + PAD)!, ctx = tex.getContext();
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data, solid = (x: number, y: number) => src[(y * w + x) * 4 + 3] > 127;
  const bottom = Array.from({ length: w }, (_, x) => { let y = h - 1; while (y >= 0 && !solid(x, y)) y--; return y; });
  const floor = Math.max(...bottom), band = Math.max(4, Math.round(h * BAND));
  const soft = new Float32Array(w * (h + PAD)), near = new Float32Array(w * (h + PAD));
  const put = (a: Float32Array, x: number, y: number) => { if (x >= 0 && x < w && y >= 0 && y < h + PAD) a[y * w + x] = 1; };
  bottom.forEach((b, x) => {
    // 바닥에서 떠 있는 부분(가지·처마)은 그림자를 만들지 않음
    if (b < 0 || b < floor - band) return;
    let n = 0;
    while (n < band && b - n >= 0 && solid(x, b - n)) n++;
    for (let d = -Math.ceil(n * SQUASH); d <= 2; d++) put(soft, x + 2, b + d + 2);
    for (let d = 0; d <= 3; d++) put(near, x + 1, b + d);
  });
  const far = boxBlur(soft, w, h + PAD, 2), tight = boxBlur(near, w, h + PAD, 1);
  const out = ctx.createImageData(w, h + PAD), rgb = AO_RGB[stage];
  for (let i = 0; i < far.length; i++) out.data.set([...rgb, Math.round(255 * Math.max(0.3 * far[i], 0.52 * tight[i]))], i * 4);
  ctx.clearRect(0, 0, w, h + PAD);
  ctx.putImageData(out, 0, 0);
  ctx.drawImage(img, 0, 0);
  tex.refresh();
  return id;
}

/** 정적 장식·그림자를 512px 구역으로 묶어 화면 밖 구역만 숨김 */
const ZONE = 512, ZONE_MARGIN = 240;
type Shown = Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
interface Zone { x0: number; y0: number; x1: number; y1: number; on: boolean; items: Shown[] }
const zonesOf = new WeakMap<Phaser.Scene, Map<number, Zone>>();

function zone(s: Phaser.Scene, x: number, y: number) {
  const zones = zonesOf.get(s)!, i = Math.floor(x / ZONE), j = Math.floor(y / ZONE), k = (i + 4096) * 8192 + (j + 4096);
  let z = zones.get(k);
  if (!z) zones.set(k, z = { x0: i * ZONE, y0: j * ZONE, x1: (i + 1) * ZONE, y1: (j + 1) * ZONE, on: true, items: [] });
  return z;
}
/** 장식 이미지를 구역에 등록. 구역 경계는 실제 그림 크기(배율·원점·회전 반영)까지 넓힘 */
function track(s: Phaser.Scene, o: Phaser.GameObjects.Image) {
  const z = zone(s, o.x, o.y), b = o.getBounds();
  z.x0 = Math.min(z.x0, b.x); z.y0 = Math.min(z.y0, b.y); z.x1 = Math.max(z.x1, b.right); z.y1 = Math.max(z.y1, b.bottom);
  z.items.push(o);
  return o;
}
/** 구역별 그림자 Graphics. 원래의 단일 Graphics와 같은 생성 시점에 만들어 같은 깊이 안의 순서를 유지 */
function shades(s: Phaser.Scene, size: number, alpha: number) {
  const n = Math.ceil(size / ZONE) + 1, list: Phaser.GameObjects.Graphics[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const g = s.add.graphics().setDepth(0.4).fillStyle(0x000000, alpha);
    zone(s, i * ZONE, j * ZONE).items.push(g);
    list.push(g);
  }
  const clamp = (v: number) => Phaser.Math.Clamp(Math.floor(v / ZONE), 0, n - 1);
  return (x: number, y: number) => list[clamp(x) * n + clamp(y)];
}

/** 카메라 위치·줌에서 직접 화면 범위를 구해 첫 프레임과 크기 변경 직후에도 어긋나지 않게 함 */
export function cullDeco(s: Phaser.Scene) {
  const zones = zonesOf.get(s);
  if (!zones) return;
  const c = s.cameras.main, cx = c.scrollX + c.width / 2, cy = c.scrollY + c.height / 2;
  const w = c.width / c.zoom / 2 + ZONE_MARGIN, h = c.height / c.zoom / 2 + ZONE_MARGIN;
  for (const z of zones.values()) {
    const on = z.x1 >= cx - w && z.x0 <= cx + w && z.y1 >= cy - h && z.y0 <= cy + h;
    if (on === z.on) continue;
    z.on = on;
    for (const o of z.items) o.setVisible(on);
  }
}

/** 맵 중심 기준 좌표. foot 프롭은 y가 바닥선, 벽은 그림 중심 */
type Spot = [string, number, number];
/** 좌우 한 쌍으로 함께 놓거나 함께 빼는 묶음. x > 0 쪽만 적으면 거울상을 만듦 */
const pair = (...items: Spot[]): Spot[] => items.flatMap(([k, x, y]) => x ? [[k, x, y], [k, -x, y]] as Spot[] : [[k, x, y]] as Spot[]);
/** 벽 2칸과 양 끝의 등(화로) 한 쌍 */
const wall = (lamp: string, x: number, y: number): Spot[] => pair(
  ['deco_ng_wall_h', x - 48.6, y], ['deco_ng_wall_h', x + 48.6, y], [lamp, x - 138, y + 20], [lamp, x + 138, y + 20]);
const NS = [-1, 1];

const LAYOUT: Record<string, Spot[][]> = {
  namgung: [
    ...NS.map(n => pair(['deco_ng_statue', 260, 420 * n])),
    ...NS.map(n => wall('deco_ng_brazier', 680, 600 * n)),
    ...NS.flatMap(n => [wall('deco_ng_lantern', 340, 1040 * n), wall('deco_ng_lantern', 940, 1040 * n)]),
    ...[-220, 0, 220].flatMap(y => [pair(['deco_ng_rack', 660, y]), pair(['deco_ng_pine', 880, y])]),
    ...NS.map(n => pair(['deco_ng_rail_h', 340, 790 * n])),
  ],
  hwasan: [
    ...NS.flatMap(n => [420, 720, 1020].map(d => pair(['deco_hs_lantern', 170, d * n]))),
    ...[420, 720, 1020].flatMap(d => NS.map(n => pair(['deco_hs_lantern', d, 170 * n]))),
    ...NS.flatMap(n => [pair(['deco_hs_plum', 470, 470 * n]), pair(['deco_hs_plum', 1020, 1040 * n]), pair(['deco_hs_stele', 580, 720 * n])]),
    ...NS.flatMap(n => [390, 610].flatMap(y => [pair(['deco_hs_rack', 780, y * n]), pair(['deco_hs_dummy', 1000, y * n])])),
    ...NS.map(n => pair(['deco_hs_rock_h', 451.4, 1060 * n], ['deco_hs_rock_h', 548.6, 1060 * n])),
    ...NS.map(n => pair(['deco_hs_rail_h', 1040, 830 * n])),
  ],
};
/** 바닥 문양 4곳. 우물·기둥과 겹치면 네 곳을 통째로 다음 후보로 옮김 */
const cross = (d: number): [number, number][] => [[d, 0], [-d, 0], [0, d], [0, -d]];
const diagonal = (d: number): [number, number][] => [[d, d], [-d, d], [d, -d], [-d, -d]];
const FLOOR: Record<string, { key: string; at: [number, number][][] }> = {
  namgung: { key: 'deco_ng_mosaic', at: [cross(440), diagonal(330), cross(540)] },
  hwasan: { key: 'deco_hs_petals', at: [diagonal(300), diagonal(360), diagonal(880)] },
};
/** 밑동 원 [폭 대비 x, 반경] */
const FOOTING: Record<string, [number, number][]> = {
  deco_hs_plum: [[0.5, 14]], deco_hs_stele: [[0.5, 17]], deco_hs_dummy: [[0.5, 13]], deco_hs_lantern: [[0.5, 12]], deco_hs_rack: [[0.35, 15], [0.65, 15]],
  deco_ng_pine: [[0.5, 14]], deco_ng_statue: [[0.5, 17]], deco_ng_brazier: [[0.5, 15]], deco_ng_lantern: [[0.5, 12]], deco_ng_rack: [[0.35, 15], [0.65, 15]],
};

/** 5·6지역: 고정 좌표 대칭 배치. 우물·기둥에 걸리는 묶음은 좌우 함께 뺌 */
function formal(s: Phaser.Scene, stage: string, size: number, field: Field) {
  const c = size / 2, taken = [...field.list];
  for (const group of LAYOUT[stage]) {
    const items = group.map(([key, dx, dy]) => {
      const x = c + dx, y = c + dy, v = VAULTS[stage].find(e => e.key === key), { width } = s.textures.getFrame(key);
      const circles: Obstacle[] = v
        ? v.circles.map(([cx, cy, r]) => ({ x: x + cx * SMALL, y: y + cy * SMALL, r: r * SMALL, vault: true }))
        : FOOTING[key].map(([f, r]) => ({ x: x + (f - 0.5) * width * SMALL, y: y - r * SMALL * 0.8, r: r * SMALL }));
      return { key, x, y, wall: !!v, circles };
    });
    if (items.some(i => i.circles.some(a => taken.some(o => Math.hypot(a.x - o.x, a.y - o.y) < a.r + o.r + 40)))) continue;
    for (const i of items) {
      i.circles.forEach(o => field.add(o));
      const h = s.textures.getFrame(i.key).height;
      // 아래 여백만큼 원점을 보정해 그림 위치는 원본과 같게
      track(s, s.add.image(i.x, i.y, bake(s, stage, i.key)).setOrigin(0.5, (i.wall ? h / 2 : h) / (h + PAD)).setScale(SMALL)
        .setDepth(depthAt(i.wall ? i.y + 8 * SMALL : i.circles[0].y)).setTint(TINT[i.key] ?? 0xffffff));
    }
  }
  const F = FLOOR[stage], { width: w, height: h } = s.textures.getFrame(F.key);
  const free = (at: [number, number][]) => at.every(([x, y]) => field.list.every(o => Math.hypot(Math.max(0, Math.abs(o.x - c - x) - w / 2), Math.max(0, Math.abs(o.y - c - y) - h / 2)) >= o.r + 8));
  for (const [x, y] of F.at.find(free) ?? F.at[0]) track(s, s.add.image(c + x, c + y, F.key).setDepth(DEPTH_GROUND_FX + 0.02));
  return field;
}

/** 시작 지점·우물·화로에서 180px, 서로 260px 이상 띄워 통로가 막히지 않게 함 */
function placeVaults(s: Phaser.Scene, stage: string, size: number, field: Field) {
  const VAULT = VAULTS[stage];
  const rnd = new Phaser.Math.RandomDataGenerator([`vault_${stage}`]), want = rnd.between(5, 6);
  const keep = [{ x: size / 2, y: size / 2 }, ...field.list], placed: { x: number; y: number }[] = [];
  for (let t = 0; t < 600 && placed.length < want; t++) {
    const x = rnd.between(160, size - 160), y = rnd.between(160, size - 160), v = VAULT[placed.length % VAULT.length];
    const circles = v.circles.map(([dx, dy, r]) => ({ x: x + dx, y: y + dy, r, vault: true }));
    if (placed.some(p => Math.hypot(p.x - x, p.y - y) < 260) || circles.some(c => keep.some(p => Math.hypot(c.x - p.x, c.y - p.y) < 180 + c.r))) continue;
    placed.push({ x, y });
    circles.forEach(c => field.add(c));
    track(s, s.add.image(x, y, v.key).setDepth(v.crack ? DEPTH_GROUND_FX + 0.05 : depthAt(y + 8)));
  }
}

/** 연한 빙판 금지 구역: slicks = 진한 빙판 중심, warm = 화로·우물 */
export interface NoPatch { slicks: { x: number; y: number }[]; warm: { x: number; y: number }[] }
const PATCH_SLICK = 165, PATCH_WARM = 110, PATCH_GAP = 135;

/** 연한 빙판. 배치용 난수(rnd)는 그대로 두고 크기·투명도는 따로 뽑아 다른 장식 위치가 바뀌지 않게 함 */
function icePatches(s: Phaser.Scene, rnd: Phaser.Math.RandomDataGenerator, chance: number, depth: number, each: (cell: number, fn: (x: number, y: number) => void) => void, no: NoPatch) {
  const look = new Phaser.Math.RandomDataGenerator(['ice_patch']), placed: { x: number; y: number; k: number }[] = [];
  const { width, height } = s.textures.getFrame('deco_ice_patch');
  const within = (list: { x: number; y: number }[], x: number, y: number, r: number) => list.some(p => Math.hypot(p.x - x, p.y - y) <= r);
  each(210, (x, y) => {
    if (rnd.frac() >= chance) return;
    const flip = rnd.frac() < 0.5, k = look.realInRange(0.85, 1.15), alpha = look.realInRange(0.26, 0.32);
    if (within(no.slicks, x, y, PATCH_SLICK) || within(no.warm, x, y, PATCH_WARM) || within(placed, x, y, PATCH_GAP)) return;
    // 큰 조각끼리는 135px 밖에서도 가장자리가 닿으므로 그림 크기로 한 번 더 확인
    if (placed.some(p => Math.abs(p.x - x) < width * (p.k + k) / 2 && Math.abs(p.y - y) < height * (p.k + k) / 2)) return;
    placed.push({ x, y, k });
    track(s, s.add.image(x, y, 'deco_ice_patch').setScale(k).setDepth(depth).setFlipX(flip).setAlpha(alpha));
  });
}

function remaster(s: Phaser.Scene, stage: string, size: number, field: Field, no: NoPatch) {
  const rnd = new Phaser.Math.RandomDataGenerator([stage]), shade = shades(s, size, 0.25);
  const list = SOLID[stage], total = list.reduce((a, e) => a + e[1], 0);
  if (VAULTS[stage]) placeVaults(s, stage, size, field);
  const each = (cell: number, fn: (x: number, y: number) => void) => {
    for (let x = 0; x < size; x += cell) for (let y = 0; y < size; y += cell) fn(x + rnd.between(0, cell), y + rnd.between(0, cell));
  };
  for (const [key, chance, depth] of FLAT[stage] ?? []) {
    if (key === 'deco_ice_patch') icePatches(s, rnd, chance, depth, each, no);
    else each(210, (x, y) => { if (rnd.frac() < chance) track(s, s.add.image(x, y, key).setDepth(depth).setFlipX(rnd.frac() < 0.5)); });
  }
  each(190, (x, y) => {
    if (rnd.frac() > 0.65) return;
    let r = rnd.frac() * total;
    const [key, , base] = list.find(e => (r -= e[1]) < 0) ?? list[0];
    const flip = rnd.frac() < 0.5, frame = s.textures.getFrame(key), { width, height } = frame;
    const circles = base.map(([f, R]) => ({ x: x + (f - 0.5) * width * (flip ? -1 : 1), y: y - R * 0.8, r: R }));
    if (circles.some(c => Math.hypot(c.x - size / 2, c.y - size / 2) - c.r < 130 || field.list.some(o => Math.hypot(c.x - o.x, c.y - o.y) - c.r - o.r < 40))) return;
    circles.forEach(c => field.add(c));
    track(s, s.add.image(x, y, key).setOrigin(0.5, 1).setFlipX(flip).setDepth(depthAt(circles[0].y)));
    for (const [f, lift, w] of SHADE[key] ?? []) {
      const ex = x + (f - 0.5) * width * (flip ? -1 : 1), ey = y - height * lift;
      shade(ex, ey).fillEllipse(ex, ey, width * w, width * w * 0.2);
    }
  });
  return field;
}
/** 시작 지점 비움 반경, 장애물 가장자리 사이 최소 통로 */
const CLEAR = 120, GAP = 34;

/** 지역별 고정 시드라 판마다 같은 자리. reserved(우물)를 먼저 넣고, 통로가 안 남는 장식은 건너뜀 */
export function scatterDeco(s: Phaser.Scene, stage: string, size: number, reserved: Obstacle[], noPatch: NoPatch = { slicks: [], warm: [] }) {
  const rnd = new Phaser.Math.RandomDataGenerator([stage]), cell = 190, field = new Field();
  reserved.forEach(o => field.add(o));
  zonesOf.set(s, new Map());
  if (LAYOUT[stage]) return formal(s, stage, size, field);
  if (SOLID[stage]) return remaster(s, stage, size, field, noPatch);
  const shade = shades(s, size, 0.36);
  for (const d of SETS[stage] ?? SETS.bamboo)
    for (let x = 0; x < size; x += cell) for (let y = 0; y < size; y += cell) {
      if (rnd.frac() > d.chance) continue;
      const px = x + rnd.between(0, cell), py = y + rnd.between(0, cell), k = rnd.realInRange(d.min, d.max), flip = rnd.frac() < 0.5, angle = d.rotate ? rnd.between(0, 359) : 0;
      const base = BASE[d.key], frame = s.textures.getFrame(d.key);
      let circles: Obstacle[] = [];
      if (base) {
        const foot = py + (base.foot - frame.height / 2) * k;
        circles = base.circles.map(([cx, r]) => {
          const R = Phaser.Math.Clamp(r * k, 12, 18);
          return { x: px + (cx - frame.width / 2) * k * (flip ? -1 : 1), y: foot - R * 0.7, r: R };
        });
        const blocked = circles.some(c => Math.hypot(c.x - D.map / 2, c.y - D.map / 2) - c.r < CLEAR
          || field.list.some(o => Math.hypot(c.x - o.x, c.y - o.y) - c.r - o.r < GAP));
        if (blocked) continue;
      }
      const o = s.add.image(px, py, d.key).setScale(k).setFlipX(flip).setAlpha(d.alpha).setDepth(d.depth).setAngle(angle);
      if (!base) { track(s, o); continue; }
      circles.forEach(c => field.add(c));
      // 발밑 선을 기준으로 캐릭터와 앞뒤를 가림
      track(s, o.setDepth(depthAt(circles[0].y)));
      const sy = py + (base.foot - frame.height / 2) * k - 3;
      shade(px, sy).fillEllipse(px, sy, o.displayWidth * 0.7, o.displayWidth * 0.2);
    }
  return field;
}

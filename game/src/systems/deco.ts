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
  hwasan: [['deco_hs_plum', 14, [[0.5, 14]]], ['deco_hs_stele', 8, [[0.5, 17]]], ['deco_hs_dummy', 8, [[0.5, 13]]], ['deco_hs_lantern', 10, [[0.5, 12]]], ['deco_hs_rack', 8, [[0.35, 15], [0.65, 15]]]],
  namgung: [['deco_ng_pine', 14, [[0.5, 14]]], ['deco_ng_statue', 8, [[0.5, 17]]], ['deco_ng_brazier', 8, [[0.5, 15]]], ['deco_ng_lantern', 10, [[0.5, 12]]], ['deco_ng_rack', 8, [[0.35, 15], [0.65, 15]]]],
  ice: [['deco_ice_pine', 20, [[0.5, 14]]], ['deco_ice_crystal', 14, [[0.36, 15], [0.64, 15]]], ['deco_ice_stele', 8, [[0.5, 16]]]],
  canyon: [['deco_canyon_wall', 15, LONG], ['deco_canyon_barricade', 15, LONG], ['deco_canyon_spikes', 15, LONG], ['deco_canyon_outpost', 15, LONG],
    ['deco_canyon_rock', 20, [[0.35, 17], [0.65, 17]]], ['deco_canyon_pine', 20, [[0.45, 14]]]],
  battlefield: [['deco_blood_palisade', 1, LONG], ['deco_blood_barricade_guard', 1, LONG], ['deco_blood_stele', 1, [[0.3, 16], [0.55, 15]]], ['deco_blood_tree', 1, [[0.62, 15]]]],
};
/** 5·6지역 접지 그림자는 contact()에서 그림. 2지역 그림자 [폭 대비 x, 밑에서 올린 높이 비율, 폭 비율]. 지면이 그려진 프롭(3지역)은 없음 */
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
/** 밑동 폭 / 그림 폭 (접지 그림자용 근삿값) */
const FOOT: Record<string, number> = {
  deco_hs_plum: 0.45, deco_hs_stele: 0.65, deco_hs_dummy: 0.5, deco_hs_lantern: 0.6, deco_hs_rack: 0.85,
  deco_ng_pine: 0.45, deco_ng_statue: 0.7, deco_ng_brazier: 0.65, deco_ng_lantern: 0.6, deco_ng_rack: 0.85,
};
/** 어두운 청석 바닥에서 뜨지 않게 곱하는 남회색 */
const TINT: Record<string, number> = { deco_ng_rail_h: 0x7c889a, deco_ng_rail_d: 0x7c889a };
/** 납작한 접지 타원. 스프라이트 바로 아래 depth, rot은 사선 장애물용 */
function contact(s: Phaser.Scene, x: number, y: number, w: number, depth: number, rot = 0) {
  const c = Math.cos(rot), n = Math.sin(rot), rx = w / 2, ry = w * (rot ? 0.11 : 0.125);
  const pts = Array.from({ length: 32 }, (_, i) => {
    const a = i * Math.PI / 16, u = Math.cos(a) * rx, v = Math.sin(a) * ry;
    return new Phaser.Math.Vector2(x + u * c - v * n, y + u * n + v * c);
  });
  s.add.graphics().setDepth(depth - 0.001).fillStyle(0x14161a, 0.38).fillPoints(pts, true);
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
    s.add.image(x, y, v.key).setDepth(v.crack ? DEPTH_GROUND_FX + 0.05 : depthAt(y + 8));
  }
}

/** 5·6지역: 바닥 문양은 정해진 수만 띄워 놓고, 벽은 2~3개씩 이어 붙임 */
interface Rect { x: number; y: number; w: number; h: number }
const SPOTS: Record<string, { key: string; min: number; max: number; gap: number }> = {
  namgung: { key: 'deco_ng_mosaic', min: 4, max: 5, gap: 520 },
  hwasan: { key: 'deco_hs_petals', min: 6, max: 8, gap: 260 },
};
/** [장애물, 이어 놓는 수]. 사선(_d)은 늘 1개, 가로(_h)는 최대 2개. 남궁은 청기와 담장 위주 */
const PLAN: Record<string, [string, number][]> = {
  namgung: [['deco_ng_wall_h', 2], ['deco_ng_wall_d', 1], ['deco_ng_rail_h', 1], ['deco_ng_wall_h', 1], ['deco_ng_rail_d', 1]],
  hwasan: [['deco_hs_rock_h', 2], ['deco_hs_rail_d', 1], ['deco_hs_rail_h', 1], ['deco_hs_rock_d', 1], ['deco_hs_rock_h', 1]],
};
const overlap = (a: Rect, b: Rect) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const touches = (r: Rect, c: Obstacle) => Math.hypot(Math.max(0, Math.abs(c.x - r.x) - r.w / 2), Math.max(0, Math.abs(c.y - r.y) - r.h / 2)) < c.r + 8;

/** 벽 세트 간 380px, 사선끼리 420px, 중앙 220px·우물 180px 비움. 모든 조각은 점프·대시 돌파 가능 */
function placeWalls(s: Phaser.Scene, stage: string, size: number, field: Field) {
  const rnd = new Phaser.Math.RandomDataGenerator([`wall_${stage}`]);
  const wells = [...field.list], done: { x: number; y: number; d: boolean }[] = [], rects: Rect[] = [];
  for (const [key, n] of PLAN[stage]) {
    const v = VAULTS[stage].find(e => e.key === key)!, frame = s.textures.getFrame(key), d = key.endsWith('_d');
    const w = frame.width * SMALL, h = frame.height * SMALL;
    for (let t = 0; t < 600; t++) {
      const x = rnd.between(160, size - 160), y = rnd.between(160, size - 160);
      const pieces = Array.from({ length: n }, (_, i) => ({ x: x + w * 0.88 * i, y }));
      const circles = pieces.flatMap(p => v.circles.map(([cx, cy, r]) => ({ x: p.x + cx * SMALL, y: p.y + cy * SMALL, r: r * SMALL, vault: true })));
      if (pieces.some(p => p.x > size - 160 || done.some(o => Math.hypot(o.x - p.x, o.y - p.y) < (d && o.d ? 420 : 380)))) continue;
      if (circles.some(c => Math.hypot(c.x - size / 2, c.y - size / 2) - c.r < 220 || wells.some(o => Math.hypot(c.x - o.x, c.y - o.y) - c.r < 180))) continue;
      circles.forEach(c => field.add(c));
      for (const p of pieces) {
        const depth = depthAt(p.y + 8 * SMALL);
        done.push({ ...p, d });
        rects.push({ x: p.x, y: p.y, w, h });
        // 사선은 충돌 원 줄기(-34,-12 → 34,20)를 따라 눕힘
        if (d) contact(s, p.x, p.y + 18 * SMALL, w * 0.9, depth, Math.atan2(32, 68));
        else contact(s, p.x, p.y + h / 2 - 3, w * 0.9, depth);
        s.add.image(p.x, p.y, key).setScale(SMALL).setDepth(depth).setTint(TINT[key] ?? 0xffffff);
      }
      break;
    }
  }
  return rects;
}

/** 바닥 문양: 서로 gap 이상, 벽·우물과 겹치지 않게. 프롭은 뒤에 놓으면서 이 자리를 피함 */
function placeSpots(s: Phaser.Scene, stage: string, size: number, field: Field, walls: Rect[]) {
  const S = SPOTS[stage], rnd = new Phaser.Math.RandomDataGenerator([`spot_${stage}`]), want = rnd.between(S.min, S.max);
  const { width: w, height: h } = s.textures.getFrame(S.key), placed: Rect[] = [];
  for (let t = 0; t < 3000 && placed.length < want; t++) {
    const r = { x: rnd.between(160, size - 160), y: rnd.between(160, size - 160), w, h };
    if (placed.some(p => Math.hypot(p.x - r.x, p.y - r.y) < S.gap) || walls.some(o => overlap(r, o)) || field.list.some(c => touches(r, c))) continue;
    placed.push(r);
    s.add.image(r.x, r.y, S.key).setDepth(DEPTH_GROUND_FX + 0.02).setFlipX(rnd.frac() < 0.5);
  }
  return placed;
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
    s.add.image(x, y, 'deco_ice_patch').setScale(k).setDepth(depth).setFlipX(flip).setAlpha(alpha);
  });
}

function remaster(s: Phaser.Scene, stage: string, size: number, field: Field, no: NoPatch) {
  const rnd = new Phaser.Math.RandomDataGenerator([stage]), shade = s.add.graphics().setDepth(0.4).fillStyle(0x000000, 0.25);
  const list = SOLID[stage], total = list.reduce((a, e) => a + e[1], 0);
  const open = !!SPOTS[stage], used: Rect[] = [];
  if (open) { const walls = placeWalls(s, stage, size, field); used.push(...walls, ...placeSpots(s, stage, size, field, walls)); }
  else if (VAULTS[stage]) placeVaults(s, stage, size, field);
  const each = (cell: number, fn: (x: number, y: number) => void) => {
    for (let x = 0; x < size; x += cell) for (let y = 0; y < size; y += cell) fn(x + rnd.between(0, cell), y + rnd.between(0, cell));
  };
  for (const [key, chance, depth] of FLAT[stage] ?? []) {
    if (key === 'deco_ice_patch') icePatches(s, rnd, chance, depth, each, no);
    else each(210, (x, y) => { if (rnd.frac() < chance) s.add.image(x, y, key).setDepth(depth).setFlipX(rnd.frac() < 0.5); });
  }
  each(190, (x, y) => {
    // 5·6지역은 트인 연무장·절정 느낌을 위해 밀도를 낮추고 통로를 넓힘
    if (rnd.frac() > (open ? (stage === 'hwasan' ? 0.34 : 0.4) : 0.65)) return;
    let r = rnd.frac() * total;
    const [key, , base] = list.find(e => (r -= e[1]) < 0) ?? list[0];
    const flip = rnd.frac() < 0.5, frame = s.textures.getFrame(key), k = open ? SMALL : 1;
    const width = frame.width * k, height = frame.height * k;
    const circles = base.map(([f, R]) => ({ x: x + (f - 0.5) * width * (flip ? -1 : 1), y: y - R * k * 0.8, r: R * k }));
    if (circles.some(c => Math.hypot(c.x - size / 2, c.y - size / 2) - c.r < 130 || field.list.some(o => Math.hypot(c.x - o.x, c.y - o.y) - c.r - o.r < (open ? 70 : 40)))) return;
    if (used.some(r => overlap(r, { x, y: y - height / 2, w: width, h: height }))) return;
    circles.forEach(c => field.add(c));
    s.add.image(x, y, key).setOrigin(0.5, 1).setScale(k).setFlipX(flip).setDepth(depthAt(circles[0].y));
    if (open) { contact(s, x, y - 2, width * FOOT[key] * 0.9, depthAt(circles[0].y)); used.push({ x, y: y - height / 2, w: width, h: height }); }
    for (const [f, lift, w] of SHADE[key] ?? []) shade.fillEllipse(x + (f - 0.5) * width * (flip ? -1 : 1), y - height * lift, width * w, width * w * 0.2);
  });
  return field;
}
/** 시작 지점 비움 반경, 장애물 가장자리 사이 최소 통로 */
const CLEAR = 120, GAP = 34;

/** 지역별 고정 시드라 판마다 같은 자리. reserved(우물)를 먼저 넣고, 통로가 안 남는 장식은 건너뜀 */
export function scatterDeco(s: Phaser.Scene, stage: string, size: number, reserved: Obstacle[], noPatch: NoPatch = { slicks: [], warm: [] }) {
  const rnd = new Phaser.Math.RandomDataGenerator([stage]), cell = 190, field = new Field();
  reserved.forEach(o => field.add(o));
  if (SOLID[stage]) return remaster(s, stage, size, field, noPatch);
  const shade = s.add.graphics().setDepth(0.4).fillStyle(0x000000, 0.36);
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
      if (!base) continue;
      circles.forEach(c => field.add(c));
      // 발밑 선을 기준으로 캐릭터와 앞뒤를 가림
      o.setDepth(depthAt(circles[0].y));
      shade.fillEllipse(px, py + (base.foot - frame.height / 2) * k - 3, o.displayWidth * 0.7, o.displayWidth * 0.2);
    }
  return field;
}

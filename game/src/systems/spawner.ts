import Phaser from 'phaser';
import D from '../data/game.json';
import STAGES from '../data/stages.json';
import W from '../data/waves.json';
import type Battle from '../scenes/Battle';
import { spawnEnemy, type EnemyType } from './enemies';
import { difficulty, mode } from './levels';
import { sfx } from './audio';
import E from '../data/enemies.json';

/** 5분 이후 체력·밀도 배율: 1분에 걸쳐 1 → 1.2. 모든 지역에 적용해 지역 간 배율 차이를 유지 */
export const lateMult = (t: number) => 1 + (W.late.mult - 1) * Phaser.Math.Clamp((t - W.late.from) / W.late.ramp, 0, 1);

const isRanged = (t: EnemyType) => 'ranged' in E.types[t] || 'spikeCast' in E.types[t];

/** 엘리트 등급별 슬롯 점유량 (3티어 흑마기는 예약) */
const SLOT = [1, 1, 1.3, 1.8];
/** 보스·목함·봉화대를 뺀 동시 적 슬롯 합계 */
export const alive = (s: Battle) => s.foes.getChildren().reduce((n, f) => f.getData('prop') || f.getData('boss') ? n : n + SLOT[f.getData('eliteTier') ?? 0], 0);

/** 한 프레임 안에서 쓰는 슬롯 합계: 처음 필요할 때 한 번 세고, 소환할 때마다 누적 */
interface Load { get(): number; add(f: Phaser.GameObjects.Sprite): void }
const loadOf = (s: Battle): Load => {
  let n: number | undefined;
  return {
    get: () => n ??= alive(s),
    add: f => { if (n !== undefined) n += SLOT[f.getData('eliteTier') ?? 0]; },
  };
};

type Mix = [EnemyType, number][];
let mixCache: { wave: object; sura: boolean; mix: Mix } | undefined;
/** 현재 웨이브 구간의 소환 비율. 구간(또는 수라 여부)이 바뀔 때만 다시 만듦 */
function mixOf(s: Battle): Mix {
  const waves = W.stages[s.stage as keyof typeof W.stages];
  let i = waves.length - 1;
  while (i >= 0 && !(s.time_ >= waves[i].from)) i--;
  const wave = waves[i];
  if (mixCache?.wave !== wave || mixCache.sura !== mode.sura) {
    const base = Object.entries(wave.mix) as Mix;
    // 수라: 원거리 비중 2.5배
    mixCache = { wave, sura: mode.sura, mix: base.map(([t, n]) => [t, mode.sura && isRanged(t) ? n * 2.5 : n]) };
  }
  return mixCache.mix;
}

const lastPos = new WeakMap<Battle, { x: number; y: number }>();

/** 620px 넘게 뒤처진 잡몹을 진행 방향 앞쪽 화면 밖(40~90px)으로 옮김 */
function relocate(s: Battle) {
  const h = s.hero, p = lastPos.get(s) ?? { x: h.x, y: h.y }, dx = h.x - p.x, dy = h.y - p.y;
  lastPos.set(s, { x: h.x, y: h.y });
  const v = s.cameras.main.worldView, all = ['left', 'right', 'top', 'bottom'];
  const ahead = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top';
  for (const f of s.foes.getChildren() as Phaser.GameObjects.Sprite[]) {
    if (!f.active || f.getData('prop') || f.getData('boss') || v.contains(f.x, f.y) || Math.hypot(f.x - h.x, f.y - h.y) < 620) continue;
    const first = (dx || dy) && Math.random() < 0.7 ? ahead : Phaser.Utils.Array.GetRandom(all);
    for (const side of [first, ...all]) {
      const off = 40 + Math.random() * 50;
      const x = side === 'left' ? v.x - off : side === 'right' ? v.right + off : v.x + Math.random() * v.width;
      const y = side === 'top' ? v.y - off : side === 'bottom' ? v.bottom + off : v.y + Math.random() * v.height;
      if (x < 0 || y < 0 || x > D.map || y > D.map) continue;
      f.setPosition(x, y);
      break;
    }
  }
}

export function updateSpawner(s: Battle, dt: number) {
  relocate(s);
  // 첫 보스전: 웨이브·러시·습격을 모두 멈추고 보스 소환만 남김
  const firstBoss = !!s.boss?.active && s.boss.getData('tier') === 0;
  if (firstBoss) return;
  const min = Math.min(s.time_, W.bossAt) / 60, d = difficulty(s.time_, s.endless);
  s.spawnAcc += dt * (W.base + W.perMin * min) * (s.boss ? (s.endless ? W.endless.bossSpawnRate : W.bossSpawnRate) : 1) * lateMult(s.time_) * d.rate * STAGES.find(x => x.id === s.stage)!.rate;
  const mix = mixOf(s), load = loadOf(s);
  updateRaid(s, dt, d.cap, mix, load);
  // 압박 웨이브: 시점을 지나는 프레임에 한 번, 화면 둘레에서 정예·원거리·추격 몹이 함께 등장
  if (!s.boss) for (const r of W.rush[s.stage as keyof typeof W.rush]) if (s.time_ >= r.at && s.time_ - dt < r.at) {
    const list = r.groups.flatMap(g => Array.from({ length: g.n }, () => g as { type: string; elite?: boolean; swift?: boolean }));
    const v = s.cameras.main.worldView, rad = Math.hypot(v.width, v.height) / 2 + W.margin;
    for (let i = 0; i < list.length && load.get() < d.cap + 20; i++) {
      // 같은 종류가 한쪽에 몰리지 않도록 7칸씩 건너 배치
      const a = (i * 7 % list.length) * Math.PI * 2 / list.length, g = list[i];
      load.add(spawnEnemy(s, g.type as EnemyType, Phaser.Math.Clamp(v.centerX + Math.cos(a) * rad, 0, D.map), Phaser.Math.Clamp(v.centerY + Math.sin(a) * rad, 0, D.map), g));
    }
    s.waveWarn = s.time_ + 2;
  }
  while (s.spawnAcc >= 1) {
    s.spawnAcc--;
    if (load.get() >= d.cap) continue;
    // 현재 카메라 가시 영역 바깥 40px (맵 밖이면 다른 변을 다시 고름)
    const v = s.cameras.main.worldView;
    for (let i = 0; i < 4; i++) {
      const side = Phaser.Math.Between(0, 3);
      const x = side === 0 ? v.x - W.margin : side === 1 ? v.right + W.margin : v.x + Math.random() * v.width;
      const y = side === 2 ? v.y - W.margin : side === 3 ? v.bottom + W.margin : v.y + Math.random() * v.height;
      if (x < 0 || y < 0 || x > D.map || y > D.map) continue;
      let r = Math.random() * mix.reduce((a, m) => a + m[1], 0);
      load.add(spawnEnemy(s, mix.find(m => (r -= m[1]) < 0)![0], x, y));
      break;
    }
  }
}

export type RaidKind = 'ring' | 'charge';
export type Side = 'left' | 'right' | 'sides' | 'top' | 'bottom';
export interface Raid { times: number[]; next: number; warned: boolean; kind: RaidKind; side: Side; until: number; acc: number; ringAt: number; count: number }
const R = W.raid;
const between = ([a, b]: number[]) => a + Math.random() * (b - a);

/** 정규 전투는 2:30 · 5:30 · 8:00(±20초). endlessFrom을 주면 무한 생존용 2~3분 간격 */
export function newRaid(endlessFrom?: number): Raid {
  const times = endlessFrom === undefined ? (mode.sura ? [120, 240, 360] : R.times).map(t => t + between([-R.jitter, R.jitter])) : [];
  const next = endlessFrom === undefined ? times.shift()! : endlessFrom + (mode.sura ? 90 : between(R.endlessEvery));
  return { times, next, warned: false, kind: 'ring', side: 'left', until: 0, acc: 0, ringAt: 0, count: 0 };
}

function updateRaid(s: Battle, dt: number, baseCap: number, mix: Mix, load: Load) {
  const r = s.raid;
  if (!r.until) {
    if (!r.warned) {
      if (s.time_ < r.next - R.warn) return;
      if (s.boss) { r.next = s.time_ + 10; return; } // 보스전 중에는 미룸
      r.warned = true; r.next = s.time_ + R.warn;
      r.kind = Math.random() < 0.5 ? 'ring' : 'charge';
      r.side = Phaser.Utils.Array.GetRandom(['left', 'right', 'sides', 'top', 'bottom'] as Side[]);
      s.raidWarn = r.next + 1.5;
      sfx('war');
      return;
    }
    if (s.time_ < r.next) return;
    r.until = s.time_ + between(R[r.kind].duration); r.acc = 0; r.ringAt = s.time_; r.count++;
  }
  if (s.time_ >= r.until) {
    r.until = 0; r.warned = false; s.tally.raid++;
    r.next = s.endless ? s.time_ + between(R.endlessEvery) : r.times.shift() ?? Infinity;
    return;
  }
  // 원거리 몹은 습격에서 제외 (탄막 폭주 방지)
  const melee = mix.filter(m => !isRanged(m[0]));
  const pool = melee.length ? melee : mix;
  const cap = Math.max(baseCap, R.cap), v = s.cameras.main.worldView;
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x <= D.map && y <= D.map;
  const spawn = (x: number, y: number) => {
    let q = Math.random() * pool.reduce((a, m) => a + m[1], 0);
    load.add(spawnEnemy(s, pool.find(m => (q -= m[1]) < 0)![0], x, y, { hp: R.hp }));
  };
  if (r.kind === 'ring' && s.time_ >= r.ringAt) {
    r.ringAt += R.ring.every;
    const rad = Math.hypot(v.width, v.height) / 2 + W.margin;
    for (let i = 0; i < R.ring.count && load.get() < cap; i++) {
      const a = i * Math.PI * 2 / R.ring.count, x = v.centerX + Math.cos(a) * rad, y = v.centerY + Math.sin(a) * rad;
      if (inMap(x, y)) spawn(x, y);
    }
  }
  // 빈자리를 빠르게 채움. 상한에 막힌 몫은 쌓아 두지 않음
  r.acc = Math.min(4, r.acc + dt * R[r.kind].fill);
  const edge = (side: string) => {
    const off = W.margin + Math.random() * 50;
    return side === 'left' ? [v.x - off, v.y + Math.random() * v.height] : side === 'right' ? [v.right + off, v.y + Math.random() * v.height]
      : side === 'top' ? [v.x + Math.random() * v.width, v.y - off] : [v.x + Math.random() * v.width, v.bottom + off];
  };
  for (; r.acc >= 1 && load.get() < cap; r.acc--) {
    const want = r.kind === 'ring' ? [Phaser.Utils.Array.GetRandom(['left', 'right', 'top', 'bottom'])] : r.side === 'sides' ? [Math.random() < 0.5 ? 'left' : 'right'] : [r.side];
    // 맵 가장자리라 그 방향이 막혀 있으면 다른 변에서
    for (const side of [...want, 'right', 'left', 'bottom', 'top']) {
      const [x, y] = edge(side);
      if (inMap(x, y)) { spawn(x, y); break; }
    }
  }
}

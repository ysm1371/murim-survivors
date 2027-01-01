// 4지역 북해 빙원: 눈보라 · 한기 · 빙원 화로 · 한서불침
import { guardOf } from '../combat/buffs';
import Phaser from 'phaser';
import D from '../../data/game.json';
import STAGES from '../../data/stages.json';
import MERGES from '../../data/merges.json';
import type Battle from '../../scenes/Battle';
import type { Obstacle } from '../obstacles';
import { depthAt, DEPTH_GROUND_FX, GROUND_SQUASH, HERO_FOOT } from '../ground';
import { sfx } from '../audio';
import { FONT, view } from '../screen';
import { mode } from '../levels';
import { load } from '../save';
import { toast } from '../toast';

const C = STAGES.find(x => x.id === 'ice')!.blizzard!;
/** 한기 수치(%/초) */
const GAIN = 7, SURA_GAIN = 9.5, DECAY = 4, THAW = 55, DIM_THAW = 12;
/** 둔화 시작 한기와 최대치, 동상, 온기, 합산 완화 상한 */
const SLOW_FROM = 40, SLOW_MAX = 0.25, BITE_TIME = 2.5, BITE_SLOW = 0.4, BITE_TICK = 0.5, BITE_HIT = 0.015, BITE_RESET = 70, WARM_SPEED = 0.1, CUT_CAP = 0.8, RAGE_STORM = 0.5;
/** 진한 빙판 반경·이속, 절대영도 서리폭풍 예고·지속·한기 증가(%/초) */
const SLICK_R = 62, SLICK_SPEED = 0.15, DESP_WAIT = 1.2, DESP_TIME = 3.5, DESP_GAIN = 46;
/** 발악 동상·직접 냉기 피해(최대 체력 비율) */
const DESP_HARSH_HIT = 0.035, DESP_DIRECT_HIT = 0.025;

/** o.y = 바닥선, dim > 0 이면 불씨 상태 */
export interface Brazier { o: Phaser.GameObjects.Image; dim: number; block: Obstacle }
export interface Ice {
  braziers: Brazier[]; chill: number; storm: number; next: number; warned: boolean; bite: number; warm: number;
  source?: Brazier; realm: number;
  slicks: { x: number; y: number }[];
  despWait: number; desp: number; biteTick: number; despTick: number; harsh: boolean; tinted: boolean;
}

/** 진한 빙판 위 서리 반짝임: 2px 도트 2~3개가 0.5초 동안 떴다 사라지고 자리를 옮김 */
function frostGlints(s: Battle, x: number, y: number) {
  const spot = () => {
    const a = Math.random() * Math.PI * 2, d = SLICK_R * 0.75 * Math.sqrt(Math.random());
    return [Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * GROUND_SQUASH)] as const;
  };
  const n = Phaser.Math.Between(2, 3);
  for (let i = 0; i < n; i++) {
    const dot = s.add.rectangle(...spot(), 2, 2, i % 2 ? 0x9fe8ff : 0xffffff).setAlpha(0).setDepth(DEPTH_GROUND_FX + 0.02);
    s.tweens.add({
      targets: dot, alpha: { from: 0, to: 1 }, duration: 250, yoyo: true, repeat: -1,
      delay: Phaser.Math.Between(0, 1200), repeatDelay: Phaser.Math.Between(700, 1500),
      onRepeat: () => { dot.setPosition(...spot()); },
    });
  }
}

/** 수련장은 화로 1개와 빠른 눈보라. 정식 전투는 고정 시드로 방향을 나눠 배치 */
export function createIce(s: Battle, stage: string, reserved: Obstacle[]): Ice | undefined {
  if (stage !== 'ice') return;
  const rnd = new Phaser.Math.RandomDataGenerator(['brazier_ice']), mid = D.map / 2;
  const n = s.training ? 1 : mode.sura ? C.suraBraziers : C.braziers, start = rnd.realInRange(0, Math.PI * 2);
  const spots: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    let x = mid + 130, y = mid + 20;
    for (let t = 0; !s.training && t < 40; t++) {
      const a = start + i * Math.PI * 2 / n + rnd.realInRange(-0.35, 0.35), r = D.map * rnd.realInRange(0.22, 0.34);
      x = Math.round(mid + Math.cos(a) * r); y = Math.round(mid + Math.sin(a) * r);
      if (reserved.every(o => Math.hypot(o.x - x, o.y - y) > 180)) break;
    }
    spots.push([x, y]);
  }
  const braziers = spots.map(([x, y]) => {
    s.add.ellipse(x, y - 4, 40, 10, 0x000000, 0.26).setDepth(2);
    const block = { x, y: y - 14, r: 14 };
    return { o: s.add.image(x, y, 'brazier_lit').setOrigin(0.5, 1).setDepth(depthAt(block.y)), dim: 0, block };
  });
  // 진한 빙판: 화로·우물·시작 지점과 서로를 피해 배치
  const want = s.training ? 2 : rnd.between(6, 8), slicks: Ice['slicks'] = [];
  const keep = [...reserved, ...braziers.map(b => b.block)];
  for (let t = 0; t < 500 && slicks.length < want; t++) {
    const x = s.training ? mid + (slicks.length ? 150 : -150) : rnd.between(140, D.map - 140);
    const y = s.training ? mid - 90 : rnd.between(140, D.map - 140);
    if (!s.training && (Math.hypot(x - mid, y - mid) < 180 || keep.some(o => Math.hypot(o.x - x, o.y - y) < 130) || slicks.some(o => Math.hypot(o.x - x, o.y - y) < 280))) continue;
    slicks.push({ x, y });
    s.add.image(x, y, 'deco_ice_patch').setDisplaySize(SLICK_R * 2.1, SLICK_R * 2.1 * GROUND_SQUASH).setTint(0xd4f6ff).setAlpha(0.84).setDepth(DEPTH_GROUND_FX);
    frostGlints(s, x, y);
  }
  return { slicks, despWait: 0, desp: 0, biteTick: 0, despTick: 0, harsh: false, tinted: false, braziers, chill: 0, storm: 0, next: s.training ? 8 : mode.sura ? C.suraInterval : C.interval, warned: false, bite: 0, warm: 0, realm: load().realm };
}

/** 한서불침: 누적·둔화 완화율과 동상 지속피해 면제 여부 */
export function resist(s: Battle) {
  const realm = s.ice?.realm ?? 1;
  if (realm >= 22) return { gain: 1, slow: 1, noBite: true, immune: true };
  let gain = 0, slow = 0, noBite = false;
  if (realm >= 19) { gain += 0.5; slow += 0.5; noBite = true; }
  else if (realm >= 16) { gain += 0.25; slow += 0.25; }
  const merged = s.owned.filter(o => MERGES.some(m => m.id === o.id)).length;
  if (merged >= 3) { gain += 0.5; slow += 0.6; noBite = true; }
  else if (merged === 2) { gain += 0.25; slow += 0.3; }
  if (s.owned.some(o => o.id === 'flame_blade' || o.id === 'flame_aura')) gain += 0.3;
  if (s.passive('frost_heart') > 0) slow += 0.35;
  return { gain: Math.min(CUT_CAP, gain), slow: Math.min(CUT_CAP, slow), noBite, immune: false };
}

/** 적의 공격이 주는 한기(%). 한서불침 완화율 적용 */
export function addChill(s: Battle, pct: number) {
  const ice = s.ice;
  if (!ice) return;
  const r = resist(s);
  if (!r.immune) ice.chill = Math.min(100, ice.chill + pct * (1 - r.gain));
}

/** 발밑이 진한 빙판 위인지 (점프 중 제외) */
export function onSlick(s: Battle) {
  return !!s.ice && s.air <= 0 && s.ice.slicks.some(p => Math.hypot(s.hero.x - p.x, (s.hero.y + HERO_FOOT - p.y) / GROUND_SQUASH) <= SLICK_R);
}

/** 백야의 발악: 예고 뒤 절대영도 서리폭풍 */
export function startDesperation(s: Battle) {
  const ice = s.ice;
  if (!ice) return;
  ice.despWait = DESP_WAIT; ice.despTick = 0.5;
  sfx('blizzard'); s.cameras.main.shake(1200, 0.008);
}

/** 눈보라 세기: 1.6 = 절대영도 서리폭풍, 1 = 정식 눈보라, RAGE_STORM = 광폭화한 백야의 상시 눈보라, 0 = 없음 */
export function stormPower(s: Battle) {
  if (!s.ice) return 0;
  if (s.ice.desp > 0) return 1.6;
  return s.ice.storm > 0 ? 1 : s.stage === 'ice' && s.boss?.active && s.boss.getData('rage') ? RAGE_STORM : 0;
}

/** 눈보라를 바로 시작 (주기 도달·수련장 버튼) */
export function startStorm(s: Battle) {
  const ice = s.ice;
  if (!ice) return;
  ice.storm = mode.sura ? C.suraDuration : C.duration; ice.warned = false;
  toast('눈보라가 몰아친다! 화로를 찾아라', true);
}

export function updateIce(s: Battle, dt: number) {
  const ice = s.ice;
  if (!ice) return;
  if (ice.next - s.time_ <= 3 && !ice.warned) { ice.warned = true; toast('3초 뒤 눈보라!', true); }
  if (s.time_ >= ice.next) { startStorm(s); ice.next += s.training ? 30 : mode.sura ? C.suraInterval : C.interval; }
  ice.storm = Math.max(0, ice.storm - dt); ice.warm = Math.max(0, ice.warm - dt);

  if (!s.boss?.active) ice.despWait = ice.desp = 0;
  else if (ice.despWait > 0) {
    if ((ice.despWait -= dt) <= 0) { ice.desp = DESP_TIME; sfx('blizzard'); s.cameras.main.shake(600, 0.006); }
  } else ice.desp = Math.max(0, ice.desp - dt);

  let lit = false, dim = false;
  for (const b of ice.braziers) {
    if (b.dim > 0 && (b.dim -= dt) <= 0) b.o.setTexture('brazier_lit');
    const near = Math.hypot(s.hero.x - b.block.x, s.hero.y + HERO_FOOT - b.block.y) <= C.warmRadius;
    if (!near) continue;
    if (b.dim <= 0) {
      ice.warm = C.warmDuration; ice.source = b; ice.bite = 0; lit = true;
      b.dim = C.dimDuration; b.o.setTexture('brazier_dim');
    } else if (ice.source === b && ice.warm > 0) lit = true; // 온기를 준 화로 곁에서는 급속 해동 유지
    else dim = true;
  }

  const r = resist(s);
  const firstBoss = !!s.boss?.active && s.boss.getData('tier') === 0;
  // 한서불침 면역도 절대영도 서리폭풍(과 그때 걸린 동상)은 막지 못함
  if (r.immune && ice.desp <= 0 && ice.bite <= 0) { ice.chill = ice.bite = 0; frostTint(s, false); return; }
  if (lit) { if (ice.bite > 0 || ice.chill >= 100) ice.chill = ice.bite = 0; ice.chill -= THAW * dt; }
  else {
    if (dim) ice.chill -= DIM_THAW * dt;
    const power = stormPower(s);
    if (ice.desp > 0) { if (ice.warm <= 0) ice.chill += (firstBoss ? 56 : DESP_GAIN) * (1 - Math.min(0.5, r.gain / 2)) * dt; }
    else if (!power) ice.chill -= DECAY * dt;
    else if (ice.warm <= 0) ice.chill += (mode.sura ? SURA_GAIN : GAIN) * power * (1 - r.gain) * dt;
  }
  ice.chill = Phaser.Math.Clamp(ice.chill, 0, 100);

  // 서리폭풍: 화로 곁·온기가 없으면 0.5초마다 직접 냉기 피해
  if (ice.desp > 0 && !lit && ice.warm <= 0 && (ice.despTick -= dt) <= 1e-6) {
    ice.despTick += 0.5;
    if (!s.god && !s.over) frostDamage(s, s.stats.hp * (firstBoss ? 0.036 : DESP_DIRECT_HIT));
  }

  if (ice.bite > 0) {
    // 서리폭풍으로 걸린 동상은 경지·합성 피해 면제가 통하지 않음
    if ((ice.biteTick -= dt) <= 1e-6) {
      ice.biteTick += BITE_TICK;
      const pct = ice.harsh ? (firstBoss ? 0.05 : DESP_HARSH_HIT) : BITE_HIT;
      if ((ice.harsh || !r.noBite) && !s.god && !s.over) frostDamage(s, s.stats.hp * pct);
    }
    if ((ice.bite -= dt) <= 0) { ice.chill = Math.min(ice.chill, ice.harsh ? 40 : BITE_RESET); ice.harsh = false; }
  } else if (ice.chill >= 100) {
    ice.bite = BITE_TIME; ice.biteTick = BITE_TICK; ice.harsh = ice.desp > 0; toast('동상! 화로로 피하라', true);
  }
  frostTint(s, ice.bite > 0);
}

function frostDamage(s: Battle, amount: number) {
  amount *= 1 - guardOf(s, s.hero.y + HERO_FOOT);
  s.hp -= amount; sfx('hurt');
  const t = s.add.text(s.hero.x, s.hero.y - 30, `${Math.max(1, Math.round(amount))}`, { fontFamily: FONT, resolution: view.res, fontSize: '15px', color: '#7cc8ff', stroke: '#06223f', strokeThickness: 3 }).setOrigin(0.5).setDepth(10);
  s.tweens.add({ targets: t, y: t.y - 18, alpha: 0, duration: 500, onComplete: () => t.destroy() });
}

function frostTint(s: Battle, on: boolean) {
  const ice = s.ice!;
  if (on) s.hero.setTint(0x7cc0ff);
  else if (ice.tinted) s.hero.clearTint();
  ice.tinted = on;
}

/** 걷기 속도 배율: 한기 둔화·동상·온기 */
export function iceSpeed(s: Battle) {
  const slick = onSlick(s) ? 1 + SLICK_SPEED : 1;
  const ice = s.ice;
  if (!ice) return 1;
  const slow = ice.bite > 0 ? BITE_SLOW : SLOW_MAX * Math.max(0, ice.chill - SLOW_FROM) / (100 - SLOW_FROM);
  return (1 - slow * (1 - resist(s).slow * ((ice.bite > 0 ? ice.harsh : ice.desp > 0) ? 0.5 : 1))) * (ice.warm > 0 ? 1 + WARM_SPEED : 1) * slick;
}

/** 주인공 체력바 아래 한기 게이지 */
export function drawChill(g: Phaser.GameObjects.Graphics, s: Battle) {
  const ice = s.ice;
  if (!ice || (ice.chill <= 0 && ice.bite <= 0 && !stormPower(s) && ice.warm <= 0)) return;
  const x = s.hero.x - 16, y = s.hero.y + 32;
  g.fillStyle(0x000000, 0.7).fillRect(x, y, 32, 4)
    .fillStyle(ice.warm > 0 ? 0xffa040 : ice.bite > 0 ? 0xffffff : 0x66ccff).fillRect(x + 1, y + 1, 30 * (ice.warm > 0 ? ice.warm / C.warmDuration : ice.chill / 100), 2);
}

/** HUD 상태 줄 */
export function iceStatus(s: Battle) {
  const ice = s.ice;
  if (!ice) return '';
  if (resist(s).immune && ice.desp <= 0 && ice.bite <= 0) return ice.storm > 0 ? `눈보라 ${Math.ceil(ice.storm)}초 · 한서불침` : '';
  return [ice.desp > 0 ? `절대영도 ${Math.ceil(ice.desp)}초` : ice.storm > 0 ? `눈보라 ${Math.ceil(ice.storm)}초` : stormPower(s) ? '광폭 눈보라' : '', ice.chill > 0 ? `한기 ${Math.ceil(ice.chill)}%` : '',
    ice.bite > 0 ? '동상!' : '', ice.warm > 0 ? `온기 ${Math.ceil(ice.warm)}초` : ''].filter(Boolean).join(' · ');
}

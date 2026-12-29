import { mode } from '../systems/levels';
import { lookTint, skin } from '../systems/costumes';
import ITEMS from '../data/items.json';
import { relicSet } from '../systems/items';
import { relicHurt, relicMove, gauntletBonus } from '../systems/relics';
import { areaFoot, knock } from '../systems/weapons';
import { persist } from '../systems/save';
import { footY } from '../systems/ground';
import { toast } from '../systems/toast';
import { sfx, playMeteorFlash } from '../systems/audio';
import Phaser from 'phaser';
import D from '../data/game.json';
import SKILLS from '../data/skills.json';
import FX from '../data/fx.json';
import W from '../data/waves.json';
import DROPS from '../data/drops.json';
import { newRaid, updateSpawner, type Raid } from '../systems/spawner';
import { dashCooldown } from '../systems/cooldown';
import { mergeStats } from '../systems/levels';
import { safePlay } from '../systems/anim';
import { fx, hit } from '../systems/damage';
import { updateWeapons } from '../systems/weapons';
import { updateEnemies, updateBullets, type Bullet } from '../systems/enemies';
import { spawnBoss, updateBoss, type Mark } from '../systems/boss';
import { needXp, rollChoices, type Owned } from '../systems/growth';
import { combatStats, markCleared, masteryBonus, settle, type Mastery } from '../systems/meta';
import { bossTier, mergeLevelOf, realmPlus, nextBossAt, passivePower, maxLv, difficulty, hitCap } from '../systems/levels';
import { bossChoice } from '../systems/bossChoice';
import { onCast, onHurt, updateGear } from '../systems/gear';
import { newPool } from '../systems/juice';
import { scatterDeco } from '../systems/deco';
import { px } from '../systems/vfx';
import { bodyY, depthAt, DEPTH_GROUND_FX, GROUND_SQUASH, HERO_FOOT } from '../systems/ground';
import { createPillars, updatePillars, type Pillar } from '../systems/magnetPillars';
import { createWells, updateWells, type Well } from '../systems/wells';
import { settings } from '../systems/settings';
import { onResize, view } from '../systems/screen';
import { HERO_R, type Field } from '../systems/obstacles';
import { createIce, updateIce, iceSpeed, onSlick, drawChill, type Ice } from '../systems/stages/icePlains';
import { uniques } from '../systems/items';
import { load } from '../systems/save';
import { updateBeacons, updateBoxes, updatePickups, type Pickup } from '../systems/drops';
import { trainingPanel } from '../systems/training';
import STAGES from '../data/stages.json';
import MERGES from '../data/merges.json';

/** 비영검무 검기 이펙트 확대 비율 (판정 확대에 맞춤) */
const FLASH_FX = 1.28;
/** 비영검무 칼날 모양(표시 전용, 판정과 무관): 전체 크기, 두께 축, 투명도 */
const BLADE = { size: 0.78, thin: 0.72, alpha: 0.74 };
export type Sprite = Phaser.GameObjects.Sprite;
const SHADOW_W = { silver: 11, gourd: 11, magnet: 15, stone: 14, orb: 13, scroll: 16 };
export interface Shot { o: Sprite; a: number; life: number; dmg: number; src: string }

const BASE_BOSS = [W.bossAt, W.endless.bossEvery] as const;
export default class Battle extends Phaser.Scene {
  hero!: Sprite; foes!: Phaser.GameObjects.Group; world!: Phaser.GameObjects.Graphics;
  controls = { move: new Phaser.Math.Vector2(), aim: new Phaser.Math.Vector2(1, 0), manual: false, aiming: false };
  aimArrow?: Phaser.GameObjects.Triangle;
  owned: Owned[] = []; completedEvolutions = new Set<string>(); damage: Record<string, number> = {};
  shots: Shot[] = []; bullets: Bullet[] = []; marks: Mark[] = []; blades: Sprite[] = []; aura?: Phaser.GameObjects.Sprite; floor!: Phaser.GameObjects.Graphics; wells: Well[] = []; pillars: Pillar[] = []; jumpCd = 0; ghost = 0; field!: Field; outline: Phaser.GameObjects.Sprite[] = []; aura2?: Phaser.GameObjects.Image; tier = 0;
  scrolls = 0; scrollsUsed = 0; scrollMiss = 0; scrollAt = 0;
  pickups: Pickup[] = []; boxTimer = 0; silver = 0; stones = 0; stage = 'bamboo';
  stats!: ReturnType<typeof combatStats>; mastery!: Record<string, Mastery>;
  killsBy: Record<string, number> = {}; bossBy: Record<string, number> = {}; passiveSec: Record<string, number> = {};
  queue: { t: number; fn: () => void }[] = [];
  face = new Phaser.Math.Vector2(1, 0);
  uniq!: ReturnType<typeof uniques>; banned = new Set<string>(); jiangshi = 0; casts = 0; boltFx = 0; frostTick = 0;
  swords: { o: Phaser.GameObjects.Image; vx: number; vy: number; life: number; seen: Set<Sprite> }[] = [];
  frost: { o: Phaser.GameObjects.Image; t: number }[] = [];
  glide = { x: 0, y: 0, spark: 0 };
  shade!: Phaser.GameObjects.Graphics; blink = 0; jumpBuf = 0; dashBuf = 0;
  realmAura?: Phaser.GameObjects.Image; bossAura?: Phaser.GameObjects.Image; bossWarn = 0;
  heroIdle = 'hero_eq_0'; hurtT = 0;
  atkT = 0; atkFlip = false; stopT = 0; impactAt = 0; pool = newPool();
  boss?: Sprite; buff = 0; beaconTimer = 0; lunge = { t: 0, vx: 0, vy: 0 };
  hp = 0; time_ = 0; kills = 0; spawnAcc = 0; level = 1; xp = 0; pending = 0; rerolls = 0; speed = 1; pillarWait: number[] = [];
  tally = { crit: 0, brk: 0, boss: 0, move: 0, well: 0, siphon: 0, raid: 0, eboss: 0 };
  honwonUsed = false; invuln = 0; air = 0; dashT = 0; dashCd = 0; dashMax = 3; fxCount = 0; textCount = 0;
  over: '' | 'dead' | 'win' = ''; paused = false;
  plus = 0; mergeLv = 5; relic = new Set<string | undefined>(); gauntletN = 0; hyunmuAt = 0; boltAt = 0; bloodAt = 0; dragonAt = 0; windAt = 0; windUntil = 0; windCrit = false; endless = false; bossKilled = false; choosing = false; nextBoss = 0; bonusNeigong = 0; waveWarn = 0;
  raid!: Raid; raidWarn = 0; orbAt = 0;
  ice?: Ice;
  /** 직전 프레임의 돌파 상태와, 지형 안에서 끝났을 때 빠져나갈 자리 */
  vaulting = false; exit?: { x: number; y: number };
  training = false; god = false; cdMult = 1; dpsLog: [number, number][] = [];
  constructor() { super('battle'); }

  create(data: { stage?: string; training?: boolean; sura?: boolean }) {
    if (!this.game.registry.get('lazy')) {
      this.add.text(this.scale.width / 2, this.scale.height / 2, '불러오는 중…', { color: '#ffe28a', fontSize: '18px' }).setOrigin(0.5);
      this.game.events.once('lazy', () => this.scene.restart(data));
      return;
    }
    mode.sura = !!data.sura && !data.training;
    W.bossAt = mode.sura ? 300 : BASE_BOSS[0]; W.endless.bossEvery = mode.sura ? 180 : BASE_BOSS[1];
    if (mode.sura) {
      const el = document.body.appendChild(document.createElement('div'));
      el.style.cssText = 'position:fixed;inset:0;z-index:4;pointer-events:none;box-shadow:inset 0 0 60px #7a001044';
      this.events.once('shutdown', () => el.remove());
    }
    this.controls.manual = this.controls.aiming = false; this.controls.move.set(0, 0); this.controls.aim.set(1, 0); this.face.set(1, 0);
    const stats = combatStats(), stage = STAGES.find(x => x.id === data.stage) ?? STAGES[0];
    Object.assign(this, { stats, mastery: masteryBonus(), stage: stage.id, scrolls: 0, scrollsUsed: 0, scrollMiss: 0, scrollAt: 0, pickups: [], boxTimer: DROPS.box.interval, silver: 0, stones: 0,
      tally: { crit: 0, brk: 0, boss: 0, move: 0, well: 0, siphon: 0, raid: 0, eboss: 0 }, killsBy: {}, bossBy: {}, passiveSec: {}, frostAdd: 0, frostAt: 0, hp: stats.hp, time_: 0, kills: 0, spawnAcc: 0, level: 1, xp: 0, pending: 0, rerolls: stats.rerolls, speed: 1,
      honwonUsed: false, siphonN: 0, siphonAt: 0, baseArea: stats.area, invuln: 0, air: 0, jumpCd: 0, ghost: 0, outline: [], dashT: 0, dashCd: 0, fxCount: 0, textCount: 0, over: '', paused: false, boss: undefined, aura: undefined,
      relic: relicSet(), gauntletN: 0, hyunmuAt: 0, boltAt: 0, bloodAt: 0, dragonAt: 0, windAt: 0, windUntil: 0, windCrit: false,
      uniq: uniques(), banned: new Set(load().banned), jiangshi: 0, casts: 0, boltFx: 0, frostTick: 0, swords: [], frost: [], buff: 0, beaconTimer: STAGES.find(x => x.id === stage.id)!.beacon?.first ?? 0,
      glide: { x: 0, y: 0, spark: 0 }, completedEvolutions: new Set(), damage: {}, shots: [], bullets: [], marks: [], blades: [], queue: [], lunge: { t: 0, vx: 0, vy: 0 },
      owned: [{ id: 'samjae', level: 1, power: 1, cd: 0 }] });
    Object.assign(this, { training: !!data.training, god: false, cdMult: 1, dpsLog: [], vaulting: false, exit: undefined, raid: newRaid(), raidWarn: 0, orbAt: 0 });
    Object.assign(this, { plus: realmPlus(load().realm), mergeLv: mergeLevelOf(load().realm), endless: false, bossKilled: false, choosing: false, nextBoss: 0, bonusNeigong: 0, waveWarn: 0 });
    if (!this.training) Object.assign(this.owned[0], { level: 1 + this.plus, power: 1 + 0.2 * this.plus });
    if (this.training) { this.uniq = { weapon: false, armor: false, glove: false, boots: false }; this.banned.clear(); }
    if (this.relic.has('relic_flame_gauntlet')) gauntletBonus(this, true);
    // 귀물·신물 장착 조합(검1·갑2·수갑4·신8)에 맞는 외형
    this.heroIdle = skin(`hero_eq_${(['weapon', 'armor', 'glove', 'boots'] as const).reduce((m, k, i) => m | (this.uniq[k] ? 1 << i : 0), 0)}`);
    this.hurtT = 0;
    Object.assign(this, { atkT: 0, stopT: 0, impactAt: 0, pool: newPool() });
    this.controls.move.set(0, 0); this.controls.manual = false;
    this.anims.resumeAll(); this.anims.globalTimeScale = 1; this.tweens.resumeAll(); this.tweens.timeScale = 1;
    const turn = () => window.dispatchEvent(new Event('murim-view'));
    view.battle = true; turn();
    this.events.once('shutdown', () => { view.battle = false; queueMicrotask(turn); });
    const m = D.map;
    this.add.tileSprite(0, 0, m, m, stage.tile).setOrigin(0);
    this.wells = this.training ? [] : createWells(this, stage.id);
    this.pillarWait = [];
    this.pillars = this.training ? [] : createPillars(this, this.wells);
    const reserved = [...this.wells, ...this.pillars].map(w => w.block);
    this.ice = createIce(this, stage.id, reserved);
    const braziers = (this.ice?.braziers ?? []).map(b => b.block);
    // 진한 빙판을 먼저 정한 뒤, 연한 장식 빙판이 피해 가도록 전달
    this.field = scatterDeco(this, stage.id, m, [...reserved, ...braziers],
      { slicks: this.ice?.slicks ?? [], warm: [...this.wells.map(w => w.block), ...braziers] });
    // 경지 오라(2단계부터, 높을수록 진하고 큼)와 보스 오라
    this.realmAura = undefined; this.hero = undefined!; this.setAura(load().realm);
    this.bossAura = this.add.image(0, 0, 'aura_boss').setDepth(DEPTH_GROUND_FX).setVisible(false);
    this.bossWarn = 0;
    this.shade = this.add.graphics().setDepth(2);
    this.blink = this.jumpBuf = this.dashBuf = 0;
    this.hero = this.add.sprite(m / 2, m / 2, this.heroIdle).setDepth(5);
    this.foes = this.add.group();
    // 보스 예고: 발밑 좌표로 내려 그리고, 캐릭터·그림자보다 아래
    this.floor = this.add.graphics().setDepth(DEPTH_GROUND_FX + 0.1).setY(HERO_FOOT);
    this.world = this.add.graphics().setDepth(5.2);
    const cam = this.cameras.main;
    const fit = () => cam.setSize(this.scale.width, this.scale.height).setZoom(D.camera.zoom * view.res * settings.zoom);
    fit();
    cam.setBounds(0, 0, m, m).startFollow(this.hero, false, 0.35, 0.35);
    onResize(this, fit);
    this.scene.launch('ui');
    if (this.training) trainingPanel(this);
  }

  /** 경지 4단계마다 색·크기·투명도·회전·입자가 달라짐 */
  setAura(realm: number) {
    const t = this.tier = Math.min(5, Math.floor((realm - 1) / 4));
    this.realmAura?.parentContainer?.destroy(); this.aura2?.parentContainer?.destroy(); this.realmAura = this.aura2 = undefined;
    if (realm <= 1) return;
    // 납작한 컨테이너 안에서 돌려야 타원이 기울지 않음 (규칙 B)
    const make = (size: number) => {
      const o = this.add.image(0, 0, 'aura_realm').setDisplaySize(size, size).setAlpha(0.5 + 0.08 * t).setTint([0x9fdcff, 0x58e0a8, 0xffd35a, 0xc27bff, 0xff8fd0, 0xfff6e0][t]).setData('base', size);
      this.add.container(this.hero?.x ?? 0, this.hero?.y ?? 0, [o]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX);
      return o;
    };
    this.realmAura = make(58 + 10 * t);
    if (t >= 4) this.aura2 = make((58 + 10 * t) * 0.65).setTint(t === 4 ? 0x7ff3ff : 0xffd35a);
  }

  later(sec: number, fn: () => void) { if (sec <= 0) fn(); else this.queue.push({ t: sec, fn }); }
  siphonN = 0; siphonAt = 0; baseArea = 0;
  siphon() {
    const o = this.owned.find(o => o.id === 'blood_siphon'), p = this.passive('blood_siphon');
    if (!p) return;
    if (++this.siphonN < Math.max(8, Math.round(25 - 3.4 * ((o?.level ?? 1) - 1))) || this.time_ < this.siphonAt) return;
    this.tally.siphon++; this.siphonN = 0; this.siphonAt = this.time_ + 2.5;
    this.sustain(this.stats.hp * p);
  }
  sustain(amt: number) { this.hp = Math.min(this.stats.hp, this.hp + amt); }
  passive(id: string) {
    const base = SKILLS.find(k => k.id === id)!.value!;
    return this.owned.reduce((sum, o) => sum + base * this.mastery[id].passive * ((o.id === id ? passivePower(o) : 0) + (o.inherit?.[id] ?? 0)), 0);
  }
  setPaused(v: boolean) {
    this.paused = v;
    if (v) { this.anims.pauseAll(); this.tweens.pauseAll(); }
    else { this.anims.resumeAll(); this.tweens.resumeAll(); }
  }
  cycleSpeed() {
    const list = this.training ? D.trainingSpeeds : D.speeds;
    this.speed = list[(list.indexOf(this.speed) + 1) % list.length];
    this.anims.globalTimeScale = this.tweens.timeScale = this.speed;
  }
  /** 쿨다운·체공 중 직전 입력은 0.15초 동안 기억 */
  /** 공격 방향을 보고 0.22초 휘두름. 이동은 계속되며 대시·점프·피격 동작이 우선 */
  swing(a: number) { this.atkT = 0.22; this.atkFlip = Math.cos(a) < 0; }
  jump() {
    if (this.air > 0 || this.jumpCd > 0) { if (this.jumpCd <= 0.15) this.jumpBuf = 0.15; return; }
    this.tally.move++; this.air = D.player.jump; this.jumpCd = D.player.jumpCooldown * this.cdMult; this.jumpBuf = 0;
    sfx('move'); relicMove(this);
    this.invuln = Math.max(this.invuln, D.player.jump + D.player.landInvuln);
  }
  dash() {
    if (this.dashCd > 0) { if (this.dashCd <= 0.15) this.dashBuf = 0.15; return; }
    sfx('move');
    relicMove(this);
    const flash = this.owned.find(o => o.id === 'meteor_flash');
    this.dashMax = dashCooldown(this);
    this.tally.move++; this.dashCd = this.dashMax; this.ghost = D.player.dashInvuln; this.dashT = 0.15; this.dashBuf = 0;
    this.invuln = Math.max(this.invuln, D.player.dashInvuln);
    if (flash) { this.flashSlash(flash); onCast(this); }
    for (let i = 0; i < (flash ? 0 : 3); i++) this.later(i * 0.05, () => {
      const g = this.add.image(this.hero.x, this.hero.y, this.hero.texture.key, this.hero.frame.name)
        .setFlipX(this.hero.flipX).setAlpha(0.35).setTint(lookTint()).setDepth(this.hero.depth - 0.001);
      this.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() });
    });
  }
  /** 유성일섬: 대시 경로와 주변에 광역 피해 + 출혈·경직 */
  flashSlash(o: Owned) {
    playMeteorFlash();
    const m = MERGES.find(m => m.id === 'meteor_flash')!, st = mergeStats(m, o, this.mastery[m.id].hits), len = D.player.dashDistance * 1.45, a = this.face.angle(), x0 = this.hero.x, y0 = this.hero.y;
    const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
    this.slashCombo(a, st.damage, st.area);
    // 쾌검 잔선: 판정 폭(반폭 62px) 안쪽에 얇은 3줄
    const half = 62 * st.area * this.stats.area;
    for (const [side, w, color] of [[-0.8, 1.5, 0x9fe4ff], [0, 2, 0xffffff], [0.8, 1.5, 0x9fe4ff]]) {
      const line = this.add.rectangle(x0 - Math.sin(a) * half * side, y0 + Math.cos(a) * half * side, len, w, color)
        .setOrigin(0, 0.5).setRotation(a).setBlendMode('ADD').setDepth(6).setAlpha(0.8);
      this.tweens.add({ targets: line, alpha: 0, duration: 160, onComplete: () => line.destroy() });
    }
    for (const f of [...this.foes.getChildren()] as Sprite[]) {
      const k = Phaser.Math.Clamp(((f.x - x0) * dx + (bodyY(f) - y0) * dy) / (len * len), 0, 1);
      if (Phaser.Math.Distance.Between(x0 + dx * k, y0 + dy * k, f.x, bodyY(f)) > 62 * st.area * this.stats.area) continue;
      if (!f.getData('boss') && !f.getData('prop') && !f.getData('dummy')) f.setData({ kb: 0.12, kx: Math.cos(a), ky: Math.sin(a), kv: 200 });
      f.setData({ burn: 2, burnDps: st.damage * 0.2, burnSrc: m.id });
      hit(this, f, st.damage, m.id);
    }
    // 추가 검기: 경로를 따라 시간차로 다시 베기 (피해는 extra 배)
    for (let i = 1; i < st.count; i++) this.later(0.16 + i * 0.1, () => {
      const t = i / st.count, x = x0 + dx * t, y = y0 + dy * t;
      const k = 0.9 * FLASH_FX * st.area * this.stats.area * BLADE.size;
      fx(this, 'double-slash', x, y).setOrigin(0.46, 0.56).setRotation(a + (i % 2 ? 0.5 : -0.5)).setScale(k, k * BLADE.thin).setDepth(6).setAlpha(BLADE.alpha);
      for (const f of [...this.foes.getChildren()] as Sprite[])
        if (Phaser.Math.Distance.Between(x, y, f.x, bodyY(f)) <= 74 * st.area * this.stats.area + 12) hit(this, f, st.damage * m.extra!, m.id);
    });
  }
  /** 잔상 3개가 순서대로 베고, 대시 끝에서 청·홍 교차베기 + 광역 마무리 */
  slashCombo(a: number, damage: number, grow: number) {
    const flip = Math.cos(a) < 0;
    const cut = (name: 'sword-slash' | 'double-slash', x: number, y: number, rot: number, size: number, ox: number, oy: number) => {
      const k = size * FLASH_FX * this.stats.area * BLADE.size;
      fx(this, name, x, y).setOrigin(ox, oy).setRotation(rot).setScale(k, k * BLADE.thin).setFlipX(flip).setDepth(6).setAlpha(BLADE.alpha);
    };
    const poses: [string, number][] = [[skin('hero_dash'), 1], [skin('hero_run'), 0], [skin('hero_jump'), 2]];
    poses.forEach(([tex, frame], i) => this.later(i * 0.04, () => {
      const { x, y } = this.hero;
      const g = this.add.image(x, y, tex, frame).setFlipX(flip).setAngle((i - 1) * 14).setAlpha(0.55).setTint(lookTint()).setDepth(this.hero.depth - 0.001);
      this.tweens.add({ targets: g, alpha: 0, delay: 80, duration: 220, onComplete: () => g.destroy() });
      cut('sword-slash', x, y, a * 0.25 + [-0.6, 0.7, -0.15][i], 0.8, 0.48, 0.53);
    }));
    this.later(0.16, () => {
      const { x, y } = this.hero;
      this.swing(a);
      cut('sword-slash', x, y, 0.75, 1.15, 0.48, 0.53);
      cut('double-slash', x, y, 0, 1.25, 0.46, 0.56);
      this.cameras.main.shake(60, 0.0018);
      for (const f of [...this.foes.getChildren()] as Sprite[])
        if (Phaser.Math.Distance.Between(x, y, f.x, bodyY(f)) <= 84 * grow * this.stats.area + 12) hit(this, f, damage * 0.6, 'meteor_flash');
    });
  }
  /** 말뚝 저격: 45px 안에 3.5초 머물면 1.1초 예고 뒤 혈뢰 */
  camp = { x: 0, y: 0, t: 0 };
  antiCamp(dt: number) {
    const x = this.hero.x, y = this.hero.y + HERO_FOOT, c = this.camp;
    if (this.training || !(this.endless || this.time_ >= (mode.sura ? 90 : 300)) || Math.hypot(x - c.x, y - c.y) > 45) { this.camp = { x, y, t: 0 }; return; }
    if ((c.t += dt) < 3.5) return;
    c.t = 0;
    this.marks.push({ x, y, r: 34, t: 1.1, max: 1.1, kind: 'circle', ang: 0, arc: 0, width: 0 });
    this.later(1.1, () => {
      const bolt = fx(this, 'lightning-strike', x, y).setOrigin(0.5, 0.96).setTint(0xff3040);
      bolt.setScale(1.3);
      if (this.dashT > 0 || Math.hypot(this.hero.x - x, this.hero.y + HERO_FOOT - y) > 34) return;
      if (this.invuln <= D.player.invuln) this.invuln = 0; // 피격 무적으로는 못 버팀
      const atk = STAGES.find(s => s.id === this.stage)!.atkMult * difficulty(this.time_, this.endless).atk;
      this.hurt(32 * atk, 0.5);
    });
  }
  frostAdd = 0; frostAt = 0;
  /** 현빙심결: 최대 체력 보너스를 현재 레벨에 맞춤 */
  syncFrost() {
    const base = this.stats.hp - this.frostAdd, add = Math.round(base * Math.min(0.15, this.passive('frost_heart'))), d = add - this.frostAdd;
    if (d) { this.stats.hp += d; this.hp = Math.min(this.stats.hp, this.hp + Math.max(0, d)); this.frostAdd = add; }
  }
  hurt(amount: number, pierce = 0): boolean {
    if (this.passive('frost_heart') && this.time_ >= this.frostAt) {
      this.frostAt = this.time_ + 3;
      for (const f of this.foes.getChildren() as Sprite[]) if (Math.hypot(f.x - this.hero.x, f.y - this.hero.y) <= 90) f.setData('chill', 2);
    }
    // 대시 무적(invuln)과 점프 체공(air)
    if (this.god || this.invuln > 0 || this.air > 0 || this.over || this.choosing) return false;
    sfx('hurt');
    this.hp -= Math.min(this.stats.hp * hitCap(this.time_), amount * (1 - Math.min(D.player.maxDR, this.passive('iron_shirt')) * (1 - pierce)));
    this.invuln = D.player.invuln; this.hurtT = 0.25; this.blink = D.player.invuln;
    this.cameras.main.shake(80, 0.006);
    onHurt(this);
    relicHurt(this);
    return true;
  }
  /** 혼원단: 판당 1회. 수련장은 소모·횟수 제한 없이 시험 */
  revive() {
    const H = ITEMS.honwondan, save = load();
    if (!this.training) {
      if (this.honwonUsed || save.honwondan < 1) return false;
      this.honwonUsed = true; save.honwondan--; persist();
    }
    this.hp = this.stats.hp * H.heal; this.invuln = H.invuln;
    const { x } = this.hero, y = footY(this.hero);
    for (const f of areaFoot(this, x, y, H.radius / this.stats.area)) { const a = Math.atan2(footY(f) - y, f.x - x); knock(f, Math.cos(a), Math.sin(a), 0.35, 520); }
    const ring = this.add.ellipse(x, y, 40, 27).setStrokeStyle(8, 0xffd54a).setDepth(DEPTH_GROUND_FX);
    this.tweens.add({ targets: ring, scaleX: H.radius / 20, scaleY: H.radius / 20, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
    const aura = this.add.ellipse(x, y - 14, 34, 44, 0xffd54a, 0.45).setDepth(6);
    this.tweens.add({ targets: aura, alpha: 0.1, duration: 250, yoyo: true, repeat: 4, onUpdate: () => aura.setPosition(this.hero.x, footY(this.hero) - 14), onComplete: () => aura.destroy() });
    sfx('revive'); toast('혼원단 발동! 기사회생!', true);
    return true;
  }
  /** 보스 처치. 10분 보스는 저장 후 선택 창, 강화 보스는 전투 속행 */
  bossDown() {
    this.boss = undefined; this.marks = this.marks.filter(m => m.mob);
    if (this.endless && !this.training) this.tally.eboss++;
    if (this.training || this.endless) return;
    this.bossKilled = true; this.choosing = true;
    this.bullets.splice(0).forEach(b => b.o.destroy());
    markCleared(this.stage);
    if (mode.sura) { const s = load(); if (!s.suraCleared.includes(this.stage)) { s.suraCleared.push(this.stage); persist(); } }
    this.setPaused(true);
    const close = bossChoice(this.stage, () => { this.choosing = false; this.end('win'); }, () => this.startEndless());
    this.events.once('shutdown', close);
  }
  startEndless() {
    this.choosing = false; this.endless = true; this.nextBoss = nextBossAt(this.time_);
    this.raid = newRaid(this.time_);
    this.invuln = Math.max(this.invuln, 2);
    this.hp = Math.max(1, this.hp); // 보스와 동시에 쓰러진 경우
    this.setPaused(this.pending > 0);
  }
  end(result: 'dead' | 'win') {
    if (this.over || this.training) return;
    this.over = result; this.anims.pauseAll(); this.tweens.pauseAll();
    // 무한 생존 최고 기록 (저장은 settle에서)
    const stats = load().stats, key = `best_${this.stage}`, seconds = Math.floor(this.time_);
    const record = this.endless && seconds > (stats[key] ?? 0);
    if (record) stats[key] = seconds;
    const reward = settle({ ...this.tally, kills: this.kills, seconds: this.time_, silver: this.silver * (mode.sura ? 1.8 : 1), suraWin: mode.sura && this.bossKilled ? 1 : 0, sura: mode.sura, neigongMult: mode.sura ? 1.6 : 1, stones: this.stones, bonusNeigong: this.bonusNeigong,
      jiangshi: this.jiangshi, killsBy: this.killsBy, bossBy: this.bossBy, passiveSec: this.passiveSec }, this.bossKilled ? this.stage : undefined);
    const data = { sura: mode.sura, stage: this.stage, win: this.bossKilled, endless: this.endless, record, best: stats[key] ?? 0, level: this.level, kills: this.kills, seconds: this.time_, damage: this.damage, reward };
    this.time.delayedCall(700, () => { this.scene.stop('ui'); this.scene.start('result', data); });
  }

  // 배속은 원래 크기 이하의 스텝 여러 번으로 나눠 처리 (1.5x도 정확하고, 5x에서도 판정이 건너뛰지 않음)
  update(_: number, ms: number) {
    if (!this.game.registry.get('lazy')) return;
    if (this.over || this.paused) return;
    if (this.stopT > 0) { this.stopT -= ms / 1000; return; }
    const dt = Math.min(ms, 50) / 1000;
    const n = Math.max(1, Math.ceil(dt * this.speed / 0.033)), sdt = dt * this.speed / n;
    for (let i = 0; i < n && !this.over && !this.paused; i++) this.step(sdt);
    this.drawWorld(); this.drawShadows();
  }

  step(dt: number) {
    const p = D.player, h = this.hero, c = this.controls;
    this.time_ += dt;
    this.buff -= dt; this.invuln -= dt; this.air -= dt; this.dashCd -= dt; this.jumpCd -= dt; this.ghost -= dt;
    this.hp = Math.min(this.stats.hp, this.hp + this.passive('breathing') * dt);
    this.syncFrost();
    this.stats.area = this.baseArea * (1 + this.passive('lotus_array'));
    // 패시브 숙련도: 장착(합성 내장 포함) 상태로 보낸 시간
    for (const id of new Set(this.owned.flatMap(o => [o.id, ...(MERGES.find(m => m.id === o.id)?.mats ?? [])]))) {
      if (SKILLS.some(k => k.id === id && !k.act)) this.passiveSec[id] = (this.passiveSec[id] ?? 0) + dt;
    }

    if (c.move.lengthSq() > 0.01) this.face.copy(c.move).normalize();
    // 수동 모드: 조준 드래그 중이 아니면 이동 방향을 따라감
    if (c.manual && !c.aiming && c.move.lengthSq() > 0.01) c.aim.copy(this.face);
    if (!this.aimArrow?.active) this.aimArrow = this.add.triangle(0, 0, 0, 0, 10, 5, 0, 10, 0xffd35a, 0.85).setDepth(7);
    this.aimArrow.setVisible(c.manual).setPosition(this.hero.x + c.aim.x * 24, this.hero.y + 18 + c.aim.y * 16).setRotation(c.aim.angle());
    const run = p.speed * this.stats.move * (1 + Math.min(0.4, this.passive('light_step'))) * (this.time_ < this.windUntil ? 1.12 : 1) * iceSpeed(this);
    // 평지는 관성 없음. 진한 빙판(답설무흔화 미착용)에서만 직전 속도가 서서히 감쇠
    let vx = c.move.x * run, vy = c.move.y * run;
    const g = this.glide;
    if (onSlick(this) && !this.uniq.boots && this.lunge.t <= 0 && this.dashT <= 0) {
      const k = Math.min(1, 4.5 * dt);
      g.x += (vx - g.x) * k; g.y += (vy - g.y) * k; vx = g.x; vy = g.y;
      if ((g.spark -= dt) <= 0 && Math.hypot(vx, vy) > 25) {
        g.spark = 0.07;
        px(this, h.x + Phaser.Math.Between(-6, 6), h.y + HERO_FOOT, 0xdff6ff, -vx * 0.08, -Phaser.Math.Between(2, 8), 220, 2);
      }
    } else { g.x = vx; g.y = vy; }
    if (this.lunge.t > 0) { this.lunge.t -= dt; vx = this.lunge.vx; vy = this.lunge.vy; }
    else if (this.dashT > 0) { const rush = p.dashDistance * (this.owned.some(o => o.id === 'meteor_flash') ? 1.45 : 1) / 0.15; vx = this.face.x * rush; vy = this.face.y * rush; }
    const dashing = this.dashT > 0;
    this.dashT -= dt;
    if (this.air > 0 && this.dashT <= 0) { vx *= p.jumpBoost; vy *= p.jumpBoost; }
    h.x = Phaser.Math.Clamp(h.x + vx * dt, 16, D.map - 16);
    h.y = Phaser.Math.Clamp(h.y + vy * dt, 24, D.map - 24);
    // 지형지물: 점프 체공 중에는 뛰어넘고, 안쪽에 착지하면 가장 가까운 바깥으로 부드럽게 밀어냄
    // vault 지형(얼음 절벽·균열)은 점프·대시로 통과. 그 안에서 끝나면 가장 가까운 빈자리로 밀어냄
    const vaulting = this.air > 0 || dashing;
    if (this.air <= 0) {
      const at = this.field.slide(h.x, h.y + HERO_FOOT, vx * dt, vy * dt, HERO_R, (Math.hypot(vx, vy) + 180) * dt, vaulting || !!this.exit);
      h.x = Phaser.Math.Clamp(at.x, 16, D.map - 16);
      h.y = Phaser.Math.Clamp(at.y - HERO_FOOT, 24, D.map - 24);
    }
    if (vaulting) this.exit = undefined;
    else if (this.vaulting && this.field.inVault(h.x, h.y + HERO_FOOT, HERO_R)) this.exit = this.field.freeSpot(h.x, h.y + HERO_FOOT, HERO_R, D.map);
    this.vaulting = vaulting;
    if (this.exit) {
      const dx = this.exit.x - h.x, dy = this.exit.y - HERO_FOOT - h.y, d = Math.hypot(dx, dy), step = Math.min(d, 360 * dt);
      if (d) { h.x += dx / d * step; h.y += dy / d * step; }
      if (d <= step) this.exit = undefined;
    }
    h.setDepth(depthAt(h.y + HERO_FOOT));
    this.blink -= dt; this.jumpBuf -= dt; this.dashBuf -= dt;
    if (this.jumpBuf > 0 && this.air <= 0 && this.jumpCd <= 0) { this.jumpBuf = 0; this.jump(); }
    if (this.dashBuf > 0 && this.dashCd <= 0) this.dash();
    // 점프는 그림만 띄움(그림자와 판정 위치는 바닥에 남음). 피격 후에는 깜빡임
    h.setFlipX(this.face.x < 0).setOrigin(0.5, 0.5 + this.lift() / h.height).setAlpha(this.blink > 0 && Math.floor(this.blink * 14) % 2 ? 0.3 : this.ghost > 0 ? 0.55 : 1);
    this.hurtT -= dt; this.atkT -= dt;
    const base = this.hurtT > 0 ? 'hero_hurt' : this.air > 0 ? 'hero_jump' : this.dashT > 0 ? 'hero_dash' : this.atkT > 0 ? 'hero_attack' : c.move.lengthSq() > 0.01 ? 'hero_run' : '';
    const anim = skin(base);
    if (base === 'hero_attack' && this.textures.exists(anim)) {
      h.anims.stop(); h.setTexture(anim, Math.min(2, Math.max(0, Math.floor((0.22 - this.atkT) / 0.22 * 3)))).setFlipX(this.atkFlip);
    } else if (!anim || !safePlay(h, anim, true)) { h.anims.stop(); h.setTexture(this.heroIdle); }
    // 텍스처 폭이 달라져도 발 위치가 유지되도록 다시 맞춤
    h.setOrigin(0.5, 0.5 + this.lift() / h.height);

    if (!this.training) {
      if (!this.boss && !this.bossKilled && this.time_ >= W.bossAt) spawnBoss(this);
      if (this.endless && !this.boss && this.time_ >= this.nextBoss) { spawnBoss(this, bossTier(this.time_)); this.nextBoss = nextBossAt(this.time_); }
      updateSpawner(this, dt);
      updateBoxes(this, dt);
      updateBeacons(this, dt);
    }
    this.antiCamp(dt);
    updateIce(this, dt);
    updateEnemies(this, dt);
    updateBoss(this, dt);
    updateBullets(this, dt);
    for (const q of [...this.queue]) if ((q.t -= dt) <= 0) { this.queue.splice(this.queue.indexOf(q), 1); q.fn(); }
    updateWeapons(this, dt);
    updateGear(this, dt);

    updatePickups(this, dt);
    updateWells(this, dt);
    updatePillars(this, dt);

    // 선택 창이 뜬 프레임에는 사망·레벨업 판정을 미룸
    if (this.over || this.choosing) return;
    if (this.training) { this.xp = 0; if (this.hp <= 0 && !this.revive()) this.hp = this.stats.hp; return; }
    if (this.hp <= 0 && !this.revive()) { this.end('dead'); return; }
    while (this.level < maxLv() && this.xp >= needXp(this.level)) { this.xp -= needXp(this.level); this.level++; this.pending++; sfx('level'); }
    if (this.level >= maxLv()) this.xp = needXp(this.level);
    // 선택지가 회복뿐이면 창 없이 자동 지급
    while (this.pending > 0 && rollChoices(this)[0].kind === 'heal') {
      this.pending--; this.hp = Math.min(this.stats.hp, this.hp + 15); this.silver += 20;
      const t = this.add.text(this.hero.x, this.hero.y - 40, '만렙 보너스! 체력+15 · 은자+20', { fontFamily: 'Galmuri11', fontSize: '10px', color: '#ffd35a' }).setOrigin(0.5).setDepth(20);
      this.tweens.add({ targets: t, y: t.y - 20, alpha: 0, duration: 1200, onComplete: () => t.destroy() });
    }
    if (this.pending > 0) this.setPaused(true);
  }

  lift() { return this.air > 0 ? Math.sin(Math.PI * (1 - this.air / D.player.jump)) * 28 : 0; }

  /** 발밑 접촉 그림자 */
  drawShadows() {
    const g = this.shade.clear(), h = this.hero, k = 1 - this.lift() / 56;
    // 바닥에 놓인 물건: 바닥선에 붙은 납작한 타원 (alpha 0.45)
    g.fillStyle(0x000000, 0.45);
    for (const p of this.pickups) if (p.kind !== 'xp') { const w = SHADOW_W[p.kind]; g.fillEllipse(p.o.x, p.o.y + 0.5, w, w * 0.3); }
    for (const f of this.foes.getChildren() as Sprite[]) {
      const prop = f.getData('prop'), tier = f.getData('eliteTier');
      if (tier) {
        const rw = f.displayWidth, color = tier === 2 ? 0xff2030 : 0x3dff7a, foot = footY(f);
        g.lineStyle(2, color, 0.9).strokeEllipse(f.x, foot, rw, rw * 0.4);
        if (tier === 2) {
          g.fillStyle(color, 0.22).fillEllipse(f.x, foot, rw * 1.3, rw * 0.52);
          g.fillStyle(0x000000, 0.8).fillRect(f.x - 14, f.y - f.displayHeight / 2 - 5, 28, 3).fillStyle(0xff4455, 1).fillRect(f.x - 14, f.y - f.displayHeight / 2 - 5, 28 * Math.max(0, f.getData('hp') / f.getData('maxHp')), 3);
        }
        g.fillStyle(0x000000, 0.45);
      }
      if (!f.getData('grounded')) continue;
      if (prop === true) {
        // 상자: 그림 폭(30px)의 105%, 바닥선 안쪽으로 당겨 밑면이 그림자를 밟게 함
        const w = f.displayWidth * (30 / 32) * 1.05;
        g.fillStyle(0x000000, 0.48).fillEllipse(f.x, f.y - 3, w, w * 0.3).fillStyle(0x000000, 0.45);
      } else g.fillEllipse(f.x, f.y - 1, f.displayWidth * 0.7, f.displayWidth * 0.17);
    }
    g.fillStyle(0x000000, 0.4);
    g.fillEllipse(h.x, h.y + HERO_FOOT, 24 * k, 8 * k);
    for (const f of this.foes.getChildren() as Sprite[]) {
      if (f.getData('grounded')) continue;
      const w = f.displayWidth * 0.5;
      // 도약 중인 보스의 그림자는 착지 지점 선상에 남김
      const m = f.data?.values.move, t = m ? Math.min(1, m.t / m.time) : 0, up = m ? Math.sin(t * Math.PI) * m.height : 0;
      g.fillEllipse(f.x, f.y + up + f.displayHeight * 0.45, w, w * 0.32);
    }
  }

  drawWorld() {
    const g = this.world.clear(), h = this.hero, b = this.boss;
    // 바닥 오라: 저속 회전(이중은 반대 방향) + 호흡 맥동
    const breath = Math.sin(this.time_ * 1.8);
    [this.realmAura, this.aura2].forEach((o, i) => {
      if (!o) return;
      o.parentContainer.setPosition(h.x, h.y + HERO_FOOT);
      const size = o.getData('base') * (1 + 0.04 * breath);
      o.setDisplaySize(size, size).setRotation(this.time_ * (i ? -0.45 : 0.3)).setAlpha(0.5 + 0.06 * this.tier + 0.1 * breath);
    });
    // 테두리에서 천천히 떠오르는 기운 2~4개
    const n = Math.min(4, 2 + Math.floor(this.tier / 2));
    for (let i = 0; this.realmAura && i < n; i++) {
      const c = this.time_ * 0.45 + i / n, p = c % 1, q = Math.floor(c) * 2.4 + i * 1.7, r = this.realmAura.getData('base') * 0.42, size = i % 2 ? 1 : 2;
      g.fillStyle(this.realmAura.tintTopLeft, 0.75 * Math.sin(p * Math.PI)).fillRect(h.x + Math.cos(q) * r, h.y + HERO_FOOT + Math.sin(q) * r * GROUND_SQUASH - p * 18, size, size);
    }
    if (b?.active) {
      if (!this.outline[0]?.active) this.outline = [0, 1, 2, 3].map(() => this.add.sprite(0, 0, b.texture.key).setTint(0xff2a2a).setTintMode(Phaser.TintModes.FILL));
      this.outline.forEach((o, i) => o.setVisible(true).setTexture(b.texture.key, b.frame.name).setFlipX(b.flipX).setOrigin(b.originX, b.originY).setScale(b.scaleX, b.scaleY).setDepth(b.depth - 0.001)
        .setPosition(b.x + [1.5, -1.5, 0, 0][i], b.y + [0, 0, 1.5, -1.5][i]));
    } else this.outline.forEach(o => o.setVisible(false));
    this.bossAura!.setVisible(!!b?.active);
    if (b?.active) {
      const w = b.displayWidth * 0.6, foot = b.y + b.displayHeight * 0.45;
      this.bossAura!.setPosition(b.x, foot).setDisplaySize(w * 2.6, w * 2.6 * GROUND_SQUASH).setAlpha(0.75 + 0.2 * Math.sin(this.time_ * 6));
    }
    const floor = this.floor.clear();
    for (const m of this.marks) {
      const alpha = 0.15 + 0.25 * (1 - m.t / m.max), c = Math.cos(m.ang), sn = Math.sin(m.ang);
      floor.lineStyle(2, m.ice ? 0x9fe8ff : 0xff3333, 0.9).fillStyle(0xff2222, alpha);
      if (m.kind === 'donut') {
        // 납작한 고리: 안쪽(안전지대)은 비움
        const at = (i: number, r: number) => new Phaser.Math.Vector2(m.x + Math.cos(i * Math.PI / 24) * r, m.y + Math.sin(i * Math.PI / 24) * r * GROUND_SQUASH);
        for (let i = 0; i < 48; i++) floor.fillPoints([at(i, m.inner!), at(i, m.r), at(i + 1, m.r), at(i + 1, m.inner!)], true);
        floor.strokeEllipse(m.x, m.y, m.r * 2, m.r * 2 * GROUND_SQUASH).strokeEllipse(m.x, m.y, m.inner! * 2, m.inner! * 2 * GROUND_SQUASH);
      } else if ((m.ice || m.flat) && m.kind === 'circle') {
        floor.fillEllipse(m.x, m.y, m.r * 2, m.r * 2 * GROUND_SQUASH).strokeEllipse(m.x, m.y, m.r * 2, m.r * 2 * GROUND_SQUASH);
      } else if (m.kind === 'fan') {
        floor.beginPath(); floor.moveTo(m.x, m.y); floor.arc(m.x, m.y, m.r, m.ang - m.arc / 2, m.ang + m.arc / 2); floor.closePath(); floor.fillPath(); floor.strokePath();
      } else if (m.kind === 'line') {
        const nx = -sn * m.width / 2, ny = c * m.width / 2, ex = m.x + c * m.r, ey = m.y + sn * m.r;
        floor.beginPath(); floor.moveTo(m.x + nx, m.y + ny); floor.lineTo(ex + nx, ey + ny); floor.lineTo(ex - nx, ey - ny); floor.lineTo(m.x - nx, m.y - ny); floor.closePath(); floor.fillPath(); floor.strokePath();
      } else {
        floor.strokeCircle(m.x, m.y, m.r).fillCircle(m.x, m.y, m.r);
        if (m.spokes) {
          // 퍼지는 파동 고리와 점선 외곽
          const p = (this.time_ * 1.6) % 1;
          floor.lineStyle(2, 0xff5555, 1 - p).strokeCircle(m.x, m.y, m.r * (1 + p * 2));
          for (let i = 0; i < 32; i += 2) { floor.beginPath(); floor.arc(m.x, m.y, m.r * 3, i * Math.PI / 16, (i + 1) * Math.PI / 16); floor.strokePath(); }
          floor.fillStyle(0xff2222, 0.08).fillCircle(m.x, m.y, m.r * 3);
        }
      }
    }
    for (const f of this.foes.getChildren() as Sprite[]) {
      if (f.getData('aim') > 0) g.lineStyle(1.5, 0xff3333, 0.9).lineBetween(f.x, f.y, f.x + Math.cos(f.getData('ang')) * 260, f.y + Math.sin(f.getData('ang')) * 260);
    }
    g.fillStyle(0x000000, 0.7).fillRect(h.x - 16, h.y + 26, 32, 5)
      .fillStyle(0xe0435a).fillRect(h.x - 15, h.y + 27, 30 * Math.max(0, this.hp) / this.stats.hp, 3);
    drawChill(g, this);
  }
}

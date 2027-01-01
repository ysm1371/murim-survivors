import { mode } from '../systems/levels';
import { skin } from '../systems/costumes';
import ITEMS from '../data/items.json';
import { relicSet } from '../systems/items';
import { relicHurt, relicMove, gauntletBonus } from '../systems/relics';
import { areaFoot, knock } from '../systems/weapons';
import { persist } from '../systems/save';
import { footY } from '../systems/ground';
import { toast } from '../systems/toast';
import { sfx } from '../systems/audio';
import Phaser from 'phaser';
import D from '../data/game.json';
import SKILLS from '../data/skills.json';
import FX from '../data/fx.json';
import W from '../data/waves.json';
import DROPS from '../data/drops.json';
import { newRaid, updateSpawner, type Raid } from '../systems/spawner';
import { safePlay } from '../systems/anim';
import { fx } from '../systems/damage';
import { updateWeapons } from '../systems/weapons';
import { updateEnemies, updateBullets, type Bullet } from '../systems/enemies';
import { spawnBoss, updateBoss } from '../systems/boss';
import { needXp, rollChoices, type Owned } from '../systems/growth';
import { addRandomItem } from '../systems/items';
import { combatStats, markCleared, masteryBonus, settle, type Mastery } from '../systems/meta';
import { bossTier, mergeLevelOf, realmPlus, nextBossAt, maxLv, difficulty, hitCap } from '../systems/levels';
import { bossChoice } from '../systems/bossChoice';
import { onHurt, updateGear } from '../systems/gear';
import { newPool } from '../systems/juice';
import { cullDeco, scatterDeco } from '../systems/deco';
import { px } from '../systems/vfx';
import { depthAt, DEPTH_GROUND_FX, GROUND_SQUASH, HERO_FOOT } from '../systems/ground';
import { createPillars, updatePillars, type Pillar } from '../systems/magnetPillars';
import { createWells, updateWells, type Well } from '../systems/wells';
import { settings } from '../systems/settings';
import { invalidateLayout, onResize, view } from '../systems/screen';
import { cameraFactor, isTablet } from '../systems/deviceProfile';
import { HERO_R, type Field } from '../systems/obstacles';
import { getStageHook, type Ice, type StageHook } from '../systems/stages/registry';
import { dash } from '../systems/combat/dash';
import { frostGuard, passiveValue, siphon, syncFrost } from '../systems/combat/passives';
import { buffMods, guardOf, updateBuffs, type SkillBuff } from '../systems/combat/buffs';
import { drawMarks, type Mark } from '../systems/telegraph';
import { uniques } from '../systems/items';
import { load } from '../systems/save';
import { collectAll, updateBeacons, updateBoxes, updatePickups, type Pickup } from '../systems/drops';
import { trainingPanel } from '../systems/training';
import STAGES from '../data/stages.json';
import MERGES from '../data/merges.json';

export type Sprite = Phaser.GameObjects.Sprite;
const SHADOW_W = { silver: 11, gourd: 11, magnet: 15, stone: 14, orb: 13, scroll: 16 };
export interface Shot { o: Sprite; a: number; life: number; dmg: number; src: string }

const BASE_BOSS = [W.bossAt, W.endless.bossEvery] as const;
/** 도트 1칸이 같은 픽셀 수가 되도록 줌 스냅: 차이 15% 이내면 정수, 아니면 0.5 단위 */
const snapZoom = (z: number) => {
  const n = Math.round(z);
  return n >= 1 && Math.abs(n - z) / z <= 0.15 ? n : Math.max(0.5, Math.round(z * 2) / 2);
};

export default class Battle extends Phaser.Scene {
  hero!: Sprite; foes!: Phaser.GameObjects.Group; world!: Phaser.GameObjects.Graphics;
  controls = { move: new Phaser.Math.Vector2(), aim: new Phaser.Math.Vector2(1, 0), manual: false, aiming: false };
  aimArrow?: Phaser.GameObjects.Triangle;
  owned: Owned[] = []; completedEvolutions = new Set<string>(); damage: Record<string, number> = {};
  shots: Shot[] = []; bullets: Bullet[] = []; marks: Mark[] = []; blades: Sprite[] = []; aura?: Phaser.GameObjects.Sprite; floor!: Phaser.GameObjects.Graphics; wells: Well[] = []; pillars: Pillar[] = []; jumpCd = 0; ghost = 0; field!: Field; outline: Phaser.GameObjects.Sprite[] = []; aura2?: Phaser.GameObjects.Image; tier = 0;
  skillBuffs: Record<string, SkillBuff> = {};
  scrolls = 0; scrollsUsed = 0; scrollMiss = 0; scrollAt = 0;
  /** 이번 판에만 유효한 비급 밴. save에 저장하지 않음 */
  runBanned = new Set<string>(); runBanCount = 0;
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
  /** 절대 벽(매화검존)에게 패배 */
  wallDefeat = false;
  plus = 0; mergeLv = 5; relic = new Set<string | undefined>(); gauntletN = 0; hyunmuAt = 0; boltAt = 0; bloodAt = 0; dragonAt = 0; windAt = 0; windUntil = 0; windCrit = false; endless = false; bossKilled = false; choosing = false; nextBoss = 0; bonusNeigong = 0; waveWarn = 0;
  raid!: Raid; raidWarn = 0; orbAt = 0;
  ice?: Ice; stageHook?: StageHook;
  /** 직전 프레임의 돌파 상태와, 지형 안에서 끝났을 때 빠져나갈 자리 */
  vaulting = false; exit?: { x: number; y: number };
  /** 이 판의 지역(배너·일반 BGM). stage는 수련장 보스 소환 때 바뀌므로 따로 둠 */
  area = '';
  /** 보스 BGM: 판의 첫 보스만 전환. 수련장은 소환할 때마다 */
  bossBgm = false; firstBossBgmPlayed = false; bossStage = '';
  training = false; god = false; cdMult = 1; dpsLog: [number, number][] = [];
  constructor() { super('battle'); }

  create(data: { stage?: string; training?: boolean; sura?: boolean }) {
    if (!this.game.registry.get('lazy')) {
      this.add.text(this.scale.width / 2, this.scale.height / 2, '불러오는 중…', { fontFamily: 'Galmuri11, sans-serif', resolution: view.res, padding: { x: 4, y: 4 }, color: '#ffe28a', fontSize: '18px' }).setOrigin(0.5);
      this.game.events.once('lazy', () => this.scene.restart(data));
      return;
    }
    mode.sura = !!data.sura && !data.training;
    invalidateLayout();
    this.events.on('wake', invalidateLayout);
    this.events.once('shutdown', () => this.events.off('wake', invalidateLayout));
    const onBoss = (info: { stage: string }) => {
      this.bossBgm = this.training || !this.firstBossBgmPlayed;
      this.firstBossBgmPlayed = true; this.bossStage = info.stage;
    };
    this.events.on('boss-cutin', onBoss);
    this.events.once('shutdown', () => this.events.off('boss-cutin', onBoss));
    W.bossAt = mode.sura ? 420 : BASE_BOSS[0]; W.endless.bossEvery = mode.sura ? 180 : BASE_BOSS[1];
    if (mode.sura) {
      const el = document.body.appendChild(document.createElement('div'));
      el.style.cssText = 'position:fixed;inset:0;z-index:4;pointer-events:none;box-shadow:inset 0 0 60px #7a001044';
      this.events.once('shutdown', () => el.remove());
    }
    this.events.once('shutdown', () => { this.runBanned.clear(); this.runBanCount = 0; });
    this.controls.manual = this.controls.aiming = false; this.controls.move.set(0, 0); this.controls.aim.set(1, 0); this.face.set(1, 0);
    const stats = combatStats(), stage = STAGES.find(x => x.id === data.stage) ?? STAGES[0];
    Object.assign(this, { stats, mastery: masteryBonus(), stage: stage.id, skillBuffs: {}, scrolls: 0, scrollsUsed: 0, scrollMiss: 0, scrollAt: 0, runBanned: new Set<string>(), runBanCount: 0, pickups: [], boxTimer: DROPS.box.interval, silver: 0, stones: 0,
      tally: { crit: 0, brk: 0, boss: 0, move: 0, well: 0, siphon: 0, raid: 0, eboss: 0 }, killsBy: {}, bossBy: {}, passiveSec: {}, masteryAcc: 0, frostAdd: 0, frostAt: 0, hp: stats.hp, time_: 0, kills: 0, spawnAcc: 0, level: 1, xp: 0, pending: 0, rerolls: stats.rerolls, speed: 1,
      honwonUsed: false, wallDefeat: false, siphonN: 0, siphonAt: 0, baseArea: stats.area, invuln: 0, air: 0, jumpCd: 0, ghost: 0, outline: [], dashT: 0, dashCd: 0, fxCount: 0, textCount: 0, over: '', paused: false, boss: undefined, aura: undefined,
      relic: relicSet(), gauntletN: 0, hyunmuAt: 0, boltAt: 0, bloodAt: 0, dragonAt: 0, windAt: 0, windUntil: 0, windCrit: false,
      uniq: uniques(), banned: new Set(load().banned), jiangshi: 0, casts: 0, boltFx: 0, frostTick: 0, swords: [], frost: [], buff: 0, beaconTimer: STAGES.find(x => x.id === stage.id)!.beacon?.first ?? 0,
      glide: { x: 0, y: 0, spark: 0 }, completedEvolutions: new Set(), damage: {}, shots: [], bullets: [], marks: [], blades: [], queue: [], lunge: { t: 0, vx: 0, vy: 0 },
      owned: [{ id: 'samjae', level: 1, power: 1, cd: 0 }] });
    Object.assign(this, { training: !!data.training, area: stage.id, bossBgm: false, firstBossBgmPlayed: false, bossStage: '', god: false, cdMult: 1, dpsLog: [], vaulting: false, exit: undefined, raid: newRaid(), raidWarn: 0, orbAt: 0 });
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
    // 남궁·화산 바닥: 중간색을 16% 덮어 줄눈과 돌면의 대비를 누름
    const veil = ({ tile_namgung: 0x46505e, tile_hwasan: 0x5c5456 } as Record<string, number>)[stage.tile];
    if (veil !== undefined) this.add.rectangle(0, 0, m, m, veil, 0.16).setOrigin(0);
    this.wells = this.training ? [] : createWells(this, stage.id);
    this.pillarWait = [];
    this.pillars = this.training ? [] : createPillars(this, this.wells);
    const reserved = [...this.wells, ...this.pillars].map(w => w.block);
    this.stageHook = getStageHook(stage.id);
    this.ice = this.stageHook?.create(this, stage.id, reserved);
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
    // 태블릿은 0.5 단위 스냅이 시야를 크게 흔들어 0.1 단위로 맞춤
    const fit = () => {
      const z = D.camera.zoom * view.res * settings.zoom * cameraFactor();
      cam.setSize(this.scale.width, this.scale.height).setZoom(isTablet() ? Math.round(z * 10) / 10 : snapZoom(z));
    };
    fit();
    cam.setRoundPixels(true);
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
  private due: Battle['queue'] = [];
  /** 남은 항목을 제자리에서 압축한 뒤 만료분을 순서대로 실행. 실행 중 추가된 항목은 다음 스텝부터 */
  private runQueue(dt: number) {
    const q = this.queue, due = this.due;
    let w = 0;
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      if ((item.t -= dt) <= 0) due.push(item); else q[w++] = item;
    }
    q.length = w;
    for (let i = 0; i < due.length; i++) due[i].fn();
    due.length = 0;
  }
  masteryAcc = 0;
  /** 패시브 숙련도: 장착(합성 내장 포함) 상태로 보낸 시간 */
  private flushMastery() {
    const sec = this.masteryAcc;
    this.masteryAcc = 0;
    if (!sec) return;
    for (const id of new Set(this.owned.filter(o => !o.reserve).flatMap(o => [o.id, ...(MERGES.find(m => m.id === o.id)?.mats ?? [])]))) {
      if (SKILLS.some(k => k.id === id && !k.act)) this.passiveSec[id] = (this.passiveSec[id] ?? 0) + sec;
    }
  }
  siphonN = 0; siphonAt = 0; baseArea = 0;
  siphon() { siphon(this); }
  sustain(amt: number) { this.hp = Math.min(this.stats.hp, this.hp + amt); }
  passive(id: string) { return passiveValue(this, id); }
  setPaused(v: boolean) {
    this.paused = v;
    if (v) { this.anims.pauseAll(); this.tweens.pauseAll(); }
    else { this.anims.resumeAll(); this.tweens.resumeAll(); }
  }
  cycleSpeed() {
    const list = this.training ? D.trainingSpeeds : D.speeds;
    this.setSpeed(list[(list.indexOf(this.speed) + 1) % list.length]);
  }
  setSpeed(v: number) {
    this.speed = v;
    this.anims.globalTimeScale = this.tweens.timeScale = v;
  }
  /** 쿨다운·체공 중 직전 입력은 0.15초 동안 기억 */
  /** 공격 방향을 보고 0.22초 휘두름. 이동은 계속되며 대시·점프·피격 동작이 우선 */
  swing(a: number) { this.atkT = 0.22; this.atkFlip = Math.cos(a) < 0; }
  jump() {
    if (this.air > 0 || this.jumpCd > 0) { if (this.jumpCd <= 0.15) this.jumpBuf = 0.15; return; }
    this.tally.move++; this.air = D.player.jump; this.jumpCd = D.player.jumpCooldown * buffMods(this).moveCdMult * this.cdMult; this.jumpBuf = 0;
    sfx('move'); relicMove(this);
    this.invuln = Math.max(this.invuln, D.player.jump + D.player.landInvuln);
  }
  dash() { dash(this); }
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
  syncFrost() { syncFrost(this); }
  hurt(amount: number, pierce = 0, cap?: number): boolean {
    frostGuard(this);
    // 대시 무적(invuln)과 점프 체공(air)
    if (this.god || this.invuln > 0 || this.air > 0 || this.over || this.choosing) return false;
    sfx('hurt');
    // 개별 상한은 종결 상한보다 낮아지지 않음
    const lim = cap !== undefined ? Math.max(hitCap(this.time_), cap) : hitCap(this.time_);
    this.hp -= Math.min(this.stats.hp * lim, amount * (1 - Math.min(D.player.maxDR, this.passive('iron_shirt')) * (1 - pierce)) * (1 - guardOf(this, this.hero.y + HERO_FOOT)));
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
  /** 절대 벽의 필살: 혼원단·무적·대시를 모두 무시. 수련장은 보스만 치움 */
  triggerWallDefeat() {
    if (this.over) return;
    if (this.training) {
      this.boss?.destroy(); this.boss = undefined; this.marks = this.marks.filter(m => m.mob); this.invuln = 0;
      return;
    }
    this.wallDefeat = true; this.hp = 0;
    this.end('dead');
  }
  end(result: 'dead' | 'win') {
    if (this.over || this.training) return;
    this.over = result; this.anims.pauseAll(); this.tweens.pauseAll();
    // 연출 도중 다른 경로(정산 종료 등)로 끝나도 벽 패배로 처리
    if (result === 'dead' && this.boss?.getData('wallTriggered')) this.wallDefeat = true;
    const wall = this.wallDefeat;
    // 벽 패배는 격파와 같은 전리품을 지급: 바닥 전리품 회수 + 보스 은자
    if (wall) { collectAll(this); this.silver += DROPS.bossSilver * this.stats.silver; }
    // 보스전 패배 기록 (7지역 해금용)
    if (result === 'dead' && (wall || this.boss?.active)) {
      const sv = load();
      if (!sv.defeatedBy.includes(this.stage)) { sv.defeatedBy.push(this.stage); persist(); }
    }
    // 무한 생존 최고 기록 (저장은 settle에서)
    const stats = load().stats, key = `best_${this.stage}`, seconds = Math.floor(this.time_);
    const record = this.endless && seconds > (stats[key] ?? 0);
    if (record) stats[key] = seconds;
    this.flushMastery();
    const reward = settle({ ...this.tally, level: this.level, merges: this.completedEvolutions.size, ults: this.owned.filter(o => MERGES.some(m => m.id === o.id && m.ultimate)).length, endless: this.endless, stage: this.stage, kills: this.kills, seconds: this.time_, silver: this.silver * (mode.sura ? 1.8 : 1), suraWin: mode.sura && this.bossKilled ? 1 : 0, sura: mode.sura, neigongMult: mode.sura ? 1.6 : 1, stones: this.stones, bonusNeigong: this.bonusNeigong,
      jiangshi: this.jiangshi, killsBy: this.killsBy, bossBy: this.bossBy, passiveSec: this.passiveSec }, this.bossKilled ? this.stage : undefined);
    // 격파 보상 장비. clearedStage를 넘기지 않으므로 cleared에는 남지 않음
    if (wall) { reward.item = addRandomItem(mode.sura ? ITEMS.bossWeights.map((n, i) => n * (1 + i)) : ITEMS.bossWeights); persist(); }
    const data = { wall, sura: mode.sura, stage: this.stage, win: this.bossKilled, endless: this.endless, record, best: stats[key] ?? 0, level: this.level, kills: this.kills, seconds: this.time_, damage: this.damage, reward };
    this.time.delayedCall(700, () => { this.scene.stop('ui'); this.scene.start('result', data); });
  }

  // 배속은 원래 크기 이하의 스텝 여러 번으로 나눠 처리 (1.5x도 정확하고, 5x에서도 판정이 건너뛰지 않음)
  update(_: number, ms: number) {
    if (!this.game.registry.get('lazy')) return;
    // 일시정지 중 화면이 돌아가도 반영되도록 먼저 실행
    cullDeco(this);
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
    updateBuffs(this, dt);
    this.hp = Math.min(this.stats.hp, this.hp + this.passive('breathing') * dt);
    this.syncFrost();
    this.stats.area = this.baseArea * (1 + this.passive('lotus_array'));
    // 패시브 숙련도: 0.25초씩 모아서 집계
    if ((this.masteryAcc += dt) >= 0.25) this.flushMastery();

    if (c.move.lengthSq() > 0.01) this.face.copy(c.move).normalize();
    // 수동 모드: 조준 드래그 중이 아니면 이동 방향을 따라감
    if (c.manual && !c.aiming && c.move.lengthSq() > 0.01) c.aim.copy(this.face);
    if (!this.aimArrow?.active) this.aimArrow = this.add.triangle(0, 0, 0, 0, 10, 5, 0, 10, 0xffd35a, 0.85).setDepth(7);
    this.aimArrow.setVisible(c.manual).setPosition(this.hero.x + c.aim.x * 24, this.hero.y + 18 + c.aim.y * 16).setRotation(c.aim.angle());
    const run = p.speed * this.stats.move * (1 + Math.min(0.4, this.passive('light_step'))) * (1 + Math.min(0.15, this.passive('open_gates') * 1.2)) * (this.time_ < this.windUntil ? 1.12 : 1) * (this.stageHook?.speed(this) ?? 1);
    // 평지는 관성 없음. 진한 빙판(답설무흔화 미착용)에서만 직전 속도가 서서히 감쇠
    let vx = c.move.x * run, vy = c.move.y * run;
    const g = this.glide;
    if (this.stageHook?.slick(this) && !this.uniq.boots && this.lunge.t <= 0 && this.dashT <= 0) {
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
    this.stageHook?.update(this, dt);
    updateEnemies(this, dt);
    updateBoss(this, dt);
    updateBullets(this, dt);
    this.runQueue(dt);
    updateWeapons(this, dt);
    updateGear(this, dt);

    updatePickups(this, dt);
    updateWells(this, dt);
    updatePillars(this, dt);

    // 선택 창이 뜬 프레임에는 사망·레벨업 판정을 미룸
    if (this.over || this.choosing) return;
    if (this.training) { this.xp = 0; if (this.hp <= 0 && !this.revive()) this.hp = this.stats.hp; return; }
    // 벽 연출 중에는 혼원단을 소모하지 않고 레벨업 창도 띄우지 않음
    const walled = !!this.boss?.getData('wallTriggered');
    if (this.hp <= 0 && (walled || !this.revive())) { this.end('dead'); return; }
    if (walled) return;
    while (this.level < maxLv() && this.xp >= needXp(this.level)) { this.xp -= needXp(this.level); this.level++; this.pending++; sfx('level'); }
    if (this.level >= maxLv()) this.xp = needXp(this.level);
    // 선택지가 회복뿐이면 창 없이 자동 지급
    while (this.pending > 0 && rollChoices(this)[0].kind === 'heal') {
      this.pending--; this.hp = Math.min(this.stats.hp, this.hp + 15); this.silver += 20;
      const t = this.add.text(this.hero.x, this.hero.y - 40, '만렙 보너스! 체력+15 · 은자+20', { fontFamily: 'Galmuri11, sans-serif', resolution: view.res, padding: { x: 2, y: 2 }, fontSize: '10px', color: '#ffd35a' }).setOrigin(0.5).setDepth(20);
      this.tweens.add({ targets: t, y: t.y - 20, alpha: 0, duration: 1200, onComplete: () => t.destroy() });
    }
    if (this.pending > 0) this.setPaused(true);
  }

  lift() { return this.air > 0 ? Math.sin(Math.PI * (1 - this.air / D.player.jump)) * 28 : 0; }

  /** 점이 화면에서 margin 안인지. 첫 렌더 전(worldView가 비어 있음)에는 항상 참 */
  private inView(x: number, y: number, margin: number) {
    const v = this.cameras.main.worldView;
    return !v.width || (x >= v.x - margin && x <= v.right + margin && y >= v.y - margin && y <= v.bottom + margin);
  }

  /** 발밑 접촉 그림자 */
  drawShadows() {
    const g = this.shade.clear(), h = this.hero, k = 1 - this.lift() / 56;
    // 바닥에 놓인 물건: 바닥선에 붙은 납작한 타원 (alpha 0.45)
    g.fillStyle(0x000000, 0.45);
    for (const p of this.pickups) if (p.kind !== 'xp' && this.inView(p.o.x, p.o.y, 180)) { const w = SHADOW_W[p.kind]; g.fillEllipse(p.o.x, p.o.y + 0.5, w, w * 0.3); }
    for (const f of this.foes.getChildren() as Sprite[]) {
      const prop = f.getData('prop'), tier = f.getData('eliteTier');
      if (f !== this.boss && !f.getData('boss') && !this.inView(f.x, f.y, tier ? 180 + f.displayWidth * 1.6 : 180)) continue;
      if (tier === 3) {
        // 흑마기: 칠흑 확산 원 + 자색 외곽 링 + 맥동하는 혈자홍 내곽 링
        const rw = f.displayWidth, foot = footY(f), sq = GROUND_SQUASH, top = f.y - f.displayHeight / 2 - 6;
        g.fillStyle(0x0e0418, 0.48).fillEllipse(f.x, foot, rw * 1.55, rw * 1.55 * sq);
        g.lineStyle(2.5, 0x9922ff, 1).strokeEllipse(f.x, foot, rw * 1.3, rw * 1.3 * sq);
        g.lineStyle(1.5, 0xff2060, 0.6 + 0.3 * Math.sin(this.time_ * 8)).strokeEllipse(f.x, foot, rw * 0.95, rw * 0.95 * sq);
        g.fillStyle(0x000000, 1).fillRect(f.x - 17, top, 34, 4).fillStyle(0xc840ff, 1).fillRect(f.x - 17, top, 34 * Math.max(0, f.getData('hp') / f.getData('maxHp')), 4);
        g.fillStyle(0x000000, 0.45);
      } else if (tier) {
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
      const sy = f.y + up + f.displayHeight * 0.45;
      if (f !== this.boss && !f.getData('boss')) {
        const margin = f.getData('eliteTier') ? 180 + f.displayWidth * 1.6 : 180;
        if (!this.inView(f.x, f.y, margin) && !this.inView(f.x, sy, margin)) continue;
      }
      g.fillEllipse(f.x, sy, w, w * 0.32);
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
    drawMarks(floor, this.marks, this.time_);
    const v = this.cameras.main.worldView, m = 180;
    for (const f of this.foes.getChildren() as Sprite[]) {
      if (!(f.getData('aim') > 0)) continue;
      const x = f.x + Math.cos(f.getData('ang')) * 260, y = f.y + Math.sin(f.getData('ang')) * 260;
      // 조준선의 AABB가 화면(+여유)과 겹칠 때만
      if (v.width && (Math.max(f.x, x) < v.x - m || Math.min(f.x, x) > v.right + m || Math.max(f.y, y) < v.y - m || Math.min(f.y, y) > v.bottom + m)) continue;
      g.lineStyle(1.5, 0xff3333, 0.9).lineBetween(f.x, f.y, x, y);
    }
    g.fillStyle(0x000000, 0.7).fillRect(h.x - 16, h.y + 26, 32, 5)
      .fillStyle(0xe0435a).fillRect(h.x - 15, h.y + 27, 30 * Math.max(0, this.hp) / this.stats.hp, 3);
    this.stageHook?.draw(g, this);
  }
}

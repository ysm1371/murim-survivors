import type Phaser from 'phaser';
import { paceScroll, rollScroll } from './scroll';
import { relicCrit } from './relics';
import { sfx } from './audio';
import { safePlay } from './anim';
import D from '../data/game.json';
import FX from '../data/fx.json';
import STAGES from '../data/stages.json';
import DROPS from '../data/drops.json';
import W from '../data/waves.json';
import { breakBox, collectAll, drop, dropMobSilver } from './drops';
import { onCrit } from './gear';
import { deathFx, impact, react } from './juice';
import { burst, scatter } from './vfx';
import { bodyY, footY } from './ground';
import { FONT, view } from './screen';
import { buffMods } from './combat/buffs';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';

export type FxName = keyof typeof FX;

export function fx(s: Battle, name: FxName, x: number, y: number, life = 0) {
  const m = FX[name];
  const e = s.add.sprite(x, y, `fx_${name}`).setOrigin(m.px / m.w, m.py / m.h).setDepth(7).setAlpha(0.76);
  if (!s.textures.exists(`fx_${name}`)) e.setVisible(false);
  // 재생할 수 없으면 animationcomplete가 오지 않으므로 시간으로 제거
  const playing = safePlay(e, `fx_${name}`);
  if (life || !playing) s.later(life || 0.2, () => e.destroy()); else e.once('animationcomplete', () => e.destroy());
  return e;
}

/** 데미지 숫자 풀: 씬마다 최대 32개를 재사용 */
const TEXT_MAX = 32, QUIET_MAX = 12;
type DmgText = Phaser.GameObjects.Text;
const pools = new WeakMap<Battle, { free: DmgText[]; made: number }>();
const CRIT = { fontSize: '18px', fontStyle: 'bold', color: '#ffb020', stroke: '#7a2408', strokeThickness: 3 };
const PLAIN = { fontSize: '13px', fontStyle: 'normal', color: '#ffe28a', stroke: '#000', strokeThickness: 2 };

function damageText(s: Battle, f: Sprite, dmg: number, crit: boolean, quiet: boolean) {
  const dot = quiet && !crit;
  // 지속 피해: 같은 틱·같은 적에는 하나만, 전체 표시 수도 더 낮게 제한
  if (dot && (s.textCount >= QUIET_MAX || f.getData('dmgTick') === s.time_)) return;
  let pool = pools.get(s);
  if (!pool) {
    pools.set(s, pool = { free: [], made: 0 });
    const p = pool;
    s.events.once('shutdown', () => { for (const t of p.free) t.destroy(); pools.delete(s); });
  }
  // 같은 스타일을 먼저 골라 글자 재렌더를 줄임
  let at = pool.free.length - 1;
  while (at >= 0 && pool.free[at].getData('crit') !== crit) at--;
  let t: DmgText | undefined = at >= 0 ? pool.free.splice(at, 1)[0] : undefined;
  if (!t && pool.made < TEXT_MAX) {
    pool.made++;
    t = s.add.text(0, 0, '', { fontFamily: FONT, resolution: view.res, ...(crit ? CRIT : PLAIN) }).setOrigin(0.5).setDepth(10).setData('crit', crit);
  }
  if (!t) {
    t = pool.free.pop();
    if (!t) return;
    t.setStyle(crit ? CRIT : PLAIN).setData('crit', crit);
  }
  f.setData('dmgTick', s.time_);
  s.textCount++;
  const o = t, p = pool;
  o.setText(crit ? `${dmg}!` : `${dmg}`).setPosition(f.x, bodyY(f) - 20).setAlpha(1).setScale(1).setVisible(true);
  // 새로 만든 것처럼 표시 목록 맨 위로
  s.children.bringToTop(o);
  if (crit) s.tweens.add({ targets: o.setScale(1.4), scale: 1, duration: 120, ease: 'Quad.easeOut' });
  s.tweens.add({ targets: o, y: o.y - 18, alpha: 0, duration: 450, onComplete: () => { s.textCount--; o.setVisible(false); p.free.push(o); } });
}

/** src: 피해를 준 무공 id (결과창 집계용) */
/** quiet: 지속 피해(점멸·타격 이펙트 없음). canCrit은 따로 지정 가능 */
export function hit(s: Battle, f: Sprite, amount: number, src: string, quiet = false, canCrit = !quiet) {
  if (!f.active || s.over) return;
  // 보스 등장 무적 (windCrit 소모보다 먼저 차단)
  if (f === s.boss && (f.getData('invulnUntil') ?? 0) > s.time_) return;
  // 절대 벽 발동 뒤에는 어떤 피해도 받지 않음
  if (f === s.boss && (f.getData('invuln') ?? 0) > 0) return;
  const prop = f.getData('prop');
  const sure = canCrit && !prop && s.windCrit;
  if (sure) s.windCrit = false;
  const bm = buffMods(s);
  const crit = sure || (canCrit && Math.random() < s.stats.crit + s.passive('inner_eye') + Math.min(0.12, s.passive('open_gates')) + bm.crit);
  const orb = STAGES.find(x => x.id === s.stage)!.orb;
  const frost = f.getData('chill') > 0 ? 1 + Math.min(0.3, s.passive('frost_heart') * 2) : 1;
  // 중독 취약: 맹독에 걸린 적은 모든 피해 +15%
  const venom = !prop && (f.getData('poisonTill') ?? 0) > s.time_ ? 1.15 : 1;
  // 보스 전용 방어력 (일반·엘리트 몹은 0)
  const bossDef = f === s.boss ? Math.max(0, (f.getData('def') ?? 0) - (s.stats.armorPen ?? 0) - Math.min(0.15, s.passive('ganggi_mind'))) : 0;
  // 자하심법(정예·보스 추가)·폭기연신 피해 배율
  const zaha = 1 + Math.min(0.2, s.passive('zaha_mind')) + (f === s.boss || f.getData('elite') ? Math.min(0.28, s.passive('zaha_mind') * 1.4) : 0);
  const burstMult = 1 + Math.min(0.12, s.passive('burst_body') * 0.28);
  const raw = amount * venom * frost * (orb && s.buff > 0 ? 1 + orb.dmg : 1) * s.stats.dmg * (s.mastery[src]?.dmg ?? 1) * zaha * burstMult * bm.dmgMult * (crit ? D.player.critMult + (s.stats.critDmg ?? 0) + s.passive('inner_eye') * 2.4 + Math.min(0.35, s.passive('burst_body')) + bm.critDmg : 1);
  // 최소 피해 1은 보스에게만 보장 (그 외는 기존 반올림 그대로)
  const dmg = f === s.boss ? Math.max(1, Math.round(raw * (1 - bossDef))) : Math.round(raw);
  const hp = f.getData('hp');
  if (prop) {
    react(s, f);
    // 목함·봉화대를 가까이서 때리면 공격 동작
    if (!quiet && !src.startsWith('gear_') && Math.hypot(f.x - s.hero.x, bodyY(f) - s.hero.y) < 100) s.swing(Math.atan2(bodyY(f) - s.hero.y, f.x - s.hero.x));
    f.setData('hp', hp - dmg); if (hp - dmg <= 0) breakBox(s, f); return;
  }
  // 매화검존 백청: 체력 5% 아래로는 내려가지 않음 (처치 불가)
  const wall = f === s.boss && s.stage === 'hwasan';
  const floorHp = wall ? Math.max(1, Math.ceil(f.getData('maxHp') * 0.05)) : 0;
  const left = wall ? Math.max(floorHp, hp - dmg) : hp - dmg;
  const dealt = Math.min(dmg, hp - floorHp);
  s.damage[src] = (s.damage[src] ?? 0) + dealt;
  if (f === s.boss) s.bossBy[src] = (s.bossBy[src] ?? 0) + dealt;
  // 120마리 상황을 위해 동시 표시 수 제한
  if (!quiet) { react(s, f, src === 'samjae_array' || src === 'flame_aura' ? 0.55 : 1); sfx(crit ? 'crit' : 'hit'); }
  if (crit) { s.tally.crit++; impact(s); relicCrit(s); }
  if ((!quiet || crit) && s.fxCount < 16) {
    s.fxCount++;
    fx(s, crit ? 'crit-hit' : 'hit-spark', f.x, bodyY(f)).setScale(crit ? 0.42 : 0.7).once('destroy', () => s.fxCount--);
  }
  damageText(s, f, dmg, crit, quiet);
  f.setData('hp', left);
  // 후속타(onCrit 등)보다 먼저 잠금
  if (wall && left <= floorHp && !f.getData('wallTriggered')) {
    f.setData('wallTriggered', true); f.setData('invuln', 99);
    s.invuln = 99;
  }
  if (f.getData('dummy')) s.dpsLog.push([s.time_, dmg]);
  if (crit) onCrit(s, f);
  if (left > 0) return;
  const boss = f === s.boss;
  // 혈해멸절도: 출혈 중 죽으면 주변 68px 혈폭발(60%), 연쇄
  if (f.getData('bleedTill') > s.time_) {
    const o = s.owned.find(o => o.id === 'blood_sea');
    if (o) {
      const x = f.x, y = bodyY(f), dmg2 = f.getData('bleedHit') * 0.6;
      s.later(0.1, () => {
        burst(s, 'dark-explosion', x, y + 16, { scale: 0.5 * s.stats.area, tint: 0xc81428, from: 6, speed: 2.4, ms: 480 });
        scatter(s, x, y, [0xd81828, 0x7a0c1c], 10, 68 * s.stats.area, 380);
        const r = 68 * s.stats.area + 12;
        for (const e of [...s.foes.getChildren()] as Sprite[]) { const dx = e.x - x, dy = bodyY(e) - y; if (dx * dx + dy * dy <= r * r) hit(s, e, dmg2, 'blood_sea', true); }
      });
    }
  }
  s.kills++; s.siphon(); s.killsBy[src] = (s.killsBy[src] ?? 0) + 1;
  if (f.getData('type') === 'jiangshi') s.jiangshi++;
  const fy = footY(f);
  drop(s, 'xp', f.x, fy);
  if (boss) s.tally.boss++;
  if (boss) drop(s, 'silver', f.x, fy, DROPS.bossSilver * s.stats.silver); else dropMobSilver(s, f.x, fy);
  if (!boss && orb && Math.random() < orb.chance) drop(s, 'orb', f.x - 8, fy);
  if (!boss) deathFx(s, f);
  if (!boss && f.getData('elite')) {
    const tier = f.getData('eliteTier');
    drop(s, 'xp', f.x + 6, fy, W.elite.xp * (tier === 3 ? 6 : tier === 2 ? 3 : 1));
    dropMobSilver(s, f.x - 16, fy);
    if (tier === 3) {
      drop(s, 'silver', f.x + 16, fy, 12 * s.stats.silver);
      if (Math.random() < 0.35) drop(s, 'stone', f.x, fy, 1);
    } else if (tier === 2) drop(s, 'silver', f.x + 16, fy, 5 * s.stats.silver);
  }
  if (boss) rollScroll(s, 'boss', f.x, fy);
  else if (f.getData('elite')) rollScroll(s, f.getData('eliteTier') >= 2 ? 'red' : 'green', f.x + 10, fy);
  if (!boss && !f.getData('elite') && !f.getData('prop')) paceScroll(s, f.x, fy);
  const tier: number = boss ? f.getData('tier') ?? 0 : 0;
  if (tier) {
    const E = W.endless.boss;
    drop(s, 'stone', f.x + 14, fy, E.stones + tier);
    drop(s, 'silver', f.x - 14, fy, DROPS.bossSilver * E.silver * tier * s.stats.silver);
    s.bonusNeigong += E.neigong * tier;
  }
  f.destroy();
  if (boss) { collectAll(s); s.bossDown(); }
}

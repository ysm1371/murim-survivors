import Phaser from 'phaser';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import { hit } from './damage';
import { sfx } from './audio';
import { FONT, view } from './screen';
import { skin } from './costumes';
import { bolt, knock } from './weapons';
import { burst, debris, ghost, groundSeal, petals, px, scatter, take, pfx, cleaveLine, groundMark, shockRing, blade, culled } from './vfx';
import MERGES from '../data/merges.json';
import { addGuard, guardOf } from './combat/buffs';
import LEVELS from '../data/levels.json';
import { bodyY, flat, footY, HERO_FOOT, GROUND_SQUASH, FALL_ORIGIN_Y, DEPTH_GROUND_FX, depthAt } from './ground';

const dist = Phaser.Math.Distance.Between;
/** 태극 기운: 흑빛 · 은백 · 연옥 */
const AURA = [0x1b2234, 0xeef8ff, 0x8ae8d8];
const live = (s: Battle) => (s.foes.getChildren() as Sprite[]).filter(f => f.active && !f.getData('prop'));
const near = (s: Battle, x: number, y: number, r: number) => (s.foes.getChildren() as Sprite[]).filter(f => { const dx = f.x - x, dy = bodyY(f) - y; return dx * dx + dy * dy <= (r + 12) * (r + 12); });
const fade = (s: Battle, o: Phaser.GameObjects.GameObject, time: number) => s.tweens.add({ targets: o, alpha: 0, duration: time, onComplete: () => o.destroy() });

/** 여래신장: 만자 법진 → 불장 직격(100%) → 2단 파동(45%) → 3단 대파동(30%, 공격력 -20% 4초) */
export function tathagata(s: Battle, x: number, fy: number, dmg: number, scale: number) {
  const R1 = 135 * scale, R2 = 210 * scale, R3 = 280 * scale;
  // 발밑이나 몸통 중심 중 하나라도 범위 안이면 적중
  const inside = (r: number) => ([...s.foes.getChildren()] as Sprite[]).filter(f => f.active && Math.min(dist(x, fy, f.x, footY(f)), dist(x, fy, f.x, bodyY(f))) <= r + 12);
  // 2·3단: 바닥을 따라 번지는 도트 불길 고리 2겹 (원본 화염색, 틴트·ADD 없음)
  const ripple = (r: number) => {
    for (const [delay, k] of [[0, 1], [0.07, 0.72]]) s.later(delay, () => {
      // 앞쪽 섬광과 뒤쪽 그림자 프레임은 빼고 불길 구간만 재생
      const ring = burst(s, 'fire-ring', x, fy, { flat: true, scale: r / 188 * k, alpha: 0.78, from: 9, speed: 2, ms: 750 });
      if (ring) s.tweens.add({ targets: ring, scaleX: r * 2 / 188 * k, scaleY: r * 2 / 188 * k * GROUND_SQUASH, duration: 420, ease: 'Cubic.easeOut' });
    });
  };
  const seal = groundSeal(s, 'vfx_lotus_seal', x, fy, R1 * 2, 0.65, 4, 1200);
  const full = seal.img.scale;
  seal.img.setScale(full * 0.4);
  s.tweens.add({ targets: seal.img, scale: full, duration: 400, ease: 'Cubic.easeOut' });
  s.later(0.25, () => {
    const hand = s.add.image(x, fy - 300, 'fx_palm').setOrigin(0.5, FALL_ORIGIN_Y).setDisplaySize(R1 * 1.32, R1 * 1.32).setAlpha(0.60).setDepth(8);
    s.tweens.add({ targets: hand, y: fy, duration: 180, ease: 'Quad.easeIn' });
    s.later(0.18, () => {
      sfx('ult_palm'); s.stopT = Math.max(s.stopT, 0.045); s.cameras.main.shake(180, 0.007);
      burst(s, 'ground-slam', x, fy, { flat: true, scale: R1 / 110, alpha: 0.85, from: 2, speed: 2, ms: 600 });
      scatter(s, x, fy, [0xd8a84a, 0x9a8660], 14, R1, 420);
      fade(s, hand, 350); fade(s, seal.c, 700);
      for (const f of inside(R1)) { if (!f.getData('boss') && !f.getData('prop')) f.setData('freeze', 0.5); hit(s, f, dmg, 'vajra_palm'); }
      s.later(0.18, () => { sfx('ult_wave', 1); ripple(R2); for (const f of inside(R2)) hit(s, f, dmg * 0.45, 'vajra_palm'); });
      s.later(0.34, () => {
        sfx('ult_wave', 2); ripple(R3);
        for (const f of inside(R3)) {
          if (!f.getData('prop') && !f.getData('weak')) {
            const keys = f.getData('boss') ? ['atk'] : ['atk', 'damage'];
            const scaleBy = (k: number) => { for (const key of keys) if (f.getData(key) !== undefined) f.setData(key, f.getData(key) * k); };
            f.setData('weak', true); scaleBy(0.8);
            s.later(4, () => { if (f.active) { scaleBy(1.25); f.setData('weak', false); } });
          }
          hit(s, f, dmg * 0.3, 'vajra_palm');
        }
        // 외곽 파동 범위 안에 있으면 최대 체력의 12% 회복
        if (dist(x, fy, s.hero.x, s.hero.y + HERO_FOOT) <= R3) {
          const heal = Math.round(s.stats.hp * 0.12), before = s.hp;
          s.hp = Math.min(s.stats.hp, s.hp + heal);
          const gain = Math.round(s.hp - before);
          if (gain <= 0) return;
          const t = s.add.text(s.hero.x, s.hero.y - 36, `+${gain}`, { fontFamily: FONT, resolution: view.res, fontSize: '18px', fontStyle: 'bold', color: '#b8ff5a', stroke: '#5a4200', strokeThickness: 4 }).setOrigin(0.5).setDepth(10);
          s.tweens.add({ targets: t, y: t.y - 24, alpha: 0, delay: 250, duration: 550, onComplete: () => t.destroy() });
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            px(s, s.hero.x + Math.cos(a) * 16, s.hero.y + Math.sin(a) * 12, i % 2 ? 0xffd35a : 0xfff0a8, Math.cos(a) * 8, -24, 600, 3);
          }
        }
      });
    });
  });
}

/** 태극혜검: 1.6초 태극 검역(투사체 소거) 후 흑백 검진 → 곡선 쇄도. 붉은 정예 3 · 녹색 정예 2 · 그 외 1자루, 남는 검은 순환하며 보스는 전체의 45%(10~18자루)까지 */
export function taiji(s: Battle, dmg: number, scale: number, count: number) {
  const R = 165 * scale, seal = groundSeal(s, 'vfx_taiji_field', s.hero.x, s.hero.y + HERO_FOOT, R * 1.22, 0.28, 4.5, 1700);
  sfx('ult_taiji');
  // 실제 소거 경계(R): 흑·백 2갈래 호가 서로 반대로 도는 얇은 링 (seal.c와 함께 이동·소멸)
  [[0xeef8ff, 1], [0x1b2234, -1]].forEach(([color, dir]) => {
    const g = s.add.graphics().lineStyle(2, color, 0.34);
    for (const from of [0, Math.PI]) g.beginPath().arc(0, 0, R, from, from + Math.PI * 0.78).strokePath();
    seal.c.add(g);
    s.tweens.add({ targets: g, rotation: dir * 3.6, duration: 1850 });
  });
  for (let n = 0; n < 32; n++) s.later(n * 0.05, () => {
    const x = s.hero.x, y = s.hero.y;
    seal.c.setPosition(x, y + HERO_FOOT);
    // 음양 둘레를 접선 방향으로 감돌며 피어오르는 도트 기운
    for (let k = 0; k < 6; k++) {
      const a = n * 0.19 + k * Math.PI / 3 + Phaser.Math.FloatBetween(-0.2, 0.2), r = R * Phaser.Math.FloatBetween(0.96, 1.06);
      const v = Phaser.Math.Between(16, 30);
      px(s, x + Math.cos(a) * r, y + HERO_FOOT + Math.sin(a) * r * GROUND_SQUASH, AURA[(n + k) % 3],
        -Math.sin(a) * v, Math.cos(a) * v * GROUND_SQUASH - Phaser.Math.Between(5, 12), 380, 2 + (n + k) % 2)
        ?.setDepth(DEPTH_GROUND_FX + 0.01);
    }
    for (let i = s.bullets.length - 1; i >= 0; i--) if (dist(x, y, s.bullets[i].o.x, s.bullets[i].o.y) <= R) {
      scatter(s, s.bullets[i].o.x, s.bullets[i].o.y, [0x7fe8c0, 0xd8fff0], 5, 16, 220);
      s.bullets[i].o.destroy(); s.bullets.splice(i, 1); sfx('parry_shot');
    }
    // 검역 틱은 자루 피해 하향과 무관하게 기존 수치 유지
    if (n % 5 === 0) for (const f of near(s, x, y, R)) hit(s, f, dmg * 12 / 21, 'merge_taiji_sword', true);
  });
  s.later(1.6, () => {
    fade(s, seal.c, 250);
    const h = s.hero, d = (f: Sprite) => dist(h.x, h.y, f.x, bodyY(f));
    let list = live(s).filter(f => d(f) <= 700);
    if (!list.length) list = live(s);
    const rank = (f: Sprite) => f === s.boss ? 0 : f.getData('elite') ? (f.getData('eliteTier') >= 2 ? 1 : 2) : 3;
    list.sort((a, b) => rank(a) - rank(b) || d(a) - d(b));
    // 우선 배정: 붉은 정예 3자루, 녹색 정예 2자루, 보스·잡몹 1자루
    const marks: Sprite[] = [];
    for (const r of [1, 2, 0, 3]) for (const f of list) if (rank(f) === r) for (let n = r === 1 ? 3 : r === 2 ? 2 : 1; n > 0 && marks.length < count; n--) marks.push(f);
    // 남는 검은 보스 → 붉은 정예 → 녹색 정예 → 가까운 적 순환. 보스는 혼자 있어도 상한까지만
    const bossCap = Math.min(18, Math.max(10, Math.round(count * 0.45)));
    let bossN = marks.filter(f => f === s.boss).length;
    for (let i = 0; list.length && marks.length < count; i++) {
      const f = list[i % list.length];
      if (f === s.boss) {
        if (bossN >= bossCap) { if (list.length === 1) break; continue; }
        bossN++;
      }
      marks.push(f);
    }
    burst(s, 'sunburst', h.x, h.y, { scale: 0.9, tint: 0xfff6dc, add: true, ms: 320 });
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count, dark = i % 2 === 1, tail = dark ? 0x7a4ad8 : 0x9fd8ff, ring = 62 + i % 3 * 14;
      const o = s.add.image(h.x, h.y, 'sword_flying').setDisplaySize(44, 22).setRotation(a).setTint(dark ? 0x1c2230 : 0xffffff).setDepth(8);
      s.tweens.add({ targets: o, x: h.x + Math.cos(a) * ring, y: h.y + Math.sin(a) * ring, duration: 100, ease: 'Back.easeOut' });
      s.later(0.12 + i * 0.012, () => {
        let t: Sprite | undefined = marks[i], heading = a + (dark ? -0.9 : 0.9), age = 0, step = 0, last = s.time_;
        const fly = () => {
          const dt = s.time_ - last; last = s.time_; age += dt;
          // 표적을 잃거나 배정이 없는 검은 보스로 몰리지 않음 (상한 유지)
          if (!t?.active) {
            t = undefined;
            let best = Infinity;
            for (const f of s.foes.getChildren() as Sprite[]) {
              if (!f.active || f === s.boss || f.getData('prop')) continue;
              const dx = f.x - o.x, dy = bodyY(f) - o.y, d2 = dx * dx + dy * dy;
              if (d2 < best) { best = d2; t = f; }
            }
          }
          // 적이 하나도 없으면 잠시 직진한 뒤 소멸
          if (!t && age > 1.5) { fade(s, o, 150); return; }
          const speed = 350 + Math.min(900, age * 2200);
          if (t) {
            const tx = t.x, ty = bodyY(t);
            if (dist(o.x, o.y, tx, ty) <= Math.max(18, speed * dt) || age > 2.5) {
              o.destroy();
              scatter(s, tx, ty, [tail, 0xffffff], 3, 18, 200);
              if (i % 4 === 0) burst(s, i % 12 ? 'hit-spark' : 'crit-hit', tx, ty, { scale: i % 12 ? 0.6 : 0.45, tint: dark ? 0xc0a0ff : 0xffffff });
              sfx('taiji_sword');
              hit(s, t, dmg, 'merge_taiji_sword');
              return;
            }
            heading = Phaser.Math.Angle.RotateTo(heading, Math.atan2(ty - o.y, tx - o.x), (5 + age * 30) * dt);
          }
          o.setPosition(o.x + Math.cos(heading) * speed * dt, o.y + Math.sin(heading) * speed * dt).setRotation(heading);
          // 자루가 많으면 잔상·파티클을 절반으로
          if (step++ % (count > 48 ? 4 : 2) === 0) { ghost(s, o, tail, 0.45, 130); px(s, o.x, o.y, tail, 0, 0, 180); }
          s.later(0.001, fly);
        };
        fly();
      });
    }
  });
}

/** 천하삼십육검: 36방위 그림자 포위·근접 견제(0~0.2s) → 전원 3연타 + 반월·일검양단 직선 참격(0.22~0.62s) → 발도 원형 광역 강타(0.65s). 2단계 적 1체당 16~22타 상한 */
export function sword36(s: Battle, dmg: number, scale: number, hits: number) {
  const R = 190 * scale, CLONES = 36, TARGETS = 36;
  const GATHER = 0.2, BURST = 0.22, END = 0.62, FIN = 0.65;
  // 마무리 참격 둘레는 범위가 커져도 화면 안에 남게 190px까지
  const ringR = Math.min(R, 190), finishR = ringR + 30 * scale;
  // 2단계에서 한 적이 받는 최대 타수: 36타(Lv.1) 16타 → 54타(Lv.8) 22타, 62타(Lv.10) 24타 (상한 26)
  const cap = Phaser.Math.Clamp(16 + Math.floor((hits - 36) / 3), 16, 26);
  /** 분신 모션 6종: [자세, 프레임, 띄움] */
  const MOTIONS = [['hero_attack', 0, 0], ['hero_dash', 0, 0], ['hero_attack', 1, 0], ['hero_jump', 1, 8], ['hero_attack', 2, 0], ['hero_jump', 2, 6]] as const;
  /** 자세별 반월 검기: [두께, 폭, 기울기(±25~45°), 도달 거리]. 그릴 때 두께·폭은 0.65배 */
  const CUTS = [[50, 104, 25, 162], [34, 132, -40, 184], [56, 92, 35, 150], [40, 118, -45, 175], [62, 86, 30, 142], [44, 110, -35, 168]] as const;
  /** 일검양단 직선의 기울기(도): 가로·세로·대각 */
  const SLANT = [35, -40, 0, 90, -65, 20, -20, 65, 50, -55];
  /** n번째 방위(반시계 10°) */
  const angle = (n: number) => -n * (Math.PI * 2 / CLONES);
  /** 중심 (x, y)에서 n번째 방위로 d만큼 떨어진 점 */
  const around = (n: number, d: number, x = s.hero.x, y = s.hero.y) => new Phaser.Math.Vector2(x + Math.cos(angle(n)) * d, y + Math.sin(angle(n)) * d * GROUND_SQUASH);
  /** 반경 r 안의 적을 가까운 순으로 최대 36마리. 보스는 범위 안이면 반드시 포함 */
  const pool = (r: number) => {
    const h = s.hero, d = (f: Sprite) => dist(h.x, h.y, f.x, bodyY(f));
    const all = live(s).filter(f => d(f) <= r + 12).sort((a, b) => d(a) - d(b)), top = all.slice(0, TARGETS);
    if (s.boss && all.includes(s.boss) && !top.includes(s.boss)) top[TARGETS - 1] = s.boss;
    return top;
  };
  const stagger = (f: Sprite, sec: number) => { if (f.active && f !== s.boss) f.setData('freeze', Math.max(f.getData('freeze') ?? 0, sec)); };

  /** 도트 시트 1회. 원점을 그림 중심에 맞춰 회전해도 제자리에 남게 함. 황색 원본은 청백으로 채움 */
  const art = (name: 'sword-slash' | 'hit-spark', x: number, y: number, size: number, rot: number) => {
    const e = burst(s, name, x, y, { scale: size, rot, tint: name === 'hit-spark' ? 0xbfe8ff : 0xd8f4ff, add: true, alpha: 0.95, speed: 1.6, depth: 7.3 });
    if (!e) return;
    if (name === 'hit-spark') e.setOrigin(0.32, 0.8).setTintMode(Phaser.TintModes.FILL); else e.setOrigin(0.44, 0.58);
  };
  /** 일검양단: 양끝은 바늘처럼 가늘고 중앙만 굵은 2중 발광 검선. (x, y)는 검선의 중앙 */
  const cleave = (x: number, y: number, rot: number, len: number) => {
    const g = take(s, 'ult', () => s.add.graphics().setBlendMode('ADD').setDepth(7.3));
    if (!g) return;
    g.setPosition(x, y).setRotation(rot);
    for (const [thick, color, alpha] of [[5, 0x28d8ff, 0.65], [1.8, 0xffffff, 1]]) {
      const at = (j: number, side: number) => {
        const t = j / 8 - 1;
        return new Phaser.Math.Vector2(t * len / 2, side * thick / 2 * (1 - t * t) ** 2);
      };
      const pts: Phaser.Math.Vector2[] = [];
      for (let j = 0; j <= 16; j++) pts.push(at(j, 1));
      for (let j = 15; j > 0; j--) pts.push(at(j, -1));
      g.fillStyle(color, alpha).fillPoints(pts, true);
    }
    g.setScale(0.4, 1);
    s.tweens.add({ targets: g, scaleX: 1, duration: 45, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: g, alpha: 0, duration: 160, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  };

  // 1단계: 36체가 반시계로 휙 돌며 밀착 포위. 흩어질 때까지 주인공을 따라다님
  const shades: { o: Phaser.GameObjects.Sprite; n: number; lift: number; out: number }[] = [];
  const place = (c: (typeof shades)[number]) => {
    const p = around(c.n, [44, 54, 64][c.n % 3] + c.out);
    c.o.setPosition(p.x, p.y - c.lift);
  };
  const follow = () => {
    const alive = shades.filter(c => c.o.active);
    alive.forEach(place);
    if (alive.length) s.later(0.001, follow);
  };
  for (let n = 0; n < CLONES; n++) s.later(n * GATHER / CLONES, () => {
    const h = s.hero, [pose, frame, lift] = MOTIONS[n % 6];
    const look = skin(pose), key = s.textures.exists(look) ? look : s.textures.exists(pose) ? pose : h.texture.key;
    const o = s.add.sprite(h.x, h.y, key, s.textures.get(key).has(String(frame)) ? frame : 0).setScale(h.scaleX, h.scaleY).setFlipX(Math.cos(angle(n)) < 0)
      .setTint(0x58c4ff).setTintMode(Phaser.TintModes.FILL).setAlpha(0.42).setDepth(7.2);
    const c = { o, n, lift, out: 0 };
    shades[n] = c; place(c);
    if (n === 0) s.later(0.001, follow);
  });

  // 포위 완성 순간: 그림자 바로 곁의 적을 즉시 베고 잠깐 멈춤
  s.later(GATHER, () => {
    for (const f of pool(82 * scale)) { stagger(f, 0.2); hit(s, f, dmg * 0.6, 'merge_36_swords'); }
  });

  // 2단계 타격: 범위 안 최대 36마리 전원을 세 번 훑음
  for (const t of [BURST, 0.41, 0.6]) s.later(t, () => {
    for (const f of pool(R)) hit(s, f, dmg, 'merge_36_swords');
  });
  // 적이 적어 남는 검로는 보스 → 정예 → 가까운 적 순으로 집중 연타 (3연타 포함 cap타까지)
  s.later(BURST, () => {
    const extra = Math.max(0, hits - pool(R).length * 2), got = new Map<Sprite, number>();
    const rank = (f: Sprite) => f === s.boss ? 0 : f.getData('elite') ? 1 : 2;
    for (let i = 0; i < extra; i++) s.later(0.01 + i * 0.36 / extra, () => {
      const f = pool(R).sort((a, b) => rank(a) - rank(b)).find(f => (got.get(f) ?? 0) < cap - 3);
      if (!f) return;
      got.set(f, (got.get(f) ?? 0) + 1);
      hit(s, f, dmg, 'merge_36_swords');
    });
  });

  // 2단계 연출 A: 작게 줄인 반월 검기 36개를 10°씩 전방위에, 110°씩 건너뛰는 순서로 흩뿌림 (전용 상한 'ult')
  const MOONS = 36;
  for (let i = 0; i < MOONS; i++) s.later(BURST + i * 0.011, () => {
    const k = i * 11 % MOONS, a = angle(k) + Phaser.Math.FloatBetween(-0.06, 0.06), [w, h, tilt, reach] = CUTS[i % 6];
    const o = take(s, 'ult', () => s.add.image(0, 0, 'vfx_slash'));
    if (!o) return;
    const at = (d: number) => ({ x: s.hero.x + Math.cos(a) * d, y: s.hero.y + Math.sin(a) * d * GROUND_SQUASH });
    const from = at(Phaser.Math.Between(55, 95)), to = at(reach * scale * Phaser.Math.FloatBetween(0.7, 0.95));
    o.setPosition(from.x, from.y).setDisplaySize(w * 0.65, h * 0.65).setRotation(a + Phaser.Math.DegToRad(tilt + Phaser.Math.Between(-10, 10))).setFlipY((i >> 1) % 2 === 1)
      .setTint(i % 2 ? 0x48d0ff : 0xd0f6ff).setBlendMode('ADD').setDepth(7);
    s.tweens.add({ targets: o, x: to.x, y: to.y, duration: 120, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: o, alpha: 0, delay: 55, duration: 65, onComplete: () => o.destroy() });
  });
  // 2단계 연출 B: 일검양단 52줄. 적이 있으면 절반은 몸통을 관통, 나머지 절반은 26방위를 고르게 채움
  const LINES = 52, SPREAD = LINES / 2;
  for (let i = 0; i < LINES; i++) s.later(BURST + 0.005 + i * 0.0076, () => {
    const h = s.hero, list = pool(R), len = Phaser.Math.Between(76, 150), j = i >> 1;
    const t = i % 2 && list.length ? list[j % list.length] : undefined;
    // 빈 공간용: 방위는 7칸씩 건너뛰고, 중심 거리는 30px ~ R-30px를 고르게. 적이 없으면 홀수 줄은 반 칸 어긋나게
    const a = (j * 7 % SPREAD + (i % 2) / 2) * Math.PI * 2 / SPREAD;
    const d = 30 + (R - 60) * Math.sqrt((((i % 2 ? j + 13 : j) * 11 % SPREAD) + 0.5) / SPREAD);
    const x = t ? t.x : h.x + Math.cos(a) * d, y = t ? bodyY(t) : h.y + Math.sin(a) * d * GROUND_SQUASH;
    let rot = Phaser.Math.DegToRad(SLANT[i % SLANT.length] + Phaser.Math.Between(-8, 8));
    // 주인공에게서 뻗어 나가는 조준선처럼 보이는 각도는 비틀어 가로지르게 함
    if (Math.abs(Math.cos(rot - Math.atan2(y - h.y, x - h.x))) > 0.85) rot += Math.PI / 3;
    // 적을 벨 때는 중앙을 검선 방향으로 조금 밀어 긋는 위치를 다양하게
    const slide = t ? len * Phaser.Math.FloatBetween(-0.18, 0.18) : 0;
    cleave(x + Math.cos(rot) * slide, y + Math.sin(rot) * slide, rot, len);
    if (i % 6 === 0) art(i % 12 ? 'sword-slash' : 'hit-spark', x, y, 0.4, rot);
  });
  // 분신 생성부터 난무 끝까지 점점 촘촘해지는 검명
  for (let t = 0; t < END; t += 0.074 - 0.044 * t / END) {
    const k = Math.round(t / END * 100);
    s.later(t, () => sfx('ult_36', k));
  }
  // 포위 해제: 바깥으로 살짝 흩어지며 일제히 사라짐
  s.later(END, () => {
    for (const c of shades) {
      s.tweens.add({ targets: c, out: 26, duration: 100, ease: 'Quad.easeOut' });
      s.tweens.add({ targets: c.o, alpha: 0, duration: 100, onComplete: () => c.o.destroy() });
    }
  });

  /** 납도 섬광: 검 위치의 작고 날카로운 순백 십자 */
  const glint = () => {
    const g = s.add.graphics().setPosition(s.hero.x + (s.hero.flipX ? -10 : 10), s.hero.y + 2).setBlendMode('ADD').setDepth(7.4).fillStyle(0xffffff, 1);
    for (const [w, h] of [[15, 2], [2, 15]]) g.fillPoints([new Phaser.Math.Vector2(-w, 0), new Phaser.Math.Vector2(0, -h), new Phaser.Math.Vector2(w, 0), new Phaser.Math.Vector2(0, h)], true);
    g.setScale(0.5);
    s.tweens.add({ targets: g, scaleX: 1.2, scaleY: 1.2, alpha: 0, duration: 90, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  };
  s.later(FIN - 0.03, glint);

  /** 발도 원 완성 순간의 검압. 발도 원과 같은 중심 */
  const pressure = () => {
    const { x, y } = s.hero;
    // 외곽 검풍 링: ringR → finishR
    const gale = flat(s.add.circle(x, y, ringR).setStrokeStyle(2.5, 0x88e8ff).setBlendMode('ADD')).setAlpha(0.45);
    s.tweens.add({ targets: gale, scaleX: finishR / ringR, scaleY: finishR / ringR * GROUND_SQUASH, alpha: 0, duration: 180, ease: 'Cubic.easeOut', onComplete: () => gale.destroy() });
    // 바닥에 남는 베인 원형 잔흔
    const scar = flat(s.add.circle(x, y, ringR).setStrokeStyle(5, 0xbfeaff)).setAlpha(0.25);
    s.tweens.add({ targets: scar, alpha: 0, duration: 280, ease: 'Quad.easeIn', onComplete: () => scar.destroy() });
    // 방사형 검압선 12줄
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + Phaser.Math.FloatBetween(-0.12, 0.12), ox = Math.cos(a), oy = Math.sin(a) * GROUND_SQUASH;
      const px0 = x + ox * ringR, py0 = y + oy * ringR;
      const line = take(s, 'ult', () => s.add.rectangle(px0, py0, Phaser.Math.Between(20, 34), 1.5, 0xffffff).setOrigin(0, 0.5).setRotation(Math.atan2(oy, ox)).setBlendMode('ADD').setDepth(7.2));
      if (line) s.tweens.add({ targets: line, x: px0 + ox * 16, y: py0 + oy * 16, alpha: 0, duration: 130, ease: 'Quad.easeOut', onComplete: () => line.destroy() });
    }
    // 접선 방향의 얇은 도트 참격 4곳
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const e = burst(s, 'sword-slash', x + Math.cos(a) * ringR, y + Math.sin(a) * ringR * GROUND_SQUASH,
        { sx: 0.6, sy: 0.36, rot: Math.atan2(-Math.cos(a) * GROUND_SQUASH, Math.sin(a)), tint: 0xd8f4ff, add: true, alpha: 0.95, speed: 1.6, depth: 7.3 });
      e?.setOrigin(0.44, 0.58).setTintMode(Phaser.TintModes.FILL);
    }
  };

  // 3단계: 발도 원형 광역 강타 + 은청 참격 링·검풍 파동·도트 검광·먼지
  s.later(FIN, () => {
    sfx('ult_36_fin');
    // 검풍 파동: 캐릭터에서 finishR까지 140ms에 쓸고 지나감
    const wave = flat(s.add.circle(s.hero.x, s.hero.y, finishR, 0x48d8ff, 1).setBlendMode('ADD')).setScale(0.08, 0.08 * GROUND_SQUASH).setAlpha(0.22);
    s.tweens.add({ targets: wave, scaleX: 1, scaleY: GROUND_SQUASH, alpha: 0, duration: 140, onComplete: () => wave.destroy() });
    // 중심부터 원 바깥까지 전원 일섬. 범위 안의 목함·봉화대도 함께 벰
    const props = ([...s.foes.getChildren()] as Sprite[]).filter(f => f.active && f.getData('prop') && dist(s.hero.x, s.hero.y, f.x, bodyY(f)) <= finishR + 12);
    for (const f of [...pool(finishR), ...props]) { if (!f.getData('prop')) stagger(f, 0.25); hit(s, f, dmg * 3.8, 'merge_36_swords'); }
    const SWEEP = 150, LAG = 0.035;
    const ring = (r: number, layers: number[][], head?: Phaser.GameObjects.Image) => {
      const g = s.add.graphics().setBlendMode('ADD').setDepth(7), sweep = { v: 0 };
      s.tweens.add({ targets: sweep, v: 1, duration: SWEEP, ease: 'Cubic.easeOut',
        onUpdate: () => {
          g.clear().setPosition(s.hero.x, s.hero.y);
          const n = Math.ceil(48 * sweep.v);
          const pts = Array.from({ length: n + 1 }, (_, j) => new Phaser.Math.Vector2(Math.cos(j * Math.PI / 24) * r, -Math.sin(j * Math.PI / 24) * r * GROUND_SQUASH));
          if (n > 0) for (const [width, color, alpha] of layers) g.lineStyle(width, color, alpha).strokePoints(pts);
          // 선단 검광: 선 끝점에 붙어 진행(접선) 방향을 향함
          const a = n * Math.PI / 24;
          head?.setPosition(s.hero.x + Math.cos(a) * r, s.hero.y - Math.sin(a) * r * GROUND_SQUASH)
            .setRotation(Math.atan2(-Math.cos(a) * GROUND_SQUASH, -Math.sin(a)));
        },
        onComplete: () => {
          fade(s, g, 200);
          if (head) { fade(s, head, 120); pressure(); }
        } });
    };
    const head = s.add.image(s.hero.x + ringR, s.hero.y, 'vfx_slash').setDisplaySize(40, 58).setRotation(-Math.PI / 2)
      .setTint(0xd8f4ff).setBlendMode('ADD').setDepth(7.3);
    ring(ringR, [[14, 0x4ab8ff, 0.52], [4.2, 0xffffff, 1]], head);
    s.later(LAG, () => ring(ringR * 0.91, [[1.5, 0x48d0ff, 0.65]]));
    s.stopT = Math.max(s.stopT, 0.04); s.cameras.main.shake(130, 0.005);

    /** 참격 선단이 둘레의 f(0~1) 지점을 지나는 시각(초) */
    const passes = (f: number) => SWEEP / 1000 * (1 - Math.cbrt(1 - f));
    /** 둘레 f 지점의 좌표, 진행(접선) 방향 (tx, ty), 바깥 방향 (ox, oy) */
    const front = (f: number) => {
      const a = -f * Math.PI * 2, ox = Math.cos(a), oy = Math.sin(a);
      return { x: s.hero.x + ox * ringR, y: s.hero.y + oy * ringR * GROUND_SQUASH, ox, oy, tx: oy, ty: -ox };
    };
    // 검풍 바닥 먼지: 30곳에서 도트 덩어리 3개 + 납작한 흙먼지 연무가 접선+바깥으로 휘날림
    const DUST = [0x8f9c96, 0x6f7d76, 0xb8cdd4];
    for (let k = 0; k < 30; k++) s.later(passes(k / 30), () => {
      const q = front(k / 30), vx = (q.tx + q.ox) * Math.SQRT1_2, vy = (q.ty + q.oy) * Math.SQRT1_2 * GROUND_SQUASH;
      const puff = take(s, 'px', () => s.add.ellipse(q.x, q.y, 16, 16 * GROUND_SQUASH, DUST[k % 3], 1).setDepth(DEPTH_GROUND_FX));
      if (puff) {
        const d = Phaser.Math.Between(30, 43);
        puff.setAlpha(0.4);
        s.tweens.add({ targets: puff, x: q.x + vx * d, y: q.y + vy * d, scaleX: 1.8, scaleY: 1.5, alpha: 0, duration: 340, ease: 'Quad.easeOut', onComplete: () => puff.destroy() });
      }
      for (let j = 0; j < 3; j++) {
        const size = 3 + (k + j) % 3, x = q.x + Phaser.Math.Between(-5, 5), y = q.y + Phaser.Math.Between(-3, 3), d = Phaser.Math.Between(30, 57);
        const chip = take(s, 'px', () => s.add.rectangle(x, y, size, size, DUST[(k + j) % 3]).setDepth(DEPTH_GROUND_FX));
        if (chip) s.tweens.add({ targets: chip.setAlpha(0.65), x: x + vx * d, y: y + vy * d, alpha: 0, duration: 300 + j * 40, ease: 'Quad.easeOut', onComplete: () => chip.destroy() });
      }
    });
    // 도트 검광 8곳: 접선 방향으로 회전
    for (let k = 0; k < 8; k++) s.later(passes((k + 0.5) / 8), () => {
      const q = front((k + 0.5) / 8);
      art(k % 2 ? 'sword-slash' : 'hit-spark', q.x, q.y, 0.55, Math.atan2(q.ty * GROUND_SQUASH, q.tx));
    });
    // 청백 불티 28개
    for (let k = 0; k < 28; k++) s.later(passes(k / 28), () => {
      const q = front(k / 28), d = Phaser.Math.Between(18, 36);
      px(s, q.x, q.y, k % 2 ? 0x8fdcff : 0xf2fbff, (q.tx + q.ox * 0.25) * d, (q.ty + q.oy * 0.25) * d * GROUND_SQUASH, 240, 2 + k % 2);
    });
  });
}

/** 우선 타겟: 보스 → 3티어 → 2티어 → 1티어 → 근접 순. maxRange 밖의 적은 고르지 않음 */
export function priorityTargets(s: Battle, maxRange: number, count: number) {
  const d = (f: Sprite) => dist(s.hero.x, s.hero.y, f.x, bodyY(f));
  const rank = (f: Sprite) => f === s.boss || f.getData('boss') ? 0 : f.getData('eliteTier') ? 4 - f.getData('eliteTier') : 4;
  const inRange = live(s).filter(f => d(f) <= maxRange);
  return inRange.sort((a, b) => rank(a) - rank(b) || d(a) - d(b)).slice(0, count);
}

const insideFoot = (s: Battle, x: number, fy: number, r: number) => (s.foes.getChildren() as Sprite[]).filter(f => { const dx = f.x - x, dy = footY(f) - fy; return f.active && dx * dx + dy * dy <= (r + 12) * (r + 12); });
const PETALS = [0xff80b0, 0xffc0d8, 0xff3878];
/** 기본 반경은 merges.json 값을 사용 */
const radiusOf = (id: string) => MERGES.find(m => m.id === id)!.radius!;
/** 타겟 지정 타격 전용 배율 (merges.json targetMult). 1차 광역에는 곱하지 않음 */
const targetOf = (id: string) => (MERGES.find(m => m.id === id) as { targetMult?: number }).targetMult ?? 1;

/** 주인공과 겹치는 이펙트는 캐릭터 아래 depth로 낮추고 옅게 */
const veil = (s: Battle, x: number, fy: number, depth: number, alpha = 0.95) =>
  dist(x, fy, s.hero.x, s.hero.y + HERO_FOOT) < 64 ? { depth: DEPTH_GROUND_FX + 0.6, alpha: alpha * 0.7 } : { depth, alpha };

/** 범위 안에 떨어지는 매화 꽃잎: 크기·낙하 속도·회전·좌우 흔들림 변주 */
function blossomFall(s: Battle, x0: number, y0: number, R: number, n: number, sec: number) {
  for (let i = 0; i < n; i++) s.later(i * sec / n, () => {
    const a = i * 2.39996, d = R * Math.sqrt(Math.random()), w = Phaser.Math.Between(5, 11);
    const x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d * GROUND_SQUASH - Phaser.Math.Between(28, 90);
    const p = take(s, 'px', () => s.add.ellipse(x, y, w, w * 0.6, PETALS[i % 3]).setDepth(6.9).setAngle(Phaser.Math.Between(0, 359)), x, y);
    if (!p) return;
    // 꽃잎 하나당 트윈 하나
    s.tweens.add({ targets: p, duration: Phaser.Math.Between(480, 920),
      x: { value: x + Phaser.Math.Between(-22, 22), ease: 'Sine.easeInOut' }, y: y + Phaser.Math.Between(40, 90),
      angle: p.angle + Phaser.Math.Between(-360, 360), alpha: { value: 0, ease: 'Expo.easeIn' }, onComplete: () => p.destroy() });
  });
}

/** 피니시: 속이 빈 반투명 검기 매화가 0.55 → 1.1로 개화하며 사라짐. k: 작은 송이 비율 */
function qiBlossom(s: Battle, x: number, y: number, scale: number, k = 1) {
  const v = veil(s, x, y + HERO_FOOT, 7.3, 0.9);
  const p = take(s, 'fx', () => s.add.image(x, y, 'vfx_plum_finish_qi'));
  if (!p) return;
  p.setScale(0.55 * scale * k).setAlpha(v.alpha).setDepth(v.depth);
  s.tweens.add({ targets: p, scaleX: 1.1 * scale * k, scaleY: 1.1 * scale * k, angle: 24, duration: 460, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: p, alpha: 0, duration: 460, ease: 'Quad.easeIn', onComplete: () => p.destroy() });
}

/** 소수 적 집중 타격: 적이 타겟 수보다 적으면 타겟 수의 70%까지(최소 적 수) 우선순위 순으로 순환 배정 */
const focusHits = (foes: number, targets: number) => foes >= targets ? targets : Math.max(1, foes, Math.floor(targets * 0.7));

/** 이십사수매화검법: 흩날리는 매화(약광역) → 4가지 자세의 그림자 연참 → 일섬 관통 + 4연쇄 매화 폭발 */
export function plum24Swords(s: Battle, dmg: number, scale: number, targetsCount: number) {
  const x0 = s.hero.x, y0 = s.hero.y + HERO_FOOT, R = Math.min(radiusOf('plum_24_swords') * scale, 235);
  sfx('swish');
  // 1차부터 피니시 끝까지 꽃비
  blossomFall(s, x0, y0, R, 120, 1.5);
  for (const f of insideFoot(s, x0, y0, R)) hit(s, f, dmg * 0.35, 'plum_24_swords');

  const list = priorityTargets(s, Math.min(165 * scale, 215), targetsCount);
  // slot: 대상 순번, dup: 같은 대상의 몇 번째 중복 타격인지. 중복분은 좌표를 살짝 어긋나게
  const marks = Array.from({ length: list.length ? focusHits(list.length, targetsCount) : 0 }, (_, i) => {
    const slot = i % list.length, dup = Math.floor(i / list.length), f = list[slot];
    const jx = dup ? (dup % 2 ? 1 : -1) * (5 + dup % 3 * 4) : 0, jy = dup ? (dup % 3 - 1) * 7 : 0;
    return { f, slot, dup, jx, jy, x: f.x + jx, y: bodyY(f) + jy };
  });
  const track = (m: (typeof marks)[number]) => { if (m.f.active) { m.x = m.f.x + m.jx; m.y = bodyY(m.f) + m.jy; } };
  /** 매화빛 그림자: (x, y) → (tx, ty). lean 기울기, spin 몸을 비틀며 회전 */
  const shade = (x: number, y: number, tx: number, ty: number, ms: number, lean = 0, spin = false, fadeK = 1) => {
    const h = s.hero;
    // 연분홍 윤곽(뒤, 약간 크게) + 진홍 몸체(앞)
    for (const [color, k, alpha, depth] of [[0xffa8cc, 1.12, 0.78, 7.19], [0xb8104a, 1, 0.92, 7.2]]) {
      const o = take(s, 'ghost', () => s.add.sprite(x, y, h.texture.key, h.frame.name));
      if (!o) continue;
      const v = veil(s, tx, ty + HERO_FOOT, depth, alpha * fadeK);
      o.setScale(h.scaleX * k, h.scaleY * k).setFlipX(tx < x).setTint(color).setTintMode(Phaser.TintModes.FILL).setAlpha(v.alpha).setDepth(v.depth).setAngle(lean);
      s.tweens.add({ targets: o, x: tx, y: ty, duration: ms, ease: 'Cubic.easeOut' });
      if (spin) s.tweens.add({ targets: o, scaleX: -h.scaleX * k, angle: tx < x ? -16 : 16, duration: ms / 3, yoyo: true, repeat: 1 });
      s.tweens.add({ targets: o, alpha: 0, delay: ms, duration: 90, onComplete: () => o.destroy() });
    }
  };
  const LINE = [[8, 0xb8144c, 0.9], [4, 0xff6ca8, 0.95], [1.4, 0xfff0f6, 1]];
  // 2차: 대상마다 그림자 4체가 서로 다른 자세(찌르기 · X자 · 회전 · 올려베기)로 연참
  marks.forEach((m, i) => {
    const start = 0.3 + m.slot * 0.022 + m.dup * 0.06;
    for (let n = 0; n < 4; n++) s.later(start + n * 0.085, () => {
      track(m);
      const side = n % 2 ? 1 : -1, fy = m.y + HERO_FOOT, v = veil(s, m.x, fy, 7.25);
      switch ((i + n) % 4) {
        case 0: // A: 쾌속 돌진 찌르기
          shade(m.x + side * 92, m.y, m.x + side * 40, m.y, 90, -side * 8, false, 0.45);
          shade(m.x + side * 74, m.y, m.x + side * 14, m.y, 130, -side * 16);
          pfx(s, 'plum_thrust', m.x + side * 48 * scale, m.y, { w: 130 * scale, ms: 220, rot: side > 0 ? Math.PI : 0, ...v });
          cleaveLine(s, m.x, m.y, 0, 100 * scale, LINE);
          break;
        case 1: // B: 대각선 X자 교차 베기
          shade(m.x + side * 46, m.y - 40, m.x - side * 24, m.y + 8, 130, -side * 34);
          for (const d of [-1, 1]) {
            cleaveLine(s, m.x, m.y, d * Math.PI / 4, 118 * scale, LINE);
            pfx(s, 'plum_slash', m.x, m.y, { w: 108 * scale, ms: 220, rot: d * Math.PI / 4, flip: side < 0, ...v });
          }
          break;
        case 2: // C: 360° 횡회전 일섬
          shade(m.x + side * 32, m.y, m.x - side * 12, m.y, 170, 0, true);
          pfx(s, 'plum_spin', m.x, m.y, { w: 150 * scale, ms: 300, flip: side < 0, ...v });
          break;
        default: // D: 하단→상단 올려베기
          shade(m.x + side * 24, m.y + 24, m.x + side * 8, m.y - 44, 150, side * 12);
          pfx(s, 'plum_upper', m.x, m.y, { w: 96 * scale, ms: 280, flip: side > 0, ...v });
          cleaveLine(s, m.x, m.y - 6, -side * Phaser.Math.DegToRad(72), 100 * scale, LINE);
      }
      if (n === 0 || n === 2) sfx('swish');
      if (m.f.active) hit(s, m.f, dmg * 0.45 * targetOf('plum_24_swords'), 'plum_24_swords');
    });
  });
  // 3차: 일섬으로 관통한 직후 그 자리에서 4연쇄 매화 폭발
  marks.forEach((m, i) => s.later(0.74 + m.slot * 0.05 + m.dup * 0.06, () => {
    track(m);
    const a = Phaser.Math.DegToRad((i % 2 ? -28 : 28) + (i % 3) * 8 + m.dup * 7), c = Math.cos(a), sn = Math.sin(a), half = 70 * scale;
    shade(m.x - c * half, m.y - sn * half, m.x + c * half, m.y + sn * half, 80);
    cleaveLine(s, m.x, m.y, a, half * 3.5, [[7, 0x9a0c3c, 0.95], [3, 0xff5c98, 1], [1.2, 0xffffff, 1]], { hold: 80 });
    // [계수, 개화 폭, 판정 반경, 꽃잎, x, y] 합계 2.45
    [[0.5, 96, 34, 14, -18, 0], [0.5, 104, 38, 16, 20, -16], [0.6, 122, 42, 18, -8, 12], [0.85, 176, 48, 30, 0, -4]]
      .forEach(([mult, w, r, count, ox, oy], n) => s.later(0.09 + n * 0.065, () => {
        track(m);
        const fy = m.y + HERO_FOOT, B = Math.min(r * scale, r * 1.35), x = m.x + ox * scale, show = Math.min(scale, 1.35);
        sfx(n === 3 ? 'crit' : n % 2 ? 'hit' : 'break');
        s.cameras.main.shake(n === 3 ? 90 : 45, n === 3 ? 0.004 : 0.0018);
        // 막타는 덩어리 시트 대신 속 빈 매화 한 송이만 개화
        if (n === 3) qiBlossom(s, x, m.y + oy * scale, show);
        else pfx(s, 'plum_burst', x, m.y + oy * scale, { w: w * show, ms: 460, ...veil(s, x, fy, depthAt(fy) + 0.02 + n * 0.001) });
        petals(s, x, m.y, m.dup >= 3 ? Math.ceil(count / 3) : count, B * 1.7, PETALS, 560);
        for (const f of insideFoot(s, m.x, fy, B)) hit(s, f, dmg * mult * targetOf('plum_24_swords'), 'plum_24_swords');
      }));
  }));
}

/** 면도날 일섬: 0.05초에 긋고 0.095초까지 3중 검광 유지, 이어 백금 잔선이 0.2초간 수축 소멸 */
function razor(s: Battle, x: number, y: number, rot: number, len: number) {
  const line = (g: Phaser.GameObjects.Graphics, w: number, color: number, alpha: number) => g.fillStyle(color, alpha)
    .fillPoints([[-len / 2, -0.25], [-len * 0.3, -w / 2], [len * 0.3, -w / 2], [len / 2, -0.25], [len / 2, 0.25], [len * 0.3, w / 2], [-len * 0.3, w / 2], [-len / 2, 0.25]].map(([a, b]) => new Phaser.Math.Vector2(a, b)), true);
  const edge = take(s, 'ult', () => s.add.graphics().setPosition(x, y).setRotation(rot).setDepth(7.34));
  if (edge) {
    line(edge, 9.5, 0x2d8cff, 0.45); line(edge, 5.5, 0x66ccff, 0.95); line(edge, 2.6, 0xfff8dc, 1);
    edge.setScale(0.05, 1);
    s.tweens.add({ targets: edge, scaleX: 1, duration: 50 });
    s.tweens.add({ targets: edge, alpha: 0.85, delay: 50, duration: 45, onComplete: () => edge.destroy() });
  }
  s.later(0.085, () => {
    const g = take(s, 'ult', () => s.add.graphics().setPosition(x, y).setRotation(rot).setDepth(7.35));
    if (!g) return;
    line(g, 4.5, 0x8fdcff, 0.45); line(g, 2.5, 0xf4fbff, 1);
    s.tweens.add({ targets: g, scaleY: 0, alpha: 0.4, duration: 200, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  });
}

/** 적 몸통을 가로지르는 사선 절단선 + 양옆으로 튀는 백청 스파크. 적 스프라이트는 건드리지 않고 위에 덧그림 */
function sever(s: Battle, x: number, y: number, rot: number) {
  const g = take(s, 'ult', () => s.add.graphics().setPosition(x - 1.5, y + 1.5).setRotation(rot).setDepth(7.42));
  if (!g) return;
  g.lineStyle(3.5, 0x55bfff, 0.6).lineBetween(-34, 0, 34, 0)
    .lineStyle(2.2, 0xfff4cc, 1).lineBetween(-34, 0, 34, 0);
  s.tweens.add({ targets: g, x: x + 1.5, y: y - 1.5, duration: 20, yoyo: true, repeat: 1 });
  s.tweens.add({ targets: g, scaleY: 0, scaleX: 0.6, alpha: 0, delay: 160, duration: 80, onComplete: () => g.destroy() });
  const c = Math.cos(rot), v = Math.sin(rot);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1, q = Phaser.Math.Between(-20, 20), d = Phaser.Math.Between(12, 24);
    const p = take(s, 'px', () => s.add.rectangle(x + c * q, y + v * q, 7, 1, i % 3 ? 0xbfe8ff : 0xffffff).setRotation(rot + side * 1.25).setDepth(7.43));
    if (p) s.tweens.add({ targets: p, x: p.x + Math.cos(rot + side * 1.25) * d, y: p.y + Math.sin(rot + side * 1.25) * d, alpha: 0, scaleX: 0.3, duration: 200, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
  }
}

/** 제왕검형: 창천청·왕금 역장(정지·둔화 + 약한 지속 피해) → 영역을 사선으로 가르는 연쇄 일섬 */
export function emperorSword(s: Battle, dmg: number, scale: number, slashCount: number) {
  const x0 = s.hero.x, y0 = s.hero.y + HERO_FOOT, R = radiusOf('emperor_sword') * scale, OPEN = 0.26;
  // 발동 중심에서 최대 범위까지 뻗는 창천·왕금 검압 파동 → 도달 시점에 기존 역장 전개
  const g = s.add.graphics().fillStyle(0x2a8ce0, 0.14).fillCircle(0, 0, R)
    .lineStyle(7, 0x55a6eb, 0.9).strokeCircle(0, 0, R).lineStyle(3, 0xffd35a, 1).strokeCircle(0, 0, R * 0.94).lineStyle(1.5, 0xfff6d0, 1).strokeCircle(0, 0, R * 0.98);
  const wave = s.add.container(x0, y0, [g]).setScale(0).setDepth(DEPTH_GROUND_FX + 0.4);
  s.tweens.add({ targets: wave, scaleX: 1, scaleY: GROUND_SQUASH, duration: OPEN * 1000, ease: 'Quad.easeOut',
    onComplete: () => s.tweens.add({ targets: wave, alpha: 0, duration: 180, onComplete: () => wave.destroy() }) });
  sfx('swing');
  s.later(OPEN, () => emperorField(s, x0, y0, R, dmg, scale, slashCount));
}

function emperorField(s: Battle, x0: number, y0: number, R: number, dmg: number, scale: number, slashCount: number) {
  const SLASH = 0.45, GAP = 0.068;
  const targetsNow = () => {
    const inside = new Set(insideFoot(s, x0, y0, R));
    return priorityTargets(s, Math.min(170 * scale, 225), 64).filter(f => inside.has(f)).slice(0, slashCount);
  };
  // 전개 시점의 적 수로 일섬 횟수를 확정
  const slashes = focusHits(targetsNow().length, slashCount), end = Math.min(1.45, SLASH + slashes * GAP + 0.25);
  sfx('boss');
  const tint = s.add.ellipse(x0, y0, R * 2, R * 2 * GROUND_SQUASH, 0x2a8ce0, 0.12).setDepth(DEPTH_GROUND_FX);
  const box = s.add.container(x0, y0).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.1);
  [[0x6cd8ff, 1, R], [0xffd35a, -1, R * 0.9]].forEach(([color, dir, r]) => {
    const g = s.add.graphics().lineStyle(2, color, 0.75);
    for (const from of [0, Math.PI]) g.beginPath().arc(0, 0, r, from, from + Math.PI * 0.86).strokePath();
    box.add(g);
    s.tweens.add({ targets: g, rotation: dir * 2.4, duration: end * 1000 });
  });
  s.tweens.add({ targets: [box, tint], alpha: { from: 0, to: 1 }, duration: 140 });
  s.later(end, () => { fade(s, box, 220); fade(s, tint, 220); });
  // 영역 바닥 곳곳에서 기(氣)가 작은 도트로 피어오름
  for (let i = 0; i * 0.056 < end; i++) s.later(i * 0.056, () => {
    for (let j = 0; j < 2; j++) {
      const a = Math.random() * Math.PI * 2, d = R * Math.sqrt(Math.random()), x = Math.round(x0 + Math.cos(a) * d), y = Math.round(y0 + Math.sin(a) * d * GROUND_SQUASH);
      const size = Phaser.Math.Between(1, 3), ms = Phaser.Math.Between(600, 950);
      const p = take(s, 'px', () => s.add.rectangle(x, y, size, size, [0x55a6eb, 0xffd35a, 0xfff6d0][(i + j) % 3]).setDepth(DEPTH_GROUND_FX + 0.5).setAlpha(0.9), x, y);
      if (!p) return;
      s.tweens.add({ targets: p, y: { value: y - Phaser.Math.Between(14, 34), ease: 'Sine.easeOut' }, alpha: { value: 0, ease: 'Cubic.easeIn' }, duration: ms, onComplete: () => p.destroy() });
    }
  });
  // 외곽을 빠르게 공전하는 황금·창천 검기 위성
  for (let i = 0; i < 7; i++) {
    const color = i % 2 ? 0x55a6eb : 0xffe07a;
    const g = take(s, 'ult', () => s.add.graphics().setDepth(DEPTH_GROUND_FX + 0.5));
    if (!g) continue;
    g.fillStyle(color, 0.35).fillEllipse(0, 0, 22, 8).fillStyle(color, 0.95).fillTriangle(-9, 0, 0, -3, 9, 0).fillTriangle(-9, 0, 0, 3, 9, 0).fillStyle(0xfff6d0, 1).fillRect(-3, -1, 6, 2);
    let last = 0;
    const move = (sec: number) => {
      const a = i * Math.PI * 2 / 7 + sec * 4.2, x = x0 + Math.cos(a) * R, y = y0 + Math.sin(a) * R * GROUND_SQUASH;
      g.setPosition(x, y).setRotation(Math.atan2(Math.cos(a) * GROUND_SQUASH, -Math.sin(a)));
      if (sec - last > 0.13) { last = sec; px(s, x, y, color, 0, 0, 220, 3)?.setDepth(DEPTH_GROUND_FX + 0.45); }
    };
    move(0);
    s.tweens.addCounter({ from: 0, to: end, duration: end * 1000, onUpdate: tw => { if (g.active) move(tw.getValue() ?? 0); }, onComplete: () => g.destroy() });
  }
  // 바닥으로 내리꽂히는 미세한 검기 빗줄기
  for (let i = 0; i * 0.05 < end; i++) s.later(i * 0.05, () => {
    const a = i * 2.39996 + 2, d = R * Math.sqrt(Math.random()), x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d * GROUND_SQUASH;
    const p = take(s, 'px', () => s.add.rectangle(x, y - 70, 1, 18, i % 2 ? 0xfff6d0 : 0x55a6eb, 0.7).setOrigin(0.5, 1).setDepth(DEPTH_GROUND_FX + 0.4));
    if (p) s.tweens.add({ targets: p, y, alpha: 0.2, duration: 150, ease: 'Quad.easeIn', onComplete: () => p.destroy() });
  });
  // 8방위 검압 기둥: 얇고 날카로운 창천·왕금 검기 (캐릭터 아래 depth)
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, color = i % 2 ? 0xffd35a : 0x6cd8ff, H = i % 2 ? 76 : 100;
    const g = take(s, 'ult', () => s.add.graphics().setPosition(x0 + Math.cos(a) * R, y0 + Math.sin(a) * R * GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.25));
    if (!g) continue;
    g.fillStyle(color, 0.3).fillTriangle(-7, 0, 7, 0, 0, -H).fillStyle(color, 0.7).fillTriangle(-3, 0, 3, 0, 0, -H * 0.9).fillStyle(0xf2fbff, 0.8).fillRect(-1, -H * 0.62, 2, H * 0.62);
    g.setScale(1, 0);
    s.tweens.add({ targets: g, scaleY: 1, delay: i * 25, duration: 180, ease: 'Back.easeOut' });
    s.tweens.add({ targets: g, alpha: 0.55, delay: 300, duration: 260, yoyo: true, repeat: -1 });
    s.later(end, () => { s.tweens.killTweensOf(g); s.tweens.add({ targets: g, alpha: 0, scaleY: 1.3, duration: 220, onComplete: () => g.destroy() }); });
  }
  // 이중 기류 궤적: 안팎이 반대로 천천히 회전
  for (const [color, k, dir] of [[0x8fdcff, 0.68, 1], [0xffe08a, 0.46, -1]]) {
    const g = s.add.graphics();
    for (let j = 0; j < 3; j++) for (let q = 0; q < 8; q++) {
      const from = j * Math.PI * 2 / 3 + q * 0.14 * dir;
      g.lineStyle(dir * (q - 3.5) > 0 ? 3 : 1.5, color, 0.1 + 0.09 * (dir > 0 ? q : 7 - q)).beginPath().arc(0, 0, R * k, from, from + 0.15).strokePath();
    }
    box.add(g);
    s.tweens.add({ targets: g, rotation: dir * 2.8, duration: end * 1000 });
  }
  // 바닥 왕금 검압 파문 + 하늘에서 내려꽂히는 수직 검압
  for (let t = 0.1; t < end; t += 0.65) s.later(t, () => shockRing(s, x0, y0, R * 0.95, 0xd8a830, 0xfff0b0, 420));
  for (let i = 0; i * 0.11 < end; i++) s.later(i * 0.11, () => {
    const a = i * 2.39996, d = R * Math.sqrt(Math.random()), x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d * GROUND_SQUASH;
    const p = take(s, 'px', () => s.add.rectangle(x, y - 120, 2, 34, i % 3 ? 0x8fdcff : 0xffd35a, 0.8).setOrigin(0.5, 1).setDepth(DEPTH_GROUND_FX + 0.4));
    if (p) s.tweens.add({ targets: p, y, duration: 130, ease: 'Quad.easeIn', onComplete: () => s.tweens.add({ targets: p, scaleY: 0, alpha: 0, duration: 90, onComplete: () => p.destroy() }) });
  });
  // 1차: 영역 안은 거의 멈춤
  for (let t = 0; t < end; t += 0.25) s.later(t, () => {
    for (const f of insideFoot(s, x0, y0, R)) {
      if (f.getData('prop')) continue;
      // 보스·엘리트는 완전 정지 없이 둔화만
      if (f === s.boss || f.getData('boss') || f.getData('elite')) f.setData('chill', 0.45); else f.setData({ freeze: Math.max(f.getData('freeze') ?? 0, 0.3), chill: 1 });
      hit(s, f, dmg * 0.1, 'emperor_sword', true);
    }
  });
  // 제압 연출 ① 테두리 도트 검압 파문
  for (let t = 0; t < end; t += 0.52) s.later(t, () => {
    const g = take(s, 'ult', () => s.add.graphics());
    if (!g) return;
    for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24;
      g.fillStyle(i % 3 ? 0x6cd8ff : 0xffd35a, 0.95).fillRect(Math.round(Math.cos(a) * R) - 1, Math.round(Math.sin(a) * R * GROUND_SQUASH) - 1, 3, 3);
    }
    g.setPosition(x0, y0).setDepth(DEPTH_GROUND_FX + 0.2).setScale(0.88);
    s.tweens.add({ targets: g, scaleX: 1.04, scaleY: 1.04, alpha: 0, duration: 320, onComplete: () => g.destroy() });
  });
  // 제압 연출 ② 적 위에서 내리누르는 검압 기류 + 발밑 압착 링
  for (let t = 0.1; t < end; t += 0.46) s.later(t, () => {
    for (const f of insideFoot(s, x0, y0, R).filter(f => !f.getData('prop') && !culled(s, f.x, f.y)).slice(0, 8)) {
      const fy = footY(f);
      for (const [dx, color, up] of [[-7, 0x48b8ff, 46], [0, 0xffd35a, 58], [7, 0x48b8ff, 46]]) {
        const p = take(s, 'px', () => s.add.rectangle(f.x + dx, fy - up, 2, 11, color).setDepth(6.4));
        if (p) s.tweens.add({ targets: p, y: fy - 14, alpha: 0.15, duration: 210, ease: 'Quad.easeIn', onComplete: () => p.destroy() });
      }
      const ring = take(s, 'px', () => s.add.ellipse(f.x, fy, 40, 40 * GROUND_SQUASH).setStrokeStyle(2, 0x6cd8ff, 0.9).setDepth(DEPTH_GROUND_FX + 0.3));
      if (ring) s.tweens.add({ targets: ring, scaleX: 0.45, scaleY: 0.45, alpha: 0.2, duration: 220, onComplete: () => ring.destroy() });
      const bind = take(s, 'px', () => s.add.ellipse(f.x, fy, 28, 28 * GROUND_SQUASH).setStrokeStyle(2.5, 0xffd35a, 0.95).setDepth(DEPTH_GROUND_FX + 0.35));
      if (bind) s.tweens.add({ targets: bind, alpha: 0.35, duration: 230, onComplete: () => bind.destroy() });
    }
  });
  // 2차: 영역째 가르는 일섬
  for (let i = 0; i < slashes; i++) s.later(SLASH + i * GAP, () => {
    const list = targetsNow();
    if (!list.length) return;
    const t = list[i % list.length];
    const x = t.x, y = bodyY(t), rot = Phaser.Math.DegToRad((i % 2 ? -38 : 38) + Phaser.Math.Between(-6, 6));
    razor(s, x, y, rot, R * 2.3);
    sfx('emperor_slash'); s.cameras.main.shake(100, 0.006);
    // 5연타 (0.05초 간격). 합계 1.728 = 기존 1.35 대비 +28%
    for (let k = 0; k < 5; k++) s.later(0.05 + k * 0.05, () => {
      const tx = t.active ? t.x : x, ty = t.active ? bodyY(t) : y;
      // 베어낸 사선 위를 따라 번지는 공간 파열
      const off = (k - 2) * R * 0.24, lx = x + Math.cos(rot) * off, ly = y + Math.sin(rot) * off;
      pfx(s, 'emperor_burst', lx, ly, { w: (96 + k * 8) * scale, ms: 320, rot: (k - 2) * 0.22, ...veil(s, lx, ly + HERO_FOOT, 7.36, 0.85) });
      pfx(s, 'emperor_burst', tx + (k % 2 ? 10 : -10), ty + (k % 3 - 1) * 9, { w: (k === 4 ? 180 : 118) * scale, ms: 340, flip: !!(k % 2), ...veil(s, tx, ty + HERO_FOOT, 7.37) });
      scatter(s, tx, ty, [0xffe680, 0x48b8ff, 0xffffff], 6, 46 * scale, 260);
      sfx('emperor_hit');
      s.cameras.main.shake(45, 0.0028);
      for (const f of near(s, tx, ty, 30 * scale)) if (f.active) {
        if (k === 0 && !f.getData('prop')) sever(s, f.x, bodyY(f), rot);
        hit(s, f, dmg * 1.35 * 1.28 * targetOf('emperor_sword') / 5, 'emperor_sword');
      }
    });
  });
}

/** 기문팔괘진: 팔괘진 + 공전하는 옥청 토네이도 2~3개(다단히트·중앙 흡인) + 토네이도·번개·어스스파이크 복합 발동 */
export function baguaArray(s: Battle, dmg: number, scale: number, blasts: number, level: number) {
  // 범위: 1레벨 63% → 10레벨 100%(레벨별 범위 계수를 상쇄해 만렙 크기를 고정)
  const rank = Phaser.Math.Clamp((level - 1) / 9, 0, 1), areaAt = (l: number) => LEVELS.fusion.area[Math.min(LEVELS.fusion.area.length, Math.max(1, l)) - 1];
  const R = radiusOf('bagua_array') * scale * Phaser.Math.Linear(0.63, 1, rank) * areaAt(10) / areaAt(level), h = s.hero, OPEN = 0.26, d = (f: Sprite) => dist(h.x, h.y, f.x, bodyY(f));
  // 자동: 사거리 안 가장 가까운 적 발밑, 없거나 수동이면 주인공 발밑
  const t = s.controls.manual ? undefined : live(s).filter(f => d(f) <= Math.min(140 * scale, 195)).sort((a, b) => d(a) - d(b))[0];
  const x0 = t ? t.x : h.x, y0 = t ? footY(t) : h.y + HERO_FOOT, LIFE = 2;
  const seal = groundMark(s, 'vfx_bagua_seal', x0, y0, R * 2, 0.85, LIFE * 1000, 1.8);
  if (seal) s.tweens.add({ targets: seal.setScale(0), scaleX: 1, scaleY: GROUND_SQUASH, duration: OPEN * 1000, ease: 'Quad.easeOut',
    onComplete: () => s.tweens.add({ targets: seal, scaleX: 1.04, scaleY: 1.04 * GROUND_SQUASH, duration: 290, yoyo: true, repeat: 2, ease: 'Sine.easeInOut' }) });
  // 중심에서 퍼지는 옥청·고금 원형 파동
  const ring = s.add.graphics().fillStyle(0x58e8b0, 0.12).fillCircle(0, 0, R)
    .lineStyle(6, 0x58e8b0, 0.85).strokeCircle(0, 0, R).lineStyle(2.5, 0xd8b050, 1).strokeCircle(0, 0, R * 0.94).lineStyle(1.5, 0xfff0c0, 1).strokeCircle(0, 0, R * 0.98);
  const wave = s.add.container(x0, y0, [ring]).setScale(0).setDepth(DEPTH_GROUND_FX + 0.4);
  s.tweens.add({ targets: wave, scaleX: 1, scaleY: GROUND_SQUASH, duration: OPEN * 1000, ease: 'Quad.easeOut',
    onComplete: () => s.tweens.add({ targets: wave, alpha: 0, duration: 180, onComplete: () => wave.destroy() }) });
  // 옥청 수호: 진 안에서 받는 피해 -6% → -20%, 적용 중에는 발밑 고리 표시
  addGuard(s, x0, y0, R, LIFE, Phaser.Math.Linear(0.06, 0.2, rank));
  const ward = s.add.graphics().lineStyle(2, 0x58e8b0, 0.9).strokeCircle(0, 0, 21).lineStyle(1, 0xd8fff0, 0.9).strokeCircle(0, 0, 16);
  const mark = s.add.container(h.x, h.y + HERO_FOOT, [ward]).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.3).setVisible(false);
  const follow = () => { mark.setPosition(s.hero.x, s.hero.y + HERO_FOOT).setVisible(guardOf(s, s.hero.y + HERO_FOOT) > 0); };
  const unfollow = () => { s.events.off('update', follow); };
  const done = () => { unfollow(); s.events.off('shutdown', unfollow); mark.destroy(); };
  s.events.on('update', follow);
  s.events.once('shutdown', unfollow);
  s.later(LIFE, done);
  // 테두리를 휘도는 옥청 바람 링
  const box = s.add.container(x0, y0).setScale(1, GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.15);
  for (const [color, k, dir, width] of [[0x58e8b0, 1.02, 1, 3], [0xd8fff0, 0.93, 1, 1.5], [0x2aa890, 1.09, -1, 2]]) {
    const g = s.add.graphics().lineStyle(width, color, 0.75);
    for (let j = 0; j < 4; j++) g.beginPath().arc(0, 0, R * k, j * Math.PI / 2, j * Math.PI / 2 + 1.05).strokePath();
    box.add(g);
    s.tweens.add({ targets: g, rotation: dir * 6, duration: LIFE * 1000 });
  }
  box.setScale(0);
  s.tweens.add({ targets: box, scaleX: 1, scaleY: GROUND_SQUASH, duration: OPEN * 1000, ease: 'Quad.easeOut' });
  s.later(LIFE, () => fade(s, box, 250));
  // 공중으로 흩날리는 금·옥빛 부적 파편
  for (let i = 0; i < 22; i++) s.later(i * LIFE / 22, () => {
    const a = i * 2.39996, q = R * Math.sqrt(Math.random()), x = x0 + Math.cos(a) * q, y = y0 + Math.sin(a) * q * GROUND_SQUASH;
    const p = take(s, 'px', () => s.add.rectangle(x, y, 4, 8, i % 2 ? 0xffd966 : 0x58e8b0, 0.9).setDepth(6.3), x, y);
    if (p) s.tweens.add({ targets: p, x: x + Phaser.Math.Between(-18, 18), y: y - Phaser.Math.Between(40, 85), angle: Phaser.Math.Between(-240, 240), alpha: 0, duration: 700, onComplete: () => p.destroy() });
  });
  s.later(OPEN, () => { for (const f of insideFoot(s, x0, y0, R)) { if (!f.getData('prop')) f.setData('chill', 2.5); hit(s, f, dmg * 0.4, 'bagua_array'); } });
  // 토네이도: Lv1~4 2개, 5+ 3개. 개수를 줄인 만큼 틱 계수를 올려 총 피해를 유지
  const n = level >= 5 ? 3 : 2, tick = 0.12 * Math.min(6, 3 + Math.floor((level - 1) / 3)) / n;
  for (let i = 0; i < n; i++) {
    const orbit = R * (i % 2 ? 0.46 : 0.86), turn = (i % 2 ? -1 : 1) * 3.4;
    const pos = (sec: number) => { const a = i * Math.PI * 2 / n + turn * sec; return { x: x0 + Math.cos(a) * orbit, y: y0 + Math.sin(a) * orbit * GROUND_SQUASH }; };
    const p0 = pos(0);
    const o = pfx(s, 'tornado_jade', p0.x, p0.y, { w: 92 * scale, ms: LIFE * 1000, ...veil(s, p0.x, p0.y, depthAt(p0.y), 0.82) });
    if (o) s.tweens.addCounter({ from: 0, to: LIFE, duration: LIFE * 1000, onUpdate: tw => {
      const p = pos(tw.getValue() ?? 0);
      if (o.active) o.setPosition(p.x, p.y).setDepth(veil(s, p.x, p.y, depthAt(p.y)).depth);
    } });
    // 궤적을 따라 휘는 초승달 바람칼날 + 말려 올라가는 부적·잎 파편
    for (let sec = 0.1 + i * 0.02, n2 = 0; sec < LIFE - 0.15; sec += 0.28, n2++) s.later(sec, () => {
      const p = pos(sec), q = pos(sec + 0.05), a = Math.atan2(q.y - p.y, q.x - p.x);
      if (dist(p.x, p.y, s.hero.x, s.hero.y + HERO_FOOT) > 56) blade(s, p.x, p.y - 16 * scale, a, 30 * scale, 58 * scale, n2 % 2 ? 0xc8fff0 : 0x6fd6be, 170);
      const color = [0xffd966, 0x6fd6be, 0xc8fff0][(i + n2) % 3], side = n2 % 2 ? 1 : -1;
      const leaf = take(s, 'px', () => s.add.ellipse(p.x - side * 20 * scale, p.y, 8, 4, color).setDepth(6.3), p.x, p.y);
      if (!leaf) return;
      s.tweens.add({ targets: leaf, x: { value: p.x + side * 24 * scale, ease: 'Sine.easeOut' }, y: p.y - Phaser.Math.Between(60, 100) * scale, angle: side * 420, alpha: 0, duration: 560, onComplete: () => leaf.destroy() });
    });
    for (let sec = 0.2 + i * 0.03; sec < LIFE - 0.1; sec += 0.28) s.later(sec, () => {
      const p = pos(sec);
      for (const f of insideFoot(s, p.x, p.y, 50 * scale)) {
        const a = Math.atan2(y0 - footY(f), x0 - f.x);
        knock(f, Math.cos(a), Math.sin(a), 0.12, 110);
        hit(s, f, dmg * tick, 'bagua_array');
      }
    });
  }
  // 휘몰아치는 3연속 폭격: 1파 외곽 8방위 시계 방향 → 2파 안쪽·밀집 지점 → 3파 중심·적 마무리
  // 발동 횟수는 직전 편성의 +40%. share가 횟수에 반비례하므로 종류별 총 피해는 그대로
  const base = [0, 1, 2].map(k => Array.from({ length: blasts }, (_, i) => i % 3).filter(v => v === k).length);
  const count = base.map((c, k) => Math.round((k ? Math.round(Math.round(c * 1.6) * (k === 1 ? 1.8 : 1.9)) : c) * 1.4));
  const share = base.map((c, k) => count[k] ? c * (k ? 1.25 : 1) / count[k] : 1);
  // 세 종류(0 돌풍 · 1 낙뢰 · 2 바위)를 비율대로 고르게 섞음
  const total = count[0] + count[1] + count[2], used = [0, 0, 0], queue: number[] = [];
  for (let i = 0; i < total; i++) {
    const lag = (k: number) => used[k] < count[k] ? count[k] * (i + 1) / total - used[k] : -Infinity;
    const k = [2, 1, 0].reduce((best, v) => lag(v) > lag(best) ? v : best);
    used[k]++; queue.push(k);
  }
  const first = Math.min(8, total), last = Math.min(total - first, Math.max(3, Math.round((total - first) * 0.42))), mid = total - first - last;
  /** 진 안의 적: 정예·보스 우선, 그다음 주변에 적이 많이 몰린 순 */
  const packed = () => {
    const list = insideFoot(s, x0, y0, R).filter(f => !f.getData('prop'));
    const crowd = new Map(list.map(f => [f, list.filter(g => Math.abs(g.x - f.x) < 60 && Math.abs(footY(g) - footY(f)) < 45).length]));
    const boss = (f: Sprite) => Number(f === s.boss || !!f.getData('elite'));
    return list.sort((a, b) => boss(b) - boss(a) || crowd.get(b)! - crowd.get(a)!);
  };
  const size = Math.min(1.25, scale), r = 108 * scale;
  const shatter = (x: number, y: number) => pfx(s, 'hw_dirt', x, y, { w: Math.min(92, R * 0.42), ms: 420, alpha: 0.72, depth: DEPTH_GROUND_FX + 0.22 });
  const blast = (kind: number, wave: number, j: number, x: number, y: number) => {
    /** 터지는 순간의 판정 */
    const strike = () => { for (const f of insideFoot(s, x, y, r)) hit(s, f, dmg * 0.95 * share[kind], 'bagua_array'); };
    if (kind === 0) {
      pfx(s, wave === 1 ? 'tornado_jade' : 'vortex_jade', x, y, { w: r, ms: 420, ...veil(s, x, y, depthAt(y), 0.85) });
      scatter(s, x, y, [0x58e8b0, 0xffd966, 0xd8fff0], 8, r, 300);
      sfx('wind_kick'); s.cameras.main.shake(70, 0.0025);
      strike();
    } else if (kind === 1) {
      bolt(s, x, y, 0.4, 0.75, 'thunder', { boltTint: 0x70f4d0, ringTint: 0x58e8b0, sparkColor: 0xd8fff0 });
      shatter(x, y);
      s.later(0.08, () => {
        scatter(s, x, y - 8, [0xffd966, 0xfff0b8, 0x8ae8d8], j % 2 ? 4 : 7, 50 * size, 260);
        s.cameras.main.shake(70, 0.0028);
        strike();
      });
    } else {
      pfx(s, 'bagua_spike', x, y, { w: 112 * size, ms: 720, depth: depthAt(y) + 0.01, alpha: 1 });
      shatter(x, y);
      s.later(0.11, () => {
        debris(s, x, y, 5, 44 * size, [0x263446, 0x475c70, 0xd8c26a]);
        sfx('break'); s.cameras.main.shake(90, 0.0028);
        strike();
      });
    }
  };
  /** 방위 각(위에서 시작해 시계 방향)과 거리 비율 → 바닥 좌표 */
  const spot = (a: number, q: number) => ({ x: x0 + Math.cos(a) * R * q, y: y0 + Math.sin(a) * R * q * GROUND_SQUASH });
  // 1파: 0.28초부터 0.044초 간격으로 외곽 8방위
  queue.slice(0, first).forEach((kind, j) => s.later(0.28 + j * 0.044, () => {
    const p = spot(-Math.PI / 2 + j * Math.PI / 4, 0.8);
    blast(kind, 0, j, p.x, p.y);
  }));
  // 2파: 0.78초부터. 짝수는 적 밀집 지점, 홀수는 안쪽으로 감겨드는 나선
  const step = Phaser.Math.Clamp(0.4 / Math.max(1, mid - 1), 0.038, 0.048);
  queue.slice(first, first + mid).forEach((kind, j) => s.later(0.78 + j * step, () => {
    const marks = j % 2 ? [] : packed(), m = marks[(j >> 1) % Math.max(1, marks.length)];
    const p = m ? { x: m.x, y: footY(m) } : spot(j * Math.PI / 3, 0.55 - 0.35 * j / Math.max(1, mid));
    blast(kind, 1, j, p.x, p.y);
  }));
  // 3파: 1.36초에 바위 동시 솟구침 → 집중 낙뢰 → 돌풍 마무리. 첫 타는 중심, 이후는 적 위치
  const finale = queue.slice(first + mid).sort((a, b) => b - a), rocks = finale.filter(k => k === 2).length;
  finale.forEach((kind, j) => {
    const at = kind === 2 ? 1.36 : 1.44 + (j - rocks) * 0.042 + (kind === 0 ? 0.04 : 0);
    s.later(at, () => {
      const marks = j ? packed() : [], m = marks[(j - 1) % Math.max(1, marks.length)];
      const p = m ? { x: m.x, y: footY(m) } : spot(j * 2.39996, j ? 0.3 : 0);
      blast(kind, 2, j, p.x, p.y);
    });
  });
}

/** 혼원벽력도: 0.25초 기 모으기(이동 가능) → 전방 단발 강타 → 연쇄 낙뢰. 레벨이 오를수록 위력·범위·낙뢰 수 증가 */
export function thunderBlade(s: Battle, dmg: number, scale: number, bolts: number, dir: number, x: number, y: number, level: number) {
  const tier = level >= 6 ? 2 : level >= 3 ? 1 : 0, mult = MERGES.find(m => m.id === 'thunder_blade')!.slam![tier];
  const R = radiusOf('thunder_blade') * scale * [1, 1.04, 1.08][tier], flip = Math.cos(dir) < 0, side = flip ? -1 : 1;
  // 대도는 확대하지 않고 네이티브 비율(0.95~1.15)로만 출력
  const z = Phaser.Math.Clamp(scale, 1, 1.15) * [1, 1.05, 1.12][tier], cap = (k: number) => Math.min(1.3, k * z);
  const CHARGE = 0.31; // 0.22초 치켜듦 + 0.09초 내려찍기
  // 조준 지점은 주인공 기준 상대 위치로 잡아, 기를 모으며 이동해도 전방이 유지됨
  const dx = x - s.hero.x, dy = y - (s.hero.y + HERO_FOOT);

  // 1) 기 모으기: 황금·적동 도트가 주인공에게 빨려 듦
  sfx('hw_charge');
  for (let i = 0; i < 36; i++) s.later(i * 0.14 / 36, () => {
    const a = i * 2.39996, d = Phaser.Math.Between(34, 62), size = 2 + i % 2;
    const sx = s.hero.x + Math.cos(a) * d, sy = s.hero.y + Math.sin(a) * d * GROUND_SQUASH;
    const p = take(s, 'px', () => s.add.rectangle(sx, sy, size, size, [0xffc830, 0xc0703a, 0xfff0b8][i % 3]).setDepth(7.1));
    if (!p) return;
    const t = { v: 0 };
    s.tweens.add({ targets: t, v: 1, duration: 90, ease: 'Quad.easeIn',
      onUpdate: () => p.setPosition(Phaser.Math.Linear(sx, s.hero.x, t.v), Phaser.Math.Linear(sy, s.hero.y, t.v)),
      onComplete: () => p.destroy() });
  });

  s.later(0.02, () => pfx(s, 'hw_ripple', s.hero.x, s.hero.y + HERO_FOOT, { w: 120, ms: 360, alpha: 0.62, depth: DEPTH_GROUND_FX + 0.15 }));

  dadao(s, flip, CHARGE);

  // 2) 단발 일격
  s.later(CHARGE, () => {
    const p = { x: s.hero.x + dx, y: s.hero.y + HERO_FOOT + dy };
    s.swing(dir); sfx('hw_slam');
    s.stopT = Math.max(s.stopT, 0.07); s.cameras.main.shake(260, 0.014);
    pfx(s, 'hw_landing', s.hero.x, s.hero.y + HERO_FOOT, { w: 148, ms: 360, alpha: 0.82, depth: DEPTH_GROUND_FX + 0.25 });
    // 피해 범위 장판: 0.14초 확장 → 낙뢰가 끝나면 페이드아웃
    const disc = s.add.graphics().fillStyle(0xd89030, 0.10).fillCircle(0, 0, R)
      .lineStyle(2, 0xffd35a, 0.65).strokeCircle(0, 0, R).lineStyle(1, 0xfff0b8, 0.45).strokeCircle(0, 0, R - 5);
    const zone = s.add.container(p.x, p.y, [disc]).setScale(0.2, 0.2 * GROUND_SQUASH).setDepth(DEPTH_GROUND_FX + 0.05);
    s.tweens.add({ targets: zone, scaleX: 1, scaleY: GROUND_SQUASH, duration: 140, ease: 'Quad.easeOut' });
    s.later(0.15 + bolts * 0.045, () => fade(s, zone, 250));
    // 검압: 조준 방향을 가로지르는 넓은 선 + 전방으로 뻗는 예리한 선
    const across = Math.atan2(Math.cos(dir) * GROUND_SQUASH, -Math.sin(dir)), ahead = Math.atan2(Math.sin(dir) * GROUND_SQUASH, Math.cos(dir));
    const EDGE = [[6, 0xb86a20, 0.75], [3, 0xffd35a, 0.95], [1.2, 0xffffff, 1]];
    cleaveLine(s, p.x, p.y, across, R * 1.9, EDGE, { hold: 80, depth: DEPTH_GROUND_FX + 0.45 });
    cleaveLine(s, p.x + Math.cos(dir) * R * 0.35, p.y + Math.sin(dir) * R * 0.35 * GROUND_SQUASH, ahead, R * 1.6, EDGE, { peak: 0.3, hold: 80, depth: DEPTH_GROUND_FX + 0.45 });
    // 중심 착탄: 메테오 폭발 + 벽력 파열을 같은 순간에 겹침
    pfx(s, 'hw_meteor', p.x, p.y, { w: Math.min(240, R * 1.45), ms: 520, ...veil(s, p.x, p.y, 7.12, 0.9) });
    pfx(s, 'thunder_clap', p.x, p.y, { w: Math.min(226, R * 1.35), ms: 340, ...veil(s, p.x, p.y, 7.15, 0.68) });
    debris(s, p.x, p.y, 20, R);
    for (const f of insideFoot(s, p.x, p.y, R)) hit(s, f, dmg * mult, 'thunder_blade');

    // 3) 연쇄 낙뢰: 첫 발은 중심 부근, 나머지는 360°를 등분한 섹터에 한 발씩 (안/바깥 링 교대)
    const n = bolts - 1, order = Phaser.Utils.Array.Shuffle(Array.from({ length: n }, (_, i) => i));
    const spots = [[0.08, dir + Phaser.Math.FloatBetween(-0.6, 0.6)], ...order.map(i => [
      i % 2 ? Phaser.Math.FloatBetween(0.70, 0.86) : Phaser.Math.FloatBetween(0.42, 0.56),
      dir + (i + 0.5) * Math.PI * 2 / n + Phaser.Math.FloatBetween(-0.25, 0.25),
    ])];
    for (let j = 0; j < bolts; j++) s.later(0.09 + j * 0.045, () => {
      const [q, at] = spots[j], bx = p.x + Math.cos(at) * q * R, by = p.y + Math.sin(at) * q * R * GROUND_SQUASH;
      const k = 1 + (j % 3) * 0.1;
      s.cameras.main.shake(60, 0.006);
      bolt(s, bx, by, 0.4, 0.75, 'hw_bolt', { boltTint: 0xffd35a, ringTint: 0xffb830, sparkColor: 0xfff0b8, scale: k });
      pfx(s, 'hw_dirt', bx, by, { w: Math.min(115, R * 0.68), ms: 420, flip: !!(j % 2), alpha: 0.86, depth: DEPTH_GROUND_FX + 0.28 });
      scatter(s, bx, by - 8, [0xfff0b8, 0xffc830, 0xffffff], 4, 60, 260);
      for (const f of insideFoot(s, bx, by, R * 0.48)) hit(s, f, dmg * 0.28, 'thunder_blade');
    });
    // 낙뢰가 끝난 뒤에 밀어내야 연쇄 타격이 빗나가지 않음
    s.later(0.13 + bolts * 0.045, () => {
      for (const f of insideFoot(s, p.x, p.y, R)) { const a = Math.atan2(footY(f) - p.y, f.x - p.x); knock(f, Math.cos(a), Math.sin(a), 0.14, 210); }
    });
  });
}

/** 대도 원본 도트에서 손잡이 끝(피벗)과 칼끝까지의 길이를 한 번만 측정 */
let dadaoShape: { px: number; py: number; len: number } | undefined;
function measureDadao(s: Battle, axis: number) {
  if (dadaoShape) return dadaoShape;
  const key = 'vfx_thunder_dadao', c = Math.cos(axis), v = Math.sin(axis), gx = 35, gy = 43;
  let lo = 0, hi = 0;
  for (let y = 0; y < 240; y += 2) for (let x = 0; x < 240; x += 2) {
    if ((s.textures.getPixelAlpha(x, y, key) ?? 0) < 128) continue;
    const t = (x - gx) * c + (y - gy) * v, side = Math.abs((y - gy) * c - (x - gx) * v);
    if (t < lo && side < 14) lo = t;
    hi = Math.max(hi, t);
  }
  return dadaoShape = { px: (gx + c * lo) / 240, py: (gy + v * lo) / 240, len: Math.max(60, hi - lo) };
}

/** 강기 대도: 손에 쥔 채 치켜듦 → 칼자루 끝을 축으로 내려찍기(착탄 = charge) → 0.12초에 기운으로 흩어짐 */
function dadao(s: Battle, flip: boolean, charge: number) {
  if (!s.textures.exists('vfx_thunder_dadao')) return;
  const AXIS = Phaser.Math.DegToRad(38.6), SWING = 0.09, rad = Phaser.Math.DegToRad, side = flip ? -1 : 1;
  const { px: PX, py: PY, len } = measureDadao(s, AXIS);
  // 칼 전체 길이 = 캐릭터 키의 약 1.55배
  const size = s.hero.displayHeight * 1.55 / len;
  const turn = (a: number) => side * (a - AXIS);
  const sword = s.add.image(0, 0, 'vfx_thunder_dadao').setOrigin(flip ? 1 - PX : PX, PY).setFlipX(flip).setScale(size).setAlpha(0.3).setDepth(7.4);
  const st = { a: rad(-55) };
  const hand = () => ({ x: s.hero.x + side * 5, y: s.hero.y + 3 });
  /** 칼끝 방향 q(0 손잡이 ~ 1 칼끝) 지점 */
  const along = (q: number) => { const h = hand(), d = len * size * q; return { x: h.x + side * Math.cos(st.a) * d, y: h.y + Math.sin(st.a) * d }; };
  const place = () => { const h = hand(); sword.setPosition(h.x, h.y).setRotation(turn(st.a)); };
  place();
  const raise = (charge - SWING) * 1000;
  s.tweens.add({ targets: sword, alpha: 1, duration: raise * 0.6 });
  s.tweens.add({ targets: st, a: rad(-122), duration: raise, ease: 'Sine.easeOut', onUpdate: place });
  // 칼날 주위에 응축되는 황금 기운과 짧은 번개 불꽃
  for (let i = 0; i < 6; i++) s.later(i * (charge - SWING) / 6, () => {
    const p = along(0.35 + (i % 3) * 0.28);
    const g = take(s, 'ult', () => s.add.graphics().setPosition(p.x, p.y).setDepth(7.42));
    if (!g) return;
    const pts = [[0, 0], [5, -3], [3, 2], [10, 0]].map(([a, b]) => new Phaser.Math.Vector2(a, b));
    g.lineStyle(1.5, 0xffd35a, 1).strokePoints(pts).setRotation(i * 2.39996);
    s.tweens.add({ targets: g, alpha: 0, duration: 90, onComplete: () => g.destroy() });
    px(s, p.x, p.y, 0xfff0b8, Phaser.Math.Between(-8, 8), -Phaser.Math.Between(4, 14), 180, 2);
  });
  s.later(charge - SWING, () => {
    s.tweens.add({ targets: st, a: rad(35), duration: SWING * 1000, ease: 'Quad.easeIn', onUpdate: place,
      onComplete: () => {
        st.a = rad(35); place();
        const from = flip ? Math.PI - rad(35) : rad(-122), to = flip ? Math.PI + rad(122) : rad(35), h = hand();
        const arc = s.add.graphics().setPosition(h.x, h.y).setDepth(7.33);
        for (const [w, color, r] of [[5, 0xa04a20, 0.9], [2.5, 0xffb830, 0.95], [1, 0xfff6d0, 1]]) arc.lineStyle(w, color, 0.9).beginPath().arc(0, 0, len * size * r, from, to).strokePath();
        s.tweens.add({ targets: arc, alpha: 0, duration: 160, onComplete: () => arc.destroy() });
        for (let i = 1; i <= 5; i++) { const p = along(i / 5); scatter(s, p.x, p.y, [0xffc830, 0xc0703a, 0xfff0b8], 3, 18, 220); }
        s.tweens.add({ targets: sword, alpha: 0, duration: 120, onComplete: () => sword.destroy() });
      } });
  });
}

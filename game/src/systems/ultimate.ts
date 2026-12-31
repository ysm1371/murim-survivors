import Phaser from 'phaser';
import type Battle from '../scenes/Battle';
import type { Sprite } from '../scenes/Battle';
import { hit } from './damage';
import { sfx } from './audio';
import { FONT, view } from './screen';
import { skin } from './costumes';
import { knock } from './weapons';
import { blossom, burst, crack, debris, flashScreen, ghost, glow, groundSeal, motes, petals, px, scatter, spindle, take } from './vfx';
import MERGES from '../data/merges.json';
import { bodyY, flat, footY, HERO_FOOT, GROUND_SQUASH, FALL_ORIGIN_Y, DEPTH_GROUND_FX } from './ground';

const dist = Phaser.Math.Distance.Between;
/** 태극 기운: 흑빛 · 은백 · 연옥 */
const AURA = [0x1b2234, 0xeef8ff, 0x8ae8d8];
const live = (s: Battle) => ([...s.foes.getChildren()] as Sprite[]).filter(f => f.active && !f.getData('prop'));
const near = (s: Battle, x: number, y: number, r: number) => ([...s.foes.getChildren()] as Sprite[]).filter(f => dist(x, y, f.x, bodyY(f)) <= r + 12);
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
        sfx('taiji_sword', i);
        let t: Sprite | undefined = marks[i], heading = a + (dark ? -0.9 : 0.9), age = 0, step = 0, last = s.time_;
        const fly = () => {
          const dt = s.time_ - last; last = s.time_; age += dt;
          // 표적을 잃거나 배정이 없는 검은 보스로 몰리지 않음 (상한 유지)
          if (!t?.active) t = live(s).filter(f => f !== s.boss).sort((p, q) => dist(o.x, o.y, p.x, bodyY(p)) - dist(o.x, o.y, q.x, bodyY(q)))[0];
          // 적이 하나도 없으면 잠시 직진한 뒤 소멸
          if (!t && age > 1.5) { fade(s, o, 150); return; }
          const speed = 350 + Math.min(900, age * 2200);
          if (t) {
            const tx = t.x, ty = bodyY(t);
            if (dist(o.x, o.y, tx, ty) <= Math.max(18, speed * dt) || age > 2.5) {
              o.destroy();
              scatter(s, tx, ty, [tail, 0xffffff], 3, 18, 200);
              if (i % 4 === 0) burst(s, i % 12 ? 'hit-spark' : 'crit-hit', tx, ty, { scale: i % 12 ? 0.6 : 0.45, tint: dark ? 0xc0a0ff : 0xffffff });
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

/** 우선 타겟: 보스 → 3티어 → 2티어 → 1티어 → 근접 순. maxRange 안에 없으면 전체에서 고름 */
export function priorityTargets(s: Battle, maxRange: number, count: number) {
  const d = (f: Sprite) => dist(s.hero.x, s.hero.y, f.x, bodyY(f));
  const rank = (f: Sprite) => f === s.boss || f.getData('boss') ? 0 : f.getData('eliteTier') ? 4 - f.getData('eliteTier') : 4;
  const all = live(s), inRange = all.filter(f => d(f) <= maxRange);
  return (inRange.length ? inRange : all).sort((a, b) => rank(a) - rank(b) || d(a) - d(b)).slice(0, count);
}

const insideFoot = (s: Battle, x: number, fy: number, r: number) => ([...s.foes.getChildren()] as Sprite[]).filter(f => f.active && dist(x, fy, f.x, footY(f)) <= r + 12);
const PETALS = [0xff80b0, 0xffc0d8, 0xff3878];
/** 기본 반경은 merges.json 값을 사용 */
const radiusOf = (id: string) => MERGES.find(m => m.id === id)!.radius!;
/** 발밑에서 반지름 r까지 퍼지는 납작한 불길 충격파 (규칙 B) */
const shock = (s: Battle, x: number, fy: number, r: number, color: number, ms = 480) => {
  const e = glow(s, 'fire-ring', x, fy, color, { flat: true, scale: r * 0.7 / 188, from: 6, speed: 1.8, ms });
  if (e) s.tweens.add({ targets: e, scaleX: r * 2 / 188, scaleY: r * 2 / 188 * GROUND_SQUASH, duration: ms * 0.6, ease: 'Cubic.easeOut' });
};
/** 낙하형 시트를 착지점(발밑)에 맞춰 1회 재생 */
const fall = (s: Battle, name: 'lightning-strike' | 'flame-pillar' | 'smite', x: number, fy: number, color: number, sx: number, sy: number, depth = 7.2) =>
  glow(s, name, x, fy, color, { sx, sy, speed: 1.7, depth })?.setOrigin(0.5, FALL_ORIGIN_Y);

/** 이십사수매화검법: 매화 광역 개화 → 분홍 그림자 4연참 → 백열 일섬 + 만개 */
export function plum24Swords(s: Battle, dmg: number, scale: number, targetsCount: number) {
  const x0 = s.hero.x, y0 = s.hero.y + HERO_FOOT, R = radiusOf('plum_24_swords') * scale;
  sfx('swish');
  shock(s, x0, y0, R, 0xff4890, 560);
  for (let i = 0; i < 8; i++) s.later(i * 0.022, () => {
    const a = i * Math.PI / 4, d = R * (i % 2 ? 0.45 : 0.72), x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d * GROUND_SQUASH - 10;
    blossom(s, x, y, 17 * scale);
    glow(s, i % 2 ? 'sword-slash' : 'double-slash', x, y, i % 2 ? 0xff3878 : 0xc81450, { scale: 0.8 * scale, rot: a + Math.PI / 2, speed: 1.8 });
  });
  petals(s, x0, y0 - 12, 40, R, PETALS, 620);
  for (const f of insideFoot(s, x0, y0, R)) hit(s, f, dmg * 0.7, 'plum_24_swords');

  const marks = priorityTargets(s, 325 * scale, targetsCount).map(f => ({ f, x: f.x, y: bodyY(f), fy: footY(f) }));
  const track = (m: (typeof marks)[number]) => { if (m.f.active) { m.x = m.f.x; m.y = bodyY(m.f); m.fy = footY(m.f); } };
  marks.forEach((m, i) => {
    const start = 0.14 + (marks.length > 1 ? i * 0.21 / (marks.length - 1) : 0);
    for (let n = 0; n < 4; n++) s.later(start + n * 0.07, () => {
      track(m);
      const side = n % 2 ? 1 : -1, h = s.hero, rot = side * Phaser.Math.DegToRad(35 + n * 6);
      const o = take(s, 'ghost', () => s.add.sprite(m.x + side * 32, m.y + (n < 2 ? -10 : 10), h.texture.key, h.frame.name));
      if (o) { o.setScale(h.scaleX, h.scaleY).setFlipX(side > 0).setTint(0xb84878).setTintMode(Phaser.TintModes.FILL).setAlpha(0.75).setDepth(7.2); fade(s, o, 110); }
      glow(s, n % 2 ? 'sword-slash' : 'heavy-cleave', m.x, m.y, [0xff3878, 0xd01448, 0xff90c0, 0xfff0f6][n], { scale: 0.75 * scale, rot, flip: side < 0, speed: 2, ms: 240 });
      spindle(s, m.x, m.y, rot, 95 * scale, [[10, 0xe01860, 0.85], [4, 0xff90c0, 1], [1.5, 0xffffff, 1]], 100);
      petals(s, m.x, m.y, 2, 34);
      if (m.f.active) hit(s, m.f, dmg * 0.55, 'plum_24_swords');
    });
  });

  s.later(0.64, () => {
    sfx('crit'); s.cameras.main.shake(160, 0.007); flashScreen(s, 0xffd8ec);
    const aim = s.face.angle();
    const spots = marks.length ? marks : [{ f: undefined, x: s.hero.x + Math.cos(aim) * 138, y: s.hero.y + Math.sin(aim) * 138, fy: s.hero.y + HERO_FOOT + Math.sin(aim) * 138 }];
    for (const m of spots) {
      if (m.f?.active) { m.x = m.f.x; m.y = bodyY(m.f); m.fy = footY(m.f); }
      const B = 90 * scale, rot = Math.atan2(m.y - s.hero.y, m.x - s.hero.x);
      spindle(s, m.x, m.y, rot, 250 * scale, [[22, 0xe01860, 0.85], [10, 0xff90c0, 1], [4, 0xffffff, 1]], 200);
      glow(s, 'heavy-cleave', m.x, m.y, 0xff4890, { scale: 1.5 * scale, rot, speed: 1.8, ms: 320 });
      glow(s, 'crit-hit', m.x, m.y, 0xffffff, { scale: 0.7 * scale, speed: 1.6 });
      blossom(s, m.x, m.y, 40 * scale);
      shock(s, m.x, m.fy, B, 0xff80b0, 420);
      petals(s, m.x, m.y, 16, B * 1.3, PETALS, 620);
      for (const f of insideFoot(s, m.x, m.fy, B)) hit(s, f, dmg * 1.45, 'plum_24_swords');
    }
  });
}

/** 제왕검형: 창천청·왕금 2중 위압 역장 → 하늘에서 내리꽂는 제왕 검기 */
export function emperorSword(s: Battle, dmg: number, scale: number, slashCount: number) {
  const x0 = s.hero.x, y0 = s.hero.y + HERO_FOOT, R = radiusOf('emperor_sword') * scale;
  sfx('boss');
  shock(s, x0, y0, R, 0x38a8ff, 650);
  s.later(0.1, () => shock(s, x0, y0, R * 0.82, 0xffc83a, 580));
  // 왕금 룬 기류(바깥)와 창천 문양(안)이 반대로 돎
  for (const [tex, diam, color, turn] of [['vfx_lotus_seal', R * 2.05, 0xffd050, 1.8], ['vfx_taiji_field', R * 1.4, 0x48b8ff, -2.4]] as const) {
    const seal = groundSeal(s, tex, x0, y0, diam, 0.6, turn, 1500);
    seal.img.setTint(color).setBlendMode('ADD');
    s.later(1.1, () => fade(s, seal.c, 300));
  }
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, x = x0 + Math.cos(a) * R * 0.93, y = y0 + Math.sin(a) * R * 0.93 * GROUND_SQUASH;
    const rune = take(s, 'ult', () => s.add.rectangle(x, y, 6, 6, i % 2 ? 0xffd966 : 0xfff4c0).setAngle(45).setBlendMode('ADD').setDepth(DEPTH_GROUND_FX + 0.1));
    if (rune) s.tweens.add({ targets: rune, angle: 225, scale: { from: 1.6, to: 0.6 }, alpha: { from: 1, to: 0 }, duration: 1300, onComplete: () => rune.destroy() });
  }
  for (let i = 0; i < 6; i++) s.later(i * 0.14, () => motes(s, x0, y0, R * 0.85, [0x58c4ff, 0xffd966, 0xe8f8ff], 10, 55));
  for (const f of insideFoot(s, x0, y0, R)) { if (!f.getData('prop')) f.setData('chill', 2.5); hit(s, f, dmg * 0.65, 'emperor_sword'); }

  for (let i = 0; i < slashCount; i++) s.later(0.22 + i * 0.11, () => {
    const list = priorityTargets(s, 325 * scale, slashCount);
    if (!list.length) return;
    const strong = list.filter(f => f === s.boss || f.getData('boss') || f.getData('elite'));
    const pool = strong.length ? strong : list;
    const t = i < list.length ? list[i] : pool[(i - list.length) % pool.length];
    const x = t.x, y = bodyY(t), fy = footY(t), rot = Phaser.Math.DegToRad(i % 2 ? -40 : 40), len = 350 * scale, w = 42 * scale;
    // 상공에서 떨어지는 거대 제왕검
    const blades = ([[1.25, 0x1880e8], [1, 0xffc83a], [0.55, 0xffffff]] as const).flatMap(([k, color], n) => {
      const o = take(s, 'ult', () => s.add.image(x, fy - 280, 'sword_flying'));
      if (!o) return [];
      o.setDisplaySize(190 * scale * k, 72 * scale * k).setOrigin(1, 0.5).setRotation(Math.PI / 2).setTint(color).setTintMode(Phaser.TintModes.FILL).setBlendMode('ADD').setDepth(7.4 + n * 0.01);
      s.tweens.add({ targets: o, y: fy, duration: 85, ease: 'Quad.easeIn', onComplete: () => s.tweens.add({ targets: o, alpha: 0, delay: 70, duration: 160, onComplete: () => o.destroy() }) });
      return [o];
    });
    if (blades.length) sfx('swing');
    s.later(0.085, () => {
      fall(s, 'smite', x, fy, 0xffd050, 1.2 * scale, 1.7 * scale, 7.1);
      fall(s, 'lightning-strike', x, fy, 0x58c4ff, 0.9 * scale, 1.2 * scale);
      glow(s, 'heavy-cleave', x, y, 0x48b8ff, { scale: 2.3 * scale, rot, speed: 1.8, ms: 320 });
      glow(s, 'heavy-cleave', x, y, 0xffe680, { scale: 1.7 * scale, rot, speed: 1.8, ms: 300, depth: 7.25 });
      spindle(s, x, y, rot, len, [[w, 0x2890ff, 0.8], [w * 0.45, 0xffd050, 0.95], [w * 0.16, 0xffffff, 1]], 180);
      glow(s, 'ground-slam', x, fy, 0xffc83a, { flat: true, scale: scale * 0.75, from: 2, speed: 2, ms: 480 });
      shock(s, x, fy, 100 * scale, i % 2 ? 0x58c4ff : 0xffd966, 420);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        glow(s, 'chain-lightning', x, fy, k % 2 ? 0x8fd8ff : 0xffe680, { sx: 0.62 * scale, sy: 0.55, rot: Math.atan2(Math.sin(a) * GROUND_SQUASH, Math.cos(a)), speed: 1.7, ms: 300 });
      }
      scatter(s, x, y, [0xffe680, 0x48b8ff, 0xffffff], 10, 60 * scale, 320);
      sfx('thunder'); s.stopT = Math.max(s.stopT, 0.035); s.cameras.main.shake(150, 0.008);
      const c = Math.cos(rot), v = Math.sin(rot);
      for (const f of [...s.foes.getChildren()] as Sprite[]) {
        const dx = f.x - x, dy = bodyY(f) - y;
        if (f.active && Math.abs(dx * c + dy * v) <= len / 2 + 12 && Math.abs(dy * c - dx * v) <= w / 2 + 12) hit(s, f, dmg * 1.35, 'emperor_sword');
      }
    });
  });
}

/** 팔괘 진법: 안쪽(음양·괘선)과 바깥(8방위 빛 문양)이 반대로 회전 */
function baguaSeal(s: Battle, x: number, y: number, R: number) {
  const octagon = (g: Phaser.GameObjects.Graphics, r: number, width: number, color: number, alpha: number) =>
    g.lineStyle(width, color, alpha).strokePoints(Array.from({ length: 8 }, (_, i) => new Phaser.Math.Vector2(Math.cos(i * Math.PI / 4) * r, Math.sin(i * Math.PI / 4) * r)), true, true);
  const inner = s.add.graphics(), outer = s.add.graphics().setBlendMode('ADD');
  // 음양
  const q = R * 0.26;
  inner.fillStyle(0x0c5848, 0.55).fillCircle(0, 0, q).fillStyle(0xffe6a0, 0.6).slice(0, 0, q, -Math.PI / 2, Math.PI / 2).fillPath()
    .fillCircle(0, q / 2, q / 2).fillStyle(0x0c5848, 0.85).fillCircle(0, -q / 2, q / 2).fillCircle(0, q / 2, q / 7).fillStyle(0xffe6a0, 0.9).fillCircle(0, -q / 2, q / 7);
  octagon(inner, q * 1.12, 2, 0xffd966, 0.9);
  // 팔괘: 방위마다 양효(이어짐)·음효(끊김) 3줄
  [7, 6, 5, 4, 0, 1, 2, 3].forEach((bits, i) => {
    const a = (i + 0.5) * Math.PI / 4, c = Math.cos(a), v = Math.sin(a), half = R * 0.11;
    [0.4, 0.48, 0.56].forEach((k, row) => {
      for (const [from, to] of (bits >> row & 1 ? [[-1, 1]] : [[-1, -0.2], [0.2, 1]])) {
        inner.lineStyle(3, 0xffd966, 0.9).lineBetween(c * R * k - v * half * from, v * R * k + c * half * from, c * R * k - v * half * to, v * R * k + c * half * to);
      }
    });
  });
  octagon(outer, R, 8, 0x28c898, 0.3); octagon(outer, R, 2.5, 0x8affd8, 0.95); octagon(outer, R * 0.72, 2, 0xffd966, 0.85);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, ox = Math.cos(a) * R * 0.86, oy = Math.sin(a) * R * 0.86;
    outer.fillStyle(0x38e8b0, 0.3).fillCircle(ox, oy, R * 0.1).fillStyle(0xffe680, 0.95)
      .fillPoints([[0, -8], [5, 0], [0, 8], [-5, 0]].map(([a2, b]) => new Phaser.Math.Vector2(ox + a2, oy + b)), true).fillStyle(0xffffff, 1).fillCircle(ox, oy, 2);
  }
  const taijiImg = s.add.image(0, 0, 'vfx_taiji_field').setTint(0x48e8b8).setAlpha(0.3).setBlendMode('ADD');
  taijiImg.setScale(R * 1.9 / taijiImg.width);
  // 납작한 컨테이너 안의 자식만 회전 (규칙 B)
  const seal = s.add.container(x, y, [taijiImg, inner, outer]).setDepth(DEPTH_GROUND_FX).setScale(0.3, 0.3 * GROUND_SQUASH);
  s.tweens.add({ targets: seal, scaleX: 1, scaleY: GROUND_SQUASH, duration: 200, ease: 'Cubic.easeOut' });
  s.tweens.add({ targets: [inner, taijiImg], rotation: -Math.PI / 3, duration: 1650 });
  s.tweens.add({ targets: outer, rotation: Math.PI / 4, duration: 1650 });
  s.later(1.4, () => fade(s, seal, 250));
}

/** 기문팔괘진: 2중 회전 진법(1.4초, 초기 피해·둔화) → 8방위 연쇄 뇌전 폭격 */
export function baguaArray(s: Battle, dmg: number, scale: number, blasts: number) {
  const R = radiusOf('bagua_array') * scale, h = s.hero, d = (f: Sprite) => dist(h.x, h.y, f.x, bodyY(f));
  // 자동: 사거리 안 가장 가까운 적 발밑, 없거나 수동이면 주인공 발밑
  const t = s.controls.manual ? undefined : live(s).filter(f => d(f) <= 240 * scale).sort((a, b) => d(a) - d(b))[0];
  const x0 = t ? t.x : h.x, y0 = t ? footY(t) : h.y + HERO_FOOT;
  baguaSeal(s, x0, y0, R);
  shock(s, x0, y0, R, 0x48e8b8, 520);
  for (const f of insideFoot(s, x0, y0, R)) { if (!f.getData('prop')) f.setData('chill', 2.5); hit(s, f, dmg * 0.4, 'bagua_array'); }

  // 마주 보는 방위부터 번갈아, 바깥·안쪽을 섞어 폭격
  const ORDER = [0, 4, 2, 6, 1, 5, 3, 7];
  for (let i = 0; i < blasts; i++) s.later(0.15 + i * 0.12, () => {
    const a = ORDER[i % 8] * Math.PI / 4, d2 = R * (i % 2 ? 0.35 : 0.75), r = 84 * scale;
    const x = x0 + Math.cos(a) * d2, y = y0 + Math.sin(a) * d2 * GROUND_SQUASH;
    fall(s, 'lightning-strike', x, y, i % 2 ? 0xffd966 : 0x58f0d0, r / 70, r / 75);
    fall(s, 'lightning-strike', x, y, 0xffffff, r / 170, r / 80, 7.25);
    shock(s, x, y, r, i % 2 ? 0x58e8b0 : 0xffe680, 400);
    crack(s, x, y, r * 0.55, 0x0c3830, 0x8affd8, 250);
    // 타오르며 솟는 부적
    for (let k = 0; k < 4; k++) {
      const px0 = x + Phaser.Math.Between(-r, r) * 0.6, py0 = y + Phaser.Math.Between(-r, r) * 0.35;
      const paper = take(s, 'ult', () => s.add.image(px0, py0, 'proj_talisman').setDepth(7.15).setAngle(Phaser.Math.Between(-90, 90)));
      if (paper) s.tweens.add({ targets: paper, y: py0 - Phaser.Math.Between(26, 52), angle: paper.angle + 160, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => paper.destroy() });
      motes(s, px0, py0, 6, [0xff9830, 0xffe680], 2, 36);
    }
    scatter(s, x, y, [0x58e8b0, 0xffd966, 0xffffff], 8, r, 300);
    sfx('thunder'); s.cameras.main.shake(70, 0.0035);
    for (const f of insideFoot(s, x, y, r)) hit(s, f, dmg * 0.95, 'bagua_array');
  });
}

/** 혼원벽력도의 도신: 끝(0, 0)이 아래를 향한 대도. 적동 외곽 → 황금 → 백열 날 */
function greatDao(s: Battle, x: number, y: number, k: number) {
  const g = s.add.graphics().setPosition(x, y).setDepth(7.45);
  const shape = (pts: number[][], color: number, alpha: number) => g.fillStyle(color, alpha).fillPoints(pts.map(([a, b]) => new Phaser.Math.Vector2(a * k, b * k)), true);
  shape([[0, 4], [-30, -38], [-26, -130], [-12, -158], [13, -158], [16, -70], [13, -24]], 0x7a2c08, 0.95);
  shape([[0, -4], [-22, -40], [-19, -128], [-8, -150], [8, -150], [10, -70], [8, -24]], 0xf09820, 1);
  shape([[0, -8], [-20, -42], [-17, -126], [-11, -140], [-9, -60]], 0xfff4c0, 1);
  shape([[-22, -158], [22, -158], [22, -168], [-22, -168]], 0xffd050, 1);
  shape([[-5, -168], [5, -168], [5, -205], [-5, -205]], 0x8a3410, 1);
  return g;
}

/** 혼원벽력도: 대상 발밑(x, y)에 대도 낙하(0.13초) → 지면 분쇄·적동 뇌화(1~3회)·강넉백 */
export function thunderBlade(s: Battle, dmg: number, scale: number, waves: number, dir: number, x: number, y: number) {
  s.swing(dir); sfx('swing');
  const R = radiusOf('thunder_blade') * scale, k = scale;
  const dao = greatDao(s, x, y - 230 * k, k);
  const arc = take(s, 'ult', () => s.add.image(x, y - 280 * k, 'vfx_slash'));
  if (arc) {
    arc.setDisplaySize(150 * k, 190 * k).setRotation(Math.PI / 2).setTint(0xffb030).setTintMode(Phaser.TintModes.FILL).setBlendMode('ADD').setDepth(7.4);
    s.tweens.add({ targets: arc, y: y - 50 * k, duration: 130, ease: 'Quad.easeIn', onComplete: () => fade(s, arc, 150) });
  }
  s.tweens.add({ targets: dao, y, duration: 130, ease: 'Quad.easeIn', onComplete: () => s.tweens.add({ targets: dao, alpha: 0, delay: 130, duration: 180, onComplete: () => dao.destroy() }) });
  s.later(0.13, () => {
    sfx('thunder_big'); s.stopT = Math.max(s.stopT, 0.04); s.cameras.main.shake(200, 0.01);
    crack(s, x, y, R, 0x2a1004, 0xffa030, 800);
    glow(s, 'ground-slam', x, y, 0xffa838, { flat: true, scale: R / 120, from: 2, speed: 1.8, ms: 560 });
    glow(s, 'heavy-cleave', x, y - 34 * k, 0xffe070, { scale: 1.5 * k, rot: Math.PI / 2, speed: 2, ms: 280, depth: 7.35 });
    fall(s, 'flame-pillar', x, y, 0xe05818, 1.1 * k, 1.05 * k, 7);
    fall(s, 'lightning-strike', x, y, 0xffc850, 1.2 * k, k);
    for (const side of [-1, 1]) fall(s, 'lightning-strike', x + side * R * 0.5, y + 6, 0xd86820, 0.6 * k, 0.55 * k);
    debris(s, x, y, 22, R * 1.1);
  });
  for (let i = 0; i < waves; i++) s.later(0.13 + i * 0.14, () => {
    shock(s, x, y, R * (1 + i * 0.08), i ? 0xe06820 : 0xffd860, 460);
    scatter(s, x, y, [0xffa020, 0xffe880, 0x8a6a48], 12, R, 340);
    for (const f of insideFoot(s, x, y, R)) {
      const a = Math.atan2(footY(f) - y, f.x - x);
      knock(f, Math.cos(a), Math.sin(a), 0.28, 400);
      hit(s, f, dmg * (i === 0 ? 1.0 : 0.65), 'thunder_blade');
    }
  });
}

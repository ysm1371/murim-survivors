import { COSTUMES, skin, tryOn } from './costumes';
import { SCROLL_MAX } from './scroll';
import { combatStats } from './meta';
import { gauntletBonus } from './relics';
import E from '../data/enemies.json';
import ITEMS from '../data/items.json';
import MERGES from '../data/merges.json';
import SKILLS from '../data/skills.json';
import W from '../data/waves.json';
import STAGES from '../data/stages.json';
import type Battle from '../scenes/Battle';
import { depthAt } from './ground';
import { spawnBoss } from './boss';
import { spawnEnemy, type EnemyType } from './enemies';
import { load } from './save';
import { startStorm } from './stages/icePlains';
import { mode } from './levels';
import { maxOf, passivePower } from './levels';
import L from '../data/levels.json';

/** 수련장 디버그 패널. 저장 데이터는 읽기만 함 */
export function trainingPanel(s: Battle) {
  const box = document.createElement('div'), body = document.createElement('div');
  box.id = 'train'; s.owned = [];
  const el = (tag: string, text: string, parent: HTMLElement) => { const o = document.createElement(tag); o.textContent = text; parent.appendChild(o); return o; };
  const fold = el('button', '접기 ▶', box);
  for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) box.addEventListener(t, e => e.stopPropagation());
  fold.onclick = () => { body.hidden = !body.hidden; fold.textContent = body.hidden ? '◀ 수련' : '접기 ▶'; };
  box.appendChild(body);
  const dps = el('b', '', body);
  const row = () => el('div', '', body);
  const button = (parent: HTMLElement, text: string, fn: (b: HTMLElement) => void) => {
    const b = el('button', text, parent);
    b.onclick = () => { fn(b); b.blur(); };
    return b;
  };

  el('h4', '무공 (눌러서 추가/제거, 무공·합성 Lv 1~8, 심법 Lv 1~5)', body);
  const drop = (id: string) => {
    s.owned = s.owned.filter(o => o.id !== id);
    if (id === 'samjae_array') { s.blades.forEach(b => b.destroy()); s.blades = []; }
    if (id === 'flame_aura') { s.aura?.destroy(); s.aura = undefined; }
  };
  for (const k of [...SKILLS, ...MERGES]) {
    const r = row(), merge = MERGES.find(m => m.id === k.id);
    let level = 1;
    const power = () => 1 + 0.2 * (level - 1);
    const sync = () => {
      const o = s.owned.find(o => o.id === k.id);
      if (o) {
        o.level = Math.min(maxOf(o.id), level); o.power = merge ? L.merge.base + L.merge.per * 2 : power();
        if (merge) o.inherit = Object.fromEntries(merge.mats.filter(id => !SKILLS.find(x => x.id === id)!.act).map(id => [id, passivePower({ level, power: power() })]));
      }
      main.classList.toggle('on', !!o); num.textContent = `${level}`;
    };
    const main = button(r, k.id === 'sky_kick' ? `${k.name} (점프/대시)` : k.name, () => { if (s.owned.some(o => o.id === k.id)) drop(k.id); else s.owned.push({ id: k.id, level, power: 1, cd: 0 }); sync(); });
    button(r, '-', () => { level = Math.max(1, level - 1); sync(); });
    const num = el('span', '1', r);
    button(r, '+', () => { level = Math.min(maxOf(k.id), level + 1); sync(); });
  }

  el('h4', '귀물·신물 고유 효과', body);
  const slots = ['weapon', 'armor', 'glove', 'boots'] as const;
  const relicIds = ['relic_blood_dao', 'relic_dragon_armor', 'relic_flame_gauntlet', 'relic_wind_boots'];
  const reskin = () => { s.heroIdle = skin(`hero_eq_${slots.reduce((m, k, i) => m | (s.uniq[k] || s.relic.has(relicIds[i]) ? 1 << i : 0), 0)}`); };
  for (const slot of slots) {
    const name = [...ITEMS.templates].reverse().find(t => t.slot === slot && t.unique)!.name;
    button(row(), name, b => {
      s.uniq[slot] = !s.uniq[slot]; b.classList.toggle('on', s.uniq[slot]);
      reskin();
    });
  }

  s.relic.clear();
  for (const t of ITEMS.templates.filter(t => 'relic' in t && t.relic)) button(row(), t.name, b => {
    const id = t.unique!, on = !s.relic.has(id);
    if (on) s.relic.add(id); else s.relic.delete(id);
    if (id === 'relic_flame_gauntlet') gauntletBonus(s, on);
    b.classList.toggle('on', on);
    reskin();
  });

  el('h4', '코스튬 즉시 전환 (저장 안 함)', body);
  const wardrobe = row();
  const looks: HTMLElement[] = COSTUMES.map((c, i) => button(wardrobe, ['기본', '정파', '암살자', '마교', '은둔'][i], () => {
    tryOn(c.id);
    Object.assign(s.stats, combatStats()); s.baseArea = s.stats.area;
    if (s.relic.has('relic_flame_gauntlet')) gauntletBonus(s, true);
    s.hp = s.stats.hp; reskin();
    looks.forEach((x, n) => x.classList.toggle('on', n === i));
  }));

  el('h4', '배경 전환', body);
  const bg = row();
  STAGES.forEach((st, i) => button(bg, `${i + 1}지역`, () => { s.scene.stop('ui'); s.scene.restart({ training: true, stage: st.id }); }).classList.toggle('on', s.stage === st.id));

  el('h4', '대상 소환', body);
  const spot = (r: number) => { const a = Math.random() * Math.PI * 2; return [s.hero.x + Math.cos(a) * r, s.hero.y + Math.sin(a) * r] as const; };
  button(row(), '목인장 (DPS 측정)', () => {
    const f = s.add.sprite(s.hero.x + 50, s.hero.y + 22, 'prop_dummy').setOrigin(0.5, 1).setDepth(depthAt(s.hero.y + 22));
    s.foes.add(f);
    f.setData({ type: 'dummy', dummy: true, grounded: true, hp: Infinity, speed: 0, damage: 0, rx: 18, ry: 24, kb: 0, burn: 0, burnDps: 0, burnTick: 0, burnSrc: '', bladeT: 0 });
  });
  const removeBoss = () => { s.boss?.destroy(); s.boss = undefined; s.marks = s.marks.filter(m => m.mob); };
  STAGES.forEach((st, i) => button(row(), `${i + 1}지역 잡몹 10`, () => {
    const waves = W.stages[st.id as keyof typeof W.stages];
    const types = [...new Set(waves.flatMap(w => Object.keys(w.mix)))].filter(t => t in E.types) as EnemyType[];
    const prev = s.stage;
    s.stage = st.id; // 지역 체력 배율 적용
    for (let n = 0; n < 10; n++) spawnEnemy(s, types[n % types.length], ...spot(140 + Math.random() * 60));
    s.stage = prev;
  }));
  for (const st of STAGES) button(row(), `보스: ${(E.bosses as Record<string, { name: string }>)[st.id].name}`, () => { removeBoss(); s.stage = st.id; spawnBoss(s); });
  button(row(), '전부 제거', () => {
    removeBoss(); s.foes.clear(true, true); s.bullets.splice(0).forEach(b => b.o.destroy()); s.queue = []; s.marks = []; s.dpsLog = [];
  });

  el('h4', '편의', body);
  const toggle = (name: string, fn: () => boolean) => button(row(), `${name} OFF`, b => { const on = fn(); b.textContent = `${name} ${on ? 'ON' : 'OFF'}`; b.classList.toggle('on', on); });
  button(row(), '절기 비급 +1', () => { s.scrolls = Math.min(SCROLL_MAX, s.scrolls + 1); });
  toggle('플레이어 무적', () => s.god = !s.god);
  toggle('쿨타임 0.3배', () => { s.cdMult = s.cdMult === 1 ? 0.3 : 1; s.owned.forEach(o => o.cd = 0); s.dashCd = 0; return s.cdMult < 1; });
  toggle('수라 배율', () => mode.sura = !mode.sura);
  let realm = load().realm;
  button(row(), `경지 오라 ${realm}단계 ▶`, b => { realm = realm % 24 + 1; s.setAura(realm); if (s.ice) s.ice.realm = realm; b.textContent = `경지 오라 ${realm}단계 ▶`; });
  if (s.ice) button(row(), '눈보라 발동', () => startStorm(s));
  const leave = (to: string) => () => { s.scene.stop('ui'); s.scene.start(to); };
  // 타이틀 나가기는 설정창에만 둠
  const r = row();
  button(r, '동굴로 돌아가기', leave('cave'));

  document.body.appendChild(box);
  const timer = window.setInterval(() => {
    const now = s.time_;
    s.dpsLog = s.dpsLog.filter(([t]) => now - t <= 5);
    const sum = s.dpsLog.reduce((a, [, d]) => a + d, 0), span = Math.max(1, now - (s.dpsLog[0]?.[0] ?? now));
    dps.textContent = `목인장 DPS ${Math.round(sum / span)} (최근 5초)`;
  }, 250);
  s.events.once('shutdown', () => { tryOn(); clearInterval(timer); box.remove(); });
}

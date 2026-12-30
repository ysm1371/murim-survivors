import D from '../data/game.json';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import ITEMS from '../data/items.json';
import { load, persist } from './save';
import { lvText, maxOf, hitsOf, mergePower, mergeStats, passivePower, totalPower, venomRate } from './levels';
import { cooldownOf, dashCooldown } from './cooldown';
import { buffDuration } from './combat/buffs';
import type Battle from '../scenes/Battle';

export interface Owned { id: string; level: number; power: number; cd: number; tick?: number; lastCast?: number; inherit?: Record<string, number>; extra?: number; boost?: number; reserve?: boolean }
export const hasReserve = (s: Battle) => s.owned.some(o => o.reserve);
export interface Choice { kind: 'merge' | 'up' | 'skill' | 'heal'; id: string; rank: string; mult: number; color: string; extra?: number }
export const needXp = (lv: number) => 5 + lv * 4 + Math.floor(lv * lv * 0.035);
export const nameOf = (id: string) => (SKILLS.find(k => k.id === id) ?? MERGES.find(m => m.id === id))?.name
  ?? (id === 'gear_dragon' ? '청룡비늘갑' : id === 'gear_flame' ? '화운수갑' : undefined)
  ?? ITEMS.templates.find(t => !('relic' in t) && t.unique && `gear_${t.slot}` === id)?.name
  ?? (id === 'beacon' ? '봉화 폭발' : id);
const G = D.growth;

/** 운: 상위 등급일수록 가중치를 더 키움 */
function rollRarity(luck: number) {
  const w = G.rarity.map((x, i) => +x[1] * (1 + luck * i));
  let q = Math.random() * w.reduce((a, b) => a + b, 0);
  const i = Math.max(0, w.findIndex(v => (q -= v) < 0));
  return { i, rank: `${G.rarity[i][0]}`, mult: +G.rarity[i][2], color: `${G.rarity[i][3]}` };
}

const HEAL: Choice = { kind: 'heal', id: '', rank: '', mult: 0, color: '#9aa0a6' };

/** 기초 무공·합성 강화 후보. 서가 영구 밴(banned)과 이번 판 밴(runBanned) 모두 제외 */
function basePool(s: Battle) {
  const isP = (id: string) => SKILLS.some(k => k.id === id && !k.act);
  const main = s.owned.filter(o => !o.reserve); // 슬롯 점유는 일반 9칸만 집계
  const nP = main.filter(o => isP(o.id)).length;
  const full = (id: string) => isP(id) ? nP >= G.passiveSlots : main.length - nP >= G.slots;
  const pool: { id: string; w: number; up?: boolean }[] = SKILLS.filter(k => { const o = s.owned.find(o => o.id === k.id); return !s.banned.has(k.id) && !s.runBanned.has(k.id) && (o ? o.level < maxOf(k.id) : !full(k.id)); })
    .map(k => ({ id: k.id, w: MERGES.some(m => m.mats.includes(k.id) && m.mats.some(id => id !== k.id && s.owned.some(o => o.id === id))) ? G.partnerWeight : 1 }));
  // 완성한 합성 무공도 최대 레벨까지 강화 선택지에 등장
  for (const o of s.owned) if (o.level < maxOf(o.id) && MERGES.some(m => m.id === o.id)) pool.push({ id: o.id, w: 1, up: true });
  return pool;
}

/** 후보 하나를 뽑아(풀에서 제거) 카드로 만듦 */
function drawCard(s: Battle, pool: ReturnType<typeof basePool>): Choice {
  let r = Math.random() * pool.reduce((a, p) => a + p.w, 0);
  const k = pool.splice(pool.findIndex(p => (r -= p.w) < 0), 1)[0];
  const { i, rank, mult, color } = rollRarity(s.stats.luck);
  // 영웅(2) 50%, 전설(3) 확정으로 투사체·영검·추가타 +1
  if (k.up) return { kind: 'up', id: k.id, rank: `${rank} 합성 강화`, mult, color, extra: i >= 3 || (i === 2 && Math.random() < 0.5) ? 1 : 0 };
  return { kind: 'skill', id: k.id, rank, mult, color };
}

/** 밴한 카드 자리를 채울 새 카드 1장. 남은 후보가 없으면 회복 */
export function rollReplacement(s: Battle, excludeIds: Set<string>): Choice {
  const pool = basePool(s).filter(p => !excludeIds.has(p.id));
  return pool.length ? drawCard(s, pool) : { ...HEAL };
}

/** 예비 칸 후보: 미보유 기초 무공·심법 최대 3장. 합성 짝꿍 우대 */
export function rollReserveCandidates(s: Battle): Choice[] {
  const has = (id: string) => s.owned.some(o => o.id === id);
  const pool = SKILLS.filter(k => !s.banned.has(k.id) && !s.runBanned.has(k.id) && !has(k.id))
    .map(k => ({ id: k.id, w: MERGES.some(m => m.mats.includes(k.id) && m.mats.some(id => id !== k.id && has(id))) ? G.partnerWeight * 2 : 1 }));
  const out: Choice[] = [];
  while (out.length < 3 && pool.length) out.push(drawCard(s, pool));
  return out;
}

/** 비급 1개로 예비 칸(1칸)에 장착 */
export function equipReserve(s: Battle, c: Choice): boolean {
  if (hasReserve(s) || s.scrolls < 1 || s.owned.some(o => o.id === c.id)) return false;
  s.scrolls -= 1; s.scrollsUsed += 1;
  s.owned.push({ id: c.id, level: Math.min(maxOf(c.id), 1 + s.plus), power: c.mult + 0.2 * s.plus, cd: 0, reserve: true });
  return true;
}

const isAttack = (id: string) => !SKILLS.some(k => k.id === id && !k.act);
export function canDeleteOwned(s: Battle, id: string): boolean {
  const o = s.owned.find(x => x.id === id);
  if (!o) return false;
  if (o.reserve || !isAttack(id)) return true;
  return s.owned.filter(x => !x.reserve && isAttack(x.id)).length > 1; // 공격 무공 최소 1개 보호
}

/** 비급 1개로 보유 스킬 삭제 + 상시 이펙트·스탯 정리 */
export function deleteOwned(s: Battle, id: string): boolean {
  if (s.scrolls < 1 || !canDeleteOwned(s, id)) return false;
  s.scrolls -= 1; s.scrollsUsed += 1;
  s.owned = s.owned.filter(o => o.id !== id);
  if (MERGES.some(m => m.id === id)) s.completedEvolutions.delete(id);
  if (id === 'samjae_array') { s.blades.forEach(b => b.destroy()); s.blades = []; }
  if (id === 'flame_aura') { s.aura?.destroy(); s.aura = undefined; }
  s.syncFrost();
  return true;
}

/** 삭제 등으로 무효가 된 카드 자리만 교체 */
export function sanitizeChoices(s: Battle, list: Choice[]): Choice[] {
  const next = [...list];
  const hasUlt = MERGES.some(m => m.ultimate && (s.completedEvolutions.has(m.id) || s.owned.some(o => o.id === m.id)));
  next.forEach((c, i) => {
    const m = c.kind === 'merge' ? MERGES.find(m => m.id === c.id) : undefined;
    const bad = c.kind === 'up' ? !s.owned.some(o => o.id === c.id)
      : !!m && (!m.mats.every(id => s.owned.some(o => o.id === id && o.level >= s.mergeLv))
        || s.completedEvolutions.has(m.id) || s.scrolls < (m.scrollCost ?? 0) || !!(m.ultimate && hasUlt));
    if (bad) next[i] = rollReplacement(s, new Set(next.map(x => x.id)));
  });
  return next;
}

/** 합성 결과가 일반 액티브 칸에 들어갈 자리가 있는지 (예비 칸·심법은 칸을 비우지 않음) */
function canFitMerge(s: Battle, m: (typeof MERGES)[number]) {
  const isP = (id: string) => SKILLS.some(k => k.id === id && !k.act);
  const curAct = s.owned.filter(o => !o.reserve && !isP(o.id)).length;
  const freedAct = m.mats.filter(id => { const o = s.owned.find(x => x.id === id); return o && !o.reserve && !isP(id); }).length;
  return curAct - freedAct < G.slots;
}

export function rollChoices(s: Battle): Choice[] {
  // 궁극기는 한 판에 1종만
  const hasUlt = MERGES.some(m => m.ultimate && (s.completedEvolutions.has(m.id) || s.owned.some(o => o.id === m.id)));
  // 합성 조건을 채우면 합성 카드 확정 등장
  const out: Choice[] = MERGES.filter(m => m.mats.every(id => s.owned.some(o => o.id === id && o.level >= s.mergeLv) && !s.completedEvolutions.has(m.id)) && s.scrolls >= (m.scrollCost ?? 0) && !(m.ultimate && hasUlt) && canFitMerge(s, m))
    .slice(0, 3).map(m => ({ kind: 'merge', id: m.id, rank: '합성', mult: 1, color: '#ff9f43' }));
  const pool = basePool(s);
  while (out.length < 3 && pool.length) out.push(drawCard(s, pool));
  if (!out.length) out.push({ ...HEAL });
  return out;
}

const pct = (v: number) => Math.round(v * 100);
function passiveText(id: string, power: number) {
  const v = (SKILLS.find(k => k.id === id)?.value ?? 0) * power;
  if (id === 'light_step') return `이속 +${pct(Math.min(0.4, v))}%\n대시 재사용 -${pct(Math.min(0.5, v * 1.25))}%`;
  if (id === 'iron_shirt') return `받는 피해 -${pct(Math.min(D.player.maxDR, v))}%`;
  if (id === 'blood_siphon') return `처치 흡혈 ${(v * 100).toFixed(1)}%\n(레벨↑ 필요 처치↓)`;
  if (id === 'inner_eye') return `치명타 +${(v * 100).toFixed(1)}%\n치명 피해 +${pct(v * 2.4)}%`;
  if (id === 'lotus_array') return `범위 +${pct(v)}%\n경험치 +${pct(v * 1.25)}%`;
  if (id === 'frost_heart') return `최대 체력 +${pct(Math.min(0.15, v))}%\n둔화 적 피해 +${pct(Math.min(0.3, v * 2))}%`;
  if (id === 'zaha_mind') return `모든 피해 +${pct(Math.min(0.2, v))}%\n정예·보스 피해 +${pct(Math.min(0.28, v * 1.4))}%`;
  if (id === 'ganggi_mind') return `보스 방어무시 +${(Math.min(0.15, v) * 100).toFixed(1)}%\n넉백 거리 +${pct(Math.min(0.6, v * 5))}%`;
  if (id === 'burst_body') return `치명 피해 +${pct(Math.min(0.35, v))}%\n모든 피해 +${pct(Math.min(0.12, v * 0.28))}%`;
  if (id === 'open_gates') return `치명타 +${(Math.min(0.12, v) * 100).toFixed(1)}%\n이속 +${pct(Math.min(0.15, v * 1.2))}%`;
  if (id === 'gale_haste') return `공속 +${pct(v)}%`;
  return `초당 체력 +${v.toFixed(2)}`;
}

export interface Recipe { text: string; color: string }
export interface CardText { title: string; sub: string; desc: string; recipes: Recipe[] }

/** 기초 무공 카드의 합성 안내: 짝꿍 보유 시 금색 ★, 완성한 합성은 (완성) */
export function recipesOf(s: Battle, id: string): Recipe[] {
  return MERGES.filter(m => m.mats.includes(id)).map(m => {
    if (s.completedEvolutions.has(m.id)) return { text: `${m.name}(완성)`, color: '#8fe3a0' };
    const ready = m.mats.some(x => x !== id && s.owned.some(o => o.id === x));
    return ready ? { text: `★${m.name}`, color: '#ffd35a' } : { text: m.name, color: '#c5c8d0' };
  });
}

/** 합성 무공의 실제 전투 수치 (혈기 버프 제외) */
/** 문파·계열 뱃지. 심법은 계열 대신 '심법' */
export const badge = (x: { sect: string; category?: string }) => `[${x.sect} · ${x.category ?? '심법'}]`;

export function mergeNumbers(s: Battle, id: string, o: { level: number; power: number }) {
  const m = MERGES.find(m => m.id === id)!, st = mergeStats(m, o, s.mastery[id]?.hits), k = s.stats.dmg * (s.mastery[id]?.dmg ?? 1);
  const cd = id === 'meteor_flash' ? dashCooldown(s, o, false) : cooldownOf(s, id, o.level, false);
  return { m, st, cd, damage: Math.round(st.damage * (id === 'samjae_array' ? 0.75 : 1) * k), aura: 'auraDamage' in m ? Math.round(m.auraDamage! * o.power * (st.damage / (m.damage * o.power)) * k) : 0 };
}

function upgraded(o: { id: string; level: number; power: number; extra?: number; boost?: number }, c: Choice) {
  return {
    level: Math.min(maxOf(o.id), o.level + 1), power: o.power + 0.15 * (c.mult - 1),
    boost: (o.boost ?? 0) + c.mult - 1, extra: Math.min(2, (o.extra ?? 0) + (c.extra ?? 0)),
  };
}

export function describe(s: Battle, c: Choice): CardText {
  if (c.kind === 'heal') return { title: '회복 호리병', sub: '', desc: '체력 +30', recipes: [] };
  if (c.kind === 'merge') {
    const m = MERGES.find(m => m.id === c.id)!;
    const mats = s.owned.filter(o => m.mats.includes(o.id));
    const act = mats.filter(o => SKILLS.find(k => k.id === o.id)!.act);
    const src = act.length ? act : mats; // 심법 2종 합성은 심법 레벨·희귀도 계승
    const n = mergeNumbers(s, c.id, { level: 1 + s.plus, power: mergePower(src) });
    const fixed = (m as any).fixedCd === true;
    const keep = m.mats.filter(id => !SKILLS.find(k => k.id === id)!.act).map(nameOf);
    const lines = [m.desc, fixed ? `Lv.${1 + s.plus} 지속 ${buffDuration(1 + s.plus)}초 · 고정 재사용 ${m.cooldown}초` : `Lv.${1 + s.plus} 피해 ${n.damage}${'perLevel' in m ? ` · ${m.countName} ${n.st.count}${m.unit}` : ''}${m.id === 'samjae_array' || m.id === 'sky_kick' ? '' : ` · ${m.id === 'meteor_flash' ? '대시 ' : ''}재사용 ${n.cd.toFixed(2)}초`}`, `레벨업으로 최대 Lv.${maxOf(c.id)} 성장`];
    if (m.id === 'venom_rain') lines.push(`중독 초당 ${pct(venomRate(1 + s.plus))}%`);
    if (keep.length) lines.push(`${keep.join(' · ')} 효과 유지`);
    return { title: m.name, sub: `${m.mats.map(nameOf).join(' + ')}\n합성 필요 Lv.${s.mergeLv}`, desc: [badge(m), ...lines].join('\n'), recipes: [] };
  }
  if (c.kind === 'up') {
    const o = s.owned.find(o => o.id === c.id)!;
    const a = mergeNumbers(s, c.id, o), b = mergeNumbers(s, c.id, upgraded(o, c));
    if ((a.m as any).fixedCd === true) {
      const lines = [`지속 ${buffDuration(o.level)} → ${buffDuration(o.level + 1)}초`, `고정 재사용 ${a.m.cooldown}초`];
      if (o.level + 1 >= 10) lines.push('★ 공백 없음 (상시 유지)');
      return { title: `${c.rank} · ${a.m.name}`, sub: `${lvText(c.id, o.level, s.plus)} → Lv.${o.level + 1}`, desc: [badge(a.m), ...lines].join('\n'), recipes: [] };
    }
    const lines = [`피해 ${a.damage} → ${b.damage}`];
    if (a.aura) lines.push(`화염막 ${a.aura} → ${b.aura}`);
    if (c.id !== 'samjae_array' && c.id !== 'sky_kick') lines.push(`${c.id === 'meteor_flash' ? '대시 ' : ''}재사용 ${a.cd.toFixed(2)} → ${b.cd.toFixed(2)}초`);
    else lines.push(`타격 간격 ${(0.4 * a.cd / a.m.cooldown).toFixed(2)} → ${(0.4 * b.cd / b.m.cooldown).toFixed(2)}초`);
    if (c.id === 'venom_rain') lines.push(`중독 초당 ${pct(venomRate(o.level))}% → ${pct(venomRate(o.level + 1))}%`);
    lines.push(`범위 ${pct(a.st.area)}% → ${pct(b.st.area)}%`);
    if (b.st.count > a.st.count) lines.push(`${a.m.countName} ${a.st.count} → ${b.st.count}${a.m.unit}`);
    if (c.id === 'meteor_flash') lines.push('패널티: 대시 쿨타임 +65%');
    return { title: `${c.rank} · ${a.m.name}`, sub: `${lvText(c.id, o.level, s.plus)} → Lv.${o.level + 1}`, desc: [badge(a.m), ...lines].join('\n'), recipes: [] };
  }
  const k = SKILLS.find(k => k.id === c.id)!, tag = badge(k), o = s.owned.find(o => o.id === c.id);
  const mark = o?.reserve ? ' [예비·합성용]' : '';
  const next = o ? { level: o.level + 1, power: o.power + 0.2 * c.mult } : { level: Math.min(maxOf(c.id), 1 + s.plus), power: c.mult + 0.2 * s.plus };
  let desc = !k.act ? '[심법] ' + passiveText(k.id, passivePower(next) * s.mastery[k.id].passive)
    : o ? `위력 ×${(totalPower(next) / totalPower(o)).toFixed(2)}${hitsOf(next.level) > hitsOf(o.level) ? ' · 타수 +1' : ''}`
    : `기본 위력 ${pct(totalPower(next))}%`;
  if (MERGES.some(m => m.mats.includes(k.id))) desc += `\n합성 필요 Lv.${s.mergeLv}`;
  return { title: `${c.rank} · ${k.name}`, sub: (o ? `${lvText(k.id, o.level, s.plus)} → Lv.${next.level}` : `새 무공 · ${lvText(k.id, next.level, s.plus)}`) + mark, desc: `${tag}\n${desc}`, recipes: recipesOf(s, k.id) };
}

export function applyChoice(s: Battle, c: Choice) {
  if (c.kind === 'heal') { s.hp = Math.min(s.stats.hp, s.hp + 30); return; }
  if (c.kind === 'merge') {
    const m = MERGES.find(m => m.id === c.id)!;
    const mats = s.owned.filter(o => m.mats.includes(o.id));
    const act = mats.filter(o => SKILLS.find(k => k.id === o.id)!.act);
    const inherit = Object.fromEntries(mats.filter(o => !act.includes(o)).map(o => [o.id, passivePower(o)]));
    const src = act.length ? act : mats;
    // 일반 칸의 공격 재료 자리에 배치, 없으면 뒤에 추가 (결과물은 reserve 아님)
    const anchor = mats.find(o => !o.reserve && SKILLS.find(k => k.id === o.id)?.act);
    const at = anchor ? s.owned.slice(0, s.owned.indexOf(anchor)).filter(o => !m.mats.includes(o.id)).length : s.owned.length;
    s.owned = s.owned.filter(o => !m.mats.includes(o.id));
    s.owned.splice(at, 0, { id: m.id, level: 1 + s.plus, power: mergePower(src), cd: 0, inherit });
    s.completedEvolutions.add(m.id);
    const cost = m.scrollCost ?? 0;
    s.scrolls -= cost; s.scrollsUsed += cost;
    if (!s.training) s.pending += 1; // 합성에 쓴 선택 횟수를 돌려줌
    // 도감·의뢰는 합성 즉시 저장
    const save = load();
    if (!save.codex.includes(m.id)) save.codex.push(m.id);
    for (const b of save.bounties) if (b.id === 'b_merge') b.n++;
    persist();
    return;
  }
  const o = s.owned.find(o => o.id === c.id);
  if (c.kind === 'up') { if (o) Object.assign(o, upgraded(o, c)); return; }
  if (o) { o.level++; o.power += 0.2 * c.mult; } else s.owned.push({ id: c.id, level: Math.min(maxOf(c.id), 1 + s.plus), power: c.mult + 0.2 * s.plus, cd: 0 });
}

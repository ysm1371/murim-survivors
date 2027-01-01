import I from '../data/items.json';
import { load, persist, type Item, type SlotId } from './save';
import { syncQuests } from './quests';

export const slotOf = (id: SlotId) => I.slots.find(s => s.id === id)!;
/** 해당 등급에서 쓸 수 있는 가장 높은 템플릿 */
export const templateOf = (slot: string, grade: number, tpl?: string) => I.templates.find(t => t.id === tpl) ?? [...I.templates].reverse()
  .find(t => !('relic' in t) && t.slot === slot && I.grades.findIndex(g => g.id === t.minGrade) <= grade)!;
export const iconOfItem = (it: Item) => it.tpl ?? slotOf(it.slot).icon;
export const relicSet = () => new Set(I.slots.map(s => equippedItem(s.id as SlotId)?.tpl));
export const itemName = (it: Item) => `${templateOf(it.slot, it.grade, it.tpl).name}${it.level ? ` +${it.level}` : ''}`;
export const statValue = (it: Item) => slotOf(it.slot).base * I.grades[it.grade].mult * (1 + I.enhance.per * it.level);
export const statText = (it: Item) => `${slotOf(it.slot).statName} +${+statValue(it).toFixed(1)}${slotOf(it.slot).unit}`;
export const equippedItem = (slot: SlotId) => load().equipment.find(i => i.uid === load().equipped[slot]);
export const isEquipped = (it: Item) => load().equipped[it.slot] === it.uid;

export function equipBonus() {
  const out = { dmg: 0, hp: 0, crit: 0, move: 0 };
  for (const s of I.slots) { const it = equippedItem(s.id as SlotId); if (it) out[s.stat as keyof typeof out] += statValue(it); }
  return out;
}
/** 귀물 이상 장착 시 고유 효과 활성 */
export const uniques = () => Object.fromEntries(I.slots.map(s => [s.id, (equippedItem(s.id as SlotId)?.grade ?? -1) >= I.uniqueGrade && !equippedItem(s.id as SlotId)?.tpl])) as Record<SlotId, boolean>;

/** 장착 외형 비트(검1·갑2·수갑4·신8): 귀물·신물·고유 신물 모두 반영 */
export const eqMask = () => (['weapon', 'armor', 'glove', 'boots'] as const).reduce((m, k, i) => m | ((equippedItem(k)?.grade ?? -1) >= I.uniqueGrade ? 1 << i : 0), 0);

/** 저장은 호출한 쪽에서 */
export function addRandomItem(weights: number[]): Item {
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  const grade = Math.max(0, weights.findIndex(w => (r -= w) < 0));
  const slot = I.slots[Math.floor(Math.random() * I.slots.length)].id as SlotId;
  const it: Item = { uid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, slot, grade, level: 0 };
  // 신물 등급의 절반은 전설 장비
  if (grade === I.grades.length - 1 && Math.random() < 0.5) it.tpl = I.templates.find(t => 'relic' in t && t.slot === slot)!.id;
  load().equipment.push(it);
  return it;
}

export function toggleEquip(it: Item) {
  const s = load();
  if (isEquipped(it)) delete s.equipped[it.slot]; else s.equipped[it.slot] = it.uid;
  persist();
}
export const enhanceCost = (it: Item) => it.level + 1;
/** 다음 강화의 성공 확률(%) */
export const enhanceRate = (it: Item) => it.level >= I.enhance.max ? 0
  : Math.max(I.enhanceFloor, I.enhanceRate[it.level] - I.enhancePenalty[it.grade]);
/** 실패해도 장비와 단계는 그대로, 강화석만 소모 */
export function enhance(it: Item, roll = Math.random()): 'ok' | 'fail' | undefined {
  const s = load();
  if (it.level >= I.enhance.max || s.stones < enhanceCost(it)) return;
  const ok = roll * 100 < enhanceRate(it);
  s.stones -= enhanceCost(it);
  if (ok) it.level++;
  syncQuests();
  for (const b of load().bounties) if (b.id === 'b_enhance') b.n++;
  persist();
  return ok ? 'ok' : 'fail';
}
function remove(list: Item[]) {
  const s = load(), gone = new Set(list.map(i => i.uid));
  const gain = list.reduce((a, i) => a + I.grades[i.grade].salvage, 0);
  s.equipment = s.equipment.filter(i => !gone.has(i.uid));
  s.stones += gain; persist();
  return gain;
}
export const salvage = (it: Item) => isEquipped(it) ? 0 : remove([it]);
/** 장착 중인 장비는 제외 */
export const bulkTargets = () => load().equipment.filter(i => i.grade <= I.bulkMaxGrade && !isEquipped(i));
export const salvageLow = () => remove(bulkTargets());

export function buyBox() {
  const s = load();
  if (s.silver < I.shop.box) return;
  s.silver -= I.shop.box;
  const it = addRandomItem(I.boxWeights); persist();
  return it;
}
export function buyHonwondan() {
  const s = load(), h = I.honwondan;
  if (s.silver < h.price || s.honwondan >= h.max) return false;
  s.silver -= h.price; s.honwondan++; persist();
  return true;
}
export function buyStone() {
  const s = load();
  if (s.silver < I.shop.stone) return false;
  s.silver -= I.shop.stone; s.stones++; persist();
  return true;
}

export const ELIXIR_GROWTH = 1.12;
export const elixirPrice = (e: (typeof I.elixirs)[number], n: number) => Math.round(e.price * Math.pow(ELIXIR_GROWTH, n));
export function buyElixir(id: string) {
  const s = load(), e = I.elixirs.find(x => x.id === id)!, n = s.elixirBought[id] ?? 0, cost = elixirPrice(e, n);
  if (s.reincarnations < e.reinc || s.silver < cost) return false;
  s.silver -= cost; s.neigong += e.neigong; s.elixirBought[id] = n + 1;
  s.stats.elixir = (s.stats.elixir ?? 0) + 1;
  for (const b of s.bounties) if (b.id === 'b_elixir') b.n++;
  persist();
  return true;
}

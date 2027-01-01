import META from '../data/meta.json';
import ITEMS from '../data/items.json';
import SKILLS from '../data/skills.json';
import MERGES from '../data/merges.json';
import QUESTS from '../data/quests.json';

export type SlotId = 'weapon' | 'armor' | 'glove' | 'boots';
export interface Item { uid: string; slot: SlotId; grade: number; level: number; tpl?: string }

export interface Save {
  version: 1; saveVersion: number; silver: number; stones: number; neigong: number; realm: number;
  traits: Record<string, number>; mastery: Record<string, number>;
  costumes: { unlocked: string[]; equipped: string; look?: string };
  equipment: Item[]; equipped: Partial<Record<SlotId, string>>; cleared: string[]; suraCleared: string[]; defeatedBy: string[]; ascension: number;
  prologueSeen: boolean; talked: string[];
  codex: string[]; quests: Record<string, { n: number; claimed: boolean }>; banned: string[];
  stats: Record<string, number>; bounties: { id: string; n: number }[];
  claimedRewards?: string[];
  elixirBought: Record<string, number>; honwondan: number; reincarnations: number; karma: number;
}
const KEY = 'murim-survivors-save';

export const BIG_REALMS = [4, 7, 10, 13, 16, 19, 22, 24];
/** 비급 벤 슬롯: 기본 2 + 경지 해방. 카드가 고갈되지 않게 (기초 무공 수 - 3)으로 제한 */
export const banLimit = (realm: number, reinc = 0) => Math.min(META.ban.max + META.ban.realms.filter(r => (reinc > 0 ? META.realm.max : realm) >= r).length, SKILLS.length - 3);
/** 특성 포인트 총량은 기록에서 계산 → 기존 세이브도 자동 소급 */
export function earnedPoints(x: { realm: number; cleared: unknown[]; quests: any; mastery: any; karma?: number }) {
  const tiers = META.mastery.tiers;
  const P = META.points;
  return Math.min(30, (x.karma ?? 0) * 2) + (x.realm - 1) * P.realm + Math.floor(x.realm / 6) + BIG_REALMS.filter(r => r <= x.realm).length * P.big + Math.min(3, new Set(x.cleared).size) * P.boss
    + QUESTS.chains.flatMap(c => c.stages as { id: string; tp?: number }[]).reduce((n, d) => n + (x.quests?.[d.id]?.claimed ? d.tp ?? 0 : 0), 0)
    + Math.min(13 * (P.mastery[0] + P.mastery[1]), SKILLS.reduce((n, k) => { const v = Number(x.mastery?.[k.id]) || 0; return n + (v >= tiers[1].at ? P.mastery[0] : 0) + (v >= tiers[2].at ? P.mastery[1] : 0); }, 0));
}
export const fresh = (): Save => ({ version: 1, saveVersion: 5, silver: 0, stones: 0, neigong: 0, realm: 1, traits: {}, mastery: {},
  costumes: { unlocked: [], equipped: 'default' }, equipment: [], equipped: {}, cleared: [], suraCleared: [], defeatedBy: [], ascension: 0, codex: [], quests: {}, banned: [], stats: {}, bounties: [], elixirBought: {}, honwondan: 0, reincarnations: 0, karma: 0, prologueSeen: false, talked: [], claimedRewards: [] });

const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const int = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
const list = (v: unknown) => Array.isArray(v) ? v : [];
const strings = (v: unknown) => list(v).filter((x): x is string => typeof x === 'string');

/** 외부에서 온 데이터를 안전한 형태로 정리. 버전이 다르면 오류 */
function sanitize(raw: unknown): Save {
  const r = obj(raw);
  if (r.version !== 1) throw new Error('지원하지 않는 저장 버전');
  const realm = Math.min(META.realm.max, Math.max(1, int(r.realm)));
  const points = earnedPoints({ realm, cleared: Array.isArray(r.cleared) ? r.cleared : [], quests: r.quests, mastery: r.mastery, karma: int(r.karma) });
  let traits: Record<string, number> = {};
  for (const stat of META.traits.flatMap(t => t.stats)) traits[stat.id] = Math.min(stat.max, int(obj(r.traits)[stat.id]));
  // 남은 포인트는 (획득 총합 - 사용)으로 계산됨. 사용량이 총합을 넘으면(포인트 하향) 무료 초기화해 음수를 막음
  if (Object.values(traits).reduce((a, b) => a + b, 0) > points) traits = {};
  const co = obj(r.costumes), ids = ['orthodox', 'assassin', 'demonic', 'hermit'];
  const unlocked = (Array.isArray(co.unlocked) ? co.unlocked as string[] : []).filter(x => ids.includes(x));
  const pick = (v: unknown) => unlocked.includes(v as string) || v === 'default' ? v as string : undefined;
  const costumes = { unlocked, equipped: pick(co.equipped) ?? 'default', look: pick(co.look) };
  const seen = new Set<string>();
  const equipment: Item[] = list(r.equipment).map(obj).flatMap(i => {
    const slot = ITEMS.slots.find(s => s.id === i.slot)?.id as SlotId | undefined, uid = typeof i.uid === 'string' ? i.uid : '';
    if (!slot || !uid || seen.has(uid)) return [];
    seen.add(uid);
    return [{ uid, slot, grade: Math.min(ITEMS.grades.length - 1, int(i.grade)), level: Math.min(ITEMS.enhance.max, int(i.level)), ...(typeof i.tpl === 'string' && ITEMS.templates.some(t => t.id === i.tpl && t.slot === slot) ? { tpl: i.tpl } : {}) }];
  });
  const equipped: Save['equipped'] = {};
  for (const s of ITEMS.slots) {
    const it = equipment.find(i => i.uid === obj(r.equipped)[s.id] && i.slot === s.id);
    if (it) equipped[it.slot] = it.uid;
  }
  const old = obj(r.quests);
  const quests = Object.fromEntries(QUESTS.chains.flatMap(c => c.stages).filter(d => old[d.id]).map(d => [d.id, { n: int(obj(old[d.id]).n), claimed: obj(old[d.id]).claimed === true }]));
  const stats: Record<string, number> = Object.fromEntries(Object.entries(obj(r.stats)).map(([k, v]) => [k, int(v)]));
  // v1.0.x 의뢰 진행도를 새 누적 기록으로 승계 (한 번만)
  if (!r.stats) {
    const n = (id: string) => int(obj(old[id]).n);
    Object.assign(stats, { kills: n('jiangshi'), time: n('survive'), bamboo: n('siwang'), merge: n('merge'), mastery: n('mastery'), enhance: n('enhance') ? 3 : 0 });
  }
  const bounties = list(r.bounties).map(obj).map(b => ({ id: String(b.id), n: int(b.n) }))
    .filter((b, i, all) => QUESTS.bounties.some(d => d.id === b.id) && all.findIndex(x => x.id === b.id) === i).slice(0, 3);
  const banned = [...new Set(strings(r.banned))].filter(id => id !== 'samjae' && SKILLS.some(k => k.id === id)).slice(0, banLimit(realm, int(r.reincarnations)));
  return { version: 1, saveVersion: 5, silver: int(r.silver), stones: int(r.stones), neigong: int(r.neigong), realm, traits,
    mastery: Object.fromEntries(Object.entries(obj(r.mastery)).map(([k, v]) => [k, int(v)])),
    stats, bounties, costumes, equipment, equipped, cleared: strings(r.cleared), suraCleared: strings(r.suraCleared), defeatedBy: strings(r.defeatedBy), ascension: int(r.ascension), reincarnations: int(r.reincarnations), elixirBought: Object.fromEntries(ITEMS.elixirs.map(e => [e.id, int((r.elixirBought as any)?.[e.id])]).filter(([, n]) => n)), karma: int(r.karma), honwondan: Math.min(ITEMS.honwondan.max, int(r.honwondan)),
    codex: strings(r.codex).filter(id => MERGES.some(m => m.id === id)), quests, banned,
    prologueSeen: r.prologueSeen === true, talked: strings(r.talked), claimedRewards: strings(r.claimedRewards) };
}

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T | undefined>(done => {
    setTimeout(() => done(undefined), 2000);
    try {
      const open = indexedDB.open('murim-survivors-backup', 1);
      open.onupgradeneeded = () => { open.result.createObjectStore('saves'); };
      open.onerror = () => done(undefined);
      open.onsuccess = () => {
        const tx = open.result.transaction('saves', mode), q = run(tx.objectStore('saves'));
        tx.oncomplete = () => { open.result.close(); done(q.result); };
        tx.onerror = tx.onabort = () => done(undefined);
      };
    } catch { done(undefined); }
  });
}
/** 빈 세이브는 진행도가 남은 백업을 덮어쓰지 않음. 읽기·쓰기를 한 트랜잭션으로 묶어 순서 뒤바뀜도 막음 (초기화는 resetSave가 직접 삭제) */
const backup = (raw: string) => idb('readwrite', s => {
  const q = s.get(KEY);
  q.onsuccess = () => {
    const next = salvage(raw), kept = typeof q.result === 'string' ? salvage(q.result) : undefined;
    if (!(next && blank(next) && kept && !blank(kept))) s.put(raw, KEY);
  };
  return q;
});
/** 부팅 시: 저장이 없거나 손상됐으면 IndexedDB에서 복구, 정상이면 백업 갱신 */
export async function restoreBackup() {
  await restoreKept();
  compensate();
}

const COMP = 'comp_v132_silver', COMP_V151 = 'comp_v151_silver_20k';
const blank = (x: Save) => x.realm === 1 && !x.cleared.length && x.silver < 500;
let notice = '';
/** 타이틀에서 한 번만 꺼내 토스트로 보여줌 */
export function takeNotice() { const n = notice; notice = ''; return n; }

/** 읽을 수 있는 필드만 골라 되살림 */
function salvage(raw: string): Save | undefined {
  try {
    const r = obj(JSON.parse(raw));
    try { return sanitize({ ...r, version: 1 }); }
    catch {
      const ok: Record<string, unknown> = { version: 1 };
      for (const [k, v] of Object.entries(r)) if (k !== 'version') try { sanitize({ ...ok, [k]: v }); ok[k] = v; } catch { /* 손상 필드 제외 */ }
      return sanitize(ok);
    }
  } catch { return; }
}

/**
 * 초기화 계정은 백업 복구를 먼저 시도.
 * 미수령 + 초기 상태: 은자 30,000 (두 키 모두 수령 처리) / 기존 10,000 수령자: +20,000 (1회)
 */
function compensate() {
  let now = load();
  try {
    if (saveFailed) return;
    const has = (x: Save, key: string) => !!localStorage.getItem(key) || !!x.claimedRewards?.includes(key);
    let old = has(now, COMP), restored = false;
    if (!old && blank(now)) {
      const found = ['broken', 'backup'].map(k => { const raw = localStorage.getItem(`${KEY}-${k}`); return raw ? salvage(raw) : undefined; }).find(x => x && !blank(x));
      // 복구한 세이브는 기존 보상 대상에서 빠지고, 아래의 추가 보상만 받음
      if (found) { now = found; old = restored = true; }
    }
    const extra = has(now, COMP_V151);
    let silver = 0, message = '';
    if (!old && !extra && blank(now)) { silver = 30000; message = '세이브 복구 보상 은자 30,000이 지급되었습니다.'; }
    else if (old && !extra) { silver = 20000; message = '세이브 복구 추가 보상 은자 +20,000이 지급되었습니다.'; }
    if (!message && !restored) return;
    const keys = message ? [COMP, COMP_V151] : [];
    now.silver += silver;
    now.claimedRewards = [...new Set([...(now.claimedRewards ?? []), ...keys])];
    cache = now;
    persist();
    if (saveFailed) return;
    for (const key of keys) localStorage.setItem(key, '1');
    notice = message || '기존 저장 데이터 복구 완료!';
  } catch { saveFailed = true; }
}

async function restoreKept() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) try { sanitize(JSON.parse(raw)); await backup(raw); return; } catch { localStorage.setItem(`${KEY}-broken`, raw); }
    const kept = await idb<string>('readonly', s => s.get(KEY));
    if (kept) { sanitize(JSON.parse(kept)); localStorage.setItem(KEY, kept); }
  } catch { saveFailed = true; }
}

let cache: Save | undefined;
export let saveFailed = false;

export function hasSave() { try { return localStorage.getItem(KEY) !== null; } catch { return false; } }

export function load(): Save {
  if (cache) return cache;
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { saveFailed = true; }
  if (raw) {
    try { return cache = sanitize(JSON.parse(raw)); }
    // 손상된 저장은 덮어쓰기 전에 따로 보관
    catch { try { localStorage.setItem(`${KEY}-broken`, raw); } catch { saveFailed = true; } }
  }
  return cache = fresh();
}

export function persist() {
  const raw = JSON.stringify(load());
  void backup(raw);
  try { localStorage.setItem(KEY, raw); saveFailed = false; }
  catch { saveFailed = true; }
}

/** 진행 데이터 초기화. 직전 저장은 백업 키에 남김 */
export async function resetSave() {
  await idb('readwrite', s => s.delete(KEY));
  try { const old = localStorage.getItem(KEY); if (old) localStorage.setItem(`${KEY}-backup`, old); localStorage.removeItem(KEY); localStorage.setItem(COMP, '1'); localStorage.setItem(COMP_V151, '1'); } catch { saveFailed = true; }
  cache = undefined;
}

const PREFIX = 'MRSL:';
/** FNV-1a 32비트: 복사 중 잘리거나 바뀐 코드를 걸러냄 */
function checksum(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function exportCode() {
  const bytes = new TextEncoder().encode(JSON.stringify(load()));
  const body = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
  return `${PREFIX}${checksum(body)}:${body}`;
}

/** 검증만 하고 저장은 건드리지 않음. 잘못된 코드면 예외. 접두어 없는 예전 코드도 허용 */
export function decodeCode(code: string): Save {
  let body = code.replace(/\s/g, '');
  if (body.startsWith(PREFIX)) {
    const [sum, data, ...rest] = body.slice(PREFIX.length).split(':');
    if (!data || rest.length || checksum(data) !== sum) throw new Error('체크섬 불일치');
    body = data;
  }
  const bin = atob(body);
  const raw = obj(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0)))));
  if (typeof raw.realm !== 'number') throw new Error('세이브 데이터 아님');
  return sanitize(raw);
}

/** 기존 저장은 백업 키에 남긴 뒤 교체. 쓰기에 실패하면 예외를 내고 기존 저장 유지 */
export async function importCode(code: string) {
  const next = decodeCode(code), raw = JSON.stringify(next);
  const old = localStorage.getItem(KEY);
  if (old) localStorage.setItem(`${KEY}-backup`, old);
  localStorage.setItem(KEY, raw);
  cache = next;
  await backup(raw);
}

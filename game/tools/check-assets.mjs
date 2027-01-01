// 에셋 무결성 점검: node tools/check-assets.mjs [--use-index] [--manifest <patch-manifest.json>]
// 기본(CI 엄격 모드)은 실제 PNG만 검사. --use-index는 실제 파일이 없는 PNG만 tools/asset-index.json으로 대체(오프라인 코드팩)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const read = f => readFileSync(f, 'utf8'), json = f => JSON.parse(read(f));
const args = process.argv.slice(2);
let useIndex = false, patchPath = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--use-index') useIndex = true;
  else if (args[i] === '--manifest' && args[i + 1] && !args[i + 1].startsWith('--')) patchPath = args[++i];
  else { console.error(`잘못된 인자: ${args[i]}`); process.exit(2); }
}
const fx = json('src/data/fx.json'), manifest = read('src/config/assetManifest.ts'), bad = [];
const index = useIndex ? json('tools/asset-index.json') : null;
// 패치가 삭제할 에셋은 인덱스에 남아 있어도 없는 것으로 취급
const deleted = new Set(patchPath ? json(patchPath).delete ?? [] : []);

/** 선언 배열의 항목을 읽음. 형식이 달라 빠지는 항목이 있으면 조용히 넘기지 않고 실패 */
function entries(name, pattern) {
  const block = manifest.match(new RegExp(`const ${name}\\b[^=]*=\\s*\\[([\\s\\S]*?)\\n\\];`))?.[1]?.replace(/\/\/.*$/gm, '') ?? '';
  const found = [...block.matchAll(pattern)];
  if (!found.length || found.length !== block.split('[').length - 1) bad.push(`${name} 해석 실패: assetManifest.ts 형식 확인`);
  return found;
}
const assets = new Map(entries('LIST', /\['([\w-]+)',\s*(\d+),\s*(\d+)\]/g).map(m => [m[1], [+m[2], +m[3]]]));
const animList = entries('ANIMS', /\['([\w-]+)',\s*'([\w-]+)',\s*(\d+),\s*(\d+),\s*\d+,\s*-?\d+\]/g)
  .map(m => ({ key: m[1], tex: m[2], start: +m[3], end: +m[4] }));

/** PNG 해상도 [w, h]. 파일 단위 폴백: 실제 파일 우선, 없을 때만 인덱스. 둘 다 없으면 null */
function size(dir, name) {
  const path = `public/assets/${dir}/${name}.png`;
  if (existsSync(path)) { const b = readFileSync(path); return [b.readUInt32BE(16), b.readUInt32BE(20)]; }
  if (!index || deleted.has(`game/${path}`)) return null;
  const e = index[dir]?.[name];
  return e ? [e.w, e.h] : null;
}
const frames = ([w, h], fw, fh) => Math.floor(w / fw) * Math.floor(h / fh);

const custom = new Map([...assets.keys()].map(k => [k, size('custom', k)]));
for (const [k, s] of custom) if (!s) bad.push(`파일 없음: custom/${k}.png`);
const effects = new Map();
for (const [k, m] of Object.entries(fx)) {
  const s = size('fx', k);
  if (!s) { bad.push(`파일 없음: fx/${k}.png`); continue; }
  const n = frames(s, m.w, m.h);
  effects.set(k, n);
  if ((m.from ?? 0) >= n || (m.to ?? 0) >= n) bad.push(`프레임 부족: fx/${k} (${n}장)`);
}

// ANIMS 프레임 범위: fx_ 텍스처는 fx.json 기준, 나머지는 ASSETS 기준
for (const { key, tex, end } of animList) {
  const name = tex.slice(3);
  let n;
  if (tex.startsWith('fx_') && Object.hasOwn(fx, name)) n = effects.get(name);
  else if (assets.has(tex)) n = custom.get(tex) && frames(custom.get(tex), ...assets.get(tex));
  else { bad.push(`ANIMS '${key}': 미등록 텍스처 '${tex}'`); continue; }
  // 파일이 없는 경우는 위에서 이미 보고함
  if (n != null && end >= n) bad.push(`ANIMS '${key}': 끝 프레임 ${end}, 텍스처 '${tex}'는 ${n}장`);
}

// JSON 데이터가 참조하는 텍스처 키
let jsonRefs = 0;
const need = (key, where) => {
  jsonRefs++;
  if (!assets.has(key)) bad.push(`미등록 키 '${key}' (${where})`);
};
const data = n => json(`src/data/${n}.json`);
for (const n of ['skills', 'merges']) for (const s of data(n)) need(s.id, `${n}.json`);
for (const s of data('stages')) need(s.tile, 'stages.json tile');
const enemies = data('enemies'), items = data('items');
for (const k of Object.keys(enemies.types)) need(k, 'enemies.json types');
for (const b of Object.values(enemies.bosses)) need(b.key, 'enemies.json bosses');
for (const s of items.slots) need(s.icon, 'items.json slots');
for (const e of items.elixirs) need(`item_${e.id}`, 'items.json elixirs');
// 일반·귀물 템플릿은 슬롯 아이콘을 쓰므로 전용 아이콘이 있는 relic만 검사
for (const t of items.templates) if (t.relic === true) need(t.id, 'items.json templates');

const anims = animList.map(a => a.key);
// 코드에서 직접 그려 만드는 텍스처
const made = readdirSync('src', { recursive: true }).filter(f => f.endsWith('.ts')).flatMap(f => [...read(`src/${f}`).matchAll(/(?:createCanvas\(|radial\(\w+, )'([\w-]+)'/g)].map(m => m[1]));
const keys = new Set([...made, ...assets.keys(), ...Object.keys(fx).map(k => `fx_${k}`), ...anims]);
let refs = 0;
for (const f of readdirSync('src', { recursive: true }).filter(f => f.endsWith('.ts'))) {
  read(`src/${f}`).split('\n').forEach((line, i) => {
    // 문자열 상수로 적힌 키만 검사 (변수로 만든 키는 런타임 canPlay가 방어)
    const re = /(?:add\.(?:sprite|image|tileSprite)\([^'\n)]*(?<!=== )'|safePlay\([^'\n)]*'|canPlay\([^'\n)]*'|setTexture\('|\bfx\(\w+, ')([\w-]+)'/g;
    for (const m of line.matchAll(re)) {
      refs++;
      if (!keys.has(m[1]) && !keys.has(`fx_${m[1]}`)) bad.push(`미등록 키 '${m[1]}' (src/${f}:${i + 1})`);
    }
  });
}
console.log(bad.length ? bad.join('\n') : `OK: 이미지 ${assets.size}, 이펙트 ${Object.keys(fx).length}, 애니메이션 ${animList.length}, JSON 참조 ${jsonRefs}, 코드 상수 참조 ${refs}건 일치`);
process.exit(bad.length ? 1 : 0);

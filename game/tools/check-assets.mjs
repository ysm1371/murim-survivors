// 에셋 무결성 점검: node tools/check-assets.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const read = f => readFileSync(f, 'utf8'), fx = JSON.parse(read('src/data/fx.json'));
const manifest = read('src/config/assetManifest.ts'), bad = [];
const assets = new Map([...manifest.matchAll(/\['([\w-]+)', (\d+), (\d+)\]/g)].map(m => [m[1], [+m[2], +m[3]]]));
const size = f => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
for (const k of assets.keys()) if (!existsSync(`public/assets/custom/${k}.png`)) bad.push(`파일 없음: custom/${k}.png`);
for (const [k, m] of Object.entries(fx)) {
  const f = `public/assets/fx/${k}.png`;
  if (!existsSync(f)) { bad.push(`파일 없음: fx/${k}.png`); continue; }
  const [w, h] = size(f), n = Math.floor(w / m.w) * Math.floor(h / m.h);
  if ((m.from ?? 0) >= n || (m.to ?? 0) >= n) bad.push(`프레임 부족: fx/${k} (${n}장)`);
}
const anims = new Set([...manifest.matchAll(/^\s*\['([\w-]+)', '([\w-]+)',|\], \['([\w-]+)', '[\w-]+',/gm)].map(m => m[1] ?? m[3]));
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
console.log(bad.length ? bad.join('\n') : `OK: 이미지 ${assets.size}, 이펙트 ${Object.keys(fx).length}, 코드 상수 참조 ${refs}건 일치`);
process.exit(bad.length ? 1 : 0);

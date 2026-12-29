// 사용: npm run fx  (vendor/pixelfx → public/assets/fx + src/data/fx.json)
// fx.json에 없는 이펙트만 렌더해 병합(기존 from/to/fps 유지). 전부 다시 만들려면 --all
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { loadEffect, renderFrames, canvas } from '../vendor/pixelfx/tools/lib/fxlib.mjs';

const IDS = ['melee/sword-slash', 'impacts/hit-spark', 'impacts/crit-hit',
  'fire/fireball', 'lightning/lightning-strike', 'fire/fire-ring', 'melee/double-slash',
  'melee/spin-slash', 'holy/smite', 'fire/flame-pillar', 'impacts/ground-slam', 'pickups/xp-orb', 'nature/toxic-puddle',
  'holy/sunburst', 'ice/ice-spikes', 'ice/frost-nova', 'nature/poison-cloud', 'shadow/dark-explosion', 'lightning/chain-lightning',
  'melee/thrust', 'melee/heavy-cleave', 'ice/ice-shatter'];
const meta = existsSync('src/data/fx.json') ? JSON.parse(readFileSync('src/data/fx.json', 'utf8')) : {};
const todo = IDS.filter(id => process.argv.includes('--all') || !meta[id.split('/')[1]]);
if (!todo.length) process.exit(0);
rmSync('.fx-tmp', { recursive: true, force: true });
execFileSync('node', ['vendor/pixelfx/tools/render.mjs', ...todo, '--sheet', '--fps', '15', '--bg', 'none', '--no-actor', '--out', `${process.cwd()}/.fx-tmp`], { stdio: 'inherit' });
mkdirSync('public/assets/fx', { recursive: true });

/** 2048px를 넘는 시트는 전 프레임 공통 여백을 잘라 다시 배치(pivot 보정) */
async function repack(id) {
  const r = renderFrames(await loadEffect(id), { fps: 15, bg: 'none', actor: false });
  let x0 = r.w, y0 = r.h, x1 = 0, y1 = 0;
  for (const f of r.frames) for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++)
    if (f.clear[(y * r.w + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
  const w = x1 - x0, h = y1 - y0, cols = Math.floor(2048 / w), rows = Math.ceil(r.frames.length / cols);
  if (rows * h > 2048) throw new Error(`${id}: 여백을 잘라도 2048px 초과`);
  const img = canvas(cols * w, rows * h, [0, 0, 0, 0]);
  r.frames.forEach((f, i) => {
    const cut = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) { const at = ((y + y0) * r.w + x0) * 4; cut.set(f.clear.subarray(at, at + w * 4), y * w * 4); }
    img.paste(cut, w, h, (i % cols) * w, Math.floor(i / cols) * h);
  });
  return { png: img.png(), w, h, x0, y0 };
}

for (const id of todo) {
  const name = id.split('/')[1], base = `.fx-tmp/${id}/${name}`;
  let png = readFileSync(`${base}.png`);
  const m = JSON.parse(readFileSync(`${base}.json`)).meta.pixelfx;
  let [w, h] = m.frameSize, [px, py] = m.pivot;
  if (png.readUInt32BE(16) > 2048 || png.readUInt32BE(20) > 2048) {
    const p = await repack(id);
    ({ png, w, h } = p); px -= p.x0; py -= p.y0;
  }
  writeFileSync(`public/assets/fx/${name}.png`, png);
  const { from, to, fps } = meta[name] ?? {};
  meta[name] = { w, h, px, py, loop: !!m.loop, ...(from !== undefined && { from }), ...(to !== undefined && { to }), ...(fps !== undefined && { fps }) };
}
writeFileSync('src/data/fx.json', JSON.stringify(meta));
rmSync('.fx-tmp', { recursive: true, force: true });

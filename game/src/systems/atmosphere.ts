import Phaser from 'phaser';

/** 지역별 화면 분위기. 전투 UI 씬의 HUD 아래(depth 음수)에 그림 */
const MOOD: Record<string, { edge: string; alpha: number; fog?: boolean; mote?: { color: number; vx: number; vy: number; size: number; alpha: number; n: number } }> = {
  bamboo: { edge: '0,6,4', alpha: 0.55, fog: true },
  canyon: { edge: '120,50,10', alpha: 0.42, mote: { color: 0xd9b98a, vx: 16, vy: 3, size: 1.5, alpha: 0.35, n: 36 } },
  ice: { edge: '12,34,82', alpha: 0.55, mote: { color: 0xeaf6ff, vx: 42, vy: 34, size: 2, alpha: 0.75, n: 40 } },
  namgung: { edge: '16,38,78', alpha: 0.42, mote: { color: 0xffe49c, vx: 8, vy: -12, size: 1.8, alpha: 0.48, n: 26 } },
  hwasan: { edge: '76,24,48', alpha: 0.30 },
  battlefield: { edge: '50,0,6', alpha: 0.5, mote: { color: 0xff5a2a, vx: 4, vy: -18, size: 2, alpha: 0.7, n: 30 } },
};

export function radial(s: Phaser.Scene, key: string, stops: [number, string][]) {
  if (s.textures.exists(key)) return key;
  const t = s.textures.createCanvas(key, 256, 256)!, c = t.getContext(), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); t.refresh(); t.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

export function createAtmosphere(ui: Phaser.Scene, stage: string, size: () => { w: number; h: number }, storm: () => number = () => 0) {
  const m = MOOD[stage] ?? MOOD.bamboo;
  const edge = ui.add.image(0, 0, radial(ui, `edge_${stage}`, [[0.45, `rgba(${m.edge},0)`], [1, `rgba(${m.edge},${m.alpha})`]])).setDepth(-10).setScrollFactor(0);
  const fog = m.fog ? [0, 1, 2].map(() => ui.add.image(0, 0, radial(ui, 'fog', [[0, 'rgba(200,220,210,0.9)'], [1, 'rgba(200,220,210,0)']])).setDepth(-12).setAlpha(0.09).setScrollFactor(0)) : [];
  const motes = m.mote ? Array.from({ length: m.mote.n * (stage === 'ice' ? 4 : 1) }, () => ui.add.rectangle(0, 0, m.mote!.size, m.mote!.size, m.mote!.color, m.mote!.alpha).setDepth(-11).setScrollFactor(0)) : [];
  const rime = stage === 'ice' ? ui.add.image(0, 0, radial(ui, 'rime', [[0.3, 'rgba(190,235,255,0)'], [1, 'rgba(190,235,255,0.75)']])).setDepth(-9).setScrollFactor(0).setVisible(false) : undefined;
  // 화산: 바람을 타고 사선으로 흩날리는 매화 꽃잎
  const petals = stage === 'hwasan' ? Array.from({ length: 28 }, (_, i) => {
    const size = 2.5 + Math.random() * 2;
    const o = ui.add.ellipse(0, 0, size, size * 0.62, [0xff8fbc, 0xffb7d5, 0xffd9e8][i % 3], 0.55 + Math.random() * 0.25).setDepth(-11).setScrollFactor(0);
    return { o, x: 0, vx: -(16 + Math.random() * 14), vy: 18 + Math.random() * 14, phase: Math.random() * Math.PI * 2, spin: (i % 2 ? 1 : -1) * (30 + Math.random() * 60), sway: 6 + Math.random() * 8 };
  }) : [];
  let time = 0;
  const layout = () => {
    const { w, h } = size();
    // 모서리까지 덮도록 여유 있게
    rime?.setPosition(w / 2, h / 2).setDisplaySize(w * 1.25, h * 1.35);
    edge.setPosition(w / 2, h / 2).setDisplaySize(w * 1.25, h * 1.35);
    fog.forEach((f, i) => f.setPosition(w * (0.2 + i * 0.35), h * (0.25 + i * 0.3)).setDisplaySize(w * 0.9, h * 0.22));
    for (const p of motes) p.setPosition(Math.random() * w, Math.random() * h);
    for (const p of petals) { p.x = Math.random() * w; p.o.setPosition(p.x, Math.random() * h).setAngle(Math.random() * 360); }
  };
  const update = (dt: number) => {
    const { w, h } = size();
    fog.forEach((f, i) => { f.x += (7 + i * 4) * dt; if (f.x - f.displayWidth / 2 > w) f.x = -f.displayWidth / 2; });
    time += dt;
    for (const p of petals) {
      p.x = Phaser.Math.Wrap(p.x + p.vx * dt, -12, w + 12);
      p.o.setPosition(p.x + Math.sin(time * 1.8 + p.phase) * p.sway, Phaser.Math.Wrap(p.o.y + p.vy * dt, -12, h + 12));
      p.o.angle += p.spin * dt;
    }
    // 눈보라: 눈발 4배, 속도 4.5배
    const gale = storm(), k = 1 + 3.5 * gale;
    rime?.setVisible(gale > 1);
    motes.forEach((p, i) => {
      p.setVisible(i < m.mote!.n * Math.max(1, 4 * gale));
      p.x = Phaser.Math.Wrap(p.x + m.mote!.vx * k * (1 + (i % 3) * 0.2) * dt, 0, w); p.y = Phaser.Math.Wrap(p.y + m.mote!.vy * k * dt, 0, h);
    });
  };
  layout();
  update(0);
  return { layout, update };
}

/** 외부 음원 없는 Web Audio 합성 사운드. 모든 진입점은 실패해도 게임에 영향 없음 */
import { settings } from './settings';

export type Sfx = 'swing' | 'hit' | 'crit' | 'palm' | 'thunder' | 'move' | 'pickup' | 'break' | 'well' | 'level' | 'boss' | 'hurt' | 'ui' | 'swish' | 'clash' | 'magnet' | 'fail' | 'war' | 'revive'
  | 'ult_palm' | 'ult_wave' | 'ult_taiji' | 'taiji_sword' | 'ult_36' | 'ult_36_fin' | 'ice_dragon' | 'blood_slash'
  | 'kunai' | 'poison_pop' | 'wind_kick' | 'wind_land' | 'parry_shot' | 'fire_blast' | 'thunder_big' | 'ice_cast' | 'ice_burst' | 'blizzard'
  | 'ice_shatter' | 'hw_charge' | 'hw_slam' | 'hw_bolt';
type Mood = 'calm' | 'battle' | 'boss';
const GAP: Record<Sfx, number> = { swing: 80, hit: 45, crit: 90, palm: 120, thunder: 140, move: 100, pickup: 50, break: 90, well: 400, level: 500, boss: 1500, hurt: 200, ui: 60, swish: 30, clash: 150, magnet: 400, fail: 200, war: 1500, revive: 1500,
  ult_palm: 600, ult_wave: 100, ult_taiji: 900, taiji_sword: 28, ult_36: 45, ult_36_fin: 400, ice_dragon: 250, blood_slash: 180,
  kunai: 75, poison_pop: 110, wind_kick: 170, wind_land: 200, parry_shot: 90, fire_blast: 200, thunder_big: 100, ice_cast: 250, ice_burst: 120, blizzard: 800,
  ice_shatter: 220, hw_charge: 250, hw_slam: 200, hw_bolt: 30 };
const MAX_VOICES = 24;
// 타격음 같은 일반 소리는 COMMON까지만 써서, 궁극기·경고음 자리를 남김. 어떤 경우에도 MAX_VOICES는 넘지 않음
const COMMON_VOICES = 16;
const PRIORITY: ReadonlySet<Sfx> = new Set<Sfx>(['hurt', 'boss', 'level', 'war', 'revive', 'ult_palm', 'ult_wave', 'ult_taiji', 'taiji_sword', 'ult_36', 'ult_36_fin', 'blizzard', 'ice_dragon', 'blood_slash', 'fire_blast', 'thunder_big', 'ice_shatter', 'hw_charge', 'hw_slam', 'hw_bolt']);
let cap = COMMON_VOICES, wet = 0, verbIn: GainNode;
let ac: AudioContext | undefined, sfxBus: GainNode, bgmBus: GainNode, noiseBuf: AudioBuffer;
let voices = 0, combo = 0, comboAt = 0;
const last: Partial<Record<Sfx, number>> = {};

function ensure() {
  if (ac) return ac;
  try {
    const C = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!C) return;
    const c: AudioContext = new C();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.2;
    // 컴프레서를 빠져나온 순간 피크까지 1.0 아래로 눌러 클리핑 방지
    const limit = c.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1, a = Math.abs(x);
      curve[i] = a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
    }
    limit.curve = curve;
    comp.connect(limit); limit.connect(c.destination);
    sfxBus = c.createGain(); bgmBus = c.createGain(); sfxBus.connect(comp); bgmBus.connect(comp);
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 짧은 잔향: 감쇠 노이즈 임펄스 1개를 모든 소리가 공유
    const ir = c.createBuffer(2, Math.floor(c.sampleRate * 1.1), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const v = ir.getChannelData(ch); for (let i = 0; i < v.length; i++) v[i] = (Math.random() * 2 - 1) * (1 - i / v.length) ** 3; }
    const verb = c.createConvolver(), verbOut = c.createGain();
    verb.buffer = ir; verbIn = c.createGain(); verbOut.gain.value = 0.5;
    verbIn.connect(verb); verb.connect(verbOut); verbOut.connect(sfxBus);
    ac = c; applyVolume();
  } catch { /* 오디오 미지원 */ }
  return ac;
}
function applyVolume() {
  if (!ac) return;
  const m = settings.muted ? 0 : 1;
  sfxBus.gain.setTargetAtTime(settings.sfx * m * 0.8, ac.currentTime, 0.03);
  bgmBus.gain.setTargetAtTime(settings.bgm * m * 0.45, ac.currentTime, 0.03);
}

function env(out: AudioNode, t: number, vol: number, dur: number, attack = 0.005) {
  const g = ac!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  if (wet && out === sfxBus) { const send = ac!.createGain(); send.gain.value = wet; g.connect(send); send.connect(verbIn); }
  return g;
}
function run(src: AudioScheduledSourceNode, t: number, dur: number, count: boolean) {
  if (count) voices++;
  src.onended = () => { if (count) voices--; src.disconnect(); };
  src.start(t); src.stop(t + dur + 0.02);
}
function tone(f: number, dur: number, vol: number, type: OscillatorType = 'sine', to = f, delay = 0, out: AudioNode = sfxBus, at = ac!.currentTime, attack = 0.005) {
  if (out === sfxBus && voices >= cap) return;
  const t = at + delay, o = ac!.createOscillator(), g = env(out, t, vol, dur, attack);
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(g); run(o, t, dur, out === sfxBus);
}
function noise(dur: number, vol: number, type: BiquadFilterType, f: number, to = f, delay = 0, q = 1, out: AudioNode = sfxBus, at = ac!.currentTime, attack = 0.005) {
  if (out === sfxBus && voices >= cap) return;
  const t = at + delay, s = ac!.createBufferSource(), flt = ac!.createBiquadFilter();
  s.buffer = noiseBuf; s.loop = true; flt.type = type; flt.Q.value = q;
  flt.frequency.setValueAtTime(f, t); flt.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(flt); flt.connect(env(out, t, vol, dur, attack)); run(s, t, dur, out === sfxBus);
}

const SOUNDS: Record<Sfx, (n: number) => void> = {
  swish: n => { const f = 2600 + n * 700; noise(0.055, 0.6, 'bandpass', f, f * 2.2, 0, 7); noise(0.045, 0.14, 'highpass', 6000 + n * 500); },
  clash: () => { noise(0.2, 0.45, 'bandpass', 1400, 5500, 0, 1.2); tone(2960, 0.16, 0.1, 'triangle', 2900, 0.02); tone(4435, 0.11, 0.05, 'sine', 4400, 0.02); },
  swing: () => { noise(0.16, 0.35, 'bandpass', 900, 4200, 0, 4); tone(2600, 0.1, 0.03, 'triangle', 2400, 0.03); },
  hit: () => { tone(210, 0.09, 0.3, 'triangle', 90); noise(0.04, 0.15, 'lowpass', 1200); },
  crit: () => { tone(1568, 0.25, 0.16, 'square', 1540); tone(2349, 0.2, 0.1, 'sine'); tone(140, 0.16, 0.4, 'sine', 55); },
  palm: () => { tone(120, 0.4, 0.5, 'sine', 35); noise(0.35, 0.3, 'lowpass', 900, 120); },
  thunder: () => { noise(0.09, 0.4, 'highpass', 3500); noise(0.6, 0.35, 'lowpass', 500, 60, 0.05); },
  move: () => noise(0.22, 0.18, 'bandpass', 500, 1500, 0, 1.5),
  pickup: () => {
    const now = performance.now();
    combo = now - comboAt < 600 ? Math.min(9, combo + 1) : 0; comboAt = now;
    const f = [880, 1046, 1175, 1319, 1568][combo % 5] * (combo >= 5 ? 1.5 : 1);
    tone(f, 0.14, 0.12); tone(f * 2.01, 0.07, 0.04);
  },
  break: () => { noise(0.18, 0.4, 'bandpass', 1400, 250, 0, 2); tone(160, 0.1, 0.25, 'square', 60); },
  well: () => { tone(500, 0.12, 0.2, 'sine', 1300); [659, 880, 1319].forEach((f, i) => tone(f, 0.8, 0.09, 'sine', f, 0.1 + i * 0.07)); },
  level: () => { tone(90, 0.5, 0.5, 'sine', 45); [392, 523, 587, 784].forEach((f, i) => tone(f, 0.9, 0.08, 'triangle', f, i * 0.08)); },
  boss: () => { [0, 0.35, 0.7].forEach(d => tone(85, 0.45, 0.6, 'sine', 40, d)); [110, 163, 277].forEach(f => tone(f, 1.8, 0.14, 'triangle', f * 0.98, 0.7)); },
  hurt: () => { tone(150, 0.22, 0.35, 'sawtooth', 70); noise(0.1, 0.2, 'lowpass', 600); },
  magnet: () => { tone(220, 0.5, 0.18, 'sine', 880); [784, 1175, 1568].forEach((f, i) => tone(f, 1.1, 0.09, 'sine', f * 1.01, 0.08 + i * 0.09)); },
  // 둔탁한 쇠 튕김
  fail: () => { tone(330, 0.12, 0.3, 'square', 120); tone(523, 0.3, 0.1, 'triangle', 470, 0.03); noise(0.09, 0.3, 'lowpass', 900, 200); },
  // 대고 연타 + 뿔나팔
  war: () => { [0, 0.22, 0.44, 0.8, 1.02].forEach(d => { tone(72, 0.4, 0.65, 'sine', 34, d); noise(0.12, 0.3, 'lowpass', 500, 90, d); }); tone(196, 1.1, 0.1, 'sawtooth', 220, 0.8); },
  revive: () => { tone(70, 0.9, 0.6, 'sine', 35); [262, 392, 523, 784, 1047].forEach((f, i) => tone(f, 1.6, 0.12, 'triangle', f, i * 0.1)); },
  ui: () => tone(820, 0.06, 0.2, 'triangle', 500),

  // ── 무협 레이어드 사운드: 중요한 층부터 적어, 자리가 모자라면 뒤의 장식음이 빠짐 ──
  // 여래신장: 범종 배음 + 지면 붕괴 붐
  ult_palm: () => {
    wet = 0.5;
    tone(62, 1.1, 0.55, 'sine', 24);
    [110, 220, 332, 554].forEach((f, i) => tone(f, 2.4 - i * 0.35, 0.2 - i * 0.035, 'sine', f * 0.995));
    noise(0.7, 0.45, 'lowpass', 700, 60); noise(0.08, 0.3, 'bandpass', 2200, 600);
  },
  // 2·3단 파동 여진 (n = 1, 2)
  ult_wave: n => { wet = 0.4; tone(78 - n * 10, 0.6, 0.45 - n * 0.06, 'sine', 28); noise(0.4, 0.28, 'lowpass', 900 - n * 200, 80); tone(220 + n * 112, 0.7, 0.07, 'sine'); },
  // 태극혜검 전개: 묵직하고 맑은 내공 공명(180 → 340Hz) + 옅은 배음 하나
  ult_taiji: () => {
    wet = 0.3;
    tone(180, 0.28, 0.45, 'sine', 340, 0, sfxBus, ac!.currentTime, 0.03);
    tone(180, 0.28, 0.16, 'triangle', 340, 0, sfxBus, ac!.currentTime, 0.03);
    tone(680, 0.28, 0.04, 'sine', 684, 0.02, sfxBus, ac!.currentTime, 0.05);
  },
  // 검 한 자루 명중: 고역 베기 노이즈 + 빠르게 떨어지는 관통 펀치. 타격마다 음정 0.93~1.12
  taiji_sword: () => {
    const p = 0.93 + Math.random() * 0.19;
    tone(1200 * p, 0.07, 0.24, 'triangle', 260 * p);
    noise(0.035, 0.42, 'highpass', 4200 * p, 7000 * p);
  },
  // 삼십육검 연격: n = 진행도(0~100), 갈수록 높고 짧게
  ult_36: n => { const k = Math.min(100, n) / 100, f = 2400 + 3600 * k; noise(0.07 - 0.03 * k, 0.55, 'bandpass', f, f * 2, 0, 6); tone(f * 0.6, 0.05, 0.05, 'triangle', f * 0.9); },
  // 발도 일섬
  ult_36_fin: () => { wet = 0.5; noise(0.3, 0.6, 'bandpass', 7000, 600, 0, 1.4); tone(95, 0.5, 0.5, 'sine', 30); tone(2960, 0.6, 0.08, 'triangle', 2900); tone(4440, 0.4, 0.04); },
  // 빙룡: 냉기 필터 스윕 + 쇄빙 크랙 연쇄
  ice_dragon: () => {
    wet = 0.45;
    noise(0.75, 0.45, 'bandpass', 350, 3800, 0, 3); tone(90, 0.6, 0.35, 'sawtooth', 45);
    [0.3, 0.37, 0.45, 0.54].forEach((d, i) => noise(0.045, 0.4, 'highpass', 5200 + i * 700, 8500, d));
    tone(2637, 0.35, 0.05, 'sine', 2600, 0.3);
  },
  // 만년빙룡창 쇄빙: 서리 바람 스윕 + 결정 크랙 4연속
  ice_shatter: () => {
    wet = 0.35;
    noise(0.34, 0.4, 'bandpass', 2200, 4800, 0, 3);
    [2800, 3900, 5200, 3400].forEach((f, i) => {
      const d = 0.02 + i * 0.038;
      tone(f, 0.075, 0.13, 'triangle', f * 0.97, d);
      tone(f * 1.51, 0.045, 0.05, 'square', f * 1.48, d);
      noise(0.018, 0.34, 'highpass', 5000, 8000, d);
    });
  },
  // 혼원벽력도: 기 모으기 → 내려찍기 → 낙뢰 1발
  hw_charge: () => {
    const at = ac!.currentTime;
    tone(110, 0.27, 0.22, 'sine', 360, 0, sfxBus, at, 0.2);
    tone(165, 0.27, 0.07, 'triangle', 540, 0, sfxBus, at, 0.2);
    noise(0.27, 0.12, 'bandpass', 300, 2200, 0, 4, sfxBus, at, 0.2);
  },
  hw_slam: () => {
    wet = 0.25;
    tone(140, 0.42, 0.65, 'sine', 42);
    noise(0.18, 0.42, 'lowpass', 1600, 120);
    noise(0.09, 0.25, 'bandpass', 900, 260, 0.015, 1.5);
  },
  hw_bolt: () => {
    const p = 0.9 + Math.random() * 0.24;
    noise(0.04, 0.5, 'highpass', 3600 * p);
    noise(0.14, 0.38, 'lowpass', 380 * p, 60);
    tone(78 * p, 0.14, 0.3, 'sine', 36);
  },
  // 거친 도기 파열 + 혈폭발
  blood_slash: () => { wet = 0.25; tone(155, 0.3, 0.3, 'sawtooth', 48); noise(0.22, 0.45, 'bandpass', 1100, 220, 0, 1.6); tone(70, 0.45, 0.45, 'sine', 30, 0.1); noise(0.3, 0.25, 'lowpass', 600, 90, 0.1); },
  // 암기 투척 / 독안개
  kunai: () => { noise(0.07, 0.4, 'bandpass', 3800, 8500, 0, 5); tone(3400, 0.06, 0.04, 'triangle', 1900); },
  poison_pop: () => { tone(190, 0.1, 0.2, 'sine', 70); noise(0.45, 0.2, 'highpass', 4200, 2400); },
  // 회오리 바람 / 착지 강타
  wind_kick: () => { noise(0.3, 0.5, 'lowpass', 350, 2400, 0, 5); noise(0.22, 0.18, 'bandpass', 1800, 600, 0.06, 2); },
  wind_land: () => { wet = 0.2; tone(130, 0.3, 0.5, 'sine', 38); noise(0.16, 0.35, 'lowpass', 900, 120); noise(0.3, 0.3, 'lowpass', 2200, 300, 0, 4); },
  // 빙궁: 냉기 응결 / 빙주 분출
  ice_cast: () => { noise(0.3, 0.2, 'bandpass', 2000, 6000, 0, 3); tone(1760, 0.3, 0.06, 'sine', 2637); },
  blizzard: () => { wet = 0.3; noise(1.6, 0.5, 'bandpass', 500, 2400, 0, 1); tone(60, 1.2, 0.55, 'sine', 30); noise(1.2, 0.25, 'highpass', 3000, 6000, 0.2); },
  ice_burst: () => { wet = 0.25; noise(0.18, 0.4, 'highpass', 3800, 7000); tone(120, 0.25, 0.3, 'sine', 45); },
  // 검기 튕김
  parry_shot: () => { wet = 0.2; tone(2793, 0.13, 0.11, 'triangle', 2750); tone(4186, 0.08, 0.05); noise(0.025, 0.2, 'highpass', 6000); },
  // 화염 폭발 / 천둥 균열
  fire_blast: () => { wet = 0.35; tone(100, 0.55, 0.45, 'sine', 32); noise(0.6, 0.45, 'lowpass', 1800, 100); noise(0.35, 0.18, 'bandpass', 700, 2200, 0.05, 1); },
  thunder_big: () => { wet = 0.4; noise(0.07, 0.55, 'highpass', 3200); noise(0.12, 0.4, 'bandpass', 2400, 500, 0.03, 2); tone(75, 0.5, 0.4, 'sine', 30); noise(0.8, 0.35, 'lowpass', 450, 50, 0.07); },
};

export function sfx(name: Sfx, n = 0) {
  try {
    if (!ac || ac.state !== 'running' || settings.muted || settings.sfx <= 0) return;
    const now = performance.now();
    if (now - (last[name] ?? -1e9) < GAP[name]) return;
    cap = PRIORITY.has(name) ? MAX_VOICES : COMMON_VOICES;
    if (voices >= cap) return;
    last[name] = now; wet = 0; SOUNDS[name](n);
  } catch { /* 무시 */ } finally { wet = 0; }
}

// --- BGM: 동양 5음계. 고요(D E G A B), 전투·보스(D F G A C) ---
const MAJ = [146.8, 164.8, 196, 220, 246.9, 293.7, 329.6, 392, 440, 493.9], MIN = [146.8, 174.6, 196, 220, 261.6, 293.7, 349.2, 392, 440, 523.3];
const SONG: Record<Mood, { scale: number[]; step: number; pluck: number[]; lead: number[]; drum: number[] }> = {
  calm: { scale: MAJ, step: 0.4, pluck: [0, -1, 3, -1, 5, -1, -1, -1, 2, -1, 4, -1, 6, -1, -1, -1], lead: [8, 7, 6, 8, 9, 8, 7, 5], drum: [0] },
  battle: { scale: MIN, step: 0.17, pluck: [5, -1, 5, 3, 6, 5, 3, -1, 2, 2, 3, 5, 7, 6, 5, 3], lead: [8, 7, 5, 7, 8, 9, 7, 6], drum: [0, 3, 6, 8, 11, 14] },
  boss: { scale: MIN, step: 0.15, pluck: [0, 0, 5, 0, 1, 0, 6, 5, 0, 0, 7, 0, 9, 8, 7, 5], lead: [9, 8, 9, 6, 9, 8, 7, 5], drum: [0, 2, 3, 6, 8, 10, 11, 12, 14, 15] },
};
/** 고쟁·비파: 톱니파를 저역 필터로 빠르게 닫아 현을 뜯는 음색 */
function pluck(f: number, t: number, vol: number) {
  const o = ac!.createOscillator(), lp = ac!.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = f;
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.3);
  o.connect(lp); lp.connect(env(track!, t, vol, 0.8, 0.003)); run(o, t, 0.8, false);
}
/** 대금: 사인 + 늦게 들어오는 비브라토 + 숨소리 */
function flute(f: number, t: number, dur: number, vol: number) {
  const o = ac!.createOscillator(), lfo = ac!.createOscillator(), depth = ac!.createGain();
  o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.1);
  lfo.frequency.value = 5.5; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.012, t + dur * 0.6);
  lfo.connect(depth); depth.connect(o.frequency);
  o.connect(env(track!, t, vol, dur, 0.12)); run(o, t, dur, false); run(lfo, t, dur, false);
  tone(f * 2, dur, vol * 0.15, 'triangle', f * 2, 0, track!, t, 0.15);
  noise(dur * 0.7, vol * 0.25, 'bandpass', f * 3, f * 3, 0, 1.5, track!, t);
}
let mood: Mood | undefined, track: GainNode | undefined, step = 0, nextAt = 0;

function setMood(m: Mood) {
  if (!ac || m === mood) return;
  const t = ac.currentTime, old = track;
  if (old) {
    old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t);
    old.gain.linearRampToValueAtTime(0, t + 0.4); setTimeout(() => old.disconnect(), 3000);
  }
  track = ac.createGain(); track.gain.setValueAtTime(0, t); track.gain.linearRampToValueAtTime(1, t + 0.4); track.connect(bgmBus);
  mood = m; step = 0; nextAt = t + 0.05;
}
function schedule() {
  if (!ac || !track || !mood || ac.state !== 'running') return;
  const s = SONG[mood];
  if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05;
  for (; nextAt < ac.currentTime + 0.3; nextAt += s.step, step++) {
    const i = step % 16, p = s.pluck[i], N = s.scale;
    if (p >= 0) {
      // 마디 첫 음에는 가끔 꾸밈음
      if (i === 0 && step % 32 === 16) [3, 2, 1].forEach(n => pluck(N[p + n], nextAt - n * 0.045, 0.08));
      pluck(N[p], nextAt, mood === 'calm' ? 0.2 : 0.16);
    }
    if (i % 8 === 0 && (mood !== 'calm' || step % 32 < 24)) flute(N[s.lead[(step / 8) % 8]], nextAt, s.step * 7.5, mood === 'boss' ? 0.14 : 0.11);
    if (s.drum.includes(i) && (mood !== 'calm' || step % 32 === 0)) {
      tone(mood === 'boss' ? 95 : 120, 0.4, i % 8 ? 0.3 : 0.55, 'sine', 42, 0, track, nextAt);
      noise(0.07, 0.15, 'lowpass', 500, 200, 0, 1, track, nextAt);
    }
  }
}

export function initAudio(game: { scene: any }) {
  const unlock = () => { const c = ensure(); if (c && c.state !== 'running' && !document.hidden) c.resume().catch(() => {}); };
  for (const e of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(e, unlock, true);
  window.addEventListener('click', e => { if ((e.target as Element)?.closest?.('button')) sfx('ui'); }, true);
  window.addEventListener('murim-settings', applyVolume);
  document.addEventListener('visibilitychange', () => { (document.hidden ? ac?.suspend() : ac?.resume())?.catch(() => {}); });
  setInterval(() => {
    try {
      const sc = game.scene, b = sc.isActive('battle') || sc.isPaused('battle') ? sc.getScene('battle') : undefined;
      setMood(b ? (b.boss ? 'boss' : 'battle') : 'calm');
      schedule();
    } catch { /* 무시 */ }
  }, 100);
}

/** 유성일섬: 오디오 시계로 4타를 직접 예약 (쿨타임·지연 없음) */
export function playMeteorFlash() {
  if (!ac || ac.state !== 'running' || settings.muted || settings.sfx <= 0) return;
  if (voices + 5 > MAX_VOICES) return;
  const c = ac, t = c.currentTime;
  const cut = (at: number, from: number, to: number, dur: number, vol: number, q: number) => {
    const s = c.createBufferSource(), hp = c.createBiquadFilter(), bp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf; hp.type = 'highpass'; hp.frequency.value = 1800; bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(from, at); bp.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + 0.003); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    s.connect(hp).connect(bp).connect(g).connect(sfxBus); run(s, at, dur, true);
  };
  [[4600, 1600], [5400, 1900], [6400, 2200]].forEach(([a, b], i) => cut(t + i * 0.045, a, b, 0.055, 1.1, 2.2));
  cut(t + 0.145, 7800, 1100, 0.11, 1.4, 0.8);
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = 3200; g.gain.setValueAtTime(0.06, t + 0.145); g.gain.exponentialRampToValueAtTime(0.001, t + 0.195);
  o.connect(g).connect(sfxBus); run(o, t + 0.145, 0.05, true);
}

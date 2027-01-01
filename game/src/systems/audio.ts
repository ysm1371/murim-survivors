/** 외부 음원 없는 Web Audio 합성 사운드. 모든 진입점은 실패해도 게임에 영향 없음 */
import { settings } from './settings';

export type Sfx = 'swing' | 'hit' | 'crit' | 'palm' | 'thunder' | 'move' | 'pickup' | 'break' | 'well' | 'level' | 'boss' | 'hurt' | 'ui' | 'swish' | 'clash' | 'magnet' | 'fail' | 'war' | 'revive'
  | 'ult_palm' | 'ult_wave' | 'ult_taiji' | 'taiji_sword' | 'ult_36' | 'ult_36_fin' | 'ice_dragon' | 'blood_slash'
  | 'kunai' | 'poison_pop' | 'wind_kick' | 'wind_land' | 'parry_shot' | 'fire_blast' | 'thunder_big' | 'ice_cast' | 'ice_burst' | 'blizzard'
  | 'ice_shatter' | 'hw_charge' | 'hw_slam' | 'hw_bolt' | 'dragon_storm';
const GAP: Record<Sfx, number> = { swing: 80, hit: 45, crit: 90, palm: 120, thunder: 140, move: 100, pickup: 50, break: 90, well: 400, level: 500, boss: 1500, hurt: 200, ui: 60, swish: 30, clash: 150, magnet: 400, fail: 200, war: 1500, revive: 1500,
  ult_palm: 600, ult_wave: 100, ult_taiji: 900, dragon_storm: 500, taiji_sword: 28, ult_36: 45, ult_36_fin: 400, ice_dragon: 250, blood_slash: 180,
  kunai: 75, poison_pop: 110, wind_kick: 170, wind_land: 200, parry_shot: 90, fire_blast: 200, thunder_big: 100, ice_cast: 250, ice_burst: 120, blizzard: 800,
  ice_shatter: 220, hw_charge: 250, hw_slam: 200, hw_bolt: 30 };
const MAX_VOICES = 24;
// 타격음 같은 일반 소리는 COMMON까지만 써서, 궁극기·경고음 자리를 남김. 어떤 경우에도 MAX_VOICES는 넘지 않음
const COMMON_VOICES = 16;
const PRIORITY: ReadonlySet<Sfx> = new Set<Sfx>(['hurt', 'boss', 'level', 'war', 'revive', 'ult_palm', 'ult_wave', 'ult_taiji', 'taiji_sword', 'ult_36', 'ult_36_fin', 'blizzard', 'ice_dragon', 'blood_slash', 'fire_blast', 'thunder_big', 'ice_shatter', 'hw_charge', 'hw_slam', 'hw_bolt', 'dragon_storm']);
let cap = COMMON_VOICES, wet = 0, verbIn: GainNode, bgmVerbIn: GainNode;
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
    const bgmVerb = c.createConvolver(), bgmVerbOut = c.createGain();
    bgmVerb.buffer = ir; bgmVerbIn = c.createGain(); bgmVerbOut.gain.value = 0.5;
    bgmVerbIn.connect(bgmVerb); bgmVerb.connect(bgmVerbOut); bgmVerbOut.connect(bgmBus);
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
  // 태극혜검 발동: 사찰 대종 공명. 살짝 어긋난 배음쌍이 맥놀이를 만듦
  ult_taiji: () => {
    wet = 0.55;
    [[65, 3.4, 0.42], [65.7, 3.2, 0.24], [131, 2.8, 0.2], [156.5, 2.4, 0.13], [197, 1.9, 0.08], [263, 1.4, 0.05]]
      .forEach(([f, d, v]) => tone(f, d, v, 'sine', f * 0.996, 0, sfxBus, ac!.currentTime, 0.012));
    noise(0.12, 0.3, 'lowpass', 700, 150);
  },
  // 검 한 자루 명중: 묵직한 내공 타격 "팍". 타격마다 음정 0.93~1.09
  taiji_sword: () => {
    const p = 0.93 + Math.random() * 0.16;
    tone(150 * p, 0.09, 0.34, 'sine', 52 * p);
    noise(0.045, 0.26, 'lowpass', 1100 * p, 240);
    noise(0.022, 0.2, 'bandpass', 2100 * p, 1300 * p, 0, 1.4);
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
  // 만년빙룡창 발동: 폭풍 설원 질주(강풍 + 서리 가루 + 휘파람 바람)
  dragon_storm: () => {
    wet = 0.4;
    const at = ac!.currentTime;
    noise(1.25, 0.5, 'bandpass', 320, 2600, 0, 1.3, sfxBus, at, 0.22);
    noise(1.0, 0.2, 'highpass', 3200, 7000, 0.08, 0.7, sfxBus, at, 0.3);
    noise(1.15, 0.38, 'lowpass', 520, 110, 0, 1, sfxBus, at, 0.15);
    noise(0.9, 0.22, 'bandpass', 850, 1900, 0.12, 14, sfxBus, at, 0.35);
    tone(74, 0.9, 0.22, 'sine', 40, 0, sfxBus, at, 0.15);
  },
  // 빙결파쇄: 육중한 얼음 덩어리 강타(저중음) + 빙정 크랙
  ice_shatter: () => {
    wet = 0.3;
    tone(118, 0.34, 0.6, 'sine', 38);
    noise(0.22, 0.45, 'lowpass', 900, 110);
    noise(0.07, 0.4, 'bandpass', 1700, 700, 0, 2.5);
    tone(237, 0.14, 0.14, 'triangle', 150, 0.012);
    [0.035, 0.08, 0.135].forEach((d, i) => noise(0.022, 0.22 - i * 0.04, 'highpass', 4200 + i * 900, 6500, d));
  },
  // 혼원벽력도: 기 모으기 → 내려찍기 → 낙뢰 1발
  // 묵직한 내공 응축: 저음에서 단단하게 끌어올림 (차징 0.25초)
  hw_charge: () => {
    const at = ac!.currentTime;
    tone(52, 0.34, 0.5, 'sine', 150, 0, sfxBus, at, 0.22);
    tone(53.5, 0.34, 0.2, 'sawtooth', 154, 0, sfxBus, at, 0.24);
    tone(104, 0.34, 0.14, 'triangle', 300, 0, sfxBus, at, 0.24);
    noise(0.32, 0.18, 'lowpass', 160, 900, 0, 6, sfxBus, at, 0.24);
  },
  // 폭압 충격 일격: 기압 폭발 + 지면 강타가 동시에
  hw_slam: () => {
    wet = 0.25;
    tone(92, 0.7, 0.75, 'sine', 26);
    noise(0.4, 0.55, 'lowpass', 2400, 70);
    tone(185, 0.16, 0.24, 'square', 44);
    noise(0.07, 0.36, 'highpass', 1800, 900);
    noise(0.6, 0.2, 'lowpass', 220, 50, 0.08);
  },
  // 대형 낙뢰: 하늘 찢는 방전 크랙 + 천둥 럼블. 번개마다 재생하므로 목소리 3개로 제한
  hw_bolt: () => {
    const p = 0.9 + Math.random() * 0.22;
    noise(0.09, 0.5, 'highpass', 5200 * p, 1600);
    noise(0.52, 0.28, 'lowpass', 420 * p, 55, 0.025);
    tone(1900 * p, 0.07, 0.07, 'sawtooth', 220);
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

// --- BGM: 외부 음원 없이 악보 문자열을 합성. 숫자·a~f = 음계 위치(시작), '-' = 늘임, '.' = 쉼 ---
type Track = 'title' | 'cave' | 'bamboo' | 'canyon' | 'battlefield' | 'ice' | 'namgung' | 'hwasan' | 'boss1' | 'boss2' | 'boss3';
type Inst = 'daegeum' | 'piri' | 'strings' | 'zheng' | 'geomungo' | 'pipa';
type Drum = 'daego' | 'kung' | 'deok' | 'kkwaeng' | 'blade';
interface Part { i: Inst; v: number; oct?: number; p: string }
interface Song {
  /** 16분음표 1칸(초). 곡 안에서는 고정 — 보스 체력에 따른 가속 없음 */
  step: number; scale: number[]; parts: Part[]; drums?: Partial<Record<Drum, string>>;
  pad?: { every: number; chords: number[][]; v: number; choir?: boolean }; amb?: 'fire' | 'wind';
}
const PYEONG = [0, 2, 4, 7, 9], GYEMYEON = [0, 3, 5, 7, 10], SALGI = [0, 1, 3, 6, 7];
const SONGS: Record<Track, Song> = {
  // 강호의 서막: 유려한 현·대금 + 절제된 대북
  title: { step: 0.22, scale: PYEONG, parts: [
    { i: 'daegeum', v: 0.19, oct: 1, p: '5---7---8-------7-5-7---8---a---9---8---7-------5-7-8-7-5-------' },
    { i: 'strings', v: 0.09, p: '0---------------3---------------2---------------4-------3-------' },
    { i: 'zheng', v: 0.13, p: '0.2.3.5.3.2.....3.5.7.8.7.5.....2.4.5.7.5.4.....4.5.7.9.a.......' },
  ], drums: { daego: 'x...............x.......x.......', deok: '............x.x.............x...' } },
  // 모닥불과 비급: 거문고·고쟁 아르페지오 + 장작 타는 소리
  cave: { step: 0.3, scale: PYEONG, amb: 'fire', parts: [
    { i: 'geomungo', v: 0.17, p: '0---..3.5---....2---..4.7---....3---..5.8---....1---..3.5-------' },
    { i: 'zheng', v: 0.07, oct: 1, p: '....5.7.8.......3...5.7.......5.....7.8.a...........8.7.5.......' },
  ] },
  // 야간 순찰: 저음 장구 + 서늘한 대금·피리
  bamboo: { step: 0.17, scale: GYEMYEON, parts: [
    { i: 'daegeum', v: 0.15, oct: 1, p: 'a-------9---8---....7-------5---................6---7---5-------' },
    { i: 'piri', v: 0.05, p: '................................5-----6-5-------3-----2---0-----' },
    { i: 'geomungo', v: 0.13, oct: -1, p: '0.....0...1.0...0.....0...3.2...' },
  ], drums: { kung: 'x.....x.....x...x.....x...x.....', deok: '....x.......x.x.....x.....x...x.' } },
  // 호걸의 난투: 강한 타악 + 꽹과리
  canyon: { step: 0.14, scale: GYEMYEON, parts: [
    { i: 'pipa', v: 0.1, p: '0.00.3.5.5.3.2..0.00.3.5.7.6.5..' },
    { i: 'piri', v: 0.07, oct: 1, p: '5---3-5-7---5---8-7-5---3-------....5-7-8---7---a-8-7-5-3---5---' },
  ], drums: { daego: 'x..x..x.x..x..x.', kung: '..x...x...x.x.x.', deok: '....x.......x.xx', kkwaeng: 'x.x...x.x.x...xx' } },
  // 쉴 틈 없는 혈투: 16비트 쾌속 북 + 날렵한 비파
  battlefield: { step: 0.11, scale: GYEMYEON, parts: [
    { i: 'pipa', v: 0.1, p: '5535653.5535875.3323532.6657875.' },
    { i: 'strings', v: 0.06, p: '5-------6-------7-------6---5---3-------5-------2-------3---4---' },
  ], drums: { daego: 'x...x...x..xx...', kung: '..x...x...x...x.', deok: 'xx.xxx.xxx.xxx.x' } },
  // 눈보라 질주: 차가운 고쟁 속주 + 설원 패드
  ice: { step: 0.12, scale: GYEMYEON, amb: 'wind', parts: [
    { i: 'zheng', v: 0.075, oct: 1, p: '05783578a8753875058a358ac a875875'.replace(/ /g, '') },
    { i: 'daegeum', v: 0.08, oct: 1, p: '................................a-----------8---9-----------7---' },
  ], pad: { every: 32, v: 0.05, chords: [[0, 2, 3], [1, 3, 5]] }, drums: { daego: 'x.......x.....x.', deok: '....x.......x...' } },
  // 연무장 대련: 경쾌한 비파 + 장구
  namgung: { step: 0.14, scale: PYEONG, parts: [
    { i: 'pipa', v: 0.11, p: '5.78.7.58.a8.7..3.57.5.37.87.5..' },
    { i: 'daegeum', v: 0.08, oct: 1, p: '................................8---7-5-7-------a---8-7-5-------' },
    { i: 'geomungo', v: 0.12, oct: -1, p: '0...3...4...3...' },
  ], drums: { kung: 'x..x..x.x..x....', deok: '..x...x...x.x.x.' } },
  // 결전의 산봉우리: 비장한 고속 현악 + 대북
  hwasan: { step: 0.12, scale: GYEMYEON, parts: [
    { i: 'strings', v: 0.085, oct: 1, p: 'a-----8-7---8---9-----7-5---7---8-----7-5---3-5-7---8---a---c---' },
    { i: 'pipa', v: 0.065, p: '0357035713581358035703572468246 8'.replace(/ /g, '') },
  ], pad: { every: 32, v: 0.04, chords: [[0, 2, 3], [4, 6, 8]] }, drums: { daego: 'x.....x.x.....x.x.....x.x..x.xx.', deok: '....x.......x...' } },
  // 살기 팽창: 반음계 단조 + 광폭 리듬
  boss1: { step: 0.13, scale: SALGI, parts: [
    { i: 'geomungo', v: 0.16, oct: -1, p: '00.0.1000.0.3.2100.0.1004.3.2.1.' },
    { i: 'strings', v: 0.075, oct: 1, p: '5---------------6---------------8-------------7-6---5---6-------' },
    { i: 'piri', v: 0.05, oct: 1, p: '................3-4-3---........................8-9-8-6-5-------' },
  ], drums: { daego: 'x..x..x.x.x..xxx', kung: '..x...x...x...x.', deok: '....x..x....x.x.' } },
  // 7/8 변박 긴박감 (1마디 = 14칸, 2+2+3)
  boss2: { step: 0.115, scale: GYEMYEON, parts: [
    { i: 'strings', v: 0.085, oct: 1, p: '5.5.6.5.8.7.6.5.5.6.5.a.9.8.' },
    { i: 'pipa', v: 0.09, p: '0.0.0.3.5.3.2.0.0.0.5.6.5.3.' },
  ], drums: { daego: 'x...x...x.....', kung: '..x...x...x.x.', deok: '......x.....xx', blade: 'x...x...x.x.x.' } },
  // 초월적 경지: 서늘한 합창 패드 + 칼날 같은 고음 타악
  boss3: { step: 0.14, scale: GYEMYEON, parts: [
    { i: 'zheng', v: 0.065, oct: 2, p: '5.......3.......6.....5.........7.......5.......a...9...8.......' },
    { i: 'strings', v: 0.065, p: '0-------1-------0-------3---2---' },
  ], pad: { every: 32, v: 0.075, choir: true, chords: [[0, 3, 5], [1, 3, 6], [0, 2, 5], [2, 4, 7]] }, drums: { daego: 'x...........x.x.', blade: '....x..x....x.xx', kkwaeng: '............................x...' } },
};
const ROOT = 146.83;
const freq = (scale: number[], deg: number, oct = 0) => ROOT * 2 ** ((scale[deg % scale.length] + 12 * (Math.floor(deg / scale.length) + oct)) / 12);

/** 현을 뜯는 음색: 저역 필터를 빠르게 닫음 */
function pluck(f: number, t: number, vol: number, dur: number, type: OscillatorType, bright: number) {
  const o = ac!.createOscillator(), lp = ac!.createBiquadFilter();
  o.type = type; o.frequency.setValueAtTime(f * 1.012, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * bright, t); lp.frequency.exponentialRampToValueAtTime(f * 1.4, t + dur * 0.5);
  o.connect(lp); lp.connect(env(track!, t, vol, dur, 0.004)); run(o, t, dur, false);
}
/** 길게 끄는 음색(대금·피리·현악): 어긋난 두 진동 + 늦게 들어오는 농현 */
function bow(f: number, t: number, dur: number, vol: number, type: OscillatorType, cutoff: number, detune: number) {
  const lp = ac!.createBiquadFilter(), g = env(track!, t, vol, dur, Math.min(0.14, dur * 0.35));
  const lfo = ac!.createOscillator(), depth = ac!.createGain();
  lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.connect(g);
  lfo.frequency.value = 5.5; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.01, t + dur * 0.6);
  lfo.connect(depth); run(lfo, t, dur, false);
  for (const d of [-detune, detune]) {
    const o = ac!.createOscillator();
    o.type = type; o.frequency.value = f; o.detune.value = d;
    depth.connect(o.frequency); o.connect(lp); run(o, t, dur, false);
  }
}
const PLAY: Record<Inst, (f: number, t: number, dur: number, v: number) => void> = {
  daegeum: (f, t, dur, v) => { bow(f, t, dur, v * 0.6, 'sine', 6000, 3); noise(dur * 0.7, v * 0.2, 'bandpass', f * 3, f * 3, 0, 1.5, track!, t); },
  piri: (f, t, dur, v) => bow(f, t, dur, v, 'square', Math.min(9000, f * 4), 2),
  strings: (f, t, dur, v) => bow(f, t, dur, v, 'sawtooth', Math.min(9000, f * 5), 9),
  zheng: (f, t, _d, v) => { pluck(f, t, v, 0.9, 'sawtooth', 9); pluck(f * 2, t, v * 0.35, 0.5, 'triangle', 6); },
  geomungo: (f, t, dur, v) => { pluck(f, t, v, Math.max(0.9, dur), 'sawtooth', 5); noise(0.025, v * 0.35, 'bandpass', 900, 500, 0, 1.5, track!, t); },
  pipa: (f, t, _d, v) => { pluck(f, t, v, 0.28, 'square', 7); pluck(f, t, v * 0.5, 0.2, 'sawtooth', 12); },
};
const HIT: Record<Drum, (t: number) => void> = {
  daego: t => { tone(96, 0.45, 0.46, 'sine', 40, 0, track!, t); noise(0.08, 0.14, 'lowpass', 500, 180, 0, 1, track!, t); },
  kung: t => tone(170, 0.17, 0.2, 'sine', 88, 0, track!, t),
  deok: t => { noise(0.045, 0.14, 'bandpass', 1900, 1500, 0, 1.6, track!, t); tone(430, 0.04, 0.07, 'triangle', 300, 0, track!, t); },
  kkwaeng: t => { tone(1480, 0.11, 0.035, 'square', 1455, 0, track!, t); tone(2233, 0.08, 0.025, 'square', 2200, 0, track!, t); noise(0.06, 0.06, 'highpass', 5000, 5000, 0, 1, track!, t); },
  blade: t => { noise(0.035, 0.11, 'highpass', 7600, 9000, 0, 1, track!, t); tone(5274, 0.07, 0.022, 'triangle', 5200, 0, track!, t); },
};
/** 패드·합창: 합창은 두 개의 포먼트 대역을 통과 */
function pad(f: number, t: number, dur: number, vol: number, choir: boolean) {
  const g = env(track!, t, vol, dur, dur * 0.35);
  const filters = (choir ? [750, 1150] : [1100]).map(hz => {
    const x = ac!.createBiquadFilter(); x.type = choir ? 'bandpass' : 'lowpass'; x.frequency.value = hz; x.Q.value = choir ? 3 : 0.7; x.connect(g); return x;
  });
  for (const d of [-7, 7]) {
    const o = ac!.createOscillator();
    o.type = choir ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = d;
    filters.forEach(x => o.connect(x)); run(o, t, dur, false);
  }
}
/** 악보를 칸별 [음, 길이]로 한 번만 해석 */
const parsed = new Map<string, ([number, number] | undefined)[]>();
function notes(p: string) {
  let out = parsed.get(p);
  if (!out) {
    out = Array.from(p, (c, i) => {
      if (c === '.' || c === '-') return undefined;
      let len = 1; while (p[i + len] === '-') len++;
      return [parseInt(c, 36), len] as [number, number];
    });
    parsed.set(p, out);
  }
  return out;
}
let current: Track | undefined, track: GainNode | undefined, step = 0, nextAt = 0;
const FADE = 1.2;

/** 이전 곡을 줄이면서 새 곡을 키우는 크로스페이드 */
function setTrack(name: Track) {
  if (!ac || ac.state !== 'running' || name === current) return;
  const t = ac.currentTime, old = track;
  if (old) {
    old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t);
    old.gain.linearRampToValueAtTime(0, t + FADE); setTimeout(() => old.disconnect(), 5000);
  }
  track = ac.createGain(); track.gain.setValueAtTime(0, t); track.gain.linearRampToValueAtTime(1, t + FADE); track.connect(bgmBus);
  const send = ac.createGain(); send.gain.value = 0.28; track.connect(send); send.connect(bgmVerbIn);
  current = name; step = 0; nextAt = t + 0.05;
}
function schedule() {
  if (!ac || !track || !current || ac.state !== 'running' || settings.muted || settings.bgm <= 0) return;
  const s = SONGS[current];
  if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05;
  for (; nextAt < ac.currentTime + 0.3; nextAt += s.step, step++) {
    for (const part of s.parts) {
      const n = notes(part.p)[step % part.p.length];
      if (n) PLAY[part.i](freq(s.scale, n[0], part.oct), nextAt, n[1] * s.step * 0.97, part.v);
    }
    for (const [k, p] of Object.entries(s.drums ?? {}) as [Drum, string][]) if (p[step % p.length] === 'x') HIT[k](nextAt);
    const P = s.pad;
    if (P && step % P.every === 0) for (const d of P.chords[step / P.every % P.chords.length]) pad(freq(s.scale, d, P.choir ? 1 : 0), nextAt, P.every * s.step * 1.1, P.v, !!P.choir);
    if (s.amb === 'fire') {
      if (Math.random() < 0.3) noise(0.018, 0.02 + Math.random() * 0.07, 'highpass', 2200 + Math.random() * 3500, 3000, Math.random() * s.step, 1, track, nextAt);
      if (step % 16 === 0) noise(s.step * 18, 0.05, 'lowpass', 320, 240, 0, 1, track, nextAt, s.step * 5);
    }
    if (s.amb === 'wind' && step % 32 === 0) noise(s.step * 34, 0.09, 'bandpass', 420, 1300, 0, 2.5, track, nextAt, s.step * 16);
  }
}
const BOSS_TRACK: Record<string, Track> = { namgung: 'boss2', hwasan: 'boss3' };
/** 지금 화면에 맞는 곡. undefined면 현재 곡 유지 */
function trackFor(sc: any): Track | undefined {
  if (sc.isActive('battle') || sc.isPaused('battle')) {
    const b = sc.getScene('battle');
    if (!b.area) return;
    // 처치 후 선택 창(choosing)까지는 보스 곡 유지, 무한 생존을 고르면 지역 곡으로 복귀
    return b.bossBgm && (b.boss || b.choosing) ? BOSS_TRACK[b.bossStage] ?? 'boss1' : b.area as Track;
  }
  if (sc.isActive('title')) return 'title';
  return ['cave', 'panel', 'map', 'result'].some(k => sc.isActive(k)) ? 'cave' : undefined;
}

export function initAudio(game: { scene: any }) {
  const unlock = () => { const c = ensure(); if (c && c.state !== 'running' && !document.hidden) c.resume().catch(() => {}); };
  for (const e of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(e, unlock, true);
  window.addEventListener('click', e => { if ((e.target as Element)?.closest?.('button')) sfx('ui'); }, true);
  window.addEventListener('murim-settings', applyVolume);
  document.addEventListener('visibilitychange', () => { (document.hidden ? ac?.suspend() : ac?.resume())?.catch(() => {}); });
  setInterval(() => {
    try {
      const next = trackFor(game.scene);
      if (next) setTrack(next);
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

/** 외부 음원 없는 Web Audio 합성 사운드. 모든 진입점은 실패해도 게임에 영향 없음 */
import { settings } from './settings';

export type Sfx = 'swing' | 'hit' | 'crit' | 'palm' | 'thunder' | 'move' | 'pickup' | 'break' | 'well' | 'level' | 'boss' | 'hurt' | 'ui' | 'swish' | 'clash' | 'magnet' | 'fail' | 'war' | 'revive'
  | 'ult_palm' | 'ult_wave' | 'ult_taiji' | 'taiji_sword' | 'ult_36' | 'ult_36_fin' | 'ice_dragon' | 'blood_slash'
  | 'kunai' | 'poison_pop' | 'wind_kick' | 'wind_land' | 'parry_shot' | 'fire_blast' | 'thunder_big' | 'ice_cast' | 'ice_burst' | 'blizzard'
  | 'ice_shatter' | 'hw_charge' | 'hw_slam' | 'hw_bolt' | 'dragon_storm'
  | 'emperor_slash' | 'emperor_hit';
const GAP: Record<Sfx, number> = { swing: 80, hit: 45, crit: 90, palm: 120, thunder: 140, move: 100, pickup: 50, break: 90, well: 400, level: 500, boss: 1500, hurt: 200, ui: 60, swish: 30, clash: 150, magnet: 400, fail: 200, war: 1500, revive: 1500,
  ult_palm: 600, ult_wave: 100, ult_taiji: 900, dragon_storm: 500, taiji_sword: 25, ult_36: 45, ult_36_fin: 400, ice_dragon: 250, blood_slash: 180,
  kunai: 75, poison_pop: 110, wind_kick: 170, wind_land: 200, parry_shot: 90, fire_blast: 200, thunder_big: 100, ice_cast: 250, ice_burst: 120, blizzard: 800,
  ice_shatter: 220, hw_charge: 250, hw_slam: 200, hw_bolt: 30,
  emperor_slash: 35, emperor_hit: 28 };
const MAX_VOICES = 24;
// 타격음 같은 일반 소리는 COMMON까지만 써서, 궁극기·경고음 자리를 남김. 어떤 경우에도 MAX_VOICES는 넘지 않음
const COMMON_VOICES = 16;
const PRIORITY: ReadonlySet<Sfx> = new Set<Sfx>(['hurt', 'boss', 'level', 'war', 'revive', 'ult_palm', 'ult_wave', 'ult_taiji', 'taiji_sword', 'ult_36', 'ult_36_fin', 'blizzard', 'ice_dragon', 'blood_slash', 'fire_blast', 'thunder_big', 'ice_shatter', 'hw_charge', 'hw_slam', 'hw_bolt', 'dragon_storm', 'emperor_slash', 'emperor_hit']);
let cap = COMMON_VOICES, wet = 0, verbIn: GainNode;
/** BGM 체인 끝단 볼륨. softLp·punchLp는 특정 효과음만 거치는 로우패스, dest는 지금 재생 중인 효과음의 출구 */
let bgmMaster: GainNode, softLp: BiquadFilterNode, punchLp: BiquadFilterNode, dest: AudioNode | undefined;
const SOFT: ReadonlySet<Sfx> = new Set<Sfx>(['dragon_storm', 'ice_shatter', 'hw_charge', 'hw_slam', 'hw_bolt']);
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
    sfxBus = c.createGain(); bgmBus = c.createGain(); sfxBus.connect(comp);
    const lowpass = (hz: number, q: number, out: AudioNode) => {
      const x = c.createBiquadFilter(); x.type = 'lowpass'; x.frequency.value = hz; x.Q.value = q; x.connect(out); return x;
    };
    softLp = lowpass(6500, 0.5, sfxBus); punchLp = lowpass(1400, 0.7, sfxBus);
    // BGM 전용 체인: bgmBus → lowpass → (원음 + 지연 잔향) → 컴프레서 → master. 효과음 컴프레서와 분리해 서로 눌리지 않게 함
    const bgmComp = c.createDynamicsCompressor();
    bgmComp.threshold.value = -8; bgmComp.ratio.value = 2.5; bgmComp.attack.value = 0.01; bgmComp.release.value = 0.25;
    bgmMaster = c.createGain(); bgmComp.connect(bgmMaster); bgmMaster.connect(limit);
    const bgmLp = lowpass(3200, 0.7, bgmComp);
    const delay = c.createDelay(1), feedback = c.createGain(), delayWet = c.createGain();
    delay.delayTime.value = 0.24; feedback.gain.value = 0.22; delayWet.gain.value = 0.18;
    bgmBus.connect(bgmLp); bgmLp.connect(delay); delay.connect(feedback); feedback.connect(delay); delay.connect(delayWet); delayWet.connect(bgmComp);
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
  sfxBus.gain.setTargetAtTime(settings.sfx * m * 0.94, ac.currentTime, 0.03);
  // 기본 설정(bgm 0.6)에서 0.24
  bgmMaster.gain.setTargetAtTime(settings.bgm * m * 0.4, ac.currentTime, 0.03);
}

function env(out: AudioNode, t: number, vol: number, dur: number, attack = 0.005) {
  const g = ac!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out === sfxBus ? dest ?? out : out);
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
  // 태극혜검 발동(D안): 종채 타격 + 대종 배음 4층. 196·198.2Hz의 맥놀이로 "웅~웅~" 울림
  ult_taiji: () => {
    wet = 0.15;
    const at = ac!.currentTime;
    noise(0.03, 0.55, 'bandpass', 420, 420, 0, 1.5, sfxBus, at, 0.002);
    ([[196, 1.1, 0.42], [198.2, 1.15, 0.2], [392, 0.85, 0.3], [541, 0.55, 0.18], [798, 0.32, 0.09]] as const)
      .forEach(([f, d, v]) => tone(f, d, v, 'sine', f, 0, sfxBus, at, 0.006));
  },
  // 태극혜검 타격(C안): 내공 펀치 + 검기 관통을 동시에. 타격마다 음정 0.92~1.12
  taiji_sword: () => {
    const p = 0.92 + Math.random() * 0.2;
    dest = punchLp; tone(340 * p, 0.075, 0.45, 'triangle', 95 * p, 0, sfxBus, ac!.currentTime, 0.002);
    dest = undefined; noise(0.032, 0.32, 'bandpass', 2100 * p, 2100 * p, 0, 1.8, sfxBus, ac!.currentTime, 0.001);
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
  // 제왕검형 일섬: 면도날 바람 베기 + 예리한 금속 잔향
  emperor_slash: () => { wet = 0.3; noise(0.11, 0.55, 'bandpass', 4200, 9500, 0, 5); noise(0.05, 0.2, 'highpass', 7000, 9000); tone(3520, 0.22, 0.05, 'triangle', 3450, 0.025); tone(5274, 0.15, 0.025, 'sine', 5200, 0.025); },
  // 제왕검형 다단히트: 저중음 펀치 + 고역 파열 크랙, 타격마다 피치 변주
  emperor_hit: () => { const p = 0.92 + Math.random() * 0.16; tone(175 * p, 0.11, 0.5, 'triangle', 55 * p); noise(0.028, 0.4, 'highpass', 3800 * p, 6000 * p); noise(0.07, 0.3, 'lowpass', 900, 150); },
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
    last[name] = now; wet = 0; dest = SOFT.has(name) ? softLp : undefined; SOUNDS[name](n);
  } catch { /* 무시 */ } finally { wet = 0; dest = undefined; }
}

// --- BGM: 정제한 동양 악기 5종 합성. 모든 음은 attack 8ms 이상 + 지수 감쇠 + 전용 lowpass. 각진 파형(square·sawtooth) 금지 ---
// 악보: 숫자·a~f = 음계 위치(시작), '-' = 늘임, '.' = 쉼
type Track = 'title' | 'cave' | 'bamboo' | 'canyon' | 'battlefield' | 'ice' | 'namgung' | 'hwasan' | 'boss1' | 'boss2' | 'boss3';
type Inst = 'flute' | 'zheng' | 'geomungo' | 'pipa';
type Drum = 'taiko' | 'janggu' | 'gong' | 'metal';
interface Part { i: Inst; v: number; oct?: number; p: string }
interface Song {
  /** 곡 안에서는 템포 고정 — 보스 체력에 따른 가속 없음 */
  bpm: number; root: number; scale: number[]; parts: Part[]; drums?: Partial<Record<Drum, string>>;
  pad?: { every: number; chords: number[][]; v: number }; fire?: boolean;
}
const MAJOR = [0, 2, 4, 7, 9], MINOR = [0, 3, 5, 7, 10], SALGI = [0, 1, 3, 6, 7];
const C3 = 130.81, D3 = 146.83, E3 = 164.81, Fs3 = 185, G3 = 196, A2 = 110, B2 = 123.47;
const SONGS: Record<Track, Song> = {
  // 강호의 서막 (D단조): 대금 + 고쟁 + 대북
  title: { bpm: 78, root: D3, scale: MINOR, parts: [
    { i: 'flute', v: 0.17, oct: 1, p: '5---7---8-------7-5-7---8---a---9---8---7-------5-7-8-7-5-------' },
    { i: 'zheng', v: 0.14, p: '0.2.3.5.3.2.....3.5.7.8.7.5.....2.4.5.7.5.4.....4.5.7.9.a.......' },
  ], drums: { taiko: 'x...............x.......x.......' } },
  // 모닥불과 비급 (G장조): 거문고 아르페지오 + 패드
  cave: { bpm: 68, root: G3, scale: MAJOR, fire: true, parts: [
    { i: 'geomungo', v: 0.17, oct: -1, p: '0.2.3.5.7.5.3.2.2.3.4.7.9.7.4.3.3.4.5.8.a.8.5.4.1.2.3.5.6.5.3.2.' },
  ], pad: { every: 32, v: 0.045, chords: [[0, 2, 3], [2, 4, 5], [3, 5, 7], [1, 3, 5]] } },
  // 야간 순찰 (E단조): 저음 장구 + 서늘한 대금
  bamboo: { bpm: 92, root: E3, scale: MINOR, parts: [
    { i: 'flute', v: 0.15, oct: 1, p: 'a-------9---8---....7-------5---................6---7---5-------' },
    { i: 'geomungo', v: 0.13, oct: -1, p: '0.....0...1.0...0.....0...3.2...' },
  ], drums: { janggu: 'x...x.x.....x...x...x.x...x...x.' } },
  // 호걸의 난투 (A단조): 장구·대북 + 비파 + 절제된 징
  canyon: { bpm: 118, root: A2, scale: MINOR, parts: [
    { i: 'pipa', v: 0.11, oct: 1, p: '0.00.3.5.5.3.2..0.00.3.5.7.6.5..' },
    { i: 'pipa', v: 0.07, oct: 2, p: '5---3-5-7---5---8-7-5---3-------....5-7-8---7---a-8-7-5-3---5---' },
  ], drums: { taiko: 'x..x..x.x..x..x.', janggu: '..x.x.x...x.x.xx', gong: 'x...............................' } },
  // 쉴 틈 없는 혈투 (D단조): 대북 + 비파 16분
  battlefield: { bpm: 134, root: D3, scale: MINOR, parts: [
    { i: 'pipa', v: 0.1, oct: 1, p: '5535653.5535875.3323532.6657875.' },
  ], pad: { every: 32, v: 0.035, chords: [[0, 2, 3], [1, 3, 5]] }, drums: { taiko: 'x...x...x..xx...', janggu: '..x.x.x...x.x.xx' } },
  // 눈보라 질주 (F#단조): 영롱한 고쟁 아르페지오 + 서늘한 패드
  ice: { bpm: 112, root: Fs3, scale: MINOR, parts: [
    { i: 'zheng', v: 0.08, oct: 1, p: '05783578a8753875058a358aca875875' },
  ], pad: { every: 32, v: 0.05, chords: [[0, 2, 3], [1, 3, 5]] }, drums: { taiko: 'x.......x.....x.' } },
  // 연무장 대련 (C단조): 비파 + 장구
  namgung: { bpm: 122, root: C3, scale: MINOR, parts: [
    { i: 'pipa', v: 0.11, oct: 1, p: '5.78.7.58.a8.7..3.57.5.37.87.5..' },
    { i: 'pipa', v: 0.08, oct: 2, p: '................................8---7-5-7-------a---8-7-5-------' },
    { i: 'geomungo', v: 0.12, oct: -1, p: '0...3...4...3...' },
  ], drums: { janggu: 'x.xx..x.x.x.x.x.' } },
  // 결전의 산봉우리 (B단조): 비장한 대금 + 고속 현 + 대북
  hwasan: { bpm: 128, root: B2, scale: MINOR, parts: [
    { i: 'flute', v: 0.13, oct: 2, p: 'a-----8-7---8---9-----7-5---7---8-----7-5---3-5-7---8---a---c---' },
    { i: 'pipa', v: 0.07, oct: 1, p: '03570357135813580357035724682468' },
  ], pad: { every: 32, v: 0.035, chords: [[0, 2, 3], [4, 6, 8]] }, drums: { taiko: 'x.....x.x.....x.x.....x.x..x.xx.' } },
  // 살기 팽창: 반음계 단조 + 묵직한 대북
  boss1: { bpm: 136, root: D3, scale: SALGI, parts: [
    { i: 'geomungo', v: 0.16, oct: -1, p: '00.0.1000.0.3.2100.0.1004.3.2.1.' },
    { i: 'flute', v: 0.09, oct: 1, p: '5---------------6---------------8-------------7-6---5---6-------' },
  ], pad: { every: 32, v: 0.04, chords: [[0, 1, 3], [1, 2, 4]] }, drums: { taiko: 'x..x..x.x.x..xxx', janggu: '..x.x...x.x...x.' } },
  // 7/8 변박 (1마디 = 16분음표 14칸, 2+2+3 → 0·4·8칸 강세)
  boss2: { bpm: 144, root: D3, scale: MINOR, parts: [
    { i: 'pipa', v: 0.09, oct: 1, p: '5.5.6.5.8.7.6.5.5.6.5.a.9.8.' },
    { i: 'pipa', v: 0.1, p: '0.0.0.3.5.3.2.0.0.0.5.6.5.3.' },
  ], drums: { taiko: 'x...x...x.....', janggu: '..x...x...x.xx' } },
  // 초월적 경지: 합창 패드 + 맑은 금속 타점 + 대금
  boss3: { bpm: 132, root: E3, scale: MINOR, parts: [
    { i: 'flute', v: 0.12, oct: 1, p: '5-------6-------8-------7---6---a-------8-------9---7---5-------' },
  ], pad: { every: 32, v: 0.075, chords: [[0, 3, 5], [1, 3, 6], [0, 2, 5], [2, 4, 7]] }, drums: { taiko: 'x...........x.x.', metal: '....x.......x...........x.....x.' } },
};
const freq = (s: Song, deg: number, oct = 0) => s.root * 2 ** ((s.scale[deg % s.scale.length] + 12 * (Math.floor(deg / s.scale.length) + oct)) / 12);

/** BGM 한 음의 출구: 전용 lowpass → 음량 envelope → 곡. release를 주면 그 전까지 음량 유지 */
function voice(t: number, dur: number, vol: number, attack: number, hz: number, q = 0.7, release = 0) {
  const lp = ac!.createBiquadFilter(), g = ac!.createGain();
  lp.type = 'lowpass'; lp.Q.value = q; lp.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
  if (release) g.gain.setValueAtTime(vol, t + Math.max(attack, dur - release));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g); g.connect(track!);
  return lp;
}
/** sine·triangle만 사용. to를 주면 slide초 동안 음정 하강 */
function osc(type: 'sine' | 'triangle', f: number, t: number, dur: number, out: AudioNode, gain = 1, cents = 0, to = 0, slide = 0) {
  const o = ac!.createOscillator(), g = ac!.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = cents; g.gain.value = gain;
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + slide);
  o.connect(g); g.connect(out); run(o, t, dur, false);
  return o;
}
/** 1) 고쟁·비파·거문고: 필터가 부드럽게 닫히는 현 */
function playPluck(f: number, t: number, dur: number, vol: number, bright: number) {
  const top = Math.min(9000, f * bright), lp = voice(t, dur, vol, 0.008, top, 1.2);
  lp.frequency.setValueAtTime(top, t + 0.01); lp.frequency.exponentialRampToValueAtTime(f * 1.4, t + dur);
  osc('triangle', f, t, dur, lp); osc('sine', f * 2, t, dur, lp, 0.25);
}
/** 2) 대금·피리: 배음 + 5.2Hz 비브라토 + 옅은 호흡 */
function playFlute(f: number, t: number, dur: number, vol: number) {
  const len = Math.max(dur, 0.25), lp = voice(t, len, vol, 0.06, Math.min(8000, f * 6), 0.7, 0.12);
  const lfo = ac!.createOscillator(), depth = ac!.createGain();
  lfo.frequency.value = 5.2; depth.gain.value = f * 0.008; lfo.connect(depth); run(lfo, t, len, false);
  depth.connect(osc('sine', f, t, len, lp).frequency);
  depth.connect(osc('sine', f * 2, t, len, lp, 0.18).frequency);
  noise(len, 0.06, 'bandpass', f * 2, f * 2, 0, 2, lp, t, 0.06);
}
/** 3) 대북(taiko)·장구(janggu)·징 포인트(gong_rim) */
function playDrum(type: 'taiko' | 'janggu' | 'gong_rim', vol: number, t: number, f = 587) {
  if (type === 'taiko') osc('sine', 115, t, 0.4, voice(t, 0.4, vol, 0.008, 240), 1, 0, 44, 0.14);
  else if (type === 'janggu') {
    osc('triangle', 260, t, 0.14, voice(t, 0.14, vol, 0.008, 2400), 1, 0, 110, 0.07);
    const skin = ac!.createBiquadFilter(); skin.type = 'lowpass'; skin.frequency.value = 2400; skin.connect(track!);
    noise(0.025, vol * 0.4, 'bandpass', 900, 900, 0, 2, skin, t, 0.008);
  } else {
    const lp = voice(t, 0.7, vol, 0.008, 2400);
    [1, 1.41, 2.76].forEach((m, i) => osc('sine', f * m, t, 0.7, lp, 1 - i * 0.3));
  }
}
/** 4) 동양 현악·합창 패드: sine + ±4 cent triangle */
function playPad(freqs: number[], t: number, dur: number, vol: number) {
  const lp = voice(t, dur, vol, 0.45, 1100, 0.7, 0.6);
  for (const f of freqs) { osc('sine', f, t, dur, lp); for (const c of [-4, 4]) osc('triangle', f, t, dur, lp, 0.4, c); }
}
/** 5) 동굴 전용: 잔잔한 모닥불 소리 */
function playCampfireTick(t: number) {
  const lp = ac!.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000; lp.connect(track!);
  noise(0.05, 0.025, 'bandpass', 1800, 1800, 0, 1.5, lp, t, 0.008);
}
const PLAY: Record<Inst, (f: number, t: number, dur: number, v: number) => void> = {
  flute: (f, t, dur, v) => playFlute(f, t, dur, v),
  zheng: (f, t, _d, v) => playPluck(f, t, 1.0, v, 7),
  geomungo: (f, t, dur, v) => playPluck(f, t, Math.max(0.9, dur), v, 4),
  pipa: (f, t, _d, v) => playPluck(f, t, 0.32, v, 6),
};
const HIT: Record<Drum, (t: number) => void> = {
  taiko: t => playDrum('taiko', 0.46, t),
  janggu: t => playDrum('janggu', 0.16, t),
  gong: t => playDrum('gong_rim', 0.035, t),
  metal: t => playDrum('gong_rim', 0.03, t, 880),
};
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
  current = name; step = 0; nextAt = t + 0.05;
}
function schedule() {
  if (!ac || !track || !current || ac.state !== 'running' || settings.muted || settings.bgm <= 0) return;
  const s = SONGS[current], len = 15 / s.bpm; // 16분음표 1칸(초)
  if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05;
  for (; nextAt < ac.currentTime + 0.3; nextAt += len, step++) {
    for (const part of s.parts) {
      const n = notes(part.p)[step % part.p.length];
      if (n) PLAY[part.i](freq(s, n[0], part.oct), nextAt, n[1] * len * 0.97, part.v);
    }
    for (const [k, p] of Object.entries(s.drums ?? {}) as [Drum, string][]) if (p[step % p.length] === 'x') HIT[k](nextAt);
    const P = s.pad;
    if (P && step % P.every === 0) playPad(P.chords[step / P.every % P.chords.length].map(d => freq(s, d)), nextAt, P.every * len * 1.1, P.v);
    if (s.fire && Math.random() < 0.08) playCampfireTick(nextAt + Math.random() * len);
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

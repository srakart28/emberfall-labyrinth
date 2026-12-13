// Synthesised sound: every cue is a few oscillators, no audio files.
// The context is created on the first input, as browsers require.

let ctx = null;
let master = null;

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.16;
  master.connect(ctx.destination);
}

function tone(freq, seconds, type = 'sine', gain = 1, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

function noiseBurst(seconds, gain = 0.7, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  src.connect(filter).connect(env).connect(master);
  src.start(t0);
}

// One entry per event name the world emits.
const CUES = {
  step: () => tone(180 + Math.random() * 40, 0.05, 'triangle', 0.12),
  shard: () => { tone(880, 0.18, 'sine', 0.7); tone(1318, 0.28, 'sine', 0.6, null, 0.07); },
  loot: () => { tone(660, 0.12, 'triangle', 0.6); tone(990, 0.16, 'triangle', 0.5, null, 0.06); },
  crack: () => { noiseBurst(0.35, 0.9); tone(90, 0.3, 'sine', 0.9, 45); },
  flare: () => { noiseBurst(0.25, 0.35); tone(520, 0.3, 'sine', 0.4, 1040); },
  chalk: () => noiseBurst(0.07, 0.18),
  bump: () => tone(140, 0.1, 'square', 0.25, 110),
  wisp: () => { tone(720, 0.35, 'sawtooth', 0.35, 180); noiseBurst(0.2, 0.3); },
  gate: () => [523, 659, 784].forEach((f, i) => tone(f, 0.3, 'triangle', 0.6, null, i * 0.1)),
  clear: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.32, 'triangle', 0.6, null, i * 0.11)),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.45, 'triangle', 0.65, null, i * 0.13)),
};

export function playCue(name) {
  const cue = CUES[name];
  if (cue && ctx) cue();
}

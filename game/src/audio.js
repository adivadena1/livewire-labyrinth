// Procedural WebAudio sound: every effect is a few oscillators, no audio
// files. The context is created on the first user gesture (browser policy)
// and M mutes everything.

let context = null;
let muted = false;

export function unlockAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (AudioCtor) context = new AudioCtor();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, startOffset, duration, type = 'sine', volume = 0.12, slideTo = null) {
  if (!context || muted) return;
  const t0 = context.currentTime + startOffset;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(context.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

export const sounds = {
  step() {
    tone(520, 0, 0.09, 'triangle', 0.07, 700);
  },
  blocked() {
    tone(140, 0, 0.12, 'square', 0.05, 90);
  },
  rotate() {
    tone(300, 0, 0.08, 'square', 0.045, 460);
    tone(920, 0.03, 0.06, 'sine', 0.05);
  },
  capacitor() {
    tone(880, 0, 0.12, 'sine', 0.11);
    tone(1318, 0.07, 0.16, 'sine', 0.11);
  },
  resistor() {
    tone(220, 0, 0.2, 'sawtooth', 0.09, 70);
  },
  boardClear() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.12));
  },
  gameComplete() {
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, i * 0.11, 0.3, 'triangle', 0.12));
  },
  failed() {
    tone(330, 0, 0.25, 'sawtooth', 0.08, 110);
    tone(165, 0.16, 0.35, 'sawtooth', 0.08, 55);
  },
};

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Synthesized SFX (no audio-file assets) plus a streamed background-music loop.
// The AudioContext and the music element must both be created/resumed from a
// user gesture (the Launch / Try Again buttons), which is why initAudio() and
// startMusic() are called from those click handlers.

let ctx: AudioContext | null = null;
// A shared SFX bus: everything runs through a compressor so rapid, overlapping
// grains (the charging sound) never clip or pile up harshly.
let sfxBus: DynamicsCompressorNode | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

// Overall SFX level (post-compressor). Kept well under the music so the
// frequently-repeated charging grain never fatigues the ear.
const SFX_MASTER = 0.5;
// Single mute flag for the whole game — cuts both SFX (master gain) and music.
let muted = false;

export function initAudio(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();

      master = ctx.createGain();
      master.gain.value = muted ? 0 : SFX_MASTER;

      sfxBus = ctx.createDynamicsCompressor();
      sfxBus.threshold.value = -20;
      sfxBus.knee.value = 22;
      sfxBus.ratio.value = 4;
      sfxBus.attack.value = 0.003;
      sfxBus.release.value = 0.25;

      sfxBus.connect(master);
      master.connect(ctx.destination);
    }
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    /* audio is a nice-to-have */
  }
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  const n = c.sampleRate * 2;
  noise = c.createBuffer(1, n, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/**
 * "Doom Slide" — detuned sawtooths sliding downward through a resonant low-pass
 * over a low rumble bed. A heavy, menacing descending cue for a black hole
 * warping into the sector.
 */
export function playBlackHole(): void {
  if (!ctx || !sfxBus || ctx.state !== 'running') return;
  try {
    const c = ctx;
    const t = c.currentTime;
    const dur = 2.1;

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.26, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 6;
    f.frequency.setValueAtTime(560, t);
    f.frequency.exponentialRampToValueAtTime(70, t + 1.7);

    [-8, 7].forEach((det) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = det;
      o.frequency.setValueAtTime(115, t);
      o.frequency.exponentialRampToValueAtTime(29, t + 1.8);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    });

    // Low rumble bed for weight.
    const nz = c.createBufferSource();
    nz.buffer = noiseBuffer(c);
    nz.loop = true;
    const nf = c.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.value = 130;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.12, t + 0.4);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    nz.connect(nf);
    nf.connect(ng);
    ng.connect(sfxBus);

    f.connect(g);
    g.connect(sfxBus);

    nz.start(t);
    nz.stop(t + dur + 0.05);
  } catch {
    /* ignore */
  }
}

/**
 * "Stardust" — a tiny, soft sine twinkle pitched to D Dorian (the key/tempo of
 * the background loop: D E F G A B C), so overlapping grains stay in-key with
 * the music. Deliberately quiet with a rounded envelope: it fires many times a
 * second, so it must whisper, not spike. Pitch climbs gently with `progress`
 * (0..1 = how full the asteroid is). Throttled so a burst reads as shimmer.
 */
const D_DORIAN = [0, 2, 3, 5, 7, 9, 10]; // semitone degrees of D Dorian
const CHARGE_ROOT = 293.66; // D4 — low enough that rapid grains never pierce
let lastCharge = 0;
const CHARGE_MIN_GAP = 0.055; // ~18 grains/sec ceiling, however fast hits arrive

export function playCharge(progress = 0): void {
  if (!ctx || !sfxBus || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  if (t - lastCharge < CHARGE_MIN_GAP) return;
  lastCharge = t;
  try {
    const c = ctx;
    const deg = D_DORIAN[(Math.random() * D_DORIAN.length) | 0];
    const oct = 12 * Math.floor(Math.max(0, Math.min(1, progress)) * 1.9); // climb ~1 octave
    const fr = CHARGE_ROOT * Math.pow(2, (deg + oct) / 12);

    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = fr;

    // Rounded attack + gentle decay — no sharp transient, so it doesn't click
    // or sting when stacked. Peak is a fraction of what it was.
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.035, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

    o.connect(g);
    g.connect(sfxBus);
    o.start(t);
    o.stop(t + 0.18);
  } catch {
    /* ignore */
  }
}

/**
 * "Ascend" — a bright rising four-note arpeggio capped with a shimmer sweep.
 * Played when a power-up is collected.
 */
export function playPowerUp(): void {
  if (!ctx || !sfxBus || ctx.state !== 'running') return;
  try {
    const c = ctx;
    const t = c.currentTime;

    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = c.createGain();
      const start = t + i * 0.058;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.14, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      o.connect(g);
      g.connect(sfxBus!);
      o.start(start);
      o.stop(start + 0.18);
    });

    // Shimmer tail.
    const nz = c.createBufferSource();
    nz.buffer = noiseBuffer(c);
    const nf = c.createBiquadFilter();
    nf.type = 'bandpass';
    nf.Q.value = 2;
    nf.frequency.setValueAtTime(2000, t + 0.2);
    nf.frequency.exponentialRampToValueAtTime(7000, t + 0.5);
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t + 0.2);
    ng.gain.exponentialRampToValueAtTime(0.06, t + 0.28);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    nz.connect(nf);
    nf.connect(ng);
    ng.connect(sfxBus);
    nz.start(t + 0.2);
    nz.stop(t + 0.57);
  } catch {
    /* ignore */
  }
}

// --- Background music (streamed loop) ---------------------------------------

let music: HTMLAudioElement | null = null;
const MUSIC_VOLUME = 0.4;

// Vite `base: './'` — build the URL from BASE_URL so it resolves whether the
// game is hosted at the domain root or in a subfolder.
const BASE_URL = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
const MUSIC_URL = `${BASE_URL}bg-coloroids-loop.mp3`;

/** Start (or restart from the top) the looping background music. */
export function startMusic(): void {
  try {
    if (!music) {
      music = new Audio(MUSIC_URL);
      music.loop = true;
      music.preload = 'auto';
    }
    music.volume = muted ? 0 : MUSIC_VOLUME;
    music.currentTime = 0;
    void music.play().catch(() => { /* autoplay blocked until a gesture */ });
  } catch {
    /* music is a nice-to-have */
  }
}

/** Fade the music out and pause it (e.g. on game over). */
export function stopMusic(): void {
  if (!music) return;
  const el = music;
  try {
    const from = el.volume;
    const steps = 12;
    let i = 0;
    const iv = setInterval(() => {
      i++;
      el.volume = Math.max(0, from * (1 - i / steps));
      if (i >= steps) {
        clearInterval(iv);
        el.pause();
      }
    }, 40);
  } catch {
    el.pause();
  }
}

export function isMuted(): boolean {
  return muted;
}

/** Toggle all game audio (SFX + music); returns the new muted state. */
export function toggleMute(): boolean {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : SFX_MASTER;
  if (music) music.volume = muted ? 0 : MUSIC_VOLUME;
  return muted;
}

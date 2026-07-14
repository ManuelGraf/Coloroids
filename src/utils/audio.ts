/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Tiny synthesized SFX so the standalone build needs no audio assets.
// The AudioContext must be created/resumed from a user gesture (game start).

let ctx: AudioContext | null = null;

export function initAudio(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    /* audio is a nice-to-have */
  }
}

/**
 * A descending "whoom" — pitch + filter sweep downward — that reads as
 * time slowing down. Played when a black hole warps into the sector.
 */
export function playSlowMo(): void {
  if (!ctx || ctx.state !== 'running') return;
  try {
    const now = ctx.currentTime;
    const dur = 1.3;

    // Low, dark downward sweep — a deep "warp", not a bright sweep.
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 1.0);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(80, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 1.1);

    // Heavy low-pass keeps it muffled/subdued rather than bright & cartoony.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.9);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.12); // much quieter
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    sub.start(now);
    osc.stop(now + dur + 0.05);
    sub.stop(now + dur + 0.05);
  } catch {
    /* ignore */
  }
}

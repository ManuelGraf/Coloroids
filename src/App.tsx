/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useState } from 'react';
import { CosmicCanvas } from './components/CosmicCanvas';
import { useGameStore } from './store/useGameStore';
import { initAudio, toggleMute, isMuted } from './utils/audio';
import { Play, Trophy, Timer, RotateCcw, Sparkles, ArrowRight, Star, Volume2, VolumeX } from 'lucide-react';

function hslToHex(h: number, s: number, l: number): string {
  l /= 100;
  const a = (s * Math.min(l, 1 - l)) / 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export default function App() {
  const myColor = useGameStore((state) => state.myColor);
  const myRadiusBoostUntil = useGameStore((state) => state.myRadiusBoostUntil);
  const myIntensityBoostUntil = useGameStore((state) => state.myIntensityBoostUntil);
  const updateColor = useGameStore((state) => state.updateColor);

  // Single player store links
  const gameMode = useGameStore((state) => state.gameMode);
  const gameTimer = useGameStore((state) => state.gameTimer);
  const score = useGameStore((state) => state.score);
  const leaderboard = useGameStore((state) => state.leaderboard);
  const startGame = useGameStore((state) => state.startGame);
  const setGameMode = useGameStore((state) => state.setGameMode);
  const slowMoUntil = useGameStore((state) => state.slowMoUntil);

  const [inputName, setInputName] = useState(
    typeof window !== 'undefined' ? localStorage.getItem('coloroids_player_name') || '' : ''
  );
  const [muted, setMuted] = useState(isMuted());

  useEffect(() => {
    const interval = setInterval(() => {
      const hue = (Date.now() / 33.33) % 360;
      const nextColor = hslToHex(hue, 100, 60);
      updateColor(nextColor);
    }, 50);

    return () => {
      clearInterval(interval);
    };
  }, [updateColor]);

  const isBoostActive = myRadiusBoostUntil ? myRadiusBoostUntil > Date.now() : false;
  const boostTimeRemaining = myRadiusBoostUntil ? Math.max(0, Math.ceil((myRadiusBoostUntil - Date.now()) / 1000)) : 0;

  const isIntensityActive = myIntensityBoostUntil ? myIntensityBoostUntil > Date.now() : false;
  const intensityTimeRemaining = myIntensityBoostUntil ? Math.max(0, Math.ceil((myIntensityBoostUntil - Date.now()) / 1000)) : 0;

  // Ask the browser to go fullscreen. Must run inside a user gesture (the
  // Launch button click qualifies). Silently ignored where unsupported —
  // notably iPhone Safari, which has no Fullscreen API.
  const requestFullscreen = () => {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (fn) {
      try {
        const result = fn.call(el);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => { });
        }
      } catch {
        /* ignore — fullscreen is a nice-to-have */
      }
    }
  };

  const handleStartGame = (e: React.FormEvent) => {
    e.preventDefault();
    requestFullscreen();
    initAudio(); // unlock/resume audio inside the user gesture
    const finalName = inputName.trim() || 'Cosmic Pilot';
    localStorage.setItem('coloroids_player_name', finalName);
    startGame(finalName);
  };

  // Format time as MM:SS
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-black text-white font-sans select-none">
      <CosmicCanvas />

      {/* Slow-motion cue when a black hole warps in. Keyed by slowMoUntil so the
          fade animation replays on each new black hole, then rests invisible. */}
      {gameMode === 'playing' && slowMoUntil > 0 && (
        <div key={slowMoUntil} className="slowmo-overlay">
          <div className="slowmo-vignette" />
          <div className="slowmo-text">Time Slowed</div>
        </div>
      )}

      {/* Intro Overlay / Welcome Screen */}
      {gameMode === 'intro' && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-lg p-8 bg-zinc-950/90 border border-zinc-800 rounded-2xl shadow-[0_0_50px_rgba(0,0,0,0.8)] pointer-events-auto flex flex-col gap-6 animate-fade-in my-8">
            <div className="text-center">
              <span className="text-xs uppercase tracking-[0.2em] font-semibold text-emerald-400">Remix Edition</span>
              <h1 className="text-4xl md:text-5xl font-extrabold tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-teal-300 via-indigo-400 to-emerald-400 mt-1">
                Coloroids
              </h1>
              <p className="text-xs text-zinc-500 mt-1 font-mono uppercase tracking-widest">
                Cosmic Flow Remix
              </p>
            </div>

            <div className="text-sm text-zinc-300 space-y-3 bg-zinc-900/40 p-5 rounded-xl border border-zinc-800/60 leading-relaxed">
              <p className="font-semibold text-zinc-100 flex items-center gap-2">
                <Sparkles size={16} className="text-emerald-400 shrink-0" />
                How to score points:
              </p>
              <p>
                Space sectors have lost their light, turning the asteroids into cold grey husks. Use your <strong className="text-teal-300">mouse cursor</strong> to stream energetic color particles into the colorless asteroids.
              </p>
              <p className="text-zinc-400">
                They will absorb your current spectrum, turning more and more into color. When they reach <strong className="text-emerald-400">100% capacity</strong>, they will detonate in a glorious explosion of light, earning you 1 point!
              </p>
              <div className="border-t border-zinc-800/80 my-3 pt-3 space-y-2">
                <p className="font-semibold text-zinc-100 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <Star size={14} className="text-yellow-400 shrink-0" />
                  Spectrum Powerups:
                </p>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 bg-yellow-500/5 border border-yellow-500/20 rounded-lg flex items-start gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-yellow-400 mt-1 shrink-0 shadow-[0_0_6px_#ffff00]" />
                    <div>
                      <span className="font-bold text-yellow-400 block">Radius Boost</span>
                      Increased color reach
                    </div>
                  </div>
                  <div className="p-2.5 bg-emerald-500/5 border border-emerald-500/20 rounded-lg flex items-start gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 mt-1 shrink-0 shadow-[0_0_6px_#00ff00]" />
                    <div>
                      <span className="font-bold text-emerald-400 block">Intensity Boost</span>
                      Massive particle output
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <form onSubmit={handleStartGame} className="flex flex-col gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5 font-mono">
                  Pilot Name
                </label>
                <input
                  type="text"
                  maxLength={18}
                  placeholder="Enter name..."
                  value={inputName}
                  onChange={(e) => setInputName(e.target.value)}
                  className="w-full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 active:scale-[0.98] transition-all rounded-xl font-bold text-sm tracking-wider uppercase flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.3)] cursor-pointer"
              >
                <Play size={16} fill="currentColor" />
                Launch Mission (3 Min)
              </button>
            </form>

            {/* Leaderboard Summary on Intro */}
            {leaderboard && leaderboard.length > 0 && (
              <div className="border-t border-zinc-900 pt-5">
                <h3 className="text-xs font-bold uppercase tracking-widest text-zinc-500 mb-2.5 flex items-center gap-1.5 font-mono">
                  <Trophy size={14} className="text-yellow-500" />
                  Local High Scores
                </h3>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {leaderboard.slice(0, 5).map((entry, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs py-1 px-2.5 bg-zinc-900/30 rounded-lg border border-zinc-800/20">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-zinc-600">#{idx + 1}</span>
                        <span className="font-semibold text-zinc-300">{entry.name}</span>
                      </div>
                      <span className="font-bold text-emerald-400 font-mono">{entry.score} Asteroids</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="text-center pt-2 flex items-center justify-between border-t border-zinc-900 text-[10px] text-zinc-600">
              <span>Original Concept: <strong className="text-zinc-500">Cosmic Flow</strong></span>
              <a href="https://aistudio.google.com/apps/bundled/cosmic_flow?showPreview=true&showAssistant=true" target="_blank" rel="noreferrer" className="hover:text-zinc-400 underline">
                Remix Backlink
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Screen */}
      {gameMode === 'gameover' && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-md p-8 bg-zinc-950/95 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col gap-6 text-center animate-scale-in">
            <div>
              <span className="text-xs uppercase tracking-[0.25em] text-red-400 font-semibold font-mono">Time Expired</span>
              <h2 className="text-4xl font-extrabold tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-amber-400 mt-1">
                Mission Complete
              </h2>
            </div>

            <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/80">
              <p className="text-xs uppercase tracking-widest text-zinc-500 font-mono">Asteroids Color-Restored</p>
              <p className="text-5xl font-black text-emerald-400 mt-1.5 font-mono">{score}</p>
              <p className="text-xs text-zinc-400 mt-2">Excellent spectrum reclamation efforts, pilot!</p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-widest text-zinc-500 font-mono flex items-center justify-center gap-1.5 mb-2">
                <Trophy size={14} className="text-yellow-500" />
                Updated Leaderboard
              </h3>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {leaderboard.map((entry, idx) => {
                  const isCurrent = entry.name === inputName && entry.score === score;
                  return (
                    <div
                      key={idx}
                      className={`flex items-center justify-between text-xs py-1.5 px-3 rounded-lg border transition-colors ${isCurrent
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 font-bold'
                        : 'bg-zinc-900/30 border-zinc-800/40 text-zinc-400'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-zinc-600">#{idx + 1}</span>
                        <span>{entry.name}</span>
                      </div>
                      <span className="font-mono text-emerald-400 font-bold">{entry.score} pts</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={() => { requestFullscreen(); initAudio(); startGame(inputName); }}
                className="py-3.5 bg-gradient-to-r from-indigo-500 to-cyan-600 hover:from-indigo-400 hover:to-cyan-500 active:scale-[0.98] transition-all rounded-xl font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(99,102,241,0.2)] cursor-pointer"
              >
                <RotateCcw size={16} />
                Try Again
              </button>

              <button
                onClick={() => setGameMode('intro')}
                className="py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Game HUD (Only while playing) */}
      {gameMode === 'playing' && (
        <div className="absolute inset-0 p-6 pointer-events-none flex flex-col justify-between z-10">

          {/* Top Row: Title & Timer & Score */}
          <div className="flex items-start justify-between w-full">
            <div className="space-y-1">
              <h1 className="text-xl font-extrabold tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-teal-300 to-indigo-400">
                Coloroids <span className="text-xs text-zinc-500 font-normal ml-1 font-mono">(Cosmic Flow Remix)</span>
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span className="font-medium text-teal-300">Move mouse or touch</span> to stream color particles
              </div>
            </div>

            {/* Timer, Score & audio controls HUD block */}
            <div className="flex items-center gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={() => setMuted(toggleMute())}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                title={muted ? 'Unmute sound' : 'Mute sound'}
                className="p-3 bg-zinc-950/70 border border-zinc-800/80 backdrop-blur-md rounded-2xl text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors shadow-2xl cursor-pointer"
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <div className="flex items-center gap-6 bg-zinc-950/70 border border-zinc-800/80 backdrop-blur-md px-6 py-3 rounded-2xl shadow-2xl">
                <div className="flex items-center gap-2">
                  <Timer size={16} className="text-teal-400 animate-pulse" />
                  <span className="font-mono font-extrabold text-xl text-white tracking-widest w-16">
                    {formatTime(gameTimer)}
                  </span>
                </div>
                <div className="h-6 w-px bg-zinc-800" />
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-500 font-bold">Colored</span>
                  <span className="font-mono text-2xl font-black text-emerald-400 leading-none">
                    {score}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Row: Boost States & Spectrum display */}
          <div className="flex items-end justify-between w-full">

            {/* Boost notifications */}
            <div className="space-y-2 flex flex-col items-start pointer-events-auto">
              {myColor && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-950/40 border border-zinc-800/40 backdrop-blur-md rounded-xl">
                  <div className="w-3 h-3 rounded-full shadow-[0_0_10px_rgba(255,255,255,0.4)]" style={{ backgroundColor: myColor }} />
                  <span className="text-xs text-zinc-400 font-mono font-bold uppercase tracking-wider">Active Spectrum</span>
                </div>
              )}

              {isBoostActive && (
                <div className="p-3 bg-yellow-500/10 backdrop-blur-md rounded-xl border border-yellow-500/30 w-64 flex items-center justify-between animate-pulse">
                  <div className="flex items-center gap-2">
                    <div className="w-2 rounded-full h-2 bg-yellow-400 shadow-[0_0_8px_#ffff00]" />
                    <span className="text-xs text-yellow-400 font-bold uppercase tracking-wider">Radius Boost Active!</span>
                  </div>
                  <span className="text-xs text-yellow-400 font-mono font-bold">{boostTimeRemaining}s</span>
                </div>
              )}

              {isIntensityActive && (
                <div className="p-3 bg-emerald-500/10 backdrop-blur-md rounded-xl border border-emerald-500/30 w-64 flex items-center justify-between animate-pulse">
                  <div className="flex items-center gap-2">
                    <div className="w-2 rounded-full h-2 bg-emerald-400 shadow-[0_0_8px_#00ff00]" />
                    <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider">Intensity Boost Active!</span>
                  </div>
                  <span className="text-xs text-emerald-400 font-mono font-bold">{intensityTimeRemaining}s</span>
                </div>
              )}
            </div>

            {/* Quick stats / branding */}
            <div className="text-right text-[10px] text-zinc-600 font-mono">
              COLOROIDS V1.1 • SINGLE PLAYER MODE
            </div>
          </div>

        </div>
      )}
    </div>
  );
}

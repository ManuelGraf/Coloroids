/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { create } from 'zustand';
import { playBlackHole, playCharge, playPowerUp, startMusic, stopMusic } from '../utils/audio';

export type Vector3 = { x: number; y: number; z: number };

// --- Slow-motion (triggered when a black hole appears) ---
export const SLOW_DURATION_MS = 2600;
const SLOW_MIN_SCALE = 0.35; // deepest slow-down
const SLOW_ATTACK_MS = 250; // ease into slow-mo
const SLOW_RELEASE_MS = 800; // ease back to normal speed

// Returns the current world time-scale (1 = normal). Used by both the asteroid
// simulation and the particle system so the whole scene slows together.
export function computeTimeScale(slowMoUntil: number): number {
  const remaining = slowMoUntil - Date.now();
  if (remaining <= 0) return 1;
  const elapsed = SLOW_DURATION_MS - remaining;
  if (elapsed < SLOW_ATTACK_MS) {
    return 1 + (SLOW_MIN_SCALE - 1) * (elapsed / SLOW_ATTACK_MS);
  }
  if (remaining < SLOW_RELEASE_MS) {
    return 1 + (SLOW_MIN_SCALE - 1) * (remaining / SLOW_RELEASE_MS);
  }
  return SLOW_MIN_SCALE;
}

// Color utility functions for interpolating colors on collision
function parseHex(hex: string): { r: number; g: number; b: number } {
  let cleaned = hex.replace('#', '');
  if (cleaned.length === 3) {
    cleaned = cleaned.split('').map(char => char + char).join('');
  }
  const num = parseInt(cleaned, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function toHex(r: number, g: number, b: number): string {
  const compToHex = (c: number) => {
    const hex = Math.max(0, Math.min(255, Math.round(c))).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  };
  return '#' + compToHex(r) + compToHex(g) + compToHex(b);
}

function lerpColor(hex1: string, hex2: string, alpha: number): string {
  try {
    const c1 = parseHex(hex1);
    const c2 = parseHex(hex2);
    const r = c1.r + (c2.r - c1.r) * alpha;
    const g = c1.g + (c2.g - c1.g) * alpha;
    const b = c1.b + (c2.b - c1.b) * alpha;
    return toHex(r, g, b);
  } catch (e) {
    return hex1;
  }
}

export interface Player {
  id: string;
  color: string;
  position: Vector3 | null;
  health?: number;
  maxHealth?: number;
  radiusBoostUntil?: number;
  intensityBoostUntil?: number;
}

export interface ForceField {
  id: string;
  position: Vector3;
  type: 'attractor' | 'repulsor' | 'black_hole';
  ownerId: string;
  createdAt: number;
  color: string;
  health?: number;
  maxHealth?: number;
  vx?: number;
  vy?: number;
  size?: number;
}

export interface PowerUp {
  id: string;
  position: Vector3;
  type: 'radius_boost' | 'intensity_boost' | 'shield_heal';
  color: string;
}

interface GameState {
  myId: string | null;
  myColor: string | null;
  myHealth: number | null;
  myMaxHealth: number | null;
  myRadiusBoostUntil: number | null;
  myIntensityBoostUntil: number | null;
  players: Record<string, Player>;
  forceFields: Record<string, ForceField>;
  powerUps: Record<string, PowerUp>;
  ws: WebSocket | null;
  onExplode?: (position: Vector3, color: string) => void;
  connect: () => void;
  disconnect: () => void;
  sendCursor: (position: Vector3) => void;
  addForce: (position: Vector3, type: 'attractor' | 'repulsor') => void;
  updateColor: (color: string) => void;

  // Single player mode state
  isSinglePlayer: boolean;
  slowMoUntil: number;
  gameMode: 'intro' | 'playing' | 'gameover';
  playerName: string;
  gameTimer: number;
  powerUpSpawnTimer: number;
  blackHoleSpawnTimer: number;
  score: number;
  leaderboard: Array<{ name: string; score: number; date: string }>;
  setGameMode: (mode: 'intro' | 'playing' | 'gameover') => void;
  setPlayerName: (name: string) => void;
  startGame: (name: string) => void;
  applyLocalColoring: (targetId: string, amount: number, color: string) => void;
  updateLocalGame: (delta: number, playerPos: Vector3 | null) => void;
}

function createRandomAsteroid(id: string, startOffscreen: boolean = false): ForceField {
  const rand = Math.random();
  let size = 1.0;
  let maxHealth = 100;
  let speedMultiplier = 1.0;
  
  if (rand < 0.3) {
    // Big asteroid: slower, higher health
    size = 1.8 + Math.random() * 0.4;
    maxHealth = 200 + Math.floor(Math.random() * 60);
    speedMultiplier = 0.45 + Math.random() * 0.35;
  } else if (rand < 0.6) {
    // Small/Easy asteroid: faster, lower health
    size = 0.6 + Math.random() * 0.2;
    maxHealth = 40 + Math.floor(Math.random() * 15);
    speedMultiplier = 1.8 + Math.random() * 0.8;
  } else {
    // Medium/Regular asteroid: moderate speed, standard health
    size = 1.0 + Math.random() * 0.2;
    maxHealth = 100;
    speedMultiplier = 1.1 + Math.random() * 0.4;
  }

  let x = 0;
  let y = 0;

  if (startOffscreen) {
    // Spawn completely offscreen
    const angle = Math.random() * Math.PI * 2;
    x = Math.cos(angle) * 22;
    y = Math.sin(angle) * 12;
  } else {
    // Spawn initially on screen
    x = (Math.random() - 0.5) * 20;
    y = (Math.random() - 0.5) * 10;
  }

  // Pick target in viewport center area
  const targetX = (Math.random() - 0.5) * 16;
  const targetY = (Math.random() - 0.5) * 8;

  let dx = targetX - x;
  let dy = targetY - y;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  dx /= dist;
  dy /= dist;

  let speedProgressScale = 1.0;
  try {
    const storeState = useGameStore.getState();
    if (storeState && storeState.gameTimer !== undefined) {
      const progress = 1.0 - Math.max(0, Math.min(180, storeState.gameTimer)) / 180;
      speedProgressScale = 1.0 + progress * 0.7; // ramps up to 1.7x by the end (was 2.5x — too frantic)
    }
  } catch (e) {
    // ignore
  }

  const baseSpeed = 1.4 + Math.random() * 1.4; // overall slightly slower (was 1.8 + 1.8)
  const vx = dx * baseSpeed * speedMultiplier * speedProgressScale;
  const vy = dy * baseSpeed * speedMultiplier * speedProgressScale;

  return {
    id,
    position: { x, y, z: 0 },
    type: 'attractor',
    ownerId: 'system',
    createdAt: Date.now(),
    color: '#888888',
    health: 0,
    maxHealth,
    vx,
    vy,
    size
  };
}

export const useGameStore = create<GameState>((set, get) => ({
  myId: null,
  myColor: null,
  myHealth: null,
  myMaxHealth: null,
  myRadiusBoostUntil: null,
  myIntensityBoostUntil: null,
  players: {},
  forceFields: {},
  powerUps: {},
  ws: null,

  // Single player states and functions
  isSinglePlayer: true,
  slowMoUntil: 0,
  gameMode: 'intro',
  playerName: '',
  gameTimer: 180,
  powerUpSpawnTimer: 30.0,
  blackHoleSpawnTimer: 30.0,
  score: 0,
  leaderboard: typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('coloroids_leaderboard') || '[]') : [],

  setGameMode: (mode) => set({ gameMode: mode }),
  setPlayerName: (name) => set({ playerName: name }),

  startGame: (name) => {
    // Set player details
    const colorChoices = ['#ff33aa', '#33ffaa', '#33aaff', '#ffaa33', '#aaff33'];
    const chosenColor = colorChoices[Math.floor(Math.random() * colorChoices.length)];
    
    // Spawn initial local asteroids with random physical properties
    const initialAsteroids: Record<string, ForceField> = {};
    for (let i = 0; i < 4; i++) {
      const id = 'local_asteroid_' + i;
      initialAsteroids[id] = createRandomAsteroid(id, false);
    }

    // Spawn 0 initial local power-up (we spawn them every 30 seconds instead)
    const initialPowerUps: Record<string, PowerUp> = {};

    set({
      gameMode: 'playing',
      playerName: name,
      slowMoUntil: 0,
      gameTimer: 180,
      powerUpSpawnTimer: 30.0,
      blackHoleSpawnTimer: 15.0, // Spawn first black hole after 15 seconds
      score: 0,
      myId: 'local_player',
      myColor: chosenColor,
      myHealth: 100,
      myMaxHealth: 100,
      myRadiusBoostUntil: 0,
      myIntensityBoostUntil: 0,
      players: {},
      forceFields: initialAsteroids,
      powerUps: initialPowerUps
    });

    // Kick off the looping background music (we're inside the Launch/Try-Again
    // click gesture, so playback is allowed).
    startMusic();
  },

  applyLocalColoring: (targetId, amount, hitterColor) => {
    set((state) => {
      // Strictly stop coloring and scoring when game is not playing or timer runs out
      if (state.gameMode !== 'playing' || state.gameTimer <= 0) {
        return {};
      }

      const field = state.forceFields[targetId];
      if (!field) return {};
      
      const newForceFields = { ...state.forceFields };
      const currentHealth = field.health || 0;
      const maxHealth = field.maxHealth || 100;
      const newHealth = Math.min(maxHealth, currentHealth + amount);

      // Charging grain — pitch climbs as the asteroid fills. Self-throttled.
      playCharge(newHealth / maxHealth);

      let newColor = field.color;
      if (hitterColor) {
        newColor = lerpColor(field.color, hitterColor, 0.08);
      }

      if (newHealth >= maxHealth) {
        // Explode!
        if (state.onExplode) {
          state.onExplode(field.position, newColor);
        }
        
        // Remove asteroid and spawn a new one (random size, speeds, start offscreen)
        delete newForceFields[targetId];
        
        const nextId = 'local_asteroid_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        newForceFields[nextId] = createRandomAsteroid(nextId, true);

        let scoreGain = 1;
        if (maxHealth >= 150) {
          scoreGain = 5;
        } else if (maxHealth >= 70) {
          scoreGain = 2;
        }

        return {
          forceFields: newForceFields,
          score: state.score + scoreGain
        };
      } else {
        newForceFields[targetId] = {
          ...field,
          health: newHealth,
          color: newColor
        };
        return { forceFields: newForceFields };
      }
    });
  },

  updateLocalGame: (delta, playerPos) => {
    const state = get();
    if (state.gameMode !== 'playing') return;

    // World time-scale for slow-mo. The countdown clock and spawn pacing stay
    // on real time; only in-world motion (asteroids, particles) is slowed.
    const simDelta = delta * computeTimeScale(state.slowMoUntil);

    // Timer decay
    const nextTimer = Math.max(0, state.gameTimer - delta);
    if (nextTimer <= 0) {
      // Game Over! Update leaderboard
      const newEntry = {
        name: state.playerName || 'Anonymous',
        score: state.score,
        date: new Date().toLocaleDateString()
      };
      const newLeaderboard = [...state.leaderboard, newEntry]
        .sort((a, b) => b.score - a.score)
        .slice(0, 10); // Keep top 10
      
      localStorage.setItem('coloroids_leaderboard', JSON.stringify(newLeaderboard));

      stopMusic();

      set({
        gameMode: 'gameover',
        gameTimer: 0,
        leaderboard: newLeaderboard
      });
      return;
    }

    // Update asteroids and black holes
    const newForceFields = { ...state.forceFields };
    Object.keys(newForceFields).forEach((id) => {
      const ast = { ...newForceFields[id] };
      
      // Clean up expired black holes after 10 seconds
      if (ast.type === 'black_hole') {
        if (Date.now() - ast.createdAt >= 10000) {
          delete newForceFields[id];
        }
        return; // Black holes do not drift
      }

      const vx = ast.vx ?? 1;
      const vy = ast.vy ?? 1;
      
      let px = ast.position.x + vx * simDelta;
      let py = ast.position.y + vy * simDelta;

      // Arena bounds
      const boundsX = 18;
      const boundsY = 9;
      const limitX = boundsX + 2.0;
      const limitY = boundsY + 2.0;

      if (Math.abs(px) > limitX || Math.abs(py) > limitY) {
        // Disappear completely from viewport -> miss a score!
        delete newForceFields[id];
        
        // Spawn a brand new completely grey asteroid with random properties at the boundary edges
        const nextId = 'local_asteroid_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        newForceFields[nextId] = createRandomAsteroid(nextId, true);
      } else {
        ast.position = { x: px, y: py, z: 0 };
        ast.vx = vx;
        ast.vy = vy;
        newForceFields[id] = ast;
      }
    });

    // Check collisions of player with powerups
    const newPowerUps = { ...state.powerUps };
    let radiusBoostUntil = state.myRadiusBoostUntil || 0;
    let intensityBoostUntil = state.myIntensityBoostUntil || 0;

    if (playerPos) {
      Object.keys(newPowerUps).forEach((id) => {
        const pu = newPowerUps[id];
        // Calculate 2D distance
        const dx = pu.position.x - playerPos.x;
        const dy = pu.position.y - playerPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 1.2) { // Collection radius
          if (state.onExplode) {
            state.onExplode(pu.position, pu.color);
          }

          playPowerUp();

          if (pu.type === 'radius_boost') {
            radiusBoostUntil = Date.now() + 15000; // 15 seconds
          } else if (pu.type === 'intensity_boost') {
            intensityBoostUntil = Date.now() + 15000; // 15 seconds
          }

          // Delete the powerup
          delete newPowerUps[id];
        }
      });
    }

    // Spawn powerups every 30 seconds
    let nextPowerUpSpawnTimer = (state.powerUpSpawnTimer ?? 30.0) - delta;
    if (nextPowerUpSpawnTimer <= 0) {
      nextPowerUpSpawnTimer = 30.0;
      const nextPuId = 'local_powerup_' + Date.now();
      const puTypes: Array<'radius_boost' | 'intensity_boost'> = ['radius_boost', 'intensity_boost'];
      const puType = puTypes[Math.floor(Math.random() * puTypes.length)];
      newPowerUps[nextPuId] = {
        id: nextPuId,
        position: {
          x: (Math.random() - 0.5) * 24,
          y: (Math.random() - 0.5) * 12,
          z: 0
        },
        type: puType,
        color: puType === 'radius_boost' ? '#ffff00' : '#00ff00'
      };
    }

    // Spawn black holes (progressively more frequent: 30s down to 12s interval)
    let nextBlackHoleSpawnTimer = (state.blackHoleSpawnTimer ?? 30.0) - delta;
    let slowMoUntil = state.slowMoUntil;
    if (nextBlackHoleSpawnTimer <= 0) {
      const progress = 1.0 - Math.max(0, Math.min(180, nextTimer)) / 180;
      const interval = 30.0 - progress * 18.0; // 30s to 12s
      nextBlackHoleSpawnTimer = interval;

      const bhId = 'local_blackhole_' + Date.now();
      newForceFields[bhId] = {
        id: bhId,
        position: {
          x: (Math.random() - 0.5) * 20,
          y: (Math.random() - 0.5) * 10,
          z: 0
        },
        type: 'black_hole',
        ownerId: 'system',
        createdAt: Date.now(),
        color: '#7f00ff'
      };

      // A black hole warps time: trigger slow-mo + its audio cue.
      slowMoUntil = Date.now() + SLOW_DURATION_MS;
      playBlackHole();
    }

    set({
      gameTimer: nextTimer,
      powerUpSpawnTimer: nextPowerUpSpawnTimer,
      blackHoleSpawnTimer: nextBlackHoleSpawnTimer,
      slowMoUntil,
      forceFields: newForceFields,
      powerUps: newPowerUps,
      myRadiusBoostUntil: radiusBoostUntil,
      myIntensityBoostUntil: intensityBoostUntil
    });
  },

  connect: () => {
    const { ws: currentWs } = get();
    if (currentWs && (currentWs.readyState === WebSocket.CONNECTING || currentWs.readyState === WebSocket.OPEN)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const ws = new WebSocket(`${protocol}//${host}`);

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      if (data.type === 'init') {
        set({ 
          myId: data.id, 
          myColor: data.color, 
          myHealth: data.health || 100, 
          myMaxHealth: data.maxHealth || 100,
          myRadiusBoostUntil: data.radiusBoostUntil || 0,
          myIntensityBoostUntil: data.intensityBoostUntil || 0
        });
        const playersMap: Record<string, Player> = {};
        data.players.forEach((p: Player) => {
          if (p.id !== data.id) playersMap[p.id] = p;
        });
        
        const forcesMap: Record<string, ForceField> = {};
        data.forceFields.forEach((f: ForceField) => {
          forcesMap[f.id] = f;
        });

        const powerUpsMap: Record<string, PowerUp> = {};
        if (data.powerUps) {
          data.powerUps.forEach((pu: PowerUp) => {
            powerUpsMap[pu.id] = pu;
          });
        }
        
        set({ players: playersMap, forceFields: forcesMap, powerUps: powerUpsMap });
      } else if (data.type === 'player_joined') {
        set((state) => ({
          players: { ...state.players, [data.player.id]: data.player }
        }));
      } else if (data.type === 'player_left') {
        set((state) => {
          const newPlayers = { ...state.players };
          delete newPlayers[data.id];
          return { players: newPlayers };
        });
      } else if (data.type === 'sync') {
        set((state) => {
          const newPlayers = { ...state.players };
          let myHealth = state.myHealth;
          let myRadiusBoostUntil = state.myRadiusBoostUntil;
          let myIntensityBoostUntil = state.myIntensityBoostUntil;
          data.players.forEach((p: Player) => {
            if (p.id !== state.myId) {
              newPlayers[p.id] = { 
                ...newPlayers[p.id], 
                position: p.position, 
                health: p.health, 
                maxHealth: p.maxHealth, 
                color: p.color,
                radiusBoostUntil: p.radiusBoostUntil,
                intensityBoostUntil: p.intensityBoostUntil
              };
            } else {
              myHealth = p.health;
              myRadiusBoostUntil = p.radiusBoostUntil || 0;
              myIntensityBoostUntil = p.intensityBoostUntil || 0;
            }
          });
          
          let newForces = state.forceFields;
          if (data.forceFields) {
            newForces = {};
            data.forceFields.forEach((f: ForceField) => {
              newForces[f.id] = f;
            });
          }

          const newPowerUps: Record<string, PowerUp> = {};
          if (data.powerUps) {
            data.powerUps.forEach((pu: PowerUp) => {
              newPowerUps[pu.id] = pu;
            });
          }
          
          return { 
            players: newPlayers, 
            forceFields: newForces, 
            powerUps: newPowerUps,
            myHealth, 
            myRadiusBoostUntil,
            myIntensityBoostUntil
          };
        });
      } else if (data.type === 'force_added') {
        set((state) => ({
          forceFields: { ...state.forceFields, [data.force.id]: data.force }
        }));
      } else if (data.type === 'explode') {
        const { onExplode } = get();
        if (onExplode && data.position) {
          onExplode(data.position, data.color || '#ffffff');
        }
      } else if (data.type === 'power_up_collected') {
        const { onExplode } = get();
        if (onExplode && data.position) {
          onExplode(data.position, data.color || '#ffff00');
        }
      }
    };

    ws.onclose = () => {
      // Only auto-reconnect if we didn't intentionally disconnect
      const { ws: currentWs } = get();
      if (currentWs === ws) {
        setTimeout(() => get().connect(), 1000);
      }
    };

    set({ ws });
  },

  disconnect: () => {
    const { ws } = get();
    if (ws) {
      ws.close();
      set({ ws: null, players: {}, forceFields: {} });
    }
  },

  sendCursor: (position: Vector3) => {
    const { ws } = get();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'cursor', position }));
    }
  },

  addForce: (position: Vector3, type: 'attractor' | 'repulsor') => {
    const { ws, myColor } = get();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'add_force', position, forceType: type, color: myColor }));
    }
  },

  updateColor: (color: string) => {
    set({ myColor: color });
    const { ws } = get();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'update_color', color }));
    }
  }
}));

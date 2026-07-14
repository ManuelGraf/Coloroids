/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import http from 'http';

const PORT = 3000;

// Types
type Vector3 = { x: number; y: number; z: number };

interface Player {
  id: string;
  color: string;
  position: Vector3 | null;
  lastUpdate: number;
  health: number;
  maxHealth: number;
  radiusBoostUntil?: number;
  intensityBoostUntil?: number;
}

interface ForceField {
  id: string;
  position: Vector3;
  type: 'attractor' | 'repulsor';
  ownerId: string;
  createdAt: number;
  color: string;
  health: number;
  maxHealth: number;
  vx?: number;
  vy?: number;
}

interface PowerUp {
  id: string;
  position: Vector3;
  type: 'radius_boost' | 'intensity_boost';
  color: string;
  createdAt: number;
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

// State
const players = new Map<string, Player>();
const forceFields = new Map<string, ForceField>();
const powerUps = new Map<string, PowerUp>();
const clients = new Map<string, WebSocket>();

function spawnAsteroid() {
  const id = uuidv4();
  const asteroid: ForceField = {
    id,
    position: {
      x: (Math.random() - 0.5) * 30,
      y: (Math.random() - 0.5) * 18,
      z: 0
    },
    type: 'attractor',
    ownerId: 'system',
    createdAt: Date.now(),
    color: '#888888', // Start completely colorless (neutral gray)
    health: 150,
    maxHealth: 150,
    vx: (Math.random() - 0.5) * 1.5,
    vy: (Math.random() - 0.5) * 1.5
  };
  forceFields.set(id, asteroid);
  
  broadcast({
    type: 'force_added',
    force: asteroid
  });
}

function maintainAsteroids() {
  let count = 0;
  for (const f of forceFields.values()) {
    if (f.ownerId === 'system') count++;
  }
  while (count < 4) {
    spawnAsteroid();
    count++;
  }
}

function maintainPowerUps() {
  const maxPowerUps = 1; // Massively reduced amount of powerups!
  while (powerUps.size < maxPowerUps) {
    const id = uuidv4();
    const types: Array<'radius_boost' | 'intensity_boost'> = ['radius_boost', 'intensity_boost'];
    const type = types[Math.floor(Math.random() * types.length)];
    const color = type === 'radius_boost' ? '#ffff00' : '#00ff00'; // Yellow for radius boost, green for intensity boost
    const powerUp: PowerUp = {
      id,
      position: {
        x: (Math.random() - 0.5) * 36, // -18 to +18
        y: (Math.random() - 0.5) * 18, // -9 to +9
        z: 0
      },
      type,
      color,
      createdAt: Date.now()
    };
    powerUps.set(id, powerUp);
  }
}

// Colors for players
const COLORS = [
  '#FF3366', '#33CCFF', '#FF9933', '#33FF99', 
  '#CC33FF', '#FFFF33', '#FF3333', '#3333FF'
];

function broadcast(data: any, excludeId?: string) {
  const message = JSON.stringify(data);
  for (const [id, ws] of clients.entries()) {
    if (id !== excludeId && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  
  // WebSocket Server
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    const id = uuidv4();
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    
    const player: Player = {
      id,
      color,
      position: null,
      lastUpdate: Date.now(),
      health: 100,
      maxHealth: 100
    };
    
    players.set(id, player);
    clients.set(id, ws);

    // Make sure asteroids and powerups are populated
    maintainAsteroids();
    maintainPowerUps();

    // Send initial state to the new client
    ws.send(JSON.stringify({
      type: 'init',
      id,
      color,
      health: player.health,
      maxHealth: player.maxHealth,
      radiusBoostUntil: player.radiusBoostUntil || 0,
      intensityBoostUntil: player.intensityBoostUntil || 0,
      players: Array.from(players.values()),
      forceFields: Array.from(forceFields.values()),
      powerUps: Array.from(powerUps.values())
    }));

    // Broadcast new player to others
    broadcast({
      type: 'player_joined',
      player
    }, id);

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        
        if (data.type === 'cursor') {
          const p = players.get(id);
          if (p) {
            p.position = data.position;
            p.lastUpdate = Date.now();
          }
        } else if (data.type === 'update_color') {
          const p = players.get(id);
          if (p) {
            p.color = data.color;
          }
        } else if (data.type === 'add_force') {
          const forceId = uuidv4();
          const force: ForceField = {
            id: forceId,
            position: data.position,
            type: data.forceType,
            ownerId: id,
            createdAt: Date.now(),
            color: data.color || '#ffffff',
            health: 50,
            maxHealth: 50
          };
          forceFields.set(forceId, force);
          
          // Broadcast new force field immediately
          broadcast({
            type: 'force_added',
            force
          });
        } else if (data.type === 'deal_damage') {
          const damages = data.damages;
          if (Array.isArray(damages)) {
            damages.forEach((dmg: any) => {
              const { targetId, targetType, amount } = dmg;
              if (targetType === 'player') {
                const targetPlayer = players.get(targetId);
                if (targetPlayer && targetPlayer.health > 0) {
                  targetPlayer.health = Math.max(0, targetPlayer.health - amount);
                  if (targetPlayer.health <= 0) {
                    // Explode!
                    broadcast({
                      type: 'explode',
                      position: targetPlayer.position,
                      color: targetPlayer.color
                    });
                    
                    // Respawn! Set to max health and random safe position
                    targetPlayer.health = targetPlayer.maxHealth;
                    targetPlayer.position = {
                      x: (Math.random() - 0.5) * 30,
                      y: (Math.random() - 0.5) * 18,
                      z: 0
                    };
                  }
                }
              } else if (targetType === 'asteroid') {
                const targetForce = forceFields.get(targetId);
                if (targetForce && targetForce.health > 0) {
                  targetForce.health = Math.max(0, targetForce.health - amount);
                  if (dmg.hitterColor && targetForce.color) {
                    targetForce.color = lerpColor(targetForce.color, dmg.hitterColor, 0.08);
                  }
                  if (targetForce.health <= 0) {
                    // Explode!
                    broadcast({
                      type: 'explode',
                      position: targetForce.position,
                      color: targetForce.color
                    });
                    
                    // Remove
                    forceFields.delete(targetId);
                    
                    // Spawn replacement system asteroid after a short delay
                    if (targetForce.ownerId === 'system') {
                      setTimeout(() => {
                        maintainAsteroids();
                      }, 1000);
                    }
                  }
                }
              }
            });
          }
        }
      } catch (e) {
        console.error('Invalid message', e);
      }
    });

    ws.on('close', () => {
      players.delete(id);
      clients.delete(id);
      
      // Remove player's force fields
      for (const [forceId, force] of forceFields.entries()) {
        if (force.ownerId === id) {
          forceFields.delete(forceId);
        }
      }

      broadcast({
        type: 'player_left',
        id
      });
    });
  });

  // Broadcast loop (20Hz)
  setInterval(() => {
    const now = Date.now();
    
    // Move system asteroids and clean up expired player force fields
    let forcesChanged = false;
    for (const [id, force] of forceFields.entries()) {
      if (force.ownerId === 'system') {
        // Drift
        force.position.x += (force.vx || 0) * 0.05;
        force.position.y += (force.vy || 0) * 0.05;
        
        // Bounce off bounds
        const limitX = 22;
        const limitY = 13;
        if (Math.abs(force.position.x) > limitX) {
          force.vx = -force.vx!;
          force.position.x = Math.sign(force.position.x) * limitX;
        }
        if (Math.abs(force.position.y) > limitY) {
          force.vy = -force.vy!;
          force.position.y = Math.sign(force.position.y) * limitY;
        }
        forcesChanged = true;
      } else {
        // Clean up old player placed force fields after 10.5 seconds
        if (now - force.createdAt > 10500) {
          forceFields.delete(id);
          forcesChanged = true;
        }
      }
    }

    // Check collisions between players and power-ups
    for (const [pId, player] of players.entries()) {
      if (player.position && player.health > 0) {
        for (const [puId, pu] of powerUps.entries()) {
          const dx = player.position.x - pu.position.x;
          const dy = player.position.y - pu.position.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 2.25) { // 1.5 radius (distSq = 2.25)
            // Collect!
            powerUps.delete(puId);
            
            // Broadcast collection event
            broadcast({
              type: 'power_up_collected',
              id: puId,
              playerId: pId,
              powerUpType: pu.type,
              position: pu.position,
              color: pu.color
            });
            
            if (pu.type === 'radius_boost') {
              player.radiusBoostUntil = Date.now() + 15000; // 15 seconds boost!
            } else if (pu.type === 'intensity_boost') {
              player.intensityBoostUntil = Date.now() + 15000; // 15 seconds boost!
            }
          }
        }
      }
    }
    
    // Maintain power-ups to replace collected ones
    maintainPowerUps();

    const updateData = {
      type: 'sync',
      players: Array.from(players.values()).filter(p => p.position !== null),
      ...(forcesChanged || forceFields.size > 0 ? { forceFields: Array.from(forceFields.values()) } : {}),
      powerUps: Array.from(powerUps.values())
    };

    broadcast(updateData);
  }, 50);

  // API routes
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', players: players.size });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

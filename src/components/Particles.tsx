/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore, Vector3, computeTimeScale } from '../store/useGameStore';
import { computeCurl } from '../utils/curlNoise';

const MAX_PARTICLES = 12000;
const PARTICLE_LIFETIME = 3.0; // seconds

// --- Black hole tuning (edit these) ---
// The pull is a near-uniform force across the WHOLE radius with a hard cutoff at
// the edge (NOT inverse-square), so RADIUS and STRENGTH both matter directly:
//   - RADIUS: hard boundary in world units. Inside it you get dragged in; step
//     outside and you're free. The visible play area is roughly ±20 x / ±11 y,
//     so ~14 makes a big central danger zone while leaving the edges paintable.
//   - STRENGTH: inward acceleration inside the radius. Must beat the ~35 pull
//     particles feel toward asteroids for the hole to actually win.
//   - SWALLOW_RADIUS: the small core that consumes particles. Keep it well under
//     RADIUS so there's a wide "streaming inward" zone before they're eaten.
//   - EDGE_FALLOFF: 0 = equally strong out to the edge, 1 = fades to nothing at the edge.
const BLACK_HOLE_PULL_RADIUS = 14; // world units (hard boundary)
const BLACK_HOLE_PULL_STRENGTH = 100.0; // inward acceleration inside the radius
const BLACK_HOLE_SWALLOW_RADIUS = 2.5; // consume core (≈ the visible void)
const BLACK_HOLE_EDGE_FALLOFF = 0.6;

// Derived (squared for cheap distance comparisons — no need to edit)
const BLACK_HOLE_PULL_RADIUS_SQ = BLACK_HOLE_PULL_RADIUS * BLACK_HOLE_PULL_RADIUS;
const BLACK_HOLE_SWALLOW_RADIUS_SQ = BLACK_HOLE_SWALLOW_RADIUS * BLACK_HOLE_SWALLOW_RADIUS;

// Reused scratch objects so the per-frame particle loop allocates nothing
// (allocation churn here was causing GC-pause frame freezes).
const _dir = new THREE.Vector3();
const _seek = new THREE.Vector3();
const _curl = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _ember = new THREE.Color('#ff3300');
const _white = new THREE.Color('#ffffff');

interface Particle {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  baseColor: THREE.Color;
  life: number;
  ownerId: string;
}

export function Particles({ mousePosRef }: { mousePosRef: React.MutableRefObject<THREE.Vector3 | null> }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const particleTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.2, 'rgba(255,255,255,0.8)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.2)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);

  // Initialize instanceColor, and hide every instance up front (scale 0). The
  // frame loop then only touches ACTIVE particles instead of rewriting all
  // MAX_PARTICLES matrices every frame.
  useEffect(() => {
    if (meshRef.current) {
      const color = new THREE.Color();
      const hidden = new THREE.Object3D();
      hidden.scale.set(0, 0, 0);
      hidden.updateMatrix();
      for (let i = 0; i < MAX_PARTICLES; i++) {
        meshRef.current.setColorAt(i, color);
        meshRef.current.setMatrixAt(i, hidden.matrix);
      }
      meshRef.current.instanceMatrix.needsUpdate = true;
      if (meshRef.current.instanceColor) {
        meshRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, []);

  const myColor = useGameStore((state) => state.myColor);
  const myId = useGameStore((state) => state.myId);
  const myHealth = useGameStore((state) => state.myHealth);
  const myRadiusBoostUntil = useGameStore((state) => state.myRadiusBoostUntil);
  const myIntensityBoostUntil = useGameStore((state) => state.myIntensityBoostUntil);
  const players = useGameStore((state) => state.players);
  const forceFields = useGameStore((state) => state.forceFields);
  const isSinglePlayer = useGameStore((state) => state.isSinglePlayer);
  const applyLocalColoring = useGameStore((state) => state.applyLocalColoring);

  const particles = useMemo(() => {
    const arr: Particle[] = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      arr.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        color: new THREE.Color(),
        baseColor: new THREE.Color(),
        life: 0,
        ownerId: '',
      });
    }
    return arr;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const spawnIndex = useRef(0);

  const spawnParticle = (pos: THREE.Vector3, colorHex: string, ownerId: string) => {
    const p = particles[spawnIndex.current];
    p.active = true;
    p.position.copy(pos);
    // Add some random spread
    p.position.x += (Math.random() - 0.5) * 1.5;
    p.position.y += (Math.random() - 0.5) * 1.5;
    p.position.z += (Math.random() - 0.5) * 1.5;

    p.velocity.set(
      (Math.random() - 0.5) * 2.0,
      (Math.random() - 0.5) * 2.0,
      (Math.random() - 0.5) * 2.0
    );
    p.color.set(colorHex);
    p.baseColor.set(colorHex);
    p.life = PARTICLE_LIFETIME;
    p.ownerId = ownerId;

    spawnIndex.current = (spawnIndex.current + 1) % MAX_PARTICLES;
  };

  const explodeEntity = (pos: THREE.Vector3, colorHex: string) => {
    for (let i = 0; i < 400; i++) {
      const p = particles[spawnIndex.current];
      p.active = true;
      p.position.copy(pos);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos((Math.random() * 2) - 1);
      const speed = 4.0 + Math.random() * 12.0;

      p.velocity.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.sin(phi) * Math.sin(theta) * speed,
        Math.cos(phi) * speed
      );

      p.color.set(colorHex);
      p.baseColor.set(colorHex);
      p.life = PARTICLE_LIFETIME * 0.6;
      p.ownerId = 'explosion';

      spawnIndex.current = (spawnIndex.current + 1) % MAX_PARTICLES;
    }
  };

  useEffect(() => {
    useGameStore.setState({
      onExplode: (pos, color) => {
        explodeEntity(new THREE.Vector3(pos.x, pos.y, pos.z), color);
      }
    });
    return () => {
      useGameStore.setState({ onExplode: undefined });
    };
  }, [particles]);

  const damageBufferRef = useRef<Record<string, { type: 'player' | 'asteroid'; amount: number; hitterColor?: string }>>({});

  useEffect(() => {
    const interval = setInterval(() => {
      const buffer = damageBufferRef.current;
      const keys = Object.keys(buffer);
      if (keys.length === 0) return;

      const { ws } = useGameStore.getState();
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'deal_damage',
          damages: keys.map(id => ({
            targetId: id,
            targetType: buffer[id].type,
            amount: parseFloat(buffer[id].amount.toFixed(2)),
            hitterColor: buffer[id].hitterColor
          }))
        }));
      }
      damageBufferRef.current = {};
    }, 100);

    return () => clearInterval(interval);
  }, []);

  const accumulateDamage = (targetId: string, type: 'player' | 'asteroid', amount: number, hitterColor?: string) => {
    if (!damageBufferRef.current[targetId]) {
      damageBufferRef.current[targetId] = { type, amount: 0, hitterColor };
    }
    damageBufferRef.current[targetId].amount += amount;
    if (hitterColor) {
      damageBufferRef.current[targetId].hitterColor = hitterColor;
    }
  };

  useFrame((state, delta) => {
    if (!meshRef.current) return;

    // Slow-motion: while a black hole is present the world time-scale dips, so
    // particle motion is integrated with simDelta and drifts in slow-mo too.
    const simDelta = delta * computeTimeScale(useGameStore.getState().slowMoUntil);

    // Spawn my particles
    if (mousePosRef.current && myColor && myId && (myHealth === null || myHealth > 0)) {
      const myBoostActive = !!myIntensityBoostUntil && myIntensityBoostUntil > Date.now();
      const mySpawnCount = myBoostActive ? 40 : 4;
      for (let i = 0; i < mySpawnCount; i++) {
        spawnParticle(mousePosRef.current, myColor, myId);
      }
    }

    // Spawn other players' particles
    Object.values(players).forEach(player => {
      if (player.position && player.color && (player.health === undefined || player.health > 0)) {
        const pPos = new THREE.Vector3(player.position.x, player.position.y, player.position.z);
        const otherBoostActive = !!player.intensityBoostUntil && player.intensityBoostUntil > Date.now();
        const otherSpawnCount = otherBoostActive ? 20 : 2;
        for (let i = 0; i < otherSpawnCount; i++) {
          spawnParticle(pPos, player.color, player.id);
        }
      }
    });

    const forces = Object.values(forceFields);

    // Build list of active foes (excluding particles' respective owners)
    const foesList: Array<{ id: string; type: 'player' | 'asteroid'; position: THREE.Vector3 }> = [];

    Object.values(players).forEach(player => {
      if (player.position && (player.health === undefined || player.health > 0)) {
        foesList.push({
          id: player.id,
          type: 'player',
          position: new THREE.Vector3(player.position.x, player.position.y, player.position.z)
        });
      }
    });

    if (mousePosRef.current && (myHealth === null || myHealth > 0) && myId) {
      foesList.push({
        id: myId,
        type: 'player',
        position: mousePosRef.current.clone()
      });
    }

    forces.forEach(force => {
      if (force.type === 'attractor' && (force.health === undefined || force.health < 100 || force.health > 0 || isSinglePlayer)) {
        foesList.push({
          id: force.id,
          type: 'asteroid',
          position: new THREE.Vector3(force.position.x, force.position.y, force.position.z)
        });
      }
    });

    const hasRadiusBoost = (ownerId: string): boolean => {
      if (ownerId === myId) {
        return !!myRadiusBoostUntil && myRadiusBoostUntil > Date.now();
      }
      const playerObj = players[ownerId];
      if (playerObj) {
        return !!playerObj.radiusBoostUntil && playerObj.radiusBoostUntil > Date.now();
      }
      return false;
    };

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      // Inactive instances were hidden (scale 0) at init / on death, so leave
      // them untouched — no per-frame matrix write for the idle majority.
      if (!p.active) continue;

      p.life -= delta;
      if (p.life <= 0) {
        p.active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        meshRef.current.setMatrixAt(i, dummy.matrix);
        continue;
      }

      // Radius-boost state is constant for this particle this frame — compute once.
      const ownerHasRadiusBoost = p.ownerId !== 'explosion' && hasRadiusBoost(p.ownerId);

      // 1. Seeking & Collision
      if (p.ownerId !== 'explosion' && foesList.length > 0) {
        let nearestFoe: typeof foesList[0] | null = null;
        let minDistanceSq = Infinity;

        for (const foe of foesList) {
          if (p.ownerId === foe.id) continue;

          const dSq = p.position.distanceToSquared(foe.position);

          if (foe.type === 'asteroid') {
            const maxSeekDistSq = ownerHasRadiusBoost ? 484.0 : 49.0; // 22 units vs 7 units
            if (dSq > maxSeekDistSq) continue;
          }

          if (dSq < minDistanceSq) {
            minDistanceSq = dSq;
            nearestFoe = foe;
          }
        }

        if (nearestFoe) {
          const dist = Math.sqrt(minDistanceSq);
          if (dist > 0.1) {
            _seek.subVectors(nearestFoe.position, p.position).normalize();
            p.velocity.addScaledVector(_seek, simDelta * 35.0);
          }

          if (dist < 1.0) {
            p.active = false;
            if (p.ownerId === myId) {
              if (isSinglePlayer) {
                applyLocalColoring(nearestFoe.id, 0.4, myColor || '#ffffff');
              } else {
                accumulateDamage(nearestFoe.id, nearestFoe.type, 0.15, myColor);
              }
            }
            dummy.scale.set(0, 0, 0);
            dummy.updateMatrix();
            meshRef.current.setMatrixAt(i, dummy.matrix);
            continue;
          }
        }
      }

      // Apply curl noise
      computeCurl(p.position.x * 0.3, p.position.y * 0.3, p.position.z * 0.3, _curl);
      p.velocity.add(_curl.multiplyScalar(simDelta * 4.0));

      // Apply force fields
      let swallowed = false;
      for (const force of forces) {
        _dir.set(force.position.x - p.position.x, force.position.y - p.position.y, force.position.z - p.position.z);
        const distSq = _dir.lengthSq();

        if (force.type === 'black_hole') {
          if (distSq < BLACK_HOLE_SWALLOW_RADIUS_SQ) {
            p.active = false;
            dummy.scale.set(0, 0, 0);
            dummy.updateMatrix();
            meshRef.current.setMatrixAt(i, dummy.matrix);
            swallowed = true;
            break;
          }
          if (distSq < BLACK_HOLE_PULL_RADIUS_SQ) {
            // Near-uniform inward pull across the whole radius (not inverse-square),
            // so the entire disc is a danger zone you must leave to colour asteroids.
            const dist = Math.sqrt(distSq);
            _dir.multiplyScalar(1 / dist); // normalize
            const falloff = 1 - BLACK_HOLE_EDGE_FALLOFF * (dist / BLACK_HOLE_PULL_RADIUS);
            p.velocity.addScaledVector(_dir, BLACK_HOLE_PULL_STRENGTH * falloff * simDelta);
          }
          continue;
        }

        const maxForceDistSq = ownerHasRadiusBoost ? 484.0 : 49.0; // 22 units vs 7 units

        if (distSq > 0.1 && distSq < maxForceDistSq) {
          _dir.normalize();
          const strength = 80.0 / distSq;
          if (force.type === 'attractor') {
            p.velocity.add(_dir.multiplyScalar(strength * simDelta));
            if (distSq < 10) {
              p.baseColor.lerp(_white, 0.05);
            }
          } else {
            p.velocity.sub(_dir.multiplyScalar(strength * simDelta));
          }
        }
      }
      if (swallowed) continue;

      // Damping
      p.velocity.multiplyScalar(0.95);
      p.position.addScaledVector(p.velocity, simDelta);

      // Color shift based on life
      const lifeRatio = p.life / PARTICLE_LIFETIME;
      p.color.copy(p.baseColor);
      p.color.lerp(_ember, Math.pow(1 - lifeRatio, 2));

      // Update instanced mesh
      dummy.position.copy(p.position);

      const speed = p.velocity.length();
      const scale = (p.life / PARTICLE_LIFETIME) * 0.08;
      const stretch = Math.min(4, Math.max(1, speed * 0.1));

      dummy.scale.set(scale, scale, scale * stretch);

      if (speed > 0.01) {
        _dir.copy(p.velocity).normalize();
        _quat.setFromUnitVectors(_up, _dir);
        dummy.quaternion.copy(_quat);
      }

      dummy.updateMatrix();

      meshRef.current.setMatrixAt(i, dummy.matrix);
      meshRef.current.setColorAt(i, p.color);
    }

    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_PARTICLES]}>
      <sphereGeometry args={[1, 16, 16]} />
      <meshBasicMaterial
        map={particleTexture}
        transparent
        opacity={0.8}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </instancedMesh>
  );
}

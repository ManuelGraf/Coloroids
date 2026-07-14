/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';

function PowerUpItem({ position, type, color }: { position: THREE.Vector3; type: 'radius_boost' | 'intensity_boost' | 'shield_heal'; color: string }) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (groupRef.current) {
      const bob = Math.sin(state.clock.elapsedTime * 4) * 0.15;
      groupRef.current.position.y = position.y + bob;
    }
    if (meshRef.current) {
      meshRef.current.rotation.x = state.clock.elapsedTime * 1.5;
      meshRef.current.rotation.y = state.clock.elapsedTime * 2.0;
    }
    if (glowRef.current) {
      const pulse = 1.0 + Math.sin(state.clock.elapsedTime * 8) * 0.15;
      glowRef.current.scale.set(pulse, pulse, pulse);
    }
  });

  return (
    <group ref={groupRef} position={[position.x, position.y, 0]}>
      {/* Glow aura */}
      <mesh ref={glowRef}>
        <sphereGeometry args={[1.2, 16, 16]} />
        <meshBasicMaterial 
          color={color} 
          transparent 
          opacity={0.12} 
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Main 3D Shape */}
      <mesh ref={meshRef}>
        {type === 'radius_boost' ? (
          <torusGeometry args={[0.5, 0.15, 12, 24]} />
        ) : type === 'intensity_boost' ? (
          <icosahedronGeometry args={[0.5, 0]} />
        ) : (
          <octahedronGeometry args={[0.6, 0]} />
        )}
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.2}
          roughness={0.1}
          metalness={0.8}
        />
      </mesh>

      {/* NOTE: no per-power-up light here on purpose. Adding/removing a light
          changes the scene's light count, which forces Three.js to recompile
          every lit material (all asteroids) on the main thread — a recurring
          freeze each time a power-up spawns/despawns. The emissive material +
          bloom already make it glow. */}
    </group>
  );
}

export function PowerUps() {
  const powerUps = useGameStore((state) => state.powerUps);

  return (
    <>
      {Object.values(powerUps).map((pu) => {
        const pos = new THREE.Vector3(pu.position.x, pu.position.y, pu.position.z);
        return (
          <PowerUpItem 
            key={pu.id} 
            position={pos} 
            type={pu.type} 
            color={pu.color} 
          />
        );
      })}
    </>
  );
}

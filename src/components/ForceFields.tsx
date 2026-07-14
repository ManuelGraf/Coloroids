/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';

function Attractor({ position, color, health, maxHealth, ownerId, size }: { position: THREE.Vector3; color: string; health?: number; maxHealth?: number; ownerId: string; size?: number }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const mountedAt = useRef(Date.now());
  const baseSize = size || 1.0;

  useFrame((state) => {
    if (meshRef.current) {
      const age = (Date.now() - mountedAt.current) / 1000;
      let lifeScale = 1;
      if (ownerId !== 'system') {
        if (age < 0.5) {
          lifeScale = age / 0.5;
        } else if (age > 9.5) {
          lifeScale = Math.max(0, (10 - age) / 0.5);
        }
      } else {
        if (age < 0.5) {
          lifeScale = age / 0.5;
        }
      }

      const scale = baseSize * (1 + Math.sin(state.clock.elapsedTime * 5) * 0.1) * lifeScale;
      meshRef.current.scale.set(scale, scale, scale);
    }
  });

  const hasHealth = health !== undefined && maxHealth !== undefined && maxHealth > 0;
  const barWidth = 1.8 * baseSize;

  return (
    <group position={position}>
      <mesh ref={meshRef}>
        <sphereGeometry args={[1.2, 32, 32]} />
        <meshPhysicalMaterial 
          transmission={1} 
          ior={1.5} 
          thickness={2} 
          roughness={0.1} 
          color={color || "#ffffff"}
        />
        {/* Inner core */}
        <mesh>
          <sphereGeometry args={[0.3, 32, 32]} />
          <meshBasicMaterial color={color || "#ffffff"} />
        </mesh>
      </mesh>

      {/* 3D Health Bar */}
      {hasHealth && (
        <group position={[0, 1.8 * baseSize, 0]}>
          <mesh position={[0, 0, 0]}>
            <planeGeometry args={[barWidth, 0.12]} />
            <meshBasicMaterial color="#221111" transparent opacity={0.6} depthWrite={false} />
          </mesh>
          <mesh position={[((health / maxHealth) - 1) * (barWidth / 2), 0, 0.01]}>
            <planeGeometry args={[barWidth * (health / maxHealth), 0.12]} />
            <meshBasicMaterial color={color || "#00ffcc"} depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function Repulsor({ position, color, health, maxHealth }: { position: THREE.Vector3; color: string; health?: number; maxHealth?: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const mountedAt = useRef(Date.now());

  useFrame((state) => {
    if (groupRef.current) {
      const age = (Date.now() - mountedAt.current) / 1000;
      let lifeScale = 1;
      if (age < 0.5) {
        lifeScale = age / 0.5;
      } else if (age > 9.5) {
        lifeScale = Math.max(0, (10 - age) / 0.5);
      }

      const time = state.clock.elapsedTime * 0.8; // slower, softer
      groupRef.current.children.forEach((child, i) => {
        if (i === 3) {
          // Inner core
          child.scale.set(lifeScale, lifeScale, lifeScale);
          return;
        }
        if (child.type !== 'Mesh') return;
        const mesh = child as THREE.Mesh;
        // Offset each ring's phase
        const phase = (time + i * 0.33) % 1;
        // Scale smoothly from 0.2 to 3.5
        const scale = (0.2 + phase * 3.3) * lifeScale;
        mesh.scale.set(scale, scale, scale);
        // Opacity fades in and out smoothly using sine wave
        const opacity = Math.sin(phase * Math.PI) * 0.4 * lifeScale;
        if (mesh.material && 'opacity' in mesh.material) {
          (mesh.material as THREE.MeshBasicMaterial).opacity = opacity;
        }
      });
    }
  });

  const hasHealth = health !== undefined && maxHealth !== undefined && maxHealth > 0;

  return (
    <group position={position}>
      <group ref={groupRef}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <ringGeometry args={[0.8, 1.0, 32]} />
            <meshBasicMaterial color={color || "#ff3333"} side={THREE.DoubleSide} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        ))}
        <mesh>
          <sphereGeometry args={[0.2, 32, 32]} />
          <meshBasicMaterial color={color || "#ff3333"} />
        </mesh>
      </group>

      {/* 3D Health Bar */}
      {hasHealth && (
        <group position={[0, 1.8, 0]}>
          <mesh position={[0, 0, 0]}>
            <planeGeometry args={[1.8, 0.12]} />
            <meshBasicMaterial color="#221111" transparent opacity={0.6} depthWrite={false} />
          </mesh>
          <mesh position={[((health / maxHealth) - 1) * 0.9, 0, 0.01]}>
            <planeGeometry args={[1.8 * (health / maxHealth), 0.12]} />
            <meshBasicMaterial color={color || "#ff3333"} depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function BlackHole({ position }: { position: THREE.Vector3 }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const mountedAt = useRef(Date.now());

  useFrame((state) => {
    const age = (Date.now() - mountedAt.current) / 1000;
    let lifeScale = 1.0;
    if (age < 0.5) {
      lifeScale = age / 0.5;
    } else if (age > 9.5) {
      lifeScale = Math.max(0, (10 - age) / 0.5);
    }

    if (meshRef.current) {
      const pulse = 1.0 + Math.sin(state.clock.getElapsedTime() * 10) * 0.05;
      const s = 1.4 * pulse * lifeScale;
      meshRef.current.scale.set(s, s, s);
    }
    if (ringRef.current) {
      ringRef.current.rotation.z -= 0.05;
      const s = lifeScale * (1.1 + Math.sin(state.clock.getElapsedTime() * 8) * 0.08);
      ringRef.current.scale.set(s, s, s);
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z += 0.02;
      const s = lifeScale * (1.0 + Math.cos(state.clock.getElapsedTime() * 4) * 0.05);
      outerRingRef.current.scale.set(s, s, s);
    }
  });

  return (
    <group position={position}>
      {/* Event Horizon (Black Void) — large enough to be a real obstacle */}
      <mesh ref={meshRef}>
        <sphereGeometry args={[1.6, 32, 32]} />
        <meshBasicMaterial color="#000000" />
      </mesh>

      {/* Accretion Disk */}
      <mesh ref={ringRef} rotation={[Math.PI / 2.5, 0, 0]}>
        <ringGeometry args={[1.9, 3.6, 64]} />
        <meshBasicMaterial color="#a855f7" side={THREE.DoubleSide} transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* Outer Halo */}
      <mesh ref={outerRingRef} rotation={[Math.PI / -3, 0, 0]}>
        <ringGeometry args={[3.4, 5.0, 64]} />
        <meshBasicMaterial color="#ec4899" side={THREE.DoubleSide} transparent opacity={0.4} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function ForceFields() {
  const forceFields = useGameStore((state) => state.forceFields);

  return (
    <>
      {Object.values(forceFields).map((force) => {
        const pos = new THREE.Vector3(force.position.x, force.position.y, force.position.z);
        if (force.type === 'black_hole') {
          return <BlackHole key={force.id} position={pos} />;
        }
        return force.type === 'attractor' ? (
          <Attractor 
            key={force.id} 
            position={pos} 
            color={force.color} 
            health={force.health} 
            maxHealth={force.maxHealth}
            ownerId={force.ownerId}
            size={force.size}
          />
        ) : (
          <Repulsor 
            key={force.id} 
            position={pos} 
            color={force.color} 
            health={force.health} 
            maxHealth={force.maxHealth}
          />
        );
      })}
    </>
  );
}

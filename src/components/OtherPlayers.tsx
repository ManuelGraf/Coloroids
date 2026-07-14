/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { Trail } from '@react-three/drei';

function PlayerCursor({ position, color, health, maxHealth }: { position: THREE.Vector3; color: string; health?: number; maxHealth?: number }) {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (meshRef.current) {
      // Smoothly interpolate position
      meshRef.current.position.lerp(position, 0.2);
      // Add a fast pulsing effect based on spawn rate
      const scale = 1 + Math.sin(state.clock.elapsedTime * 8) * 0.2;
      meshRef.current.scale.set(scale, scale, scale);
    }
  });

  const hasHealth = health !== undefined && maxHealth !== undefined && maxHealth > 0;

  return (
    <group position={position}>
      <Trail
        width={0.5}
        length={20}
        color={new THREE.Color(color)}
        attenuation={(t) => t * t}
      >
        <mesh ref={meshRef}>
          <sphereGeometry args={[0.2, 32, 32]} />
          <meshBasicMaterial color={color} transparent opacity={0.8} />
          {/* Outer glow */}
          <mesh>
            <sphereGeometry args={[0.6, 32, 32]} />
            <meshBasicMaterial color={color} transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </mesh>
      </Trail>

      {/* 3D Health Bar */}
      {hasHealth && health > 0 && (
        <group position={[0, 1.2, 0]}>
          <mesh position={[0, 0, 0]}>
            <planeGeometry args={[1.5, 0.1]} />
            <meshBasicMaterial color="#330000" transparent opacity={0.6} depthWrite={false} />
          </mesh>
          <mesh position={[((health / maxHealth) - 1) * 0.75, 0, 0.01]}>
            <planeGeometry args={[1.5 * (health / maxHealth), 0.1]} />
            <meshBasicMaterial color="#00ff66" depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function LocalCursor({ mousePosRef }: { mousePosRef: React.MutableRefObject<THREE.Vector3 | null> }) {
  const myColor = useGameStore((state) => state.myColor);
  const myHealth = useGameStore((state) => state.myHealth);
  const myMaxHealth = useGameStore((state) => state.myMaxHealth);
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (groupRef.current && mousePosRef.current) {
      groupRef.current.position.lerp(mousePosRef.current, 0.4);
    }
    if (meshRef.current) {
      const scale = 1 + Math.sin(state.clock.elapsedTime * 8) * 0.2;
      meshRef.current.scale.set(scale, scale, scale);
    }
  });

  if (!myColor) return null;

  const hasHealth = myHealth !== undefined && myMaxHealth !== undefined && myMaxHealth > 0;

  return (
    <group ref={groupRef}>
      <Trail
        width={0.5}
        length={20}
        color={new THREE.Color(myColor)}
        attenuation={(t) => t * t}
      >
        <mesh ref={meshRef}>
          <sphereGeometry args={[0.2, 32, 32]} />
          <meshBasicMaterial color={myColor} transparent opacity={0.8} />
          <mesh>
            <sphereGeometry args={[0.6, 32, 32]} />
            <meshBasicMaterial color={myColor} transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </mesh>
      </Trail>

      {/* 3D Health Bar */}
      {hasHealth && myHealth > 0 && (
        <group position={[0, 1.2, 0]}>
          <mesh position={[0, 0, 0]}>
            <planeGeometry args={[1.5, 0.1]} />
            <meshBasicMaterial color="#330000" transparent opacity={0.6} depthWrite={false} />
          </mesh>
          <mesh position={[((myHealth / myMaxHealth) - 1) * 0.75, 0, 0.01]}>
            <planeGeometry args={[1.5 * (myHealth / myMaxHealth), 0.1]} />
            <meshBasicMaterial color="#00ff66" depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function OtherPlayers() {
  const players = useGameStore((state) => state.players);

  return (
    <>
      {Object.values(players).map((player) => {
        if (!player.position) return null;
        const pos = new THREE.Vector3(player.position.x, player.position.y, player.position.z);
        return (
          <PlayerCursor 
            key={player.id} 
            position={pos} 
            color={player.color} 
            health={player.health} 
            maxHealth={player.maxHealth} 
          />
        );
      })}
    </>
  );
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useEffect, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { Particles } from './Particles';
import { ForceFields } from './ForceFields';
import { OtherPlayers, LocalCursor } from './OtherPlayers';
import { PowerUps } from './PowerUps';

function SceneInteraction({ mousePosRef }: { mousePosRef: React.MutableRefObject<THREE.Vector3 | null> }) {
  const sendCursor = useGameStore((state) => state.sendCursor);
  const addForce = useGameStore((state) => state.addForce);
  const updateLocalGame = useGameStore((state) => state.updateLocalGame);
  const { gl } = useThree();

  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), []);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const lastSentRef = useRef(0);

  useFrame((state, delta) => {
    raycaster.setFromCamera(state.pointer, state.camera);
    const target = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, target);
    mousePosRef.current = target;

    // Run local game loop with delta (clamped to prevent crazy jumps)
    updateLocalGame(Math.min(0.1, delta), target);

    const now = Date.now();
    if (now - lastSentRef.current > 33) { // ~30 FPS throttle
      sendCursor({ x: target.x, y: target.y, z: target.z });
      lastSentRef.current = now;
    }
  });

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      window.focus(); // Ensure window has focus for keyboard events
      // Only trigger on left click or touch
      if (e.button === 0 || e.pointerType === 'touch') {
        if (mousePosRef.current) {
          addForce({ x: mousePosRef.current.x, y: mousePosRef.current.y, z: mousePosRef.current.z }, 'attractor');
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (mousePosRef.current) {
          addForce({ x: mousePosRef.current.x, y: mousePosRef.current.y, z: mousePosRef.current.z }, 'repulsor');
        }
      }
    };

    const handleContextMenu = (e: Event) => e.preventDefault();

    gl.domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    gl.domElement.addEventListener('contextmenu', handleContextMenu);

    return () => {
      gl.domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      gl.domElement.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [gl, addForce, mousePosRef]);

  return null;
}

function RotatingStars() {
  const groupRef = useRef<THREE.Group>(null);
  
  useFrame((state, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.02;
      groupRef.current.rotation.x += delta * 0.01;
    }
  });

  return (
    <group ref={groupRef}>
      <Stars radius={100} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />
    </group>
  );
}

// Sub-pixel, permanently-mounted prototypes of every material variant the
// dynamic entities use, so their shader programs are compiled at load (during
// the intro) instead of stalling the main thread the first time a power-up or
// black hole appears mid-game.
function ShaderWarmup() {
  return (
    <group scale={0.0001}>
      {/* Power-up body: MeshStandardMaterial (lit, emissive) */}
      <mesh>
        <icosahedronGeometry args={[0.5, 0]} />
        <meshStandardMaterial color="#00ff00" emissive="#00ff00" emissiveIntensity={1.2} roughness={0.1} metalness={0.8} />
      </mesh>
      {/* Black hole disk: additive, double-sided basic */}
      <mesh>
        <ringGeometry args={[1, 2, 8]} />
        <meshBasicMaterial color="#a855f7" side={THREE.DoubleSide} transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* Asteroid: transmissive physical material */}
      <mesh>
        <sphereGeometry args={[1, 8, 8]} />
        <meshPhysicalMaterial transmission={1} ior={1.5} thickness={2} roughness={0.1} />
      </mesh>
    </group>
  );
}

export function CosmicCanvas() {
  const mousePosRef = useRef<THREE.Vector3 | null>(null);

  return (
    <div className="w-full h-full absolute inset-0 bg-black">
      <Canvas camera={{ position: [0, 0, 20], fov: 60 }}>
        <color attach="background" args={['#050510']} />

        <ambientLight intensity={0.2} />

        <RotatingStars />
        <ShaderWarmup />

        <Particles mousePosRef={mousePosRef} />
        <ForceFields />
        <OtherPlayers />
        <PowerUps />
        <LocalCursor mousePosRef={mousePosRef} />

        <SceneInteraction mousePosRef={mousePosRef} />
        
        <EffectComposer>
          <Bloom luminanceThreshold={0.2} mipmapBlur intensity={1.5} />
        </EffectComposer>
      </Canvas>
    </div>
  );
}

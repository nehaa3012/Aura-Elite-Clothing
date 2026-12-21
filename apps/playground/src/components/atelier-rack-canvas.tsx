"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { PlaygroundGarment, SwatchOption } from "@/data/catalog";
import { GarmentMesh } from "./garment-mesh";

interface RackItemProps {
  garment: PlaygroundGarment;
  swatch: SwatchOption;
  index: number;
  selectedIndex: number;
  hoveredIndex: number | null;
  spacing: number;
  railVelRef: React.MutableRefObject<number>;
  onSelect: (index: number) => void;
  onHover: (index: number | null) => void;
}

/**
 * Individual hanging garment pivoted strictly at hanger hook (0, 0, 0).
 * Velocity-coupled damped spring simulates silk/wool inertia when the rail slides.
 */
function RackGarmentItem({
  garment,
  swatch,
  index,
  selectedIndex,
  hoveredIndex,
  spacing,
  railVelRef,
  onSelect,
  onHover,
}: RackItemProps) {
  const groupRef = useRef<THREE.Group>(null);
  const swingAngleRef = useRef(0);
  const swingVelRef = useRef(0);
  const isSelected = index === selectedIndex;
  const isHovered = index === hoveredIndex;

  useFrame((state, rawDelta) => {
    const g = groupRef.current;
    if (!g) return;
    const dt = Math.min(rawDelta, 0.04);

    // Neighbor parting pushes adjacent hangers cleanly aside for inspection
    const diff = index - selectedIndex;
    const partOffset = diff === 0 ? 0 : Math.sign(diff) * (Math.abs(diff) === 1 ? 0.14 : 0.08);
    const targetX = index * spacing + partOffset;
    const targetZ = isSelected ? 0.34 : isHovered ? 0.14 : -0.02 * Math.abs(diff);

    // Slightly angled garments along the rail feel like a real flagship showroom
    const baseYaw = isSelected
      ? Math.sin(state.clock.elapsedTime * 0.45) * 0.08
      : isHovered
        ? -0.08
        : diff < 0
          ? 0.28
          : -0.28;

    g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, dt * 6.5);
    g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, dt * 6.0);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, baseYaw, dt * 5.0);

    // Pendulum sway coupled to rail drag/scroll velocity + subtle ambient air drift
    const stiffness = 62;
    const damping = 5.4;
    const impulse = THREE.MathUtils.clamp(-railVelRef.current * 0.42, -0.35, 0.35);
    const ambient = Math.sin(state.clock.elapsedTime * 0.9 + index * 1.7) * 0.004;
    const springAcc =
      -stiffness * (swingAngleRef.current - ambient) - damping * swingVelRef.current + impulse;
    swingVelRef.current += springAcc * dt;
    swingAngleRef.current = THREE.MathUtils.clamp(
      swingAngleRef.current + swingVelRef.current * dt,
      -0.2,
      0.2,
    );

    g.rotation.z = swingAngleRef.current;
  });

  return (
    <group
      ref={groupRef}
      position={[index * spacing, 0, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(index);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
        onHover(index);
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
        onHover(null);
      }}
    >
      {/* Subtle pull-forward brass slide pin on rail */}
      <mesh position={[0, 0, 0]} visible={false}>
        <boxGeometry args={[0.42, 1.05, 0.22]} />
        <meshBasicMaterial />
      </mesh>
      <GarmentMesh modelUrl={garment.modelUrl} swatch={swatch} scale={1.0} castShadow />
    </group>
  );
}

interface SceneProps {
  garments: PlaygroundGarment[];
  selectedSwatches: Record<string, string>;
  selectedIndex: number;
  onSelect: (index: number) => void;
  dragOffsetRef: React.MutableRefObject<number>;
}

function AtelierRackScene({
  garments,
  selectedSwatches,
  selectedIndex,
  onSelect,
  dragOffsetRef,
}: SceneProps) {
  const spacing = 0.72;
  const rackGroupRef = useRef<THREE.Group>(null);
  const lastOffsetRef = useRef(0);
  const railVelRef = useRef(0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const { size } = useThree();

  // Compute responsive camera distance so all 4 garments breathe inside desktop & mobile viewports
  const isCompact = size.width < 640;
  const camZ = isCompact ? 3.15 : 2.68;

  useFrame((_, rawDelta) => {
    const dt = Math.max(0.008, Math.min(rawDelta, 0.04));
    // On mobile, center strictly on the active garment; on desktop, blend symmetrical gallery framing
    const centerRail = -((garments.length - 1) * spacing) / 2;
    const focusShift = -selectedIndex * spacing;
    const targetOffset =
      (isCompact
        ? focusShift
        : garments.length <= 4
          ? THREE.MathUtils.lerp(centerRail, focusShift, 0.28)
          : focusShift) + dragOffsetRef.current;
    const g = rackGroupRef.current;
    if (!g) return;

    const prevX = g.position.x;
    g.position.x = THREE.MathUtils.lerp(g.position.x, targetOffset, dt * 6.5);
    const vel = (g.position.x - prevX) / dt;
    railVelRef.current = THREE.MathUtils.lerp(railVelRef.current, vel, dt * 10);
    lastOffsetRef.current = g.position.x;
  });

  const railLength = Math.max(4.6, garments.length * spacing + 2.8);

  return (
    <>
      <color attach="background" args={["#f0ece4"]} />
      <fog attach="fog" args={["#f0ece4", 5.2, 9.5]} />

      {/* Zero-CDN procedural softbox lighting rig */}
      <ambientLight intensity={0.45} color="#fffcf7" />
      <directionalLight
        position={[2.4, 3.2, 3.4]}
        intensity={1.6}
        color="#fff6e8"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-2.6, 1.4, 1.8]} intensity={0.75} color="#eef3ff" />
      <directionalLight position={[-0.6, 2.0, -2.8]} intensity={1.15} color="#ffeccf" />

      <Environment resolution={256} frames={1} environmentIntensity={0.72}>
        <Lightformer
          form="rect"
          intensity={2.2}
          position={[0, 3, 2]}
          scale={[6, 2, 1]}
          color="#fffaf0"
        />
        <Lightformer
          form="rect"
          intensity={1.4}
          position={[-4, 1, 1]}
          scale={[3, 4, 1]}
          color="#f1f5ff"
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          position={[4, 1.5, -1]}
          scale={[3, 4, 1]}
          color="#fff2dc"
        />
      </Environment>

      {/* Architectural gallery wall & minimal plinth line */}
      <mesh position={[0, -1.24, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[18, 10]} />
        <meshStandardMaterial color="#e8e3d9" roughness={0.94} metalness={0.0} />
      </mesh>
      <ContactShadows
        position={[0, -1.23, 0.1]}
        opacity={0.28}
        scale={6.5}
        blur={2.4}
        far={2.2}
        frames={1}
        color="#1a1715"
      />

      {/* Horizontal brushed-brass & obsidian Atelier rail bar at y = 0 */}
      <group>
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.014, 0.014, railLength, 24]} />
          <meshStandardMaterial color="#b69a68" metalness={0.92} roughness={0.24} />
        </mesh>
        {/* Minimal vertical obsidian floor stanchions */}
        {[-railLength * 0.42, railLength * 0.42].map((sx) => (
          <group key={sx} position={[sx, 0, 0]}>
            <mesh position={[0, -0.62, 0]}>
              <cylinderGeometry args={[0.016, 0.016, 1.24, 16]} />
              <meshStandardMaterial color="#1a1715" metalness={0.6} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[0.022, 16, 12]} />
              <meshStandardMaterial color="#b69a68" metalness={0.92} roughness={0.24} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Moving rail garments */}
      <group ref={rackGroupRef}>
        {garments.map((g, idx) => {
          const swatchCode = selectedSwatches[g.id];
          const swatch = g.swatches.find((s) => s.code === swatchCode) ?? g.swatches[0]!;
          return (
            <RackGarmentItem
              key={g.id}
              garment={g}
              swatch={swatch}
              index={idx}
              selectedIndex={selectedIndex}
              hoveredIndex={hoveredIndex}
              spacing={spacing}
              railVelRef={railVelRef}
              onSelect={onSelect}
              onHover={setHoveredIndex}
            />
          );
        })}
      </group>

      <CameraRig camZ={camZ} />
    </>
  );
}

function CameraRig({ camZ }: { camZ: number }) {
  const { camera, pointer } = useThree();
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.04);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, pointer.x * 0.14, dt * 2.5);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, -0.22 + pointer.y * 0.06, dt * 2.5);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, camZ, dt * 2.5);
    camera.lookAt(0, -0.45, 0);
  });
  return null;
}

export interface AtelierRackCanvasProps {
  garments: PlaygroundGarment[];
  selectedSwatches: Record<string, string>;
  selectedIndex: number;
  onSelect: (index: number) => void;
  onContextLost?: () => void;
}

export default function AtelierRackCanvas({
  garments,
  selectedSwatches,
  selectedIndex,
  onSelect,
  onContextLost,
}: AtelierRackCanvasProps) {
  const dragOffsetRef = useRef(0);
  const pointerDownX = useRef<number | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownX.current = e.clientX;
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerDownX.current === null) return;
    const dx = e.clientX - pointerDownX.current;
    dragOffsetRef.current = THREE.MathUtils.clamp(dx * 0.0028, -0.55, 0.55);
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pointerDownX.current === null) return;
      const dx = e.clientX - pointerDownX.current;
      pointerDownX.current = null;
      dragOffsetRef.current = 0;

      if (dx < -48 && selectedIndex < garments.length - 1) {
        onSelect(selectedIndex + 1);
      } else if (dx > 48 && selectedIndex > 0) {
        onSelect(selectedIndex - 1);
      }
    },
    [garments.length, onSelect, selectedIndex],
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = "auto";
    };
  }, []);

  if (contextLost) {
    return null;
  }

  return (
    <div
      className="h-full w-full touch-pan-y select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, -0.22, 2.38], fov: 36, near: 0.1, far: 25 }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (ev) => {
            ev.preventDefault();
            setContextLost(true);
            onContextLost?.();
          });
        }}
      >
        <Suspense fallback={null}>
          <AtelierRackScene
            garments={garments}
            selectedSwatches={selectedSwatches}
            selectedIndex={selectedIndex}
            onSelect={onSelect}
            dragOffsetRef={dragOffsetRef}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}

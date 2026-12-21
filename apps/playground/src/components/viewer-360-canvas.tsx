"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Html, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { PlaygroundGarment, SwatchOption } from "@/data/catalog";
import { GarmentMesh } from "./garment-mesh";

interface InnerProps {
  garment: PlaygroundGarment;
  swatch: SwatchOption;
  showHotspots: boolean;
  activeHotspotId: string | null;
  onSelectHotspot: (id: string | null) => void;
  resetSignal: number;
}

function ViewerScene({
  garment,
  swatch,
  showHotspots,
  activeHotspotId,
  onSelectHotspot,
  resetSignal,
}: InnerProps) {
  const { invalidate, camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);

  const requestFrame = useCallback(() => {
    invalidate();
  }, [invalidate]);

  useEffect(() => {
    camera.position.set(0.28, garment.cameraY + 0.08, 1.85);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, garment.cameraY, 0);
      controlsRef.current.update();
    }
    invalidate();
  }, [garment.id, garment.cameraY, resetSignal, camera, invalidate]);

  return (
    <>
      <color attach="background" args={["#ece8e0"]} />
      <ambientLight intensity={0.48} color="#fffcf7" />
      <directionalLight position={[2.2, 2.8, 3.0]} intensity={1.75} color="#fff6e6" castShadow />
      <directionalLight position={[-2.2, 1.2, 1.8]} intensity={0.85} color="#edf2ff" />
      <directionalLight position={[-0.4, 1.6, -2.6]} intensity={1.3} color="#ffebc9" />

      <Environment resolution={256} frames={1} environmentIntensity={0.78}>
        <Lightformer
          form="rect"
          intensity={2.4}
          position={[0, 3, 2]}
          scale={[5, 2, 1]}
          color="#fffaf0"
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          position={[-3.5, 1, 1.5]}
          scale={[3, 4, 1]}
          color="#f0f4ff"
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          position={[3.5, 1.5, -1]}
          scale={[3, 4, 1]}
          color="#fff0d6"
        />
      </Environment>

      <GarmentMesh
        modelUrl={garment.modelUrl}
        swatch={swatch}
        scale={garment.scale ?? 1}
        castShadow
        onFrameNeedRender={requestFrame}
      />

      {showHotspots &&
        garment.hotspots.map((hs) => {
          const isOpen = activeHotspotId === hs.id;
          return (
            <Html key={hs.id} position={hs.position} center zIndexRange={[10, 0]}>
              <button
                type="button"
                onClick={() => onSelectHotspot(isOpen ? null : hs.id)}
                aria-label={`Inspect detail: ${hs.label}`}
                title={hs.label}
                className={`group flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-transform ${
                  isOpen
                    ? "scale-115 border-ivory bg-obsidian text-ivory"
                    : "border-obsidian/80 bg-ivory/95 text-obsidian hover:scale-115"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
              </button>
            </Html>
          );
        })}

      <ContactShadows
        position={[0, -1.16, 0]}
        opacity={0.26}
        scale={2.2}
        blur={2.4}
        far={1.6}
        frames={1}
        color="#1a1715"
      />

      {/* Clamped OrbitControls with demand-mode invalidation for zero idle GPU burn */}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        minDistance={1.1}
        maxDistance={2.8}
        minPolarAngle={Math.PI * 0.28}
        maxPolarAngle={Math.PI * 0.68}
        target={[0, garment.cameraY, 0]}
        onChange={() => invalidate()}
      />
    </>
  );
}

export interface Viewer360CanvasProps {
  garment: PlaygroundGarment;
  swatch: SwatchOption;
  showHotspots: boolean;
  activeHotspotId: string | null;
  onSelectHotspot: (id: string | null) => void;
  resetSignal: number;
  onContextLost?: () => void;
}

export default function Viewer360Canvas({
  garment,
  swatch,
  showHotspots,
  activeHotspotId,
  onSelectHotspot,
  resetSignal,
  onContextLost,
}: Viewer360CanvasProps) {
  const [lost, setLost] = useState(false);

  if (lost) return null;

  return (
    <div className="h-full w-full cursor-grab active:cursor-grabbing">
      <Canvas
        frameloop="demand"
        shadows
        dpr={[1, 2]}
        camera={{ position: [0.28, garment.cameraY + 0.08, 1.85], fov: 36, near: 0.05, far: 15 }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (ev) => {
            ev.preventDefault();
            setLost(true);
            onContextLost?.();
          });
        }}
      >
        <Suspense fallback={null}>
          <ViewerScene
            garment={garment}
            swatch={swatch}
            showHotspots={showHotspots}
            activeHotspotId={activeHotspotId}
            onSelectHotspot={onSelectHotspot}
            resetSignal={resetSignal}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}

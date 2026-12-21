"use client";

import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SwatchOption } from "@/data/catalog";

interface GarmentMeshProps {
  modelUrl: string;
  swatch: SwatchOption;
  scale?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  onFrameNeedRender?: () => void;
}

/**
 * Loads a Blender-exported GLB garment, clones fabric materials per instance so
 * multiple copies never collide, and smoothly lerps PBR colour/roughness/sheen.
 */
export function GarmentMesh({
  modelUrl,
  swatch,
  scale = 1,
  castShadow = true,
  receiveShadow = false,
  onFrameNeedRender,
}: GarmentMeshProps) {
  const { scene } = useGLTF(modelUrl);
  const targetColor = useMemo(() => new THREE.Color(swatch.hex), [swatch.hex]);
  const targetTrimColor = useMemo(
    () => new THREE.Color(swatch.hex).multiplyScalar(0.72),
    [swatch.hex],
  );

  const clonedMatsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);

  const clonedScene = useMemo(() => {
    const clone = scene.clone(true);
    const mats: THREE.MeshPhysicalMaterial[] = [];

    clone.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = castShadow;
      child.receiveShadow = receiveShadow;

      const orig = child.material;
      if (
        orig instanceof THREE.MeshStandardMaterial ||
        orig instanceof THREE.MeshPhysicalMaterial
      ) {
        if (orig.name === "fabric_primary" || orig.name === "fabric_trim") {
          const phys = new THREE.MeshPhysicalMaterial({
            name: orig.name,
            color: orig.color.clone(),
            roughness: orig.roughness,
            metalness: orig.metalness,
            sheen: orig.name === "fabric_primary" ? swatch.sheen : swatch.sheen * 0.85,
            sheenRoughness: 0.55,
            sheenColor: new THREE.Color("#f5f0e8"),
          });
          mats.push(phys);
          child.material = phys;
        } else if (orig.name === "hanger_hook") {
          const hookMat = orig.clone();
          hookMat.color.set("#b69a68");
          hookMat.metalness = 0.92;
          hookMat.roughness = 0.25;
          mats.push(hookMat as THREE.MeshPhysicalMaterial);
          child.material = hookMat;
        } else if (orig.name === "hanger_body") {
          const bodyMat = orig.clone();
          bodyMat.color.set("#231c17");
          bodyMat.roughness = 0.42;
          bodyMat.metalness = 0.04;
          mats.push(bodyMat as THREE.MeshPhysicalMaterial);
          child.material = bodyMat;
        }
      }
    });

    clonedMatsRef.current = mats;
    return clone;
    // Clone strictly when the source scene URL changes; swatch updates lerp smoothly in useFrame.
  }, [scene, castShadow, receiveShadow]);

  // Snap initial colour immediately on first mount
  const initializedRef = useRef(false);
  useEffect(() => {
    if (!initializedRef.current) {
      for (const m of clonedMatsRef.current) {
        if (m.name === "fabric_primary") {
          m.color.copy(targetColor);
          m.roughness = swatch.roughness;
          m.sheen = swatch.sheen;
          m.metalness = swatch.metalness ?? 0;
        } else if (m.name === "fabric_trim") {
          m.color.copy(targetTrimColor);
          m.roughness = Math.max(0.28, swatch.roughness - 0.14);
        }
      }
      initializedRef.current = true;
    } else {
      onFrameNeedRender?.();
    }
  }, [targetColor, targetTrimColor, swatch, onFrameNeedRender]);

  // Explicit GPU material disposal on unmount (ADR-016 memory discipline)
  useEffect(() => {
    return () => {
      for (const m of clonedMatsRef.current) {
        m.dispose();
      }
      clonedMatsRef.current = [];
    };
  }, [clonedScene]);

  useFrame((_, delta) => {
    const step = Math.min(1, delta * 8.5);
    let dirty = false;

    for (const m of clonedMatsRef.current) {
      if (m.name === "fabric_primary") {
        const diff =
          Math.abs(m.color.r - targetColor.r) +
          Math.abs(m.color.g - targetColor.g) +
          Math.abs(m.color.b - targetColor.b);
        if (diff > 0.002) {
          m.color.lerp(targetColor, step);
          m.roughness = THREE.MathUtils.lerp(m.roughness, swatch.roughness, step);
          m.sheen = THREE.MathUtils.lerp(m.sheen, swatch.sheen, step);
          m.metalness = THREE.MathUtils.lerp(m.metalness, swatch.metalness ?? 0, step);
          dirty = true;
        }
      } else if (m.name === "fabric_trim") {
        const diff =
          Math.abs(m.color.r - targetTrimColor.r) +
          Math.abs(m.color.g - targetTrimColor.g) +
          Math.abs(m.color.b - targetTrimColor.b);
        if (diff > 0.002) {
          m.color.lerp(targetTrimColor, step);
          m.roughness = THREE.MathUtils.lerp(
            m.roughness,
            Math.max(0.28, swatch.roughness - 0.14),
            step,
          );
          dirty = true;
        }
      }
    }

    if (dirty && onFrameNeedRender) {
      onFrameNeedRender();
    }
  });

  return <primitive object={clonedScene} scale={scale} />;
}

export function preloadPlaygroundModels(urls: string[]) {
  for (const url of urls) {
    useGLTF.preload(url);
  }
}

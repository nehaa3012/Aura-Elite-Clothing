"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const PARTICLE_COUNT = 130;

function DustMotesField() {
  const pointsRef = useRef<THREE.Points>(null);
  const shaftRef = useRef<THREE.Mesh>(null);
  const { pointer } = useThree();

  const { geometry, material, shaftMaterial } = useMemo(() => {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const scales = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Cluster motes gently across the diagonal morning sunlight zone
      positions[i * 3 + 0] = (Math.random() - 0.45) * 9.5;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 5.6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 2.8;
      scales[i] = 0.6 + Math.random() * 1.9;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#d9be8a") },
      },
      vertexShader: /* glsl */ `
        attribute float aScale;
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.28 + aPhase) * 0.22;
          p.x += cos(uTime * 0.19 + aPhase * 1.3) * 0.18;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aScale * (22.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
          vAlpha = 0.22 + 0.35 * (0.5 + 0.5 * sin(uTime * 0.7 + aPhase * 2.1));
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(uColor, soft * vAlpha);
        }
      `,
    });

    // Subtle volumetric diagonal morning light shaft shader
    const sMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float diag = (vUv.x * 0.8 + vUv.y * 0.65);
          float shimmer = 0.5 + 0.5 * sin(vUv.x * 9.0 - vUv.y * 4.0 + uTime * 0.32);
          float beam = smoothstep(0.18, 0.55, diag) * (1.0 - smoothstep(0.68, 1.05, diag));
          float edgeFade = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.65, vUv.x)
                         * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
          float alpha = beam * edgeFade * (0.045 + shimmer * 0.032);
          gl_FragColor = vec4(0.98, 0.93, 0.82, alpha);
        }
      `,
    });

    return { geometry: geo, material: mat, shaftMaterial: sMat };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      shaftMaterial.dispose();
    };
  }, [geometry, material, shaftMaterial]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    material.uniforms.uTime!.value = t;
    shaftMaterial.uniforms.uTime!.value = t;

    if (pointsRef.current) {
      pointsRef.current.rotation.y = THREE.MathUtils.lerp(
        pointsRef.current.rotation.y,
        pointer.x * 0.08,
        dt * 1.6,
      );
      pointsRef.current.rotation.x = THREE.MathUtils.lerp(
        pointsRef.current.rotation.x,
        -pointer.y * 0.04,
        dt * 1.6,
      );
    }
    if (shaftRef.current) {
      shaftRef.current.position.x = THREE.MathUtils.lerp(
        shaftRef.current.position.x,
        -0.4 + pointer.x * 0.22,
        dt * 1.2,
      );
    }
  });

  return (
    <>
      <mesh ref={shaftRef} position={[-0.4, 0.2, -1.2]}>
        <planeGeometry args={[12, 7]} />
        <primitive object={shaftMaterial} attach="material" />
      </mesh>
      <points ref={pointsRef} geometry={geometry} material={material} />
    </>
  );
}

/**
 * Pure atmospheric WebGL layer (subtle volumetric window light + drifting golden dust motes).
 * Lazy-stops when scrolled out of viewport so GPU stays cool; zero impact on real photography.
 */
export default function AtelierSunlightWebGL() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      const test = document.createElement("canvas");
      if (!test.getContext("webgl2")) return;
      setEnabled(true);
    } catch {
      return;
    }

    const node = containerRef.current;
    if (!node) return;
    const io = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={containerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-5">
      {enabled && inView && (
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 5], fov: 42 }}
          gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
          style={{ background: "transparent" }}
        >
          <DustMotesField />
        </Canvas>
      )}
    </div>
  );
}

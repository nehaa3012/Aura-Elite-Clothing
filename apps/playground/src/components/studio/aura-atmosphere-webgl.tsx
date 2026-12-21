"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const PARTICLE_COUNT = 110;

function MonochromeLightField() {
  const pointsRef = useRef<THREE.Points>(null);
  const shaftRef = useRef<THREE.Mesh>(null);
  const { pointer } = useThree();

  const { geometry, material, shaftMaterial } = useMemo(() => {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const scales = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 10.0;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 5.8;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 2.6;
      scales[i] = 0.5 + Math.random() * 1.5;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    // Strictly monochrome silver-white atmospheric motes (zero gold)
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#ececea") },
      },
      vertexShader: /* glsl */ `
        attribute float aScale;
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.24 + aPhase) * 0.2;
          p.x += cos(uTime * 0.16 + aPhase * 1.2) * 0.15;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aScale * (18.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
          vAlpha = 0.12 + 0.22 * (0.5 + 0.5 * sin(uTime * 0.65 + aPhase * 2.0));
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.4);
          gl_FragColor = vec4(uColor, soft * vAlpha);
        }
      `,
    });

    const sMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: { uTime: { value: 0 } },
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
          float diag = vUv.x * 0.85 + vUv.y * 0.6;
          float shimmer = 0.5 + 0.5 * sin(vUv.x * 8.0 - vUv.y * 3.5 + uTime * 0.28);
          float beam = smoothstep(0.22, 0.56, diag) * (1.0 - smoothstep(0.68, 1.0, diag));
          float fade = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.65, vUv.x)
                     * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
          float alpha = beam * fade * (0.03 + shimmer * 0.024);
          gl_FragColor = vec4(0.95, 0.95, 0.94, alpha);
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
        pointer.x * 0.07,
        dt * 1.4,
      );
      pointsRef.current.rotation.x = THREE.MathUtils.lerp(
        pointsRef.current.rotation.x,
        -pointer.y * 0.035,
        dt * 1.4,
      );
    }
    if (shaftRef.current) {
      shaftRef.current.position.x = THREE.MathUtils.lerp(
        shaftRef.current.position.x,
        0.2 + pointer.x * 0.2,
        dt * 1.1,
      );
    }
  });

  return (
    <>
      <mesh ref={shaftRef} position={[0.2, 0.25, -1.2]}>
        <planeGeometry args={[12, 7]} />
        <primitive object={shaftMaterial} attach="material" />
      </mesh>
      <points ref={pointsRef} geometry={geometry} material={material} />
    </>
  );
}

/**
 * Pure monochrome WebGL skylight atmosphere layer (zero gold, zero beige).
 * Unmounts cleanly when scrolled out of view so only 1 light context ever runs.
 */
export default function AuraAtmosphereWebGL() {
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
      (entries) => setInView(Boolean(entries[0]?.isIntersecting)),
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
          <MonochromeLightField />
        </Canvas>
      )}
    </div>
  );
}

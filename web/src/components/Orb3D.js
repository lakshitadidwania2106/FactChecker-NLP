"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, MeshDistortMaterial } from "@react-three/drei";
import * as THREE from "three";

const damp = THREE.MathUtils.damp;

function Blob({ state, color, level }) {
  const mesh = useRef();
  const mat = useRef();
  const lvl = useRef(0);
  const target = useMemo(() => new THREE.Color(color), [color]);

  useFrame((s, dt) => {
    const m = mat.current;
    const g = mesh.current;
    if (!m || !g) return;
    const t = s.clock.elapsedTime;
    // smooth the mic level so the blob ripples instead of flickering
    lvl.current = damp(lvl.current, level?.current ?? 0, 12, dt);
    const lv = lvl.current;
    const wantDistort =
      state === "working" ? 0.55 + Math.sin(t * 2.2) * 0.06
      : state === "listening" ? 0.42 + lv * 0.75 + Math.sin(t * 5) * 0.04
      : state === "result" ? 0.3 + Math.sin(t * 0.9) * 0.05
      : 0.4 + Math.sin(t * 0.7) * 0.08;
    const wantSpeed = state === "working" ? 4.5 : state === "listening" ? 3.2 + lv * 4 : 2.1;
    m.distort = damp(m.distort, wantDistort, 5, dt);
    m.speed = damp(m.speed, wantSpeed, 3, dt);
    m.color.lerp(target, 1 - Math.exp(-2.5 * dt));
    // continuous slow spin + follows the pointer + a gentle wobble
    g.rotation.y = damp(g.rotation.y, s.pointer.x * 0.6 + t * (state === "working" ? 0.9 : 0.35), 3, dt);
    g.rotation.x = damp(g.rotation.x, -s.pointer.y * 0.45 + Math.sin(t * 0.8) * 0.18, 3, dt);
    g.rotation.z = Math.sin(t * 0.5) * 0.12;
    g.position.x = damp(g.position.x, s.pointer.x * 0.12 + Math.sin(t * 0.6) * 0.06, 2, dt);
    const breathe = 1 + Math.sin(t * 1.6) * 0.025;
    const sc = state === "listening" ? 1 + lv * 0.22 + Math.sin(t * 6) * 0.015 : state === "working" ? 0.97 + Math.sin(t * 5) * 0.025 : breathe;
    g.scale.setScalar(damp(g.scale.x, sc, 8, dt));
  });

  return (
    <mesh ref={mesh}>
      <sphereGeometry args={[1, 160, 160]} />
      <MeshDistortMaterial
        ref={mat}
        color={color}
        roughness={0.24}
        metalness={0.02}
        emissive={color}
        emissiveIntensity={0.16}
        clearcoat={1}
        clearcoatRoughness={0.12}
        envMapIntensity={1.15}
        distort={0.4}
        speed={2.1}
      />
    </mesh>
  );
}

function Rings({ state, color }) {
  const a = useRef();
  const b = useRef();
  const matA = useRef();
  const matB = useRef();
  useFrame((s, dt) => {
    const busy = state === "working";
    const listening = state === "listening";
    const speed = busy ? 2.4 : listening ? 1.2 : 0.45;
    if (a.current) a.current.rotation.z += dt * speed;
    if (b.current) b.current.rotation.z -= dt * speed * 0.7;
    const want = busy ? 0.9 : listening ? 0.45 : 0.18;
    if (matA.current) matA.current.opacity = damp(matA.current.opacity, want, 4, dt);
    if (matB.current) matB.current.opacity = damp(matB.current.opacity, want * 0.7, 4, dt);
  });
  return (
    <>
      <group rotation={[1.25, 0.2, 0]}>
        <mesh ref={a}>
          <torusGeometry args={[1.42, 0.006, 12, 220, Math.PI * 1.55]} />
          <meshBasicMaterial ref={matA} color={color} transparent opacity={0.18} />
        </mesh>
      </group>
      <group rotation={[1.05, -0.5, 0.4]}>
        <mesh ref={b}>
          <torusGeometry args={[1.62, 0.004, 12, 220, Math.PI * 1.1]} />
          <meshBasicMaterial ref={matB} color={color} transparent opacity={0.12} />
        </mesh>
      </group>
    </>
  );
}

export default function Orb3D({ state = "idle", color = "#ff6b1a", level }) {
  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 0, 5.5], fov: 38 }} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.35} />
      <directionalLight position={[3, 4, 5]} intensity={1.2} color="#fff1e0" />
      <pointLight position={[-4, -2, 2]} intensity={18} color="#ff4d00" />
      <Float speed={2} rotationIntensity={0.35} floatIntensity={0.55} floatingRange={[-0.12, 0.12]}>
        <Blob state={state} color={color} level={level} />
      </Float>
      <Rings state={state} color={color} />
      {/* Procedural studio lighting: no HDR download, works offline */}
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={3.2} color="#ffffff" position={[0, 4, -6]} scale={[12, 6, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#ffc08f" position={[-6, 1, 1]} rotation-y={Math.PI / 2} scale={[6, 2, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#ff5a1f" position={[6, -1, 1]} rotation-y={-Math.PI / 2} scale={[6, 2, 1]} />
        <Lightformer form="ring" intensity={2.4} color="#ffffff" position={[2.4, 2.6, 4]} scale={1.1} />
      </Environment>
    </Canvas>
  );
}

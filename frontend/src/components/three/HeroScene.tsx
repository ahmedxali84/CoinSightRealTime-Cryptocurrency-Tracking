"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer } from "@react-three/drei";
import gsap from "gsap";
import {
  FACE_OFFSET,
  FACE_RADIUS,
  REED_SIZE,
  createCoinBodyGeometry,
  createFaceTexture,
  createGlowTexture,
  createReedingMatrices,
} from "./coinModel";

export type OrbitCoin = { symbol: string; change: number };

const ORBIT_RADIUS = 2.75;
const CORE_SCALE = 1.32;
const ORBIT_SCALE = 0.36;
// Theme: white metal coins lit by lime on midnight black
const LIME = "#c6f432";
const CORE_METAL = "#f4f4f2";
const ORBIT_METAL = "#d9d9d6";

export default function HeroScene({ coins, reducedMotion }: { coins: OrbitCoin[]; reducedMotion: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true);

  // Render only while the hero is on screen and the tab is visible
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let inView = true;
    const update = () => setActive(inView && !document.hidden);
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return (
    <div ref={wrap} style={{ position: "absolute", inset: 0 }} role="img" aria-label="3D Bitcoin coin with the top coins orbiting around it">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 0.2, 9], fov: 34 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        frameloop={reducedMotion ? "demand" : active ? "always" : "never"}
        eventSource={typeof document !== "undefined" ? document.body : undefined}
        eventPrefix="client"
        fallback={<div className="hero-fallback">B</div>}
      >
        <Scene coins={coins} reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
}

function Scene({ coins, reducedMotion }: { coins: OrbitCoin[]; reducedMotion: boolean }) {
  const intro = useRef<THREE.Group>(null); // GSAP intro (scale + turn)
  const spin = useRef<THREE.Group>(null); // continuous spin
  const rig = useRef<THREE.Group>(null); // follows the pointer
  const orbit = useRef<THREE.Group>(null);
  const { camera, invalidate } = useThree();
  const glow = useMemo(() => createGlowTexture("rgba(198,244,50,0.85)"), []);
  useEffect(() => () => glow.dispose(), [glow]);

  useEffect(() => {
    if (reducedMotion || !intro.current) return;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ onUpdate: invalidate });
      tl.from(camera.position, { z: 17, y: 2.2, duration: 2.6, ease: "power3.out" }, 0)
        .from(intro.current!.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 1.9, ease: "expo.out" }, 0.15)
        .from(intro.current!.rotation, { y: -Math.PI * 3, x: 0.9, duration: 2.8, ease: "power4.out" }, 0.15);
    });
    return () => ctx.revert();
  }, [camera, invalidate, reducedMotion]);

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    if (!reducedMotion) {
      if (spin.current) spin.current.rotation.y += d * 0.42;
      if (orbit.current) orbit.current.rotation.y += d * 0.15;
    }
    if (rig.current) {
      const px = THREE.MathUtils.clamp(state.pointer.x, -1, 1);
      const py = THREE.MathUtils.clamp(state.pointer.y, -1, 1);
      rig.current.rotation.y = THREE.MathUtils.damp(rig.current.rotation.y, px * 0.32, 3, d);
      rig.current.rotation.x = THREE.MathUtils.damp(rig.current.rotation.x, -py * 0.18, 3, d);
    }
  });

  const orbiters = coins.slice(0, 7);

  return (
    <>
      <ambientLight intensity={0.25} />
      <directionalLight position={[3, 4, 6]} intensity={1.6} />
      <pointLight position={[-3.5, -1, 2.5]} intensity={20} color={LIME} />
      <pointLight position={[3.5, 1.5, -1]} intensity={10} color="#ffffff" />
      <Environment resolution={256} frames={1}>
        <Lightformer intensity={2.2} form="rect" position={[0, 5, -4]} scale={[10, 4, 1]} />
        <Lightformer intensity={3.2} color={LIME} form="ring" position={[-5, 1, 3]} scale={4} />
        <Lightformer intensity={2.4} color="#ffffff" form="rect" position={[5, -1, 3]} scale={[3, 6, 1]} />
        <Lightformer intensity={1.6} color={LIME} form="rect" position={[0, 0, -6]} scale={[6, 6, 1]} />
        <Lightformer intensity={1.4} form="rect" position={[0, -4, 5]} scale={[10, 2, 1]} />
      </Environment>

      <group ref={rig}>
        {/* Glow behind the main coin */}
        <mesh position={[0, 0, -1.2]}>
          <planeGeometry args={[7, 7]} />
          <meshBasicMaterial map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.6} />
        </mesh>

        <Float speed={reducedMotion ? 0 : 1.4} rotationIntensity={reducedMotion ? 0 : 0.25} floatIntensity={reducedMotion ? 0 : 0.6}>
          <group ref={intro}>
            <group ref={spin} rotation={[0, reducedMotion ? -0.5 : 0, 0]}>
              <group rotation={[Math.PI / 2, 0, 0]} scale={CORE_SCALE}>
                <Coin symbol="BTC" color={CORE_METAL} />
              </group>
            </group>
          </group>
        </Float>

        {/* Tilted orbit with the top coins */}
        <group rotation={[0.42, 0, -0.18]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[ORBIT_RADIUS, 0.006, 8, 160]} />
            <meshBasicMaterial color={LIME} transparent opacity={0.5} />
          </mesh>
          <group ref={orbit}>
            {orbiters.map((c, i) => (
              <Orbiter key={c.symbol} coin={c} index={i} total={orbiters.length} orbit={orbit} reducedMotion={reducedMotion} />
            ))}
          </group>
        </group>
        <group rotation={[-0.25, 0.4, 0.3]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[3.55, 0.004, 8, 180]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.16} />
          </mesh>
        </group>
      </group>

      <Dust />
    </>
  );
}

function Orbiter({ coin, index, total, orbit, reducedMotion }: {
  coin: OrbitCoin;
  index: number;
  total: number;
  orbit: React.RefObject<THREE.Group | null>;
  reducedMotion: boolean;
}) {
  const item = useRef<THREE.Group>(null);
  const face = useRef<THREE.Group>(null);
  const angle = (index / total) * Math.PI * 2;
  const glow = useMemo(
    () => createGlowTexture(coin.change >= 0 ? "rgba(198,244,50,0.9)" : "rgba(255,90,100,0.9)", 128),
    [coin.change],
  );
  useEffect(() => () => glow.dispose(), [glow]);

  // Pop in one after another
  useEffect(() => {
    if (reducedMotion || !item.current) return;
    const tween = gsap.from(item.current.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 1.3, delay: 0.8 + index * 0.09, ease: "back.out(1.8)" });
    return () => {
      tween.revert();
    };
  }, [index, reducedMotion]);

  // Keep the face turned to the viewer while the ring turns, with a gentle sway
  useFrame((state) => {
    if (!face.current || !orbit.current) return;
    const t = state.clock.elapsedTime;
    face.current.rotation.y = -orbit.current.rotation.y - angle + (reducedMotion ? 0 : Math.sin(t * 0.9 + index) * 0.5);
  });

  return (
    <group ref={item} position={[Math.cos(angle) * ORBIT_RADIUS, 0, Math.sin(angle) * ORBIT_RADIUS]}>
      <group ref={face}>
        <mesh position={[0, 0, -0.15]}>
          <planeGeometry args={[1.5, 1.5]} />
          <meshBasicMaterial map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.55} />
        </mesh>
        <group rotation={[Math.PI / 2, 0, 0]} scale={ORBIT_SCALE}>
          <Coin symbol={coin.symbol} color={ORBIT_METAL} reedCount={90} />
        </group>
      </group>
    </group>
  );
}

function Coin({ symbol, color, reedCount = 140 }: { symbol: string; color: string; reedCount?: number }) {
  const body = useMemo(() => createCoinBodyGeometry(), []);
  const faceTexture = useMemo(() => createFaceTexture(symbol), [symbol]);
  const reeds = useMemo(() => createReedingMatrices(reedCount), [reedCount]);
  const instanced = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = instanced.current;
    if (!mesh) return;
    reeds.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
  }, [reeds]);

  useEffect(() => () => body.dispose(), [body]);
  useEffect(() => () => faceTexture.dispose(), [faceTexture]);

  return (
    <group>
      <mesh geometry={body}>
        <meshStandardMaterial color={color} metalness={1} roughness={0.26} envMapIntensity={1.25} side={THREE.DoubleSide} />
      </mesh>
      <instancedMesh ref={instanced} args={[undefined, undefined, reeds.length]}>
        <boxGeometry args={REED_SIZE} />
        <meshStandardMaterial color={color} metalness={1} roughness={0.38} envMapIntensity={1.1} />
      </instancedMesh>
      {[1, -1].map((side) => (
        <mesh key={side} position={[0, side * FACE_OFFSET, 0]} rotation={[-side * (Math.PI / 2), 0, 0]}>
          <circleGeometry args={[FACE_RADIUS, 96]} />
          <meshStandardMaterial
            color={color}
            map={faceTexture}
            bumpMap={faceTexture}
            bumpScale={-3}
            metalness={1}
            roughness={0.3}
            envMapIntensity={1.3}
          />
        </mesh>
      ))}
    </group>
  );
}

function Dust({ count = 900 }: { count?: number }) {
  const points = useRef<THREE.Points>(null);
  const sprite = useMemo(() => createGlowTexture("rgba(255,255,255,1)", 64), []);
  useEffect(() => () => sprite.dispose(), [sprite]);
  const [positions, colors] = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const palette = [new THREE.Color(LIME), new THREE.Color("#ffffff"), new THREE.Color("#e9ffb0")];
    for (let i = 0; i < count; i++) {
      const r = 4 + Math.random() * 7;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi) * 0.6, r * Math.sin(phi) * Math.sin(theta) - 2], i * 3);
      const c = palette[i % palette.length];
      col.set([c.r, c.g, c.b], i * 3);
    }
    return [pos, col];
  }, [count]);

  useFrame((_, delta) => {
    if (points.current) points.current.rotation.y += Math.min(delta, 0.05) * 0.025;
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.07}
        map={sprite}
        vertexColors
        transparent
        opacity={0.85}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}

"use client";
// Showroom stage: reflections, lights, floor and the three switchable worlds.
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, MeshReflectorMaterial } from "@react-three/drei";
import { rt, useExperience } from "@/stores/experienceStore";
import { EYES, type EnvId } from "@/lib/config";
import { useTier } from "@/lib/quality";

const BG: Record<EnvId, string> = { night: "#04060b", studio: "#0d0e12", cyber: "#09030f" };
const RED = new THREE.Color("#3a0006");

export function StageEnvironment({ reflector: allowReflector = true }: { reflector?: boolean }) {
  const tier = useTier();
  const reflector = allowReflector && tier.reflector;
  const env = useExperience((s) => s.config.env);
  const eyes = useExperience((s) => s.config.eyes);
  const accent = EYES[eyes].color;
  const scene = useThree((s) => s.scene);
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.SpotLight>(null);
  const redL = useRef<THREE.PointLight>(null);
  const ambient = useRef<THREE.HemisphereLight>(null);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const bg = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }) => {
    const intro = rt.intro;
    const red = rt.red;
    bg.set(BG[env]).lerp(RED, red * 0.7).multiplyScalar(0.2 + 0.8 * intro);
    scene.background = bg;
    if (scene.fog) (scene.fog as THREE.Fog).color.copy(bg);
    (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.04 + 0.96 * intro;
    if (key.current) key.current.intensity = (env === "studio" ? 3.2 : 2.4) * intro;
    if (ambient.current) ambient.current.intensity = 0.6 * intro;
    if (rim.current) rim.current.intensity = (120 + red * 260) * intro;
    if (redL.current) redL.current.intensity = red * (30 + Math.sin(clock.elapsedTime * 6) * 8) * Math.max(intro, 0.4);
    if (ring.current) ring.current.opacity = (0.35 + red * 0.6) * intro;
  });

  return (
    <>
      <fog attach="fog" args={[BG[env], 14, 60]} />
      <hemisphereLight ref={ambient} args={["#b9c6ff", "#140c10", 0.35]} />
      <directionalLight
        ref={key}
        position={[5, 9, 6]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[tier.shadowMap, tier.shadowMap]}
        key={tier.shadowMap}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={9}
        shadow-camera-bottom={-4}
        shadow-bias={-0.0004}
      />
      <spotLight ref={rim} position={[-5, 4, -7]} angle={0.6} penumbra={0.8} color={accent} intensity={60} distance={30} />
      <pointLight ref={redL} position={[0, 3, 2]} color="#ff0020" intensity={0} distance={18} />

      <Environment key={env + tier.envRes} resolution={tier.envRes} frames={1}>
        {env === "studio" && (
          <>
            <Lightformer form="rect" intensity={3} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 3, 1]} />
            <Lightformer form="rect" intensity={2} position={[0, 6, -4]} rotation-x={Math.PI / 2} scale={[12, 1, 1]} />
            <Lightformer form="rect" intensity={2} position={[0, 6, 4]} rotation-x={Math.PI / 2} scale={[12, 1, 1]} />
            <Lightformer form="rect" intensity={1.5} position={[-8, 2, 0]} rotation-y={Math.PI / 2} scale={[10, 2, 1]} />
            <Lightformer form="rect" intensity={1.5} position={[8, 2, 0]} rotation-y={-Math.PI / 2} scale={[10, 2, 1]} />
            <Lightformer form="ring" color={accent} intensity={2} position={[0, 2, -9]} scale={3} />
          </>
        )}
        {env === "night" && (
          <>
            <Lightformer form="rect" intensity={1.2} color="#9fb4ff" position={[0, 7, 0]} rotation-x={Math.PI / 2} scale={[10, 2, 1]} />
            <Lightformer form="rect" intensity={1.4} color="#ffffff" position={[-7, 1.5, 2]} rotation-y={Math.PI / 2} scale={[14, 0.4, 1]} />
            <Lightformer form="rect" intensity={1.4} color="#ffffff" position={[7, 1.5, -2]} rotation-y={-Math.PI / 2} scale={[14, 0.4, 1]} />
            <Lightformer form="rect" intensity={3} color={accent} position={[0, 1, -9]} scale={[12, 0.3, 1]} />
            <Lightformer form="rect" intensity={0.8} color="#4466ff" position={[0, 2, 9]} rotation-y={Math.PI} scale={[16, 4, 1]} />
          </>
        )}
        {env === "cyber" && (
          <>
            <Lightformer form="rect" intensity={2.5} color="#ff2bd6" position={[-7, 2, 0]} rotation-y={Math.PI / 2} scale={[14, 0.6, 1]} />
            <Lightformer form="rect" intensity={2.5} color="#00e5ff" position={[7, 2, 0]} rotation-y={-Math.PI / 2} scale={[14, 0.6, 1]} />
            <Lightformer form="rect" intensity={1} color="#6a5cff" position={[0, 7, 0]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
            <Lightformer form="ring" intensity={3} color={accent} position={[0, 3, -9]} scale={4} />
          </>
        )}
      </Environment>

      {/* floor */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[60, 64]} />
        {reflector ? (
          <MeshReflectorMaterial
            blur={[300, 90]}
            resolution={512}
            mixBlur={1}
            mixStrength={env === "studio" ? 18 : 32}
            roughness={0.85}
            depthScale={1.1}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color={env === "studio" ? "#16171b" : "#08090c"}
            metalness={0.6}
            mirror={0}
          />
        ) : (
          <meshStandardMaterial color="#0b0c10" metalness={0.4} roughness={0.6} />
        )}
      </mesh>

      {/* devil circle */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
        <ringGeometry args={[3.75, 3.8, 128]} />
        <meshBasicMaterial ref={ring} color={accent} transparent opacity={0.4} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.003}>
        <ringGeometry args={[4.4, 4.405, 128]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.08} />
      </mesh>

      {env === "night" && <Skyline />}
      {env === "studio" && <StudioRig />}
      {env === "cyber" && <CyberRig />}
    </>
  );
}

function windowTexture(hue: "warm" | "cold" | "neon") {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 64, 128);
  for (let y = 2; y < 128; y += 4)
    for (let x = 2; x < 64; x += 4) {
      if (Math.random() > 0.62) continue;
      const v = Math.random();
      ctx.fillStyle =
        hue === "neon" ? (v > 0.6 ? "#ff2bd6" : v > 0.3 ? "#00e5ff" : "#433") : hue === "warm" ? `rgba(255,${190 + v * 50},${120 + v * 60},${0.3 + v * 0.7})` : `rgba(${160 + v * 60},${190 + v * 40},255,${0.2 + v * 0.6})`;
      ctx.fillRect(x, y, 2, 2);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

function Skyline() {
  const { mesh, mat } = useMemo(() => {
    const count = 90;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const tex = windowTexture("cold");
    const mat = new THREE.MeshStandardMaterial({ color: "#05070c", emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 1.4, roughness: 0.8 });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.05;
      const r = 32 + Math.random() * 18;
      const h = 6 + Math.random() * 26;
      const w = 2 + Math.random() * 4;
      m.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0)), new THREE.Vector3(w, h, w));
      mesh.setMatrixAt(i, m);
    }
    return { mesh, mat };
  }, []);
  useFrame(() => {
    mat.emissiveIntensity = 1.4 * Math.max(0.05, rt.intro);
  });
  return <primitive object={mesh} />;
}

function StudioRig() {
  return (
    <group>
      {[-3, 0, 3].map((z) => (
        <mesh key={z} position={[0, 7, z]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[10, 0.35]} />
          <meshBasicMaterial color={[3, 3, 3]} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh position={[0, 6, -14]}>
        <planeGeometry args={[60, 14]} />
        <meshStandardMaterial color="#101116" roughness={0.9} />
      </mesh>
    </group>
  );
}

function CyberRig() {
  const pillars = useMemo(() => Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2), []);
  return (
    <group>
      {pillars.map((a, i) => (
        <mesh key={i} position={[Math.cos(a) * 14, 4, Math.sin(a) * 14]}>
          <boxGeometry args={[0.12, 8, 0.12]} />
          <meshBasicMaterial color={i % 2 ? [0, 2.4, 3] : [3, 0.3, 2.4]} toneMapped={false} />
        </mesh>
      ))}
      <gridHelper args={[80, 40, "#ff2bd6", "#2a0f3a"]} position-y={0.006} />
    </group>
  );
}

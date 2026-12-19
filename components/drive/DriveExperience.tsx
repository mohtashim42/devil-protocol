"use client";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { rt } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { Transformation } from "@/components/experience/Transformation";
import { AdaptiveQuality, Effects, PhotoCapture } from "@/components/experience/Effects";
import { City } from "./City";
import { getWorld } from "./world";
import { ENV, useDrive } from "./driveState";
import { Player } from "./Player";
import { Traffic } from "./Traffic";
import { MissionDirector } from "./Missions";

export default function DriveExperience() {
  const world = useMemo(() => getWorld(), []);
  const env = useDrive((s) => s.env);
  const E = ENV[env];
  useEffect(() => {
    // test hook: /drive?debug exposes game internals on window.__dp
    if (window.location.search.includes("debug")) import("./debugHook").then((m) => m.install());
    rt.intro = 1;
    rt.explode = 0;
    rt.yaw = 0;
    rt.scroll = 0;
  }, []);
  const cyber = env === "cyber";
  return (
    <div className="stage-canvas interactive">
      <Canvas
        dpr={[1, 1.25]}
        camera={{ fov: 62, near: 0.1, far: 620, position: [0, 3, -8] }}
        gl={{ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
        }}
      >
        <color attach="background" args={[E.bg]} />
        <fogExp2 attach="fog" args={[E.skyHorizon, E.fog]} />
        <hemisphereLight args={[env === "sunset" ? "#ffd2a8" : "#9fb0ff", "#1a0f14", E.hemi]} />
        <directionalLight position={env === "sunset" ? [-150, 60, -180] : [60, 120, 40]} intensity={E.sun} color={E.sunColor} />
        <AdaptiveQuality />
        <Environment key={env} resolution={64} frames={1}>
          <Lightformer form="rect" intensity={1} color={cyber ? "#ff2bd6" : env === "sunset" ? "#ff9a5a" : "#ffffff"} position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[30, 1, 1]} />
          <Lightformer form="rect" intensity={1} color={cyber ? "#00e5ff" : "#ffd9b0"} position={[10, 3, 0]} rotation-y={-Math.PI / 2} scale={[30, 1, 1]} />
          <Lightformer form="rect" intensity={env === "sunset" ? 1.4 : 0.6} color={env === "sunset" ? "#ffb27a" : "#7f8cff"} position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
          <Lightformer form="rect" intensity={2} color="#ff1438" position={[0, 2, -14]} scale={[20, 0.5, 1]} />
        </Environment>
        <City world={world} env={env} />
        <Player world={world} />
        <Traffic world={world} />
        <MissionDirector world={world} />
        {env === "rain" && <Rain />}
        <Transformation />
        <Effects bloom={1.2} />
        <PhotoCapture name="devil-protocol-drive" />
      </Canvas>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rain (GPU-animated streaks + lightning)
// ---------------------------------------------------------------------------
function Rain() {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const { lines, uniforms } = useMemo(() => {
    const N = 5000;
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 90;
      const y = Math.random() * 40;
      const z = (Math.random() - 0.5) * 90;
      pos.set([x, y, z, x + 0.05, y + 0.9, z], i * 6);
    }
    const base = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) base[i * 2] = base[i * 2 + 1] = pos[i * 6 + 1];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("baseY", new THREE.BufferAttribute(base, 1));
    const uniforms = { uTime: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float baseY;
        uniform float uTime;
        void main() {
          vec3 p = position;
          float y = mod(baseY - uTime * 38.0, 40.0);
          p.y = y + (position.y - baseY);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `void main() { gl_FragColor = vec4(0.62, 0.7, 0.85, 0.35); }`,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    return { lines, uniforms };
  }, []);
  const flashT = useRef(0);

  useFrame(({ clock }, dt) => {
    uniforms.uTime.value = clock.elapsedTime;
    lines.position.set(camera.position.x, 0, camera.position.z);
    flashT.current -= dt;
    if (Math.random() < dt * 0.06) {
      flashT.current = 0.25;
      setTimeout(() => audio.boom(0.35), 600 + Math.random() * 900);
    }
    const bg = scene.background as THREE.Color | null;
    if (bg && bg.isColor) bg.set(flashT.current > 0 && Math.sin(flashT.current * 60) > 0 ? "#3a4258" : ENV.rain.bg);
  });
  return <primitive object={lines} />;
}

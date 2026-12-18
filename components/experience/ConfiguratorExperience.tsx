"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { rt, useExperience } from "@/stores/experienceStore";
import { Machine } from "./Machine";
import { StageEnvironment } from "./Environment";
import { Transformation } from "./Transformation";
import { AdaptiveQuality, Effects, PhotoCapture } from "./Effects";

export default function ConfiguratorExperience() {
  useEffect(() => {
    rt.intro = 1;
    rt.explode = 0;
    rt.yaw = 0;
  }, []);
  return (
    <div className="stage-canvas interactive">
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ fov: 32, near: 0.1, far: 200, position: [6.5, 2.0, 7.5] }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
        }}
      >
        <AdaptiveQuality />
        <StageEnvironment />
        <Machine />
        <Transformation />
        <Rig />
        <Effects />
        <PhotoCapture name="devil-protocol-build" />
      </Canvas>
    </div>
  );
}

function Rig() {
  const ref = useRef<OrbitControlsImpl>(null);
  useFrame(({ camera }, dt) => {
    rt.intro = 1;
    const c = ref.current;
    if (!c) return;
    const ty = 0.7 + rt.t * 2.4;
    c.target.y += (ty - c.target.y) * (1 - Math.exp(-dt * 2));
    // keep the robot framed: push the camera back as it grows
    const minD = 6 + rt.t * 5;
    const d = camera.position.distanceTo(c.target);
    if (d < minD) camera.position.sub(c.target).setLength(d + (minD - d) * (1 - Math.exp(-dt * 2))).add(c.target);
    c.autoRotate = !useExperience.getState().transforming;
    c.update();
  });
  return (
    <OrbitControls
      ref={ref}
      makeDefault
      enableDamping
      autoRotate
      autoRotateSpeed={0.45}
      minDistance={4.5}
      maxDistance={22}
      maxPolarAngle={Math.PI / 2.05}
      target={[0, 0.7, 0]}
      enablePan={false}
    />
  );
}

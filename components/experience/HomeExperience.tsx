"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { rt, useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { Machine, ExplodedLabels } from "./Machine";
import { StageEnvironment } from "./Environment";
import { CinematicCamera } from "./CinematicCamera";
import { Transformation } from "./Transformation";
import { AdaptiveQuality, Effects, PhotoCapture } from "./Effects";

/** True while any part of the 3D stage is visible (the features section covers it). */
function useStageVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const check = () => {
      const el = document.getElementById("features");
      // features has an opaque background once it reaches the top of the screen
      setVisible(!el || el.getBoundingClientRect().top > 40);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);
  return visible;
}

export default function HomeExperience() {
  const visible = useStageVisible();
  return (
    <div className="stage-canvas" style={{ visibility: visible ? "visible" : "hidden" }}>
      <Canvas
        frameloop={visible ? "always" : "never"}
        shadows
        dpr={[1, 1.5]}
        camera={{ fov: 34, near: 0.1, far: 200, position: [0.4, 0.75, 4.4] }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
        }}
      >
        <AdaptiveQuality />
        <StageEnvironment />
        <Turntable>
          <Machine />
          <ExplodedLabels />
        </Turntable>
        <Transformation />
        <CinematicCamera />
        <IntroDriver />
        <Effects />
        <PhotoCapture />
      </Canvas>
    </div>
  );
}

/** Drag-to-rotate with inertia (pointer events on the canvas). */
function Turntable({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const el = gl.domElement;
    let down = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      down = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      rt.yawVel = dx * 0.006;
      rt.yaw += dx * 0.006;
    };
    const onUp = () => (down = false);
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [gl]);

  useFrame((_, dt) => {
    rt.yaw += rt.yawVel;
    rt.yawVel *= Math.exp(-dt * 4);
    // During the cinematic sequence, the camera orbits: settle the model
    if (useExperience.getState().transforming) rt.yaw += (Math.round(rt.yaw / (Math.PI * 2)) * Math.PI * 2 - rt.yaw) * (1 - Math.exp(-dt * 2));
    if (group.current) group.current.rotation.y = rt.yaw;
  });

  return <group ref={group}>{children}</group>;
}

/** The awakening: darkness -> devil eyes -> engine -> light. */
function IntroDriver() {
  const entered = useExperience((s) => s.entered);
  const state = useRef({ time: 0, started: false });
  useFrame((_, dt) => {
    if (!entered) {
      rt.intro = 0;
      return;
    }
    const s = state.current;
    s.time += Math.min(dt, 0.25);
    if (!s.started && s.time > 0.4) {
      s.started = true;
      if (useExperience.getState().audioEnabled) audio.startEngine();
      useExperience.getState().setEngine(true);
      rt.pulse = 1;
    }
    const target = THREE.MathUtils.clamp((s.time - 0.6) / 2.0, 0, 1);
    rt.intro = target * target * (3 - 2 * target);
  });
  return null;
}

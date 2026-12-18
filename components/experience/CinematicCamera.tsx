"use client";
// Scroll-driven camera for the home page. rt.scroll is a continuous section
// index (0 = hero, 1 = showroom, ...). Each section has a framing keyframe;
// the transformation sequence and the hero intro override it smoothly.
import { useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { rt, useExperience } from "@/stores/experienceStore";

interface Key {
  pos: [number, number, number];
  focus: [number, number, number];
  offset: number; // shifts the subject across the frame (+ = subject to the right)
  fov: number;
}

// hero, showroom, inside, protocol, configurator, unleashed
const KEYS: Key[] = [
  { pos: [5.4, 1.25, 6.4], focus: [0, 0.65, 0.2], offset: 1.7, fov: 34 },
  { pos: [7.4, 1.6, 2.4], focus: [0, 0.7, 0], offset: 0, fov: 36 },
  { pos: [6.0, 5.6, 6.6], focus: [0, 0.8, 0], offset: -2.2, fov: 36 },
  { pos: [2.2, 1.2, 8.4], focus: [0, 0.8, 0], offset: 1.9, fov: 36 },
  { pos: [6.2, 1.8, 6.4], focus: [0, 0.75, 0], offset: -2.0, fov: 34 },
  { pos: [-3.6, 0.55, 6.6], focus: [0, 0.7, 0], offset: 1.6, fov: 32 },
];

const smoothstep = (x: number) => x * x * (3 - 2 * x);

export function CinematicCamera() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const tmp = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      focus: new THREE.Vector3(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      look: new THREE.Vector3(),
      right: new THREE.Vector3(),
      curLook: new THREE.Vector3(0, 0.7, 0),
      orbitW: 0,
      init: false,
    }),
    []
  );

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useExperience.getState();
    const narrow = size.width < 820;
    const s = THREE.MathUtils.clamp(rt.scroll, 0, KEYS.length - 1);
    const i = Math.floor(s);
    const f = smoothstep(s - i);
    const k0 = KEYS[i];
    const k1 = KEYS[Math.min(i + 1, KEYS.length - 1)];

    tmp.a.fromArray(k0.pos);
    tmp.b.fromArray(k1.pos);
    const pos = tmp.pos.lerpVectors(tmp.a, tmp.b, f);
    tmp.a.fromArray(k0.focus);
    tmp.b.fromArray(k1.focus);
    const focus = tmp.focus.lerpVectors(tmp.a, tmp.b, f);
    let offset = THREE.MathUtils.lerp(k0.offset, k1.offset, f);
    let fov = THREE.MathUtils.lerp(k0.fov, k1.fov, f);
    if (narrow) {
      offset *= 0.15;
      fov += 12;
    }

    // Robot framing: pull back and look up
    const t = rt.t;
    if (t > 0) {
      const dir = tmp.a.subVectors(pos, focus);
      dir.multiplyScalar(1 + 1.15 * t);
      dir.y += 1.4 * t;
      focus.y = THREE.MathUtils.lerp(focus.y, 2.9, t);
      offset *= 1 + 0.6 * t;
      pos.copy(focus).add(dir);
    }

    // Hero intro: start close on the devil eyes, then pull out
    if (rt.intro < 1 && s < 0.6) {
      const w = 1 - smoothstep(THREE.MathUtils.clamp((rt.intro - 0.3) / 0.7, 0, 1));
      pos.lerp(tmp.a.set(0.35, 0.72, 4.3), w);
      focus.lerp(tmp.b.set(0, 0.68, 2.4), w);
      offset *= 1 - w;
    }

    // Cinematic orbit during the transformation
    const wantOrbit = st.transforming && st.sequence === "cinematic" ? 1 : 0;
    tmp.orbitW += (wantOrbit - tmp.orbitW) * (1 - Math.exp(-dt * 1.6));
    if (tmp.orbitW > 0.001) {
      const ang = 0.35 + rt.orbit * Math.PI * 1.35;
      const radius = 10 + rt.t * 6;
      const h = 1.3 + rt.t * 2.6 + Math.sin(rt.orbit * Math.PI) * 0.8;
      tmp.a.set(Math.sin(ang) * radius, h, Math.cos(ang) * radius);
      tmp.b.set(0, 0.7 + rt.t * 2.3, 0);
      pos.lerp(tmp.a, tmp.orbitW);
      focus.lerp(tmp.b, tmp.orbitW);
      offset *= 1 - tmp.orbitW;
    }

    // Apply screen offset (move the look target sideways)
    tmp.right.subVectors(focus, pos).normalize().cross(camera.up).normalize();
    const look = tmp.look.copy(focus).addScaledVector(tmp.right, -offset);

    // Shake
    if (rt.shake > 0.0005) {
      const e = clock.elapsedTime;
      pos.x += Math.sin(e * 47) * rt.shake;
      pos.y += Math.sin(e * 53 + 1) * rt.shake;
      rt.shake *= Math.exp(-dt * 3);
    }

    const damp = tmp.init ? 1 - Math.exp(-dt * 3.2) : 1;
    tmp.init = true;
    camera.position.lerp(pos, damp);
    tmp.curLook.lerp(look, damp);
    camera.lookAt(tmp.curLook);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov += (fov - camera.fov) * damp;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}

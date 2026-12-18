"use client";
// Transformation director: turns a "transform" request into a timed, multi-stage
// event (lights, locks, limbs, lock-in) and drives rt.* + audio cues.
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { rt, useExperience, type SequenceKind } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ramp = (time: number, a: number, b: number) => clamp((time - a) / (b - a));

interface Seq {
  time: number;
  dir: "toRobot" | "toCar";
  kind: SequenceKind;
  fired: Set<string>;
}

export const STAGES = {
  init: "SYSTEM INITIALIZATION",
  locks: "MECHANICAL LOCKS RELEASED",
  limbs: "CHASSIS RECONFIGURING",
  online: "NEURAL LINK ONLINE",
  done: "DEVIL PROTOCOL ACTIVATED",
  revert: "REVERTING TO VEHICLE FORM",
  vehicle: "VEHICLE FORM RESTORED",
};

export function Transformation() {
  const request = useExperience((s) => s.transformRequest);
  const seq = useRef<Seq | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (request === 0) return;
    }
    const st = useExperience.getState();
    if (st.transforming) return;
    seq.current = { time: 0, dir: st.mode === "car" ? "toRobot" : "toCar", kind: st.sequence, fired: new Set() };
    st.setTransforming(true);
    if (!st.audioEnabled) st.notify("SOUND IS OFF // TAP SOUND TO HEAR THE MACHINE");
  }, [request]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.25); // wall-clock timing even at low fps
    const st = useExperience.getState();

    // Idle systems: doors, red ambience, pulse decay
    if (!seq.current) {
      const doorsTarget = st.doorsOpen && st.mode === "car" ? 1 : 0;
      rt.doors += (doorsTarget - rt.doors) * (1 - Math.exp(-dt * 3.5));
      rt.hood += (0 - rt.hood) * (1 - Math.exp(-dt * 3));
      rt.unlock += (0 - rt.unlock) * (1 - Math.exp(-dt * 3));
      const redTarget = st.mode === "robot" ? 0.3 : 0;
      rt.red += (redTarget - rt.red) * (1 - Math.exp(-dt * 1.5));
      rt.pulse *= Math.exp(-dt * 6);
      rt.orbit = 0;
      return;
    }

    const s = seq.current;
    s.time += dt;
    const T = s.time;
    const once = (key: string, at: number, fn: () => void) => {
      if (T >= at && !s.fired.has(key)) {
        s.fired.add(key);
        fn();
      }
    };
    const stage = (label: string) => {
      if (useExperience.getState().stage !== label) st.setStage(label);
    };

    if (s.dir === "toRobot") {
      const k = s.kind === "cinematic" ? 1 : 0.34; // time scale
      const D = 10 * k;
      rt.orbit = clamp(T / D);
      // 00-02 : initialization
      if (T < 2 * k) stage(STAGES.init);
      once("charge", 0, () => {
        audio.charge(2 * k);
        if (!audio.engineRunning) audio.startEngine();
      });
      once("rev1", 0.5 * k, () => audio.rev(0.8, 0.2));
      once("rev2", 1.3 * k, () => audio.rev(1, 0.3));
      rt.pulse = T < 2 * k ? Math.max(0, Math.sin(T * 9)) * 0.9 : rt.pulse * Math.exp(-dt * 5);
      rt.red = Math.max(rt.red, ramp(T, 0, 2.5 * k) * 0.85);
      // 02-04 : locks release
      if (T >= 2 * k && T < 4 * k) stage(STAGES.locks);
      once("hiss", 2 * k, () => audio.hiss(0.9));
      once("cl1", 2.3 * k, () => audio.clank(0.4));
      once("cl2", 2.9 * k, () => audio.clank(0.35));
      once("sv1", 2.4 * k, () => audio.servo(1.4 * k, 200, 520));
      once("cl3", 3.5 * k, () => audio.clank(0.45));
      rt.unlock = ramp(T, 2 * k, 3 * k);
      rt.doors = ramp(T, 2.2 * k, 3.6 * k) * 0.55;
      rt.hood = ramp(T, 2.4 * k, 3.8 * k) * 0.6;
      // 04-07 : limbs extend
      if (T >= 4 * k && T < 7 * k) stage(STAGES.limbs);
      once("eoff", 4.4 * k, () => {
        audio.stopEngine();
        useExperience.getState().setEngine(false);
      });
      once("sv2", 4 * k, () => audio.servo(1.5 * k, 160, 700, 0.12));
      once("sv3", 5.3 * k, () => audio.servo(1.6 * k, 260, 900, 0.11));
      once("rt1", 4.1 * k, () => audio.ratchet(1.4 * k, 0.4));
      once("rt2", 5.7 * k, () => audio.ratchet(1.1 * k, 0.45));
      once("hs2", 6.6 * k, () => audio.hiss(0.6));
      for (let i = 0; i < 7; i++) once(`lc${i}`, (4.2 + i * 0.42) * k, () => audio.clank(0.35 + Math.random() * 0.3));
      rt.t = ramp(T, 4 * k, 7 * k);
      rt.shake = T > 4 * k && T < 7 * k ? 0.012 : rt.shake * Math.exp(-dt * 4);
      // 07-10 : eyes, lock-in, orbit
      if (T >= 7 * k && T < 8.6 * k) stage(STAGES.online);
      rt.eyes = T < 7 * k ? 0 : Math.min(1, ramp(T, 7.2 * k, 7.5 * k) + Math.max(0, Math.sin((T - 7.2 * k) * 30)) * 0.3);
      once("boom", 7.1 * k, () => {
        audio.boom();
        rt.shake = 0.06;
      });
      once("roar", 7.6 * k, () => audio.roar());
      once("voice", (s.kind === "cinematic" ? 8.1 : 7.4) * k, () => audio.speak(s.kind === "cinematic" ? "online" : "quick"));
      if (T >= 8.6 * k) stage(STAGES.done);
      if (T >= D) {
        rt.t = 1;
        rt.eyes = 1;
        rt.unlock = rt.doors = rt.hood = 0;
        seq.current = null;
        st.setMode("robot");
        st.setTransforming(false);
        setTimeout(() => useExperience.getState().setStage(""), 2600);
      }
    } else {
      const k = s.kind === "cinematic" ? 1 : 0.55;
      const D = 4.5 * k;
      rt.orbit = clamp(T / D) * 0.5;
      stage(STAGES.revert);
      once("sv", 0, () => audio.servo(2.4 * k, 800, 180, 0.12));
      once("vo", 0, () => audio.speak("revert"));
      once("rr", 0.5 * k, () => audio.ratchet(2.2 * k, 0.4));
      for (let i = 0; i < 5; i++) once(`c${i}`, (0.4 + i * 0.6) * k, () => audio.clank(0.3));
      rt.eyes = 1 - ramp(T, 0, 0.4 * k);
      rt.t = 1 - ramp(T, 0.4 * k, 3.6 * k);
      rt.red = Math.max(0, 0.85 - ramp(T, 0, D) * 0.85);
      once("land", 3.6 * k, () => {
        audio.boom(0.4);
        audio.startEngine();
        useExperience.getState().setEngine(true);
        rt.pulse = 1;
      });
      if (T >= D) {
        rt.t = 0;
        seq.current = null;
        st.setMode("car");
        st.setTransforming(false);
        st.setStage(STAGES.vehicle);
        setTimeout(() => {
          if (useExperience.getState().stage === STAGES.vehicle) useExperience.getState().setStage("");
        }, 1800);
      }
    }
  });

  return null;
}

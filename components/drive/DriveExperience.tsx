"use client";
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { rt, useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { Machine } from "@/components/experience/Machine";
import { Transformation } from "@/components/experience/Transformation";
import { AdaptiveQuality, Effects, PhotoCapture } from "@/components/experience/Effects";
import { City, generateCity, type AABB, type CityData, BLOCK, HALF, ROAD } from "./City";
import { flash, keys, tele, useDrive, type DriveEnv } from "./driveState";
import { ENGINES, type EngineId } from "@/lib/config";
import { robotTalk } from "@/components/ui/Systems";

const ENV: Record<DriveEnv, { bg: string; fog: number; hemi: number }> = {
  night: { bg: "#04060b", fog: 0.0085, hemi: 0.5 },
  rain: { bg: "#080a10", fog: 0.016, hemi: 0.4 },
  cyber: { bg: "#0b0313", fog: 0.011, hemi: 0.55 },
};

export default function DriveExperience() {
  const city = useMemo(() => generateCity(), []);
  const env = useDrive((s) => s.env);
  useEffect(() => {
    rt.intro = 1;
    rt.explode = 0;
    rt.yaw = 0;
    rt.scroll = 0;
  }, []);
  return (
    <div className="stage-canvas interactive">
      <Canvas
        dpr={[1, 1.25]}
        camera={{ fov: 62, near: 0.1, far: 420, position: [0, 3, -8] }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
        }}
      >
        <color attach="background" args={[ENV[env].bg]} />
        <fogExp2 attach="fog" args={[ENV[env].bg, ENV[env].fog]} />
        <hemisphereLight args={["#9fb0ff", "#1a0f14", ENV[env].hemi]} />
        <directionalLight position={[60, 120, 40]} intensity={0.35} color="#8ea2ff" />
        <AdaptiveQuality />
        <Environment key={env} resolution={64} frames={1}>
          <Lightformer form="rect" intensity={1} color={env === "cyber" ? "#ff2bd6" : "#ffffff"} position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[30, 1, 1]} />
          <Lightformer form="rect" intensity={1} color={env === "cyber" ? "#00e5ff" : "#ffd9b0"} position={[10, 3, 0]} rotation-y={-Math.PI / 2} scale={[30, 1, 1]} />
          <Lightformer form="rect" intensity={0.6} color="#7f8cff" position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
          <Lightformer form="rect" intensity={2} color="#ff1438" position={[0, 2, -14]} scale={[20, 0.5, 1]} />
        </Environment>
        <City data={city} env={env} />
        <Player city={city} />
        <Cores city={city} />
        {env === "rain" && <Rain />}
        <Transformation />
        <Effects bloom={1.2} />
        <PhotoCapture name="devil-protocol-drive" />
      </Canvas>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Player: arcade car physics + robot locomotion + camera
// ---------------------------------------------------------------------------
const GEAR_TOP = [0, 15, 27, 40, 54, 70, 92];

function collide(pos: THREE.Vector3, vel: THREE.Vector2, r: number, boxes: AABB[]) {
  let hit = 0;
  for (const b of boxes) {
    const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    let nx: number, nz: number, pen: number;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
      pen = r - d;
    } else {
      // centre inside the box: push out along the shallowest axis
      const opts = [
        [pos.x - b.minX, -1, 0],
        [b.maxX - pos.x, 1, 0],
        [pos.z - b.minZ, 0, -1],
        [b.maxZ - pos.z, 0, 1],
      ].sort((a, c) => a[0] - c[0])[0];
      nx = opts[1];
      nz = opts[2];
      pen = opts[0] + r;
    }
    pos.x += nx * pen;
    pos.z += nz * pen;
    const vn = vel.x * nx + vel.y * nz;
    if (vn < 0) {
      vel.x -= 1.35 * vn * nx;
      vel.y -= 1.35 * vn * nz;
      vel.multiplyScalar(0.7);
      hit = Math.max(hit, -vn);
    }
  }
  return hit;
}

function Player({ city }: { city: CityData }) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const cam = useDrive((s) => s.cam);
  const smoke = useSmoke();
  const shock = useRef<THREE.Mesh>(null);
  const S = useMemo(
    () => ({
      pos: new THREE.Vector3(0, 0, -12),
      heading: 0,
      vel: new THREE.Vector2(),
      yawRate: 0,
      steer: 0,
      y: 0,
      vy: 0,
      boost: 1,
      driftTimer: 0,
      offDrift: 0,
      lastStep: 0,
      shockT: -1,
      camPos: new THREE.Vector3(0, 4, -20),
      camLook: new THREE.Vector3(),
      tmp: new THREE.Vector3(),
      tmp2: new THREE.Vector3(),
      prevVF: 0,
      donutAngle: 0,
      donuts: 0,
      donutOff: 0,
      bursting: false,
    }),
    []
  );

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useExperience.getState();
    const robot = st.mode === "robot" && !st.transforming;
    const locked = st.transforming;
    const up = keys.KeyW || keys.ArrowUp ? 1 : 0;
    const down = keys.KeyS || keys.ArrowDown ? 1 : 0;
    const left = keys.KeyA || keys.ArrowLeft ? 1 : 0;
    const right = keys.KeyD || keys.ArrowRight ? 1 : 0;
    const hand = !!keys.Space;
    const shift = !!(keys.ShiftLeft || keys.ShiftRight);
    const steerIn = locked ? 0 : left - right;

    const fwd = S.tmp.set(Math.sin(S.heading), 0, Math.cos(S.heading));
    const rgt = S.tmp2.set(-Math.cos(S.heading), 0, Math.sin(S.heading));
    let vF = S.vel.x * fwd.x + S.vel.y * fwd.z;
    let vL = S.vel.x * rgt.x + S.vel.y * rgt.z;

    if (!robot && !locked && st.mode === "car") {
      // ---------------- CAR ----------------
      const nitro = shift && up && S.boost > 0.02;
      S.boost = nitro ? Math.max(0, S.boost - dt * 0.28) : Math.min(1, S.boost + dt * 0.08);
      const vmax = nitro ? 92 : 78;
      if (up) vF += (nitro ? 34 : 22) * Math.max(0.12, 1 - Math.max(0, vF) / vmax) * dt;
      if (down) vF -= (vF > 0.5 ? 38 : 11) * dt;
      if (!up && !down) vF -= Math.sign(vF) * Math.min(Math.abs(vF), (2.5 + 0.01 * vF * vF) * dt);
      // DONUT: throttle + handbrake + full lock at low speed spins the car on the spot
      const donut = !!up && hand && Math.abs(steerIn) > 0 && Math.abs(vF) < 24;
      if (donut) vF += (8 - vF) * (1 - Math.exp(-dt * 3));
      else if (hand) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 7 * dt);
      vF = Math.max(-18, Math.min(vmax, vF));

      // nitro = blue exhaust flames
      if (nitro) {
        rt.flame = Math.max(rt.flame, 0.7 + Math.random() * 0.3);
        rt.flameBlue = 1;
      } else rt.flameBlue *= Math.exp(-dt * 4);

      S.steer += (steerIn - S.steer) * (1 - Math.exp(-dt * 8));
      const sp = Math.abs(vF);
      let yawTarget = (S.steer * 2.1 * Math.min(1, sp / 6)) / (1 + sp * 0.017);
      if (vF < 0) yawTarget = -yawTarget;
      const slip = Math.atan2(Math.abs(vL), Math.abs(vF) + 0.01);
      const sliding = slip > 0.18 && sp > 10;
      if (hand) yawTarget *= 1.7;
      if (sliding) yawTarget += S.steer * 0.6; // counter-steer authority
      if (donut) yawTarget = S.steer * 3.8;
      S.yawRate += (yawTarget - S.yawRate) * (1 - Math.exp(-dt * (hand || sliding ? 3.2 : 7)));
      let grip = 10;
      if (donut) grip = 1.3;
      else if (hand) grip = 0.9;
      else if (sliding && up) grip = 1.7;
      else if (sliding) grip = 3.2;
      vL *= Math.exp(-grip * dt);
      // a little lateral kick when the handbrake is pulled into a corner
      if (hand && sp > 14) vL += S.yawRate * sp * 0.035 * dt * 10;
      if (donut) vL += S.yawRate * 3.2 * dt; // rear swings out around the front axle

      S.vel.set(fwd.x * vF + rgt.x * vL, fwd.z * vF + rgt.z * vL);
      S.heading += S.yawRate * dt;

      // drift scoring
      const speed = S.vel.length();
      const drifting = speed > 12 && slip > 0.22;
      if (drifting) {
        S.offDrift = 0;
        S.driftTimer += dt;
        tele.combo = Math.min(5, 1 + Math.floor(S.driftTimer / 1.5));
        tele.drift += speed * slip * dt * 9 * tele.combo;
      } else if (tele.drift > 0) {
        S.offDrift += dt;
        if (S.offDrift > 0.6) {
          const pts = Math.round(tele.drift);
          tele.score += pts;
          if (pts > 50) flash(`DRIFT +${pts.toLocaleString()}${tele.combo > 1 ? `  ×${tele.combo}` : ""}`);
          tele.drift = 0;
          tele.combo = 1;
          S.driftTimer = 0;
        }
      }
      // donut scoring: every full rotation counts, chained rotations multiply
      if (donut && Math.abs(S.yawRate) > 1.8) {
        S.donutOff = 0;
        S.donutAngle += Math.abs(S.yawRate) * dt;
        if (S.donutAngle >= Math.PI * 2) {
          S.donutAngle -= Math.PI * 2;
          S.donuts++;
          const pts = 400 * S.donuts;
          tele.score += pts;
          flash(`DONUT ×${S.donuts}  +${pts.toLocaleString()}`);
          if (S.donuts % 3 === 0) audio.crackle(5);
        }
      } else {
        S.donutOff += dt;
        if (S.donutOff > 0.8) {
          S.donuts = 0;
          S.donutAngle = 0;
        }
      }

      tele.drifting = drifting || donut;
      if (drifting || donut) smoke.emit(S.pos, S.heading, donut ? 30 : speed);

      // gearbox + audio
      const g = vF < -0.5 ? -1 : GEAR_TOP.findIndex((top, i) => i > 0 && Math.abs(vF) < top);
      const gear = g === -1 ? 6 : g;
      if (vF < -0.5) {
        tele.gear = "R";
        rt.rpm = 1200 + Math.min(1, -vF / 18) * 4000;
      } else if (sp < 0.5 && !up) {
        tele.gear = "N";
        rt.rpm = 900;
      } else {
        tele.gear = String(gear);
        const lo = GEAR_TOP[gear - 1];
        const hi = GEAR_TOP[gear];
        rt.rpm = donut ? 5600 + Math.sin(clock.elapsedTime * 9) * 500 : 1300 + ((sp - lo) / (hi - lo)) * 6200 + (drifting ? 600 : 0);
      }
      rt.throttle += ((up ? 1 : 0) - rt.throttle) * (1 - Math.exp(-dt * 10));
      if (keys.KeyB && !S.bursting) {
        S.bursting = true;
        audio.burst();
        setTimeout(() => (S.bursting = false), 2200);
      }
      if (st.engineOn) audio.setRpm(rt.rpm, rt.throttle);
      tele.boost = S.boost;

      rt.wheelSpin += (vF * dt) / 0.36;
      rt.steer = S.steer * 0.5;
      const accel = (vF - S.prevVF) / Math.max(dt, 1e-3);
      rt.pitch += (THREE.MathUtils.clamp(-accel * 0.0025, -0.04, 0.04) - rt.pitch) * (1 - Math.exp(-dt * 6));
      rt.roll += (THREE.MathUtils.clamp(-S.yawRate * sp * 0.0035, -0.07, 0.07) - rt.roll) * (1 - Math.exp(-dt * 6));
      S.prevVF = vF;
    } else if (robot) {
      if (tele.drift > 0) {
        tele.score += Math.round(tele.drift);
        tele.drift = 0;
        tele.combo = 1;
        S.driftTimer = 0;
      }
      // ---------------- ROBOT ----------------
      const run = shift;
      const target = (up - down) * (run ? 13 : 5.5);
      vF += (target - vF) * (1 - Math.exp(-dt * 5));
      S.heading += steerIn * 2.0 * dt;
      S.vel.set(fwd.x * vF, fwd.z * vF);
      if (keys.Space && S.y <= 0.001) {
        S.vy = 10;
        audio.servo(0.3, 300, 700, 0.05);
      }
      S.vy -= 26 * dt;
      S.y = Math.max(0, S.y + S.vy * dt);
      if (S.y === 0 && S.vy < -8) {
        audio.boom(0.5);
        rt.shake = 0.05;
      }
      if (S.y === 0) S.vy = Math.max(S.vy, 0);
      const sp = Math.abs(vF);
      rt.walk += (Math.min(1, sp / 5) * (S.y > 0 ? 0.3 : 1) - rt.walk) * (1 - Math.exp(-dt * 6));
      rt.walkPhase += vF * dt * (run ? 0.75 : 1.15);
      const step = Math.floor(rt.walkPhase / Math.PI);
      if (step !== S.lastStep && sp > 1 && S.y === 0) {
        S.lastStep = step;
        audio.footstep(run ? 1.2 : 0.8);
        rt.shake = Math.max(rt.shake, run ? 0.03 : 0.015);
      }
      if (keys.KeyF && rt.strike < 0) {
        rt.strike = 0;
        S.shockT = -0.55;
        audio.speak("strike");
        setTimeout(() => {
          audio.boom();
          rt.shake = 0.1;
        }, 520);
      }
      tele.gear = "—";
      tele.drifting = false;
      rt.steer = 0;
      rt.roll = rt.pitch = 0;
    } else {
      // transforming: bleed off speed, bank any drift
      if (tele.drift > 0) {
        tele.score += Math.round(tele.drift);
        tele.drift = 0;
        tele.combo = 1;
      }
      tele.drifting = false;
      S.vel.multiplyScalar(Math.exp(-dt * 2.2));
      rt.walk *= Math.exp(-dt * 4);
      rt.roll *= Math.exp(-dt * 4);
      rt.pitch *= Math.exp(-dt * 4);
      rt.wheelSpin += (vF * dt) / 0.36;
    }

    // integrate + collide
    S.pos.x += S.vel.x * dt;
    S.pos.z += S.vel.y * dt;
    const hit = collide(S.pos, S.vel, robot ? 1.5 : 1.35, city.colliders);
    if (hit > 4) {
      audio.clank(Math.min(0.6, hit * 0.03));
      rt.shake = Math.min(0.15, hit * 0.006);
      if (tele.drift > 0) {
        flash("DRIFT LOST // IMPACT");
        tele.drift = 0;
        tele.combo = 1;
        S.driftTimer = 0;
      }
    }

    // apply to model
    if (group.current) {
      group.current.position.set(S.pos.x, S.y, S.pos.z);
      group.current.rotation.y = S.heading;
    }
    tele.speed = S.vel.length();
    tele.heading = S.heading;
    tele.x = S.pos.x;
    tele.z = S.pos.z;
    if (tele.bannerTime > 0) tele.bannerTime -= dt;
    smoke.update(dt);

    // shockwave
    if (S.shockT > -1 && shock.current) {
      S.shockT += dt;
      const m = shock.current;
      if (S.shockT >= 0) {
        m.visible = true;
        const s = 1 + S.shockT * 40;
        m.scale.set(s, s, s);
        m.position.set(S.pos.x + Math.sin(S.heading) * 2, 0.1, S.pos.z + Math.cos(S.heading) * 2);
        (m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - S.shockT / 0.7);
        if (S.shockT > 0.7) {
          S.shockT = -1;
          m.visible = false;
        }
      }
    }

    // ---------------- CAMERA ----------------
    const tRob = rt.t;
    const speed = tele.speed;
    if (cam === "cockpit") {
      const h = S.heading;
      const local = robot || tRob > 0.5 ? new THREE.Vector3(0, 5.45 + S.y, 0.5) : new THREE.Vector3(0.38, 1.12, 0.05);
      const wp = local.applyAxisAngle(new THREE.Vector3(0, 1, 0), h).add(S.pos);
      camera.position.copy(wp);
      const look = S.tmp.set(Math.sin(h), robot ? -0.08 : -0.02, Math.cos(h)).multiplyScalar(10).add(wp);
      camera.lookAt(look);
      camera.rotateZ(-rt.roll * 0.6);
    } else {
      // chase or cinematic
      const velDir = speed > 3 ? Math.atan2(S.vel.x, S.vel.y) : S.heading;
      let d = THREE.MathUtils.lerp(7.2, 13, tRob);
      let h = THREE.MathUtils.lerp(2.3, 6.2, tRob);
      let yawCam = THREE.MathUtils.lerp(S.heading, velDir, 0.45);
      if (cam === "cinematic") {
        yawCam = S.heading + Math.PI * 0.75 + Math.sin(clock.elapsedTime * 0.15) * 0.6;
        d *= 1.1;
        h = h * 0.45 + 0.4;
      }
      const target = S.tmp.set(S.pos.x - Math.sin(yawCam) * d, h + S.y * 0.6, S.pos.z - Math.cos(yawCam) * d);
      S.camPos.lerp(target, 1 - Math.exp(-dt * (cam === "cinematic" ? 2 : 5)));
      camera.position.copy(S.camPos);
      if (rt.shake > 0.0005) {
        const e = clock.elapsedTime;
        camera.position.x += Math.sin(e * 47) * rt.shake;
        camera.position.y += Math.sin(e * 59) * rt.shake;
        rt.shake *= Math.exp(-dt * 4);
      }
      const lookT = S.tmp2.set(S.pos.x + Math.sin(S.heading) * 3, THREE.MathUtils.lerp(0.9, 3.6, tRob) + S.y, S.pos.z + Math.cos(S.heading) * 3);
      S.camLook.lerp(lookT, 1 - Math.exp(-dt * 8));
      camera.lookAt(S.camLook);
    }
    const fovT = 60 + Math.min(18, speed * 0.2) + (S.boost < 0.98 && keys.ShiftLeft && !robot ? 6 : 0);
    camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 3));
    camera.updateProjectionMatrix();
  });

  // Transform key + camera key
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "KeyT") useExperience.getState().requestTransform("quick");
      if (e.code === "KeyC") useDrive.getState().cycleCam();
      if (e.code === "KeyH") useExperience.getState().toggleHeadlights();
      if (e.code === "KeyV") robotTalk();
      if (e.code === "KeyE") {
        const ids = Object.keys(ENGINES) as EngineId[];
        const st = useExperience.getState();
        const next = ids[(ids.indexOf(st.config.engine) + 1) % ids.length];
        st.setConfig({ engine: next });
        flash(`EXHAUST NOTE // ${ENGINES[next].label.toUpperCase()}`);
      }
      if (e.code === "KeyR") {
        S.pos.set(0, 0, -12);
        S.vel.set(0, 0);
        S.heading = 0;
        S.yawRate = 0;
        flash("RESET TO SPAWN");
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [S]);

  return (
    <>
      <group ref={group}>
        <Machine />
      </group>
      <primitive object={smoke.group} />
      <mesh ref={shock} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.8, 1, 64]} />
        <meshBasicMaterial color={[4, 0.2, 0.3]} transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

// ---------------------------------------------------------------------------
// Tyre smoke
// ---------------------------------------------------------------------------
function smokeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function useSmoke() {
  return useMemo(() => {
    const group = new THREE.Group();
    const tex = smokeTexture();
    const N = 70;
    const parts = Array.from({ length: N }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: "#9a9aa6", transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      group.add(s);
      return { s, life: 0, vx: 0, vz: 0 };
    });
    let idx = 0;
    let acc = 0;
    return {
      group,
      emit(pos: THREE.Vector3, heading: number, speed: number) {
        acc += 1;
        if (acc % 2) return;
        for (const side of [-1, 1]) {
          const p = parts[idx++ % N];
          const bx = pos.x - Math.sin(heading) * 1.45 + -Math.cos(heading) * side * 0.85;
          const bz = pos.z - Math.cos(heading) * 1.45 + Math.sin(heading) * side * 0.85;
          p.s.position.set(bx, 0.35, bz);
          p.life = 1;
          p.vx = (Math.random() - 0.5) * 2;
          p.vz = (Math.random() - 0.5) * 2;
          p.s.visible = true;
          p.s.scale.setScalar(1 + speed * 0.02);
        }
      },
      update(dt: number) {
        for (const p of parts) {
          if (p.life <= 0) continue;
          p.life -= dt * 0.9;
          p.s.position.x += p.vx * dt;
          p.s.position.z += p.vz * dt;
          p.s.position.y += dt * 0.9;
          p.s.scale.multiplyScalar(1 + dt * 1.6);
          (p.s.material as THREE.SpriteMaterial).opacity = Math.max(0, p.life) * 0.35;
          if (p.life <= 0) p.s.visible = false;
        }
      },
    };
  }, []);
}

// ---------------------------------------------------------------------------
// Collectible energy cores (mission)
// ---------------------------------------------------------------------------
function Cores({ city }: { city: CityData }) {
  void city;
  const total = useDrive((s) => s.coresTotal);
  const spots = useMemo(() => {
    const out: THREE.Vector3[] = [];
    let seed = 13;
    const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    while (out.length < total) {
      const k = Math.floor(r() * (2 * HALF + 1)) - HALF;
      const s = (r() - 0.5) * 2 * (HALF * BLOCK - 10);
      const v = r() < 0.5 ? new THREE.Vector3(k * BLOCK, 2.2, s) : new THREE.Vector3(s, 2.2, k * BLOCK);
      if (v.length() < 30) continue;
      if (out.some((o) => o.distanceTo(v) < 40)) continue;
      out.push(v);
    }
    return out;
  }, [total]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const taken = useRef<boolean[]>(spots.map(() => false));

  useFrame(({ clock }) => {
    let nearest = Infinity;
    let bearing = 0;
    spots.forEach((p, i) => {
      const g = refs.current[i];
      if (!g || taken.current[i]) return;
      g.rotation.y = clock.elapsedTime * 1.5;
      g.position.y = 2.2 + Math.sin(clock.elapsedTime * 2 + i) * 0.3;
      const dx = p.x - tele.x;
      const dz = p.z - tele.z;
      const d = Math.hypot(dx, dz);
      const reach = useExperience.getState().mode === "robot" ? 5 : 4;
      if (d < reach) {
        taken.current[i] = true;
        g.visible = false;
        tele.score += 1000;
        const n = taken.current.filter(Boolean).length;
        useDrive.setState({ cores: n });
        flash(n === total ? "ALL CORES SECURED // MISSION COMPLETE +5000" : `CORE SECURED +1000  (${n}/${total})`);
        if (n === total) tele.score += 5000;
        audio.charge(0.5);
        audio.clank(0.3);
        return;
      }
      if (d < nearest) {
        nearest = d;
        bearing = Math.atan2(dx, dz);
      }
    });
    tele.coreDist = nearest;
    let rel = bearing - tele.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    tele.coreBearing = rel;
  });

  const setRef = useCallback((i: number) => (el: THREE.Group | null) => void (refs.current[i] = el), []);

  return (
    <>
      {spots.map((p, i) => (
        <group key={i} ref={setRef(i)} position={p}>
          <mesh>
            <octahedronGeometry args={[0.8, 0]} />
            <meshBasicMaterial color={[4, 0.15, 0.3]} toneMapped={false} />
          </mesh>
          <mesh>
            <torusGeometry args={[1.4, 0.05, 8, 40]} />
            <meshBasicMaterial color={[2, 2, 2.4]} toneMapped={false} />
          </mesh>
          <mesh position-y={-2.1} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[2.5, 2.7, 48]} />
            <meshBasicMaterial color={[3, 0.1, 0.2]} toneMapped={false} transparent opacity={0.7} />
          </mesh>
        </group>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Rain
// ---------------------------------------------------------------------------
function Rain() {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const { lines, uniforms } = useMemo(() => {
    // Drops animate in the vertex shader: zero per-frame CPU work or uploads.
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
    // lightning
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

export { ROAD };

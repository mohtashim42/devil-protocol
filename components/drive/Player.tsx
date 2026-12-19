"use client";
// Player: arcade car physics (drift, donuts, nitro, ramps + airtime), robot
// locomotion and weapons, camera rig, replay recording / playback.
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { rt, useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { pad, pollGamepad, rumble } from "@/lib/gamepad";
import { Machine } from "@/components/experience/Machine";
import { ENGINES, type EngineId, type WeaponId } from "@/lib/config";
import { robotTalk } from "@/components/ui/Systems";
import { flash, keys, tele, useDrive } from "./driveState";
import { collideWorld, groundHeight, type WorldData } from "./world";
import { useGame } from "./game";

const GEAR_TOP = [0, 15, 27, 40, 54, 70, 92];
export const SPAWN = { x: 0, z: -44, heading: 0 };

/** Player state shared with traffic, missions and the minimap. */
export const PS = {
  pos: new THREE.Vector3(SPAWN.x, 0, SPAWN.z),
  heading: SPAWN.heading,
  vel: new THREE.Vector2(),
  yawRate: 0,
  steer: 0,
  y: 0,
  vy: 0,
  boost: 1,
  frozen: false, // countdown / briefing
  teleport(x: number, z: number, heading: number) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0);
    this.heading = heading;
    this.yawRate = 0;
    this.y = 0;
    this.vy = 0;
    camSnap = true;
  },
};
let camSnap = true;

/** Strike events (robot weapons) consumed by the drone system. */
export const strike = { id: 0, x: 0, z: 0, heading: 0, weapon: "fists" as WeaponId };

// Replay ring buffer: 30 Hz, last 25 s
interface Frame {
  x: number;
  y: number;
  z: number;
  h: number;
  t: number;
  ws: number;
  st: number;
  fl: number;
  fb: number;
  wk: number;
  wp: number;
  rl: number;
}
const REPLAY_HZ = 30;
const REPLAY_LEN = REPLAY_HZ * 25;
export const replayBuf: Frame[] = [];
export const replayState = { idx: 0, speed: 1, shot: 0, shotT: 0, saved: { t: 0 } };

export function Player({ world }: { world: WorldData }) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const cam = useDrive((s) => s.cam);
  const smoke = useSmoke();
  const fx = useWeaponFx();
  const S = useMemo(
    () => ({
      driftTimer: 0,
      offDrift: 0,
      lastStep: 0,
      camPos: new THREE.Vector3(0, 4, -20),
      camLook: new THREE.Vector3(),
      tmp: new THREE.Vector3(),
      tmp2: new THREE.Vector3(),
      prevVF: 0,
      donutAngle: 0,
      donuts: 0,
      donutOff: 0,
      bursting: false,
      gear: 1,
      airborne: false,
      airT: 0,
      recAcc: 0,
      wasRobot: false,
    }),
    []
  );

  useFrame(({ clock }, rawDt) => {
    pollGamepad();
    const game = useGame.getState();
    // slow-motion (wall clock driven)
    if (rt.slowmo > 0) {
      rt.slowmo -= Math.min(rawDt, 0.1);
      rt.timeScale += (0.3 - rt.timeScale) * 0.3;
    } else rt.timeScale += (1 - rt.timeScale) * Math.min(1, rawDt * 6);
    const realDt = Math.min(rawDt, 0.05);
    const dt = realDt * rt.timeScale;

    // ---------------- REPLAY PLAYBACK ----------------
    if (game.replay && replayBuf.length > 2) {
      playReplay(realDt, clock.elapsedTime);
      return;
    }
    if (game.paused || game.mapOpen) return;

    const st = useExperience.getState();
    const robot = st.mode === "robot" && !st.transforming;
    const locked = st.transforming || PS.frozen;
    const up = Math.max(keys.KeyW || keys.ArrowUp ? 1 : 0, pad.throttle);
    const down = Math.max(keys.KeyS || keys.ArrowDown ? 1 : 0, pad.brake);
    const left = keys.KeyA || keys.ArrowLeft ? 1 : 0;
    const right = keys.KeyD || keys.ArrowRight ? 1 : 0;
    const hand = !!keys.Space;
    const shift = !!(keys.ShiftLeft || keys.ShiftRight);
    const steerIn = locked ? 0 : THREE.MathUtils.clamp(left - right - pad.steer, -1, 1);
    const upIn = locked ? 0 : up;
    const downIn = locked ? 0 : down;

    const fwd = S.tmp.set(Math.sin(PS.heading), 0, Math.cos(PS.heading));
    const rgt = S.tmp2.set(-Math.cos(PS.heading), 0, Math.sin(PS.heading));
    let vF = PS.vel.x * fwd.x + PS.vel.y * fwd.z;
    let vL = PS.vel.x * rgt.x + PS.vel.y * rgt.z;

    if (!robot && !st.transforming && st.mode === "car") {
      // ---------------- CAR ----------------
      const nitro = shift && upIn > 0.3 && PS.boost > 0.02;
      PS.boost = nitro ? Math.max(0, PS.boost - dt * 0.28) : Math.min(1, PS.boost + dt * 0.08);
      const vmax = nitro ? 92 : 78;
      const ground = !S.airborne;
      if (ground) {
        if (upIn) vF += upIn * (nitro ? 34 : 22) * Math.max(0.12, 1 - Math.max(0, vF) / vmax) * dt;
        if (downIn) vF -= downIn * (vF > 0.5 ? 38 : 11) * dt;
        if (!upIn && !downIn) vF -= Math.sign(vF) * Math.min(Math.abs(vF), (2.5 + 0.01 * vF * vF) * dt);
      }
      const donut = ground && upIn > 0.3 && hand && Math.abs(steerIn) > 0.3 && Math.abs(vF) < 24;
      if (donut) vF += (8 - vF) * (1 - Math.exp(-dt * 3));
      else if (hand && ground) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 7 * dt);
      vF = Math.max(-18, Math.min(vmax, vF));

      if (nitro) {
        rt.flame = Math.max(rt.flame, 0.7 + Math.random() * 0.3);
        rt.flameBlue = 1;
      } else rt.flameBlue *= Math.exp(-dt * 4);

      PS.steer += (steerIn - PS.steer) * (1 - Math.exp(-dt * 8));
      const sp = Math.abs(vF);
      let yawTarget = (PS.steer * 2.1 * Math.min(1, sp / 6)) / (1 + sp * 0.017);
      if (vF < 0) yawTarget = -yawTarget;
      const slip = Math.atan2(Math.abs(vL), Math.abs(vF) + 0.01);
      const sliding = slip > 0.18 && sp > 10;
      if (hand) yawTarget *= 1.7;
      if (sliding) yawTarget += PS.steer * 0.6;
      if (donut) yawTarget = PS.steer * 3.8;
      if (!ground) yawTarget *= 0.35; // a little air control
      PS.yawRate += (yawTarget - PS.yawRate) * (1 - Math.exp(-dt * (hand || sliding ? 3.2 : 7)));
      let grip = 10;
      if (!ground) grip = 0.2;
      else if (donut) grip = 1.3;
      else if (hand) grip = 0.9;
      else if (sliding && upIn) grip = 1.7;
      else if (sliding) grip = 3.2;
      vL *= Math.exp(-grip * dt);
      if (hand && sp > 14 && ground) vL += PS.yawRate * sp * 0.035 * dt * 10;
      if (donut) vL += PS.yawRate * 3.2 * dt;

      PS.vel.set(fwd.x * vF + rgt.x * vL, fwd.z * vF + rgt.z * vL);
      PS.heading += PS.yawRate * dt;

      // drift scoring
      const speed = PS.vel.length();
      const drifting = ground && speed > 12 && slip > 0.22;
      if (drifting) {
        S.offDrift = 0;
        S.driftTimer += dt;
        tele.combo = Math.min(5, 1 + Math.floor(S.driftTimer / 1.5));
        tele.drift += speed * slip * dt * 9 * tele.combo;
      } else if (tele.drift > 0) {
        S.offDrift += dt;
        if (S.offDrift > 0.6) bankDrift(S, true);
      }
      // donut scoring
      if (donut && Math.abs(PS.yawRate) > 1.8) {
        S.donutOff = 0;
        S.donutAngle += Math.abs(PS.yawRate) * dt;
        if (S.donutAngle >= Math.PI * 2) {
          S.donutAngle -= Math.PI * 2;
          S.donuts++;
          tele.donuts++;
          const pts = 400 * S.donuts;
          tele.score += pts;
          flash(`DONUT ×${S.donuts}  +${pts.toLocaleString()}`);
          rumble(0.4, 150);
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
      if (drifting || donut) smoke.emit(PS.pos, PS.heading, donut ? 30 : speed);

      // gearbox + audio
      const g = vF < -0.5 ? -1 : GEAR_TOP.findIndex((top, i) => i > 0 && Math.abs(vF) < top);
      const gear = g === -1 ? 6 : g;
      if (vF < -0.5) {
        tele.gear = "R";
        rt.rpm = 1200 + Math.min(1, -vF / 18) * 4000;
      } else if (sp < 0.5 && !upIn) {
        tele.gear = "N";
        rt.rpm = 900;
      } else {
        tele.gear = String(gear);
        if (gear > S.gear && upIn > 0.5 && vF > 5) {
          audio.shift();
          rt.flame = Math.max(rt.flame, 0.35);
        }
        S.gear = gear;
        const lo = GEAR_TOP[gear - 1];
        const hi = GEAR_TOP[gear];
        rt.rpm = donut ? 5600 + Math.sin(clock.elapsedTime * 9) * 500 : !ground ? 7400 : 1300 + ((sp - lo) / (hi - lo)) * 6200 + (drifting ? 600 : 0);
      }
      rt.throttle += ((upIn ? 1 : 0) - rt.throttle) * (1 - Math.exp(-dt * 10));
      if (keys.KeyB && !S.bursting) {
        S.bursting = true;
        audio.burst();
        rumble(0.8, 400);
        setTimeout(() => (S.bursting = false), 2200);
      }
      if (st.engineOn) audio.setRpm(rt.rpm, rt.throttle);
      tele.boost = PS.boost;

      rt.wheelSpin += (vF * dt) / 0.36;
      rt.steer = PS.steer * 0.5;
      const accel = (vF - S.prevVF) / Math.max(dt, 1e-3);
      rt.pitch += (THREE.MathUtils.clamp(-accel * 0.0025, -0.04, 0.04) - rt.pitch) * (1 - Math.exp(-dt * 6));
      rt.roll += (THREE.MathUtils.clamp(-PS.yawRate * sp * 0.0035, -0.07, 0.07) - rt.roll) * (1 - Math.exp(-dt * 6));
      S.prevVF = vF;
    } else if (robot) {
      if (tele.drift > 0) bankDrift(S, false);
      // ---------------- ROBOT ----------------
      const run = shift;
      const target = (upIn - downIn) * (run ? 13 : 5.5);
      vF += (target - vF) * (1 - Math.exp(-dt * 5));
      PS.heading += steerIn * 2.0 * dt;
      PS.vel.set(fwd.x * vF, fwd.z * vF);
      if (keys.Space && PS.y <= groundHeight(world, PS.pos.x, PS.pos.z, PS.y) + 0.001 && !locked) {
        PS.vy = 10;
        audio.servo(0.3, 300, 700, 0.05);
      }
      const sp = Math.abs(vF);
      rt.walk += (Math.min(1, sp / 5) * (PS.y > 0.05 ? 0.3 : 1) - rt.walk) * (1 - Math.exp(-dt * 6));
      rt.walkPhase += vF * dt * (run ? 0.75 : 1.15);
      const step = Math.floor(rt.walkPhase / Math.PI);
      if (step !== S.lastStep && sp > 1 && PS.y < 0.05) {
        S.lastStep = step;
        audio.footstep(run ? 1.2 : 0.8);
        rt.shake = Math.max(rt.shake, run ? 0.03 : 0.015);
      }
      if (keys.KeyF && rt.strike < 0 && !locked) fireWeapon(st.config.weapon, fx);
      tele.gear = "—";
      tele.drifting = false;
      rt.steer = 0;
      rt.roll = rt.pitch = 0;
    } else {
      if (tele.drift > 0) bankDrift(S, false);
      tele.drifting = false;
      PS.vel.multiplyScalar(Math.exp(-dt * 2.2));
      rt.walk *= Math.exp(-dt * 4);
      rt.roll *= Math.exp(-dt * 4);
      rt.pitch *= Math.exp(-dt * 4);
      rt.wheelSpin += (vF * dt) / 0.36;
    }

    // ---------------- integrate, ground, collide ----------------
    const prevGround = groundHeight(world, PS.pos.x, PS.pos.z, PS.y);
    PS.pos.x += PS.vel.x * dt;
    PS.pos.z += PS.vel.y * dt;
    const g2 = groundHeight(world, PS.pos.x, PS.pos.z, PS.y);
    if (PS.y <= g2 + 0.02 && PS.vy <= (g2 - prevGround) / Math.max(dt, 1e-4) + 0.5) {
      // on the surface: follow it, remembering the climb rate for launches
      const climb = (g2 - prevGround) / Math.max(dt, 1e-4);
      PS.y = g2;
      PS.vy = Math.max(0, climb);
      if (S.airborne) land(S);
    } else {
      PS.vy -= 24 * dt;
      PS.y += PS.vy * dt;
      if (PS.y <= g2) {
        PS.y = g2;
        if (PS.vy < -8) {
          audio.boom(robot ? 0.5 : 0.35);
          rt.shake = 0.06;
          rumble(0.6, 200);
        }
        PS.vy = 0;
        if (S.airborne) land(S);
      } else if (!S.airborne && PS.y > g2 + 0.25 && !robot) {
        S.airborne = true;
        S.airT = 0;
      }
    }
    if (S.airborne) {
      S.airT += dt;
      tele.air = S.airT;
    }
    PS.pos.y = PS.y;
    const hit = collideWorld(world, PS.pos, PS.vel, robot ? 1.5 : 1.35);
    if (hit > 4) {
      audio.clank(Math.min(0.6, hit * 0.03));
      rt.shake = Math.min(0.15, hit * 0.006);
      rumble(Math.min(1, hit * 0.04), 160);
      if (tele.drift > 0) {
        flash("DRIFT LOST // IMPACT");
        tele.drift = 0;
        tele.combo = 1;
        S.driftTimer = 0;
      }
    }

    // ---------------- model ----------------
    if (group.current) {
      group.current.position.set(PS.pos.x, PS.y, PS.pos.z);
      group.current.rotation.order = "YXZ";
      group.current.rotation.y = PS.heading;
      const airPitch = S.airborne && !robot ? THREE.MathUtils.clamp(-PS.vy * 0.025, -0.35, 0.35) : 0;
      group.current.rotation.x += (airPitch - group.current.rotation.x) * (1 - Math.exp(-dt * 6));
    }
    tele.speed = PS.vel.length();
    tele.heading = PS.heading;
    tele.x = PS.pos.x;
    tele.z = PS.pos.z;
    tele.y = PS.y;
    if (tele.bannerTime > 0) tele.bannerTime -= realDt;
    smoke.update(dt);
    fx.update(dt);

    // record replay
    S.recAcc += realDt;
    if (S.recAcc >= 1 / REPLAY_HZ) {
      S.recAcc = 0;
      replayBuf.push({ x: PS.pos.x, y: PS.y, z: PS.pos.z, h: PS.heading, t: rt.t, ws: rt.wheelSpin, st: rt.steer, fl: rt.flame, fb: rt.flameBlue, wk: rt.walk, wp: rt.walkPhase, rl: rt.roll });
      if (replayBuf.length > REPLAY_LEN) replayBuf.shift();
    }

    // ---------------- CAMERA ----------------
    updateCamera(camera, cam, robot, S, clock.elapsedTime, realDt);
  });

  function land(S: { airborne: boolean; airT: number }) {
    S.airborne = false;
    const a = S.airT;
    tele.air = 0;
    if (a > 0.5) {
      tele.airTotal += a;
      const pts = Math.round(a * a * 900);
      tele.score += pts;
      flash(`AIR ${a.toFixed(2)}s  +${pts.toLocaleString()}`);
      audio.boom(0.4);
      rt.shake = 0.08;
      rumble(0.7, 220);
    }
  }

  function playReplay(dt: number, time: number) {
    const R = replayState;
    R.idx = Math.min(replayBuf.length - 1, R.idx + dt * REPLAY_HZ * R.speed);
    if (R.idx >= replayBuf.length - 1) R.idx = 0;
    const i0 = Math.floor(R.idx);
    const f = R.idx - i0;
    const a = replayBuf[i0];
    const b = replayBuf[Math.min(replayBuf.length - 1, i0 + 1)];
    const L = (p: number, q: number) => p + (q - p) * f;
    const dh = Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h));
    const x = L(a.x, b.x),
      y = L(a.y, b.y),
      z = L(a.z, b.z),
      h = a.h + dh * f;
    if (group.current) {
      group.current.position.set(x, y, z);
      group.current.rotation.set(0, h, 0);
    }
    rt.t = L(a.t, b.t);
    rt.wheelSpin = L(a.ws, b.ws);
    rt.steer = L(a.st, b.st);
    rt.flame = Math.max(rt.flame, L(a.fl, b.fl));
    rt.flameBlue = L(a.fb, b.fb);
    rt.walk = L(a.wk, b.wk);
    rt.walkPhase = L(a.wp, b.wp);
    rt.roll = L(a.rl, b.rl);
    // cinematic shots, a new angle every 3.5 s
    R.shotT += dt;
    if (R.shotT > 3.5) {
      R.shotT = 0;
      R.shot = (R.shot + 1) % 5;
      // fixed roadside camera placed ahead of the car
      const ahead = replayBuf[Math.min(replayBuf.length - 1, i0 + REPLAY_HZ * 2)];
      fixedCam.set(ahead.x + Math.cos(ahead.h) * 7, 1.2, ahead.z - Math.sin(ahead.h) * 7);
    }
    const target = new THREE.Vector3(x, y + 1 + rt.t * 2, z);
    const shot = R.shot;
    if (shot === 0) camera.position.set(x - Math.sin(h) * 6 + Math.cos(h) * 2, y + 0.6, z - Math.cos(h) * 6 - Math.sin(h) * 2);
    else if (shot === 1) camera.position.set(x + Math.cos(h) * 6, y + 1.2, z - Math.sin(h) * 6);
    else if (shot === 2) camera.position.copy(fixedCam);
    else if (shot === 3) {
      const a2 = time * 0.4;
      camera.position.set(x + Math.cos(a2) * 12, y + 7, z + Math.sin(a2) * 12);
    } else camera.position.set(x + Math.sin(h) * 5, y + 0.5, z + Math.cos(h) * 5);
    camera.lookAt(target);
    camera.fov = shot === 2 ? 40 : 55;
    camera.updateProjectionMatrix();
  }

  function updateCamera(camera: THREE.PerspectiveCamera, mode: string, robot: boolean, S: { camPos: THREE.Vector3; camLook: THREE.Vector3; tmp: THREE.Vector3; tmp2: THREE.Vector3 }, time: number, dt: number) {
    const tRob = rt.t;
    const speed = tele.speed;
    if (mode === "cockpit") {
      const h = PS.heading;
      const local = robot || tRob > 0.5 ? new THREE.Vector3(0, 5.45 + PS.y, 0.5) : new THREE.Vector3(0.38, 1.12 + PS.y, 0.05);
      const wp = local.applyAxisAngle(new THREE.Vector3(0, 1, 0), h).add(new THREE.Vector3(PS.pos.x, 0, PS.pos.z));
      camera.position.copy(wp);
      const look = S.tmp.set(Math.sin(h), robot ? -0.08 : -0.02, Math.cos(h)).multiplyScalar(10).add(wp);
      camera.lookAt(look);
      camera.rotateZ(-rt.roll * 0.6);
    } else {
      const velDir = speed > 3 ? Math.atan2(PS.vel.x, PS.vel.y) : PS.heading;
      let d = THREE.MathUtils.lerp(7.2, 13, tRob);
      let h = THREE.MathUtils.lerp(2.3, 6.2, tRob);
      let yawCam = THREE.MathUtils.lerp(PS.heading, velDir, 0.45);
      if (mode === "cinematic") {
        yawCam = PS.heading + Math.PI * 0.75 + Math.sin(time * 0.15) * 0.6;
        d *= 1.1;
        h = h * 0.45 + 0.4;
      }
      const target = S.tmp.set(PS.pos.x - Math.sin(yawCam) * d, h + PS.y * 0.7, PS.pos.z - Math.cos(yawCam) * d);
      if (camSnap) {
        S.camPos.copy(target);
        camSnap = false;
      }
      S.camPos.lerp(target, 1 - Math.exp(-dt * (mode === "cinematic" ? 2 : 5)));
      camera.position.copy(S.camPos);
      if (rt.shake > 0.0005) {
        camera.position.x += Math.sin(time * 47) * rt.shake;
        camera.position.y += Math.sin(time * 59) * rt.shake;
        rt.shake *= Math.exp(-dt * 4);
      }
      const lookT = S.tmp2.set(PS.pos.x + Math.sin(PS.heading) * 3, THREE.MathUtils.lerp(0.9, 3.6, tRob) + PS.y, PS.pos.z + Math.cos(PS.heading) * 3);
      S.camLook.lerp(lookT, 1 - Math.exp(-dt * 8));
      camera.lookAt(S.camLook);
    }
    const fovT = 60 + Math.min(18, speed * 0.2) + (PS.boost < 0.98 && keys.ShiftLeft && !robot ? 6 : 0);
    camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 3));
    camera.updateProjectionMatrix();
  }

  // Keys: transform, camera, lights, talk, engine note, reset
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const g = useGame.getState();
      if (g.paused || g.replay) return;
      if (e.code === "KeyT" && !PS.frozen) useExperience.getState().requestTransform("quick");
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
      if (e.code === "KeyR" && g.phase !== "countdown") {
        // reset: back onto the nearest road, facing along it
        const x = Math.round(PS.pos.x / 64) * 64;
        const z = Math.round(PS.pos.z / 64) * 64;
        const alongX = Math.abs(PS.pos.x - x) > Math.abs(PS.pos.z - z);
        PS.teleport(alongX ? PS.pos.x : x, alongX ? z : PS.pos.z, alongX ? Math.PI / 2 : 0);
        flash("RESET");
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  return (
    <>
      <group ref={group}>
        <Machine />
      </group>
      <primitive object={smoke.group} />
      <primitive object={fx.group} />
    </>
  );
}

const fixedCam = new THREE.Vector3();

function bankDrift(S: { driftTimer: number }, announce: boolean) {
  const pts = Math.round(tele.drift);
  tele.score += pts;
  tele.driftBanked += pts;
  if (announce && pts > 50) {
    flash(`DRIFT +${pts.toLocaleString()}${tele.combo > 1 ? `  ×${tele.combo}` : ""}`);
    if (pts > 3000) useGame.getState().addCash(Math.round(pts / 20), 0);
  }
  tele.drift = 0;
  tele.combo = 1;
  S.driftTimer = 0;
}

// ---------------------------------------------------------------------------
// Robot weapons
// ---------------------------------------------------------------------------
function fireWeapon(weapon: WeaponId, fx: ReturnType<typeof useWeaponFx>) {
  rt.strike = 0;
  const impactAt = weapon === "cannon" ? 300 : weapon === "blade" ? 380 : weapon === "shield" ? 450 : 520;
  audio.speak("strike");
  setTimeout(() => {
    strike.id++;
    strike.x = PS.pos.x;
    strike.z = PS.pos.z;
    strike.heading = PS.heading;
    strike.weapon = weapon;
    tele.strikes++;
    rumble(0.9, 260);
    if (weapon === "cannon") {
      audio.laser();
      rt.shake = 0.06;
    } else if (weapon === "blade") {
      audio.slash();
      rt.shake = 0.05;
    } else if (weapon === "shield") {
      audio.pulseBlast();
      rt.shake = 0.12;
    } else {
      audio.boom();
      rt.shake = 0.1;
    }
    fx.fire(weapon);
  }, impactAt);
}

function useWeaponFx() {
  return useMemo(() => {
    const group = new THREE.Group();
    const red = new THREE.Color(4, 0.2, 0.3);
    const mk = (geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: red, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      m.visible = false;
      group.add(m);
      return m;
    };
    const ring = mk(new THREE.RingGeometry(0.8, 1, 64).rotateX(-Math.PI / 2));
    const arc = mk(new THREE.RingGeometry(0.7, 1, 48, 1, -Math.PI * 0.6, Math.PI * 1.2).rotateX(-Math.PI / 2));
    const beam = mk(new THREE.CylinderGeometry(0.35, 0.35, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5));
    const sphere = mk(new THREE.SphereGeometry(1, 32, 16));
    const st = { t: -1, kind: "fists" as WeaponId };
    return {
      group,
      fire(kind: WeaponId) {
        st.t = 0;
        st.kind = kind;
        const h = PS.heading;
        const fx = PS.pos.x + Math.sin(h) * 2;
        const fz = PS.pos.z + Math.cos(h) * 2;
        [ring, arc, beam, sphere].forEach((m) => (m.visible = false));
        if (kind === "fists") {
          ring.visible = true;
          ring.position.set(fx, 0.1 + PS.y, fz);
        } else if (kind === "blade") {
          arc.visible = true;
          arc.position.set(PS.pos.x, 2.2 + PS.y, PS.pos.z);
          arc.rotation.y = h + Math.PI / 2;
        } else if (kind === "cannon") {
          beam.visible = true;
          beam.position.set(PS.pos.x + Math.cos(h) * -1.5 + Math.sin(h) * 1.2, 2.6 + PS.y, PS.pos.z - Math.sin(h) * -1.5 + Math.cos(h) * 1.2);
          beam.rotation.set(0, h, 0);
        } else {
          sphere.visible = true;
          sphere.position.set(PS.pos.x, 2 + PS.y, PS.pos.z);
        }
      },
      update(dt: number) {
        if (st.t < 0) return;
        st.t += dt;
        const t = st.t;
        const fade = Math.max(0, 1 - t / 0.7);
        if (st.kind === "fists") {
          const s = 1 + t * 40;
          ring.scale.set(s, s, s);
          (ring.material as THREE.MeshBasicMaterial).opacity = fade;
        } else if (st.kind === "blade") {
          const s = 2 + t * 30;
          arc.scale.set(s, s, s);
          (arc.material as THREE.MeshBasicMaterial).opacity = fade;
        } else if (st.kind === "cannon") {
          beam.scale.set(Math.max(0.05, 1 - t * 1.5), Math.max(0.05, 1 - t * 1.5), Math.min(55, t * 400));
          (beam.material as THREE.MeshBasicMaterial).opacity = fade;
        } else {
          const s = 1 + t * 22;
          sphere.scale.set(s, s * 0.6, s);
          (sphere.material as THREE.MeshBasicMaterial).opacity = fade * 0.5;
        }
        if (t > 0.7) {
          st.t = -1;
          [ring, arc, beam, sphere].forEach((m) => (m.visible = false));
        }
      },
    };
  }, []);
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
          p.s.position.set(bx, 0.35 + PS.y, bz);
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

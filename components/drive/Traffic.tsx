"use client";
// City traffic + police. Traffic follows lanes on the road grid and turns at
// intersections; police chase the player through the grid when there's heat.
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { audio } from "@/lib/audio";
import { rumble } from "@/lib/gamepad";
import { rt, useExperience } from "@/stores/experienceStore";
import { BLOCK, HALF, collideWorld, inTunnel, type WorldData } from "./world";
import { PS } from "./Player";
import { flash, tele } from "./driveState";
import { useGame } from "./game";

const TRAFFIC = 44;
const POLICE_MAX = 6;
const TOTAL = TRAFFIC + POLICE_MAX;

interface Car {
  police: boolean;
  active: boolean;
  axis: 0 | 1; // 0: driving along z on road x = line*BLOCK; 1: along x on road z = line*BLOCK
  line: number;
  s: number;
  dir: 1 | -1;
  nextK: number;
  speed: number;
  cruise: number;
  x: number;
  z: number;
  h: number;
  hit: number; // knocked-out timer
  spin: number;
  vel: THREE.Vector2; // police free-steering velocity
  pos: THREE.Vector3;
  wp: { i: number; j: number } | null;
  stuck: number;
  color: THREE.Color;
}

const laneOff = (k: number) => (Math.abs(k) === HALF ? 6.5 : 4);
const PALETTE = ["#d4d6da", "#1a1c22", "#5a5f69", "#7a1018", "#1e3f7a", "#c79a2a", "#2a6a4a", "#e8eaee", "#3a3d45"].map((c) => new THREE.Color(c));

/** Shared with the minimap. */
export const trafficView: { x: number; z: number; police: boolean; active: boolean }[] = [];
export const heatState = { evade: 0, bustT: 0, nearest: Infinity };

function rnd(a: number, b: number) {
  return a + Math.random() * (b - a);
}

function place(c: Car) {
  const off = laneOff(c.line);
  if (c.axis === 0) {
    c.x = c.line * BLOCK - c.dir * off;
    c.z = c.s;
    c.h = c.dir > 0 ? 0 : Math.PI;
  } else {
    c.x = c.s;
    c.z = c.line * BLOCK + c.dir * off;
    c.h = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
}

function spawnTraffic(c: Car, nearPlayer: boolean) {
  c.axis = Math.random() < 0.5 ? 0 : 1;
  c.line = Math.floor(rnd(-HALF, HALF + 1));
  c.dir = Math.random() < 0.5 ? 1 : -1;
  const center = nearPlayer ? (c.axis === 0 ? PS.pos.z : PS.pos.x) : 0;
  const spread = nearPlayer ? 260 : HALF * BLOCK;
  c.s = THREE.MathUtils.clamp(center + rnd(-spread, spread), -HALF * BLOCK + 4, HALF * BLOCK - 4);
  c.nextK = c.dir > 0 ? Math.ceil(c.s / BLOCK + 0.001) : Math.floor(c.s / BLOCK - 0.001);
  c.cruise = Math.abs(c.line) === HALF ? rnd(24, 32) : rnd(12, 18);
  c.speed = c.cruise;
  c.hit = 0;
  c.active = true;
  c.color.copy(PALETTE[Math.floor(Math.random() * PALETTE.length)]);
  place(c);
}

function carGeometries() {
  const body = new THREE.BoxGeometry(1.9, 0.7, 4.3).translate(0, 0.55, 0);
  const cabin = new THREE.BoxGeometry(1.6, 0.55, 2.1).translate(0, 1.17, -0.25);
  const head = new THREE.BoxGeometry(1.6, 0.1, 0.05).translate(0, 0.66, 2.16);
  const tail = new THREE.BoxGeometry(1.7, 0.1, 0.05).translate(0, 0.7, -2.16);
  const bar = new THREE.BoxGeometry(1.1, 0.16, 0.34).translate(0, 1.52, -0.25);
  const skirt = new THREE.BoxGeometry(1.95, 0.32, 3.6).translate(0, 0.28, 0);
  return { body, cabin, head, tail, bar, skirt };
}

export function Traffic({ world }: { world: WorldData }) {
  const meshes = useMemo(() => {
    const g = carGeometries();
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.InstancedMesh(geo, mat, TOTAL);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return m;
    };
    const body = mk(g.body, new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.35 }));
    const cabin = mk(g.cabin, new THREE.MeshStandardMaterial({ color: "#07080b", metalness: 0.5, roughness: 0.1 }));
    const head = mk(g.head, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.9, 2.6), toneMapped: false }));
    const tail = mk(g.tail, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.05, 0.1), toneMapped: false }));
    const bar = mk(g.bar, new THREE.MeshBasicMaterial({ toneMapped: false }));
    const skirt = mk(g.skirt, new THREE.MeshStandardMaterial({ color: "#050506", roughness: 0.8 }));
    return { body, cabin, head, tail, bar, skirt, all: [body, cabin, head, tail, bar, skirt] };
  }, []);

  const cars = useMemo<Car[]>(() => {
    const out: Car[] = [];
    for (let i = 0; i < TOTAL; i++) {
      const c: Car = { police: i >= TRAFFIC, active: false, axis: 0, line: 0, s: 0, dir: 1, nextK: 0, speed: 0, cruise: 0, x: 0, z: 0, h: 0, hit: 0, spin: 0, vel: new THREE.Vector2(), pos: new THREE.Vector3(), wp: null, stuck: 0, color: new THREE.Color() };
      if (!c.police) spawnTraffic(c, false);
      out.push(c);
      trafficView.push({ x: c.x, z: c.z, police: c.police, active: c.active });
    }
    return out;
  }, []);

  const tmpM = useMemo(() => new THREE.Matrix4(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const tmpP = useMemo(() => new THREE.Vector3(), []);
  const one = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const zero = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const Y = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const RED = useMemo(() => new THREE.Color(5, 0.1, 0.2), []);
  const BLUE = useMemo(() => new THREE.Color(0.2, 0.6, 6), []);
  const POLICE_COL = useMemo(() => new THREE.Color("#e8eaee"), []);
  const sirenLevel = useRef(0);

  useFrame(({ clock }, rawDt) => {
    const game = useGame.getState();
    if (game.paused || game.mapOpen || game.replay) return;
    const dt = Math.min(rawDt, 0.05) * rt.timeScale;
    const time = clock.elapsedTime;
    const st = useExperience.getState();
    const robot = st.mode === "robot";
    const missionActive = game.phase === "active" || game.phase === "countdown";
    const heatAllowed = !missionActive || game.mission?.type === "escape";
    let heat = game.heat;
    const wantPolice = Math.min(POLICE_MAX, Math.ceil(Math.floor(heat) * 2));

    // spawn / despawn police
    let activePolice = 0;
    for (const c of cars) if (c.police && c.active) activePolice++;
    if (activePolice < wantPolice) {
      const c = cars.find((x) => x.police && !x.active);
      if (c) spawnPolice(c);
    }

    heatState.nearest = Infinity;
    for (let idx = 0; idx < cars.length; idx++) {
      const c = cars[idx];
      if (!c.active) {
        hide(idx);
        continue;
      }
      const dxp = c.x - PS.pos.x;
      const dzp = c.z - PS.pos.z;
      const dist = Math.hypot(dxp, dzp);

      if (c.police) {
        if (heat < 1 && dist > 160) {
          c.active = false;
          hide(idx);
          continue;
        }
        heatState.nearest = Math.min(heatState.nearest, dist);
        drivePolice(c, dt, dist, heat >= 1);
      } else {
        // recycle traffic that is far away
        if (dist > 380) {
          spawnTraffic(c, true);
          // never pop in right next to the player
          if (Math.hypot(c.x - PS.pos.x, c.z - PS.pos.z) < 150) c.s += c.dir * -200;
          c.nextK = c.dir > 0 ? Math.ceil(c.s / BLOCK + 0.001) : Math.floor(c.s / BLOCK - 0.001);
        }
        driveTraffic(c, dt, idx);
      }

      // collision with the player
      const pr = robot ? 1.6 : 1.35;
      const cdx = PS.pos.x - c.x;
      const cdz = PS.pos.z - c.z;
      const cd = Math.hypot(cdx, cdz);
      if (cd < pr + 1.4 && PS.y < 1.6 && cd > 0.001) {
        const nx = cdx / cd,
          nz = cdz / cd;
        const pen = pr + 1.4 - cd;
        PS.pos.x += nx * pen * 0.7;
        PS.pos.z += nz * pen * 0.7;
        const cvx = c.police ? c.vel.x : Math.sin(c.h) * c.speed;
        const cvz = c.police ? c.vel.y : Math.cos(c.h) * c.speed;
        const rel = (PS.vel.x - cvx) * nx + (PS.vel.y - cvz) * nz;
        if (rel < 0) {
          PS.vel.x -= rel * nx * 1.2;
          PS.vel.y -= rel * nz * 1.2;
          PS.vel.multiplyScalar(0.8);
          const impact = -rel;
          if (impact > 5 && c.hit <= 0) {
            c.hit = 3;
            c.spin = (Math.random() - 0.5) * 8;
            audio.clank(Math.min(0.7, impact * 0.04));
            rt.shake = Math.min(0.15, impact * 0.008);
            rumble(0.7, 200);
            if (robot) {
              tele.score += 150;
              flash("SMASH +150");
            }
            if (heatAllowed) {
              heat = Math.min(3, heat + (c.police ? 0.6 : robot ? 0.5 : 0.35));
              if (Math.floor(heat) > Math.floor(game.heat)) flash(`WANTED ${"★".repeat(Math.floor(heat))}`);
            }
          }
        }
      }

      // write instance
      const bob = c.hit > 0 ? Math.sin(time * 20) * 0.05 : 0;
      tmpP.set(c.x, bob, c.z);
      tmpQ.setFromAxisAngle(Y, c.h);
      tmpM.compose(tmpP, tmpQ, one);
      for (const m of meshes.all) m.setMatrixAt(idx, tmpM);
      meshes.body.setColorAt(idx, c.police ? POLICE_COL : c.color);
      if (c.police) {
        const phase = Math.floor(time * 8 + idx) % 2;
        meshes.bar.setColorAt(idx, phase ? RED : BLUE);
      } else {
        tmpM.compose(tmpP, tmpQ, zero);
        meshes.bar.setMatrixAt(idx, tmpM);
      }
      trafficView[idx].x = c.x;
      trafficView[idx].z = c.z;
      trafficView[idx].active = true;
    }
    for (const m of meshes.all) m.instanceMatrix.needsUpdate = true;
    if (meshes.body.instanceColor) meshes.body.instanceColor.needsUpdate = true;
    if (meshes.bar.instanceColor) meshes.bar.instanceColor.needsUpdate = true;

    // ---------------- heat: evade / busted ----------------
    if (heat >= 1) {
      const seeRange = robot ? 45 : inTunnel(PS.pos.x, PS.pos.z) ? 30 : 130;
      if (heatState.nearest > seeRange) heatState.evade += dt * (robot ? 2.5 : 1);
      else heatState.evade = Math.max(0, heatState.evade - dt * 2);
      if (heatState.evade > 10) {
        const stars = Math.floor(heat);
        heat = 0;
        heatState.evade = 0;
        const bounty = stars * 400;
        if (game.phase !== "active") {
          flash(`YOU LOST THEM  +$${bounty}`);
          game.addCash(bounty);
          audio.cash();
        }
      }
      if (heatState.nearest < 8 && tele.speed < 3 && !robot) heatState.bustT += dt;
      else heatState.bustT = Math.max(0, heatState.bustT - dt);
      if (heatState.bustT > 3) {
        heatState.bustT = 0;
        heat = 0;
        useGame.setState((s) => ({ busted: s.busted + 1 }));
        if (game.phase !== "active") {
          flash("BUSTED  −$500");
          game.addCash(-500, 0);
          audio.fail();
        }
        for (const c of cars) if (c.police) c.hit = 4;
      }
    } else {
      heatState.evade = 0;
      heatState.bustT = 0;
      // heat cools down slowly below one star
      heat = Math.max(0, heat - dt * 0.02);
    }
    if (heat !== game.heat) useGame.setState({ heat });

    // siren
    const lvl = heat >= 1 && Number.isFinite(heatState.nearest) ? Math.max(0, 1 - heatState.nearest / 200) : 0;
    if (Math.abs(lvl - sirenLevel.current) > 0.05 || (lvl === 0 && sirenLevel.current !== 0)) {
      sirenLevel.current = lvl;
      audio.setSiren(lvl);
    }
  });

  function hide(idx: number) {
    tmpM.makeScale(0, 0, 0);
    for (const m of meshes.all) m.setMatrixAt(idx, tmpM);
    trafficView[idx].active = false;
  }

  function driveTraffic(c: Car, dt: number, idx: number) {
    if (c.hit > 0) {
      c.hit -= dt;
      c.h += c.spin * dt;
      c.spin *= Math.exp(-dt * 2);
      return;
    }
    // brake for the player or a car ahead in the same lane
    let target = c.cruise;
    const fx = Math.sin(c.h),
      fz = Math.cos(c.h);
    const check = (ox: number, oz: number) => {
      const dx = ox - c.x,
        dz = oz - c.z;
      const ahead = dx * fx + dz * fz;
      const lat = Math.abs(dx * fz - dz * fx);
      if (ahead > 0 && ahead < 14 && lat < 2.4) target = Math.min(target, Math.max(0, (ahead - 5) * 1.5));
    };
    check(PS.pos.x, PS.pos.z);
    for (let j = 0; j < TRAFFIC; j++) if (j !== idx && cars[j].active) check(cars[j].x, cars[j].z);
    c.speed += (target - c.speed) * (1 - Math.exp(-dt * (target < c.speed ? 5 : 1.2)));
    c.s += c.dir * c.speed * dt;

    // intersection
    if ((c.s - c.nextK * BLOCK) * c.dir >= 0) {
      const k = c.nextK;
      const r = Math.random();
      const canStraight = Math.abs(k + c.dir) <= HALF;
      if (r < 0.55 && canStraight) {
        c.nextK = k + c.dir;
      } else {
        const oldLine = c.line;
        const newDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
        const dirOk = Math.abs(oldLine + newDir) <= HALF ? newDir : ((-newDir) as 1 | -1);
        c.axis = c.axis === 0 ? 1 : 0;
        c.line = k;
        c.s = oldLine * BLOCK;
        c.dir = dirOk;
        c.nextK = oldLine + dirOk;
        if (!canStraight && Math.abs(c.nextK) > HALF) c.nextK = oldLine - dirOk;
      }
    }
    const px = c.x,
      pz = c.z,
      ph = c.h;
    place(c);
    // smooth lane changes at turns
    const k = 1 - Math.exp(-dt * 6);
    c.x = px + (c.x - px) * k;
    c.z = pz + (c.z - pz) * k;
    const dh = Math.atan2(Math.sin(c.h - ph), Math.cos(c.h - ph));
    c.h = ph + dh * Math.min(1, dt * 8);
  }

  function spawnPolice(c: Car) {
    // somewhere on the grid ~150 m behind the player
    const back = PS.heading + Math.PI + (Math.random() - 0.5) * 1.2;
    const tx = THREE.MathUtils.clamp(PS.pos.x + Math.sin(back) * 150, -HALF * BLOCK, HALF * BLOCK);
    const tz = THREE.MathUtils.clamp(PS.pos.z + Math.cos(back) * 150, -HALF * BLOCK, HALF * BLOCK);
    const i = Math.round(tx / BLOCK),
      j = Math.round(tz / BLOCK);
    c.active = true;
    c.x = i * BLOCK;
    c.z = j * BLOCK;
    c.pos.set(c.x, 0, c.z);
    c.vel.set(0, 0);
    c.h = Math.atan2(PS.pos.x - c.x, PS.pos.z - c.z);
    c.wp = null;
    c.hit = 0;
    c.stuck = 0;
  }

  function drivePolice(c: Car, dt: number, dist: number, chasing: boolean) {
    if (c.hit > 0) {
      c.hit -= dt;
      c.h += c.spin * dt;
      c.spin *= Math.exp(-dt * 2);
      c.vel.multiplyScalar(Math.exp(-dt * 3));
      c.pos.x += c.vel.x * dt;
      c.pos.z += c.vel.y * dt;
      collideWorld(world, c.pos, c.vel, 1.4, 1.1);
      c.x = c.pos.x;
      c.z = c.pos.z;
      return;
    }
    let tx: number, tz: number;
    if (!chasing) {
      // drive away from the player
      tx = c.x + (c.x - PS.pos.x);
      tz = c.z + (c.z - PS.pos.z);
    } else if (dist < 55) {
      // direct pursuit with a little lead
      tx = PS.pos.x + PS.vel.x * 0.4;
      tz = PS.pos.z + PS.vel.y * 0.4;
    } else {
      // greedy route along the road grid toward the player
      if (!c.wp || Math.hypot(c.wp.i * BLOCK - c.x, c.wp.j * BLOCK - c.z) < 9) {
        const ci = Math.round(c.x / BLOCK),
          cj = Math.round(c.z / BLOCK);
        const pi = PS.pos.x / BLOCK,
          pj = PS.pos.z / BLOCK;
        const opts = [
          { i: ci + 1, j: cj },
          { i: ci - 1, j: cj },
          { i: ci, j: cj + 1 },
          { i: ci, j: cj - 1 },
        ].filter((o) => Math.abs(o.i) <= HALF && Math.abs(o.j) <= HALF);
        const atNode = Math.hypot(ci * BLOCK - c.x, cj * BLOCK - c.z) < 9;
        c.wp = atNode ? opts.sort((a, b) => Math.hypot(a.i - pi, a.j - pj) - Math.hypot(b.i - pi, b.j - pj))[0] : { i: ci, j: cj };
      }
      tx = c.wp.i * BLOCK;
      tz = c.wp.j * BLOCK;
    }
    const desired = Math.atan2(tx - c.x, tz - c.z);
    const dh = Math.atan2(Math.sin(desired - c.h), Math.cos(desired - c.h));
    c.h += THREE.MathUtils.clamp(dh, -2.6 * dt, 2.6 * dt);
    const cornering = Math.abs(dh) > 0.6;
    const top = chasing ? (dist < 25 ? Math.max(20, tele.speed + 6) : 66) : 30;
    const sp = c.vel.length();
    const want = cornering ? Math.min(top, 22) : top;
    const ns = sp + THREE.MathUtils.clamp(want - sp, -30 * dt, 20 * dt);
    c.vel.set(Math.sin(c.h) * ns, Math.cos(c.h) * ns);
    c.pos.set(c.x + c.vel.x * dt, 0, c.z + c.vel.y * dt);
    collideWorld(world, c.pos, c.vel, 1.4, 1.05);
    c.x = c.pos.x;
    c.z = c.pos.z;
    // unstick
    if (c.vel.length() < 3) c.stuck += dt;
    else c.stuck = 0;
    if (c.stuck > 2) {
      c.stuck = 0;
      c.wp = null;
      const n = { i: Math.round(c.x / BLOCK), j: Math.round(c.z / BLOCK) };
      c.x = n.i * BLOCK;
      c.z = n.j * BLOCK;
    }
  }

  return (
    <>
      {meshes.all.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  );
}

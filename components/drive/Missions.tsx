"use client";
// Mission director + mission world: start markers, checkpoints, AI rivals,
// ghost racers, energy cores, security drones and per-mission rules.
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { audio } from "@/lib/audio";
import { rumble } from "@/lib/gamepad";
import { rt, useExperience } from "@/stores/experienceStore";
import { BLOCK, HALF, ROAD, RING_W, type WorldData } from "./world";
import { PS, strike } from "./Player";
import { flash, keys, tele } from "./driveState";
import { GHOST_HZ, MISSIONS, TYPE_COLOR, encodeGhost, fmtTime, isUnlocked, live, useGame, type GhostSample, type Medal, type MissionDef } from "./game";
import { heatState } from "./Traffic";

// ---------------------------------------------------------------------------
// Route geometry (checkpoints along road intersections)
// ---------------------------------------------------------------------------
export interface Route {
  pts: THREE.Vector2[]; // polyline (start node first)
  cum: number[]; // cumulative distance at each point
  total: number;
  cps: { p: THREE.Vector2; d: number; dir: number; r: number }[]; // checkpoints
}

export function buildRoute(m: MissionDef): Route | null {
  if (!m.route) return null;
  const laps = m.laps ?? 1;
  const nodes: THREE.Vector2[] = [];
  for (let l = 0; l < laps; l++)
    m.route.forEach(([i, j], k) => {
      if (l > 0 && k === 0) return;
      nodes.push(new THREE.Vector2(i * BLOCK, j * BLOCK));
    });
  const cum = [0];
  for (let k = 1; k < nodes.length; k++) cum.push(cum[k - 1] + nodes[k].distanceTo(nodes[k - 1]));
  const cps: Route["cps"] = [];
  for (let k = 1; k < nodes.length; k++) {
    const a = nodes[k - 1],
      b = nodes[k];
    const len = a.distanceTo(b);
    const pieces = Math.max(1, Math.ceil(len / 200));
    const dir = Math.atan2(b.x - a.x, b.y - a.y);
    const ring = Math.abs(a.x) === HALF * BLOCK && Math.abs(b.x) === HALF * BLOCK ? true : Math.abs(a.y) === HALF * BLOCK && Math.abs(b.y) === HALF * BLOCK;
    for (let q = 1; q <= pieces; q++) {
      const t = q / pieces;
      cps.push({ p: a.clone().lerp(b, t), d: cum[k - 1] + len * t, dir, r: ring ? RING_W / 2 + 3 : ROAD / 2 + 4 });
    }
  }
  return { pts: nodes, cum, total: cum[cum.length - 1], cps };
}

/** Position + heading at distance d along the route (with rounded corners). */
function routePose(R: Route, d: number, lane: number, out: { x: number; z: number; h: number }) {
  const pts = R.pts;
  if (d <= 0) {
    const a = pts[0],
      b = pts[1];
    const h = Math.atan2(b.x - a.x, b.y - a.y);
    out.x = a.x + Math.sin(h) * d;
    out.z = a.y + Math.cos(h) * d;
    out.h = h;
  } else {
    let k = 1;
    while (k < pts.length - 1 && R.cum[k] < d) k++;
    const a = pts[k - 1],
      b = pts[k];
    const seg = R.cum[k] - R.cum[k - 1];
    const t = Math.min(1, (d - R.cum[k - 1]) / seg);
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.y + (b.y - a.y) * t;
    out.h = Math.atan2(b.x - a.x, b.y - a.y);
    // round the corner within 10 m of a node
    const C = 10;
    const toEnd = R.cum[k] - d;
    if (toEnd < C && k < pts.length - 1) {
      const c = pts[k + 1];
      const h2 = Math.atan2(c.x - b.x, c.y - b.y);
      const u = 1 - toEnd / C; // 0..1 approaching the node
      const dh = Math.atan2(Math.sin(h2 - out.h), Math.cos(h2 - out.h));
      out.h += dh * u * 0.5;
    }
    const fromStart = d - R.cum[k - 1];
    if (fromStart < C && k > 1) {
      const p0 = pts[k - 2];
      const h0 = Math.atan2(a.x - p0.x, a.y - p0.y);
      const u = 1 - fromStart / C;
      const dh = Math.atan2(Math.sin(h0 - out.h), Math.cos(h0 - out.h));
      out.h += dh * u * 0.5;
    }
  }
  out.x += -Math.cos(out.h) * lane;
  out.z += Math.sin(out.h) * lane;
}

/** Shared state for HUD / minimap. */
export const mission = {
  route: null as Route | null,
  near: null as string | null,
  rivals: [] as { name: string; color: string; x: number; z: number; h: number; d: number; v: number; finished: number; lane: number; speed: number }[],
  playerD: 0,
  drones: [] as { x: number; z: number; alive: boolean }[],
  cores: [] as { x: number; z: number; taken: boolean }[],
  ghost: null as { samples: GhostSample[]; name: string } | null,
  startHeat: 0,
  startBusted: 0,
  base: 0, // counter value at mission start
};

function medalFor(m: MissionDef, v: number): Medal {
  const [g, s, b] = m.medals;
  if (m.lowerIsBetter) return v <= g ? "gold" : v <= s ? "silver" : v <= b ? "bronze" : null;
  return v >= g ? "gold" : v >= s ? "silver" : v >= b ? "bronze" : null;
}

// free-roam collectibles
function freeCores(): { x: number; z: number; taken: boolean }[] {
  const out: { x: number; z: number; taken: boolean }[] = [];
  let seed = 13;
  const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  while (out.length < 20) {
    const k = Math.floor(r() * (2 * HALF - 1)) - (HALF - 1);
    const s = (r() - 0.5) * 2 * (HALF * BLOCK - 20);
    const v = r() < 0.5 ? { x: k * BLOCK, z: s } : { x: s, z: k * BLOCK };
    if (Math.hypot(v.x, v.z) < 40) continue;
    if (out.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < 70)) continue;
    out.push({ ...v, taken: false });
  }
  return out;
}

function scatter(area: { x: number; z: number; r: number }, n: number, minGap: number) {
  const out: { x: number; z: number }[] = [];
  let tries = 0;
  while (out.length < n && tries++ < 2000) {
    // snap to the nearest street line so targets are reachable
    let x = area.x + (Math.random() - 0.5) * 2 * area.r;
    let z = area.z + (Math.random() - 0.5) * 2 * area.r;
    if (Math.random() < 0.5) x = Math.round(x / BLOCK) * BLOCK + (Math.random() - 0.5) * 8;
    else z = Math.round(z / BLOCK) * BLOCK + (Math.random() - 0.5) * 8;
    if (Math.abs(x) > HALF * BLOCK || Math.abs(z) > HALF * BLOCK) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < minGap)) continue;
    out.push({ x, z });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Director
// ---------------------------------------------------------------------------
export function MissionDirector({ world }: { world: WorldData }) {
  void world;
  const freeCoreList = useMemo(freeCores, []);
  const countBeeps = useRef(new Set<number>());
  const ghostAcc = useRef(0);
  const phase = useGame((s) => s.phase);
  const active = useGame((s) => s.mission);

  // set up when a mission begins (countdown)
  useEffect(() => {
    const m = active;
    if (phase === "free" || !m) {
      mission.route = null;
      mission.rivals = [];
      mission.drones = mission.drones.filter(() => false);
      mission.cores = freeCoreList;
      mission.ghost = null;
      PS.frozen = false;
      tele.gpsX = NaN;
      return;
    }
    if (phase !== "countdown") return;
    const st = useExperience.getState();
    const R = buildRoute(m);
    mission.route = R;
    live.time = 0;
    live.countdown = 3.2;
    live.cp = 0;
    live.cpTotal = R?.cps.length ?? 0;
    live.lap = 1;
    live.progress = 0;
    live.position = 1;
    live.ghostRecord = [];
    countBeeps.current.clear();
    PS.teleport(m.start.x, m.start.z, m.start.heading);
    PS.frozen = true;
    tele.drift = 0;
    // vehicle form for driving missions
    if (!m.robot && st.mode === "robot" && !st.transforming) st.requestTransform("quick");
    mission.rivals = (m.rivals ?? []).map((r, i) => {
      const lanes = m.rivals!.length === 1 ? [3.5] : [-3.5, 3.5, 0];
      const ds = m.rivals!.length === 1 ? [-(18 - 4)] : [-14, -14, -32];
      return { name: r.name, color: r.color, x: 0, z: 0, h: 0, d: ds[i], v: 0, finished: 0, lane: lanes[i], speed: r.speed };
    });
    mission.cores = m.type === "cores" && m.area ? scatter(m.area, m.target ?? 8, 40).map((p) => ({ ...p, taken: false })) : [];
    mission.drones = m.type === "smash" && m.area ? scatter(m.area, m.target ?? 8, 18).map((p) => ({ ...p, alive: true })) : [];
    // ghost: friend's challenge first, otherwise your personal best
    const g = useGame.getState();
    if (g.challenge && g.challenge.mission === m.id) mission.ghost = { samples: g.challenge.ghost, name: g.challenge.name };
    else if (g.career.ghosts[m.id]) {
      import("./game").then(({ decodeGhost }) => (mission.ghost = { samples: decodeGhost(g.career.ghosts[m.id]), name: "Your best" }));
    } else mission.ghost = null;
    mission.base = m.type === "drift" ? tele.driftBanked : m.type === "donut" ? tele.donuts : m.type === "stunt" ? tele.airTotal : 0;
    if (m.type === "escape") {
      useGame.getState().setHeat(m.heat ?? 3);
      mission.startBusted = useGame.getState().busted;
    } else useGame.getState().setHeat(0);
  }, [phase, active, freeCoreList]);

  // ENTER near a marker opens the briefing
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Enter" && e.code !== "NumpadEnter") return;
      const g = useGame.getState();
      if (g.phase === "free" && mission.near) g.briefing(mission.near);
      else if (g.phase === "briefing") g.begin();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  useFrame((_, rawDt) => {
    const g = useGame.getState();
    if (g.paused || g.mapOpen || g.replay) return;
    const dt = Math.min(rawDt, 0.05) * rt.timeScale;
    const m = g.mission;

    // ---------------- free roam ----------------
    if (g.phase === "free" || g.phase === "briefing" || g.phase === "result") {
      let near: string | null = null;
      if (g.phase === "free")
        for (const mm of MISSIONS) {
          if (!isUnlocked(g.career, mm.id)) continue;
          if (Math.hypot(mm.start.x - PS.pos.x, mm.start.z - PS.pos.z) < 8) near = mm.id;
        }
      mission.near = near;
      collectCores(false);
      return;
    }
    if (!m) return;

    // ---------------- countdown ----------------
    if (g.phase === "countdown") {
      live.countdown -= Math.min(rawDt, 0.25);
      const n = Math.ceil(live.countdown);
      if (n <= 3 && n >= 1 && !countBeeps.current.has(n)) {
        countBeeps.current.add(n);
        audio.beep(false);
      }
      if (live.countdown <= 0) {
        audio.beep(true);
        PS.frozen = false;
        useGame.setState({ phase: "active" });
        flash("GO!");
        rumble(0.5, 200);
      }
      placeRivals(0);
      return;
    }

    // ---------------- active ----------------
    live.time += dt;
    const R = mission.route;
    const finish = (success: boolean, value: number, label: string, reason?: string, position?: number) => {
      const medal = success ? medalFor(m, value) : null;
      const ok = success && medal !== null;
      if (ok) audio.cash();
      else audio.fail();
      g.finish({ success: ok, medal, value, label, reward: ok ? Math.round(m.reward * (medal === "gold" ? 1.5 : medal === "silver" ? 1.2 : 1)) : 0, newBest: false, reason: ok ? undefined : reason ?? "Target missed", position }, ok && (m.type === "race" || m.type === "timetrial") ? encodeGhost(live.ghostRecord) : undefined);
      PS.frozen = false;
    };

    // ghost recording
    ghostAcc.current += dt;
    if (ghostAcc.current >= 1 / GHOST_HZ) {
      ghostAcc.current = 0;
      live.ghostRecord.push([PS.pos.x, PS.pos.z, PS.heading]);
    }

    if (R && (m.type === "race" || m.type === "timetrial")) {
      const cp = R.cps[live.cp];
      if (cp) {
        const dist = Math.hypot(PS.pos.x - cp.p.x, PS.pos.z - cp.p.y);
        tele.gpsX = cp.p.x;
        tele.gpsZ = cp.p.y;
        const prevD = live.cp > 0 ? R.cps[live.cp - 1].d : 0;
        mission.playerD = prevD + Math.max(0, cp.d - prevD - dist);
        if (dist < cp.r) {
          live.cp++;
          audio.chime();
          const lapLen = R.total / (m.laps ?? 1);
          live.lap = Math.min(m.laps ?? 1, 1 + Math.floor((cp.d + 1) / lapLen));
          if (live.cp >= R.cps.length) {
            if (m.type === "timetrial") finish(true, live.time, fmtTime(live.time));
            else {
              const pos = 1 + mission.rivals.filter((r) => r.finished > 0).length;
              finish(pos <= 3 && medalFor(m, pos) !== null, pos, `${pos}${["st", "nd", "rd"][pos - 1] ?? "th"} · ${fmtTime(live.time)}`, "Beaten to the line", pos);
            }
            return;
          }
        }
      }
      if (m.type === "timetrial" && m.time && live.time > m.time) return finish(false, live.time, fmtTime(live.time), "Out of time");
      if (m.type === "race") {
        placeRivals(dt);
        live.position = 1 + mission.rivals.filter((r) => r.finished > 0 || r.d > mission.playerD).length;
        if (mission.rivals.length && mission.rivals.every((r) => r.finished > 0)) return finish(false, mission.rivals.length + 1, "DNF", "Every rival finished ahead of you");
      }
      return;
    }

    const left = (m.time ?? 999) - live.time;
    switch (m.type) {
      case "drift": {
        live.progress = tele.driftBanked - mission.base + tele.drift;
        if (live.progress >= m.medals[0]) return finish(true, Math.round(live.progress), Math.round(live.progress).toLocaleString() + " pts");
        if (left <= 0) {
          const v = Math.round(live.progress);
          return finish(v >= m.medals[2], v, v.toLocaleString() + " pts");
        }
        break;
      }
      case "donut": {
        live.progress = tele.donuts - mission.base;
        if (live.progress >= m.medals[0]) return finish(true, live.progress, `${live.progress} donuts`);
        if (left <= 0) return finish(live.progress >= m.medals[2], live.progress, `${live.progress} donuts`);
        break;
      }
      case "stunt": {
        live.progress = tele.airTotal - mission.base + tele.air;
        if (live.progress >= m.medals[0]) return finish(true, +live.progress.toFixed(2), `${live.progress.toFixed(2)}s air`);
        if (left <= 0) return finish(live.progress >= m.medals[2], +live.progress.toFixed(2), `${live.progress.toFixed(2)}s air`);
        break;
      }
      case "escape": {
        live.progress = heatState.evade;
        if (g.busted !== mission.startBusted) return finish(false, live.time, "BUSTED", "The police got you");
        if (g.heat < 1) return finish(true, live.time, fmtTime(live.time));
        if (left <= 0) return finish(false, live.time, fmtTime(live.time), "Out of time");
        break;
      }
      case "smash": {
        live.progress = mission.drones.filter((d) => !d.alive).length;
        const next = nearest(mission.drones.filter((d) => d.alive));
        if (next) {
          tele.gpsX = next.x;
          tele.gpsZ = next.z;
        }
        if (live.progress >= (m.target ?? 8)) return finish(true, live.time, fmtTime(live.time));
        if (left <= 0) return finish(false, live.time, fmtTime(live.time), "Out of time");
        break;
      }
      case "cores": {
        collectCores(true);
        live.progress = mission.cores.filter((c) => c.taken).length;
        const next = nearest(mission.cores.filter((c) => !c.taken));
        if (next) {
          tele.gpsX = next.x;
          tele.gpsZ = next.z;
        }
        if (live.progress >= (m.target ?? 8)) return finish(true, live.time, fmtTime(live.time));
        if (left <= 0) return finish(false, live.time, fmtTime(live.time), "Out of time");
        break;
      }
    }
  });

  function nearest<T extends { x: number; z: number }>(list: T[]) {
    let best: T | null = null;
    let bd = Infinity;
    for (const p of list) {
      const d = Math.hypot(p.x - PS.pos.x, p.z - PS.pos.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  function collectCores(missionMode: boolean) {
    const reach = useExperience.getState().mode === "robot" ? 5 : 4.5;
    for (const c of mission.cores) {
      if (c.taken) continue;
      if (Math.hypot(c.x - PS.pos.x, c.z - PS.pos.z) < reach && PS.y < 4) {
        c.taken = true;
        audio.charge(0.5);
        audio.clank(0.3);
        rumble(0.4, 120);
        if (missionMode) flash("CORE SECURED");
        else {
          tele.score += 1000;
          const n = mission.cores.filter((x) => x.taken).length;
          useGame.getState().addCash(n === mission.cores.length ? 2500 : 150);
          flash(n === mission.cores.length ? "ALL 20 CORES FOUND  +$2,500" : `CORE ${n}/${mission.cores.length}  +$150`);
        }
      }
    }
  }

  function placeRivals(dt: number) {
    const R = mission.route;
    if (!R) return;
    const pose = { x: 0, z: 0, h: 0 };
    for (const r of mission.rivals) {
      if (dt > 0 && !r.finished) {
        // corner speed: slow down for upcoming turns
        let k = 1;
        while (k < R.pts.length - 1 && R.cum[k] < r.d) k++;
        let allowed = r.speed;
        if (k < R.pts.length - 1) {
          const a = R.pts[k - 1],
            b = R.pts[k],
            c = R.pts[k + 1];
          const h1 = Math.atan2(b.x - a.x, b.y - a.y);
          const h2 = Math.atan2(c.x - b.x, c.y - b.y);
          const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
          const vc = THREE.MathUtils.lerp(r.speed, 17, Math.min(1, turn / (Math.PI / 2)));
          const toNode = Math.max(0, R.cum[k] - r.d);
          allowed = Math.min(r.speed, Math.sqrt(vc * vc + 2 * 16 * toNode));
        }
        // rubber band
        const diff = mission.playerD - r.d;
        const band = diff > 50 ? 1 + Math.min(0.2, (diff - 50) / 500) : diff < -90 ? 1 - Math.min(0.15, (-diff - 90) / 700) : 1;
        const want = allowed * band;
        r.v += THREE.MathUtils.clamp(want - r.v, -24 * dt, 13 * dt);
        r.d += r.v * dt;
        if (r.d >= R.total) {
          r.finished = live.time;
          r.d = R.total;
        }
      }
      routePose(R, r.d, r.lane, pose);
      r.x = pose.x;
      r.z = pose.z;
      r.h = pose.h;
      // bump the player
      const dx = PS.pos.x - r.x,
        dz = PS.pos.z - r.z;
      const dd = Math.hypot(dx, dz);
      if (dd < 2.7 && dd > 0.01 && PS.y < 1.5) {
        const nx = dx / dd,
          nz = dz / dd;
        PS.pos.x += nx * (2.7 - dd);
        PS.pos.z += nz * (2.7 - dd);
        const rel = PS.vel.x * nx + PS.vel.y * nz;
        if (rel < 0) {
          PS.vel.x -= rel * nx * 1.3;
          PS.vel.y -= rel * nz * 1.3;
        }
        if (Math.abs(rel) > 6) audio.clank(0.3);
      }
    }
  }

  return (
    <>
      <MissionMarkers />
      <Checkpoints />
      <RivalCars />
      <Ghost />
      <Cores />
      <Drones />
    </>
  );
}

// ---------------------------------------------------------------------------
// Visuals
// ---------------------------------------------------------------------------
function MissionMarkers() {
  const phase = useGame((s) => s.phase);
  const career = useGame((s) => s.career);
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    group.current?.children.forEach((c, i) => {
      c.rotation.y = clock.elapsedTime * 0.8 + i;
      const s = 1 + Math.sin(clock.elapsedTime * 2 + i) * 0.06;
      c.scale.set(s, 1, s);
    });
  });
  if (phase !== "free") return null;
  return (
    <group ref={group}>
      {MISSIONS.filter((m) => isUnlocked(career, m.id)).map((m) => {
        const col = new THREE.Color(TYPE_COLOR[m.type]).multiplyScalar(2);
        const done = !!career.medals[m.id];
        return (
          <group key={m.id} position={[m.start.x, 0, m.start.z]}>
            <mesh position-y={14}>
              <cylinderGeometry args={[2.2, 2.6, 28, 24, 1, true]} />
              <meshBasicMaterial color={col} transparent opacity={done ? 0.06 : 0.12} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </mesh>
            <mesh rotation-x={-Math.PI / 2} position-y={0.05}>
              <ringGeometry args={[5.6, 6.2, 48]} />
              <meshBasicMaterial color={col} toneMapped={false} transparent opacity={0.9} />
            </mesh>
            <mesh position-y={3.2}>
              <octahedronGeometry args={[0.9, 0]} />
              <meshBasicMaterial color={col} toneMapped={false} wireframe={done} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function Checkpoints() {
  const phase = useGame((s) => s.phase);
  const g1 = useRef<THREE.Group>(null);
  const g2 = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const R = mission.route;
    const show = (g: THREE.Group | null, idx: number, main: boolean) => {
      if (!g) return;
      const cp = R?.cps[idx];
      g.visible = !!cp && (phase === "active" || phase === "countdown");
      if (!cp) return;
      g.position.set(cp.p.x, 0, cp.p.y);
      g.rotation.y = cp.dir;
      const s = (cp.r / 10) * (main ? 1 : 0.7);
      g.scale.setScalar(s * (main ? 1 + Math.sin(clock.elapsedTime * 4) * 0.03 : 1));
    };
    show(g1.current, live.cp, true);
    show(g2.current, live.cp + 1, false);
  });
  const gate = (opacity: number) => (
    <>
      <mesh position-y={6}>
        <torusGeometry args={[9.5, 0.3, 8, 48, Math.PI]} />
        <meshBasicMaterial color={[4, 0.15, 0.3]} toneMapped={false} transparent opacity={opacity} />
      </mesh>
      <mesh position-y={0.06} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[19, 1.2]} />
        <meshBasicMaterial color={[3, 0.1, 0.2]} toneMapped={false} transparent opacity={opacity} />
      </mesh>
      <mesh position-y={30}>
        <cylinderGeometry args={[0.6, 0.6, 60, 8, 1, true]} />
        <meshBasicMaterial color={[3, 0.2, 0.3]} transparent opacity={0.18 * opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
    </>
  );
  return (
    <>
      <group ref={g1} visible={false}>
        {gate(1)}
      </group>
      <group ref={g2} visible={false}>
        {gate(0.35)}
      </group>
    </>
  );
}

function nameSprite(text: string, color: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgba(5,5,7,0.7)";
  ctx.fillRect(0, 8, 256, 48);
  ctx.fillStyle = color;
  ctx.fillRect(0, 8, 6, 48);
  ctx.font = "bold 28px sans-serif";
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 130, 33, 236);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(4, 1, 1);
  s.position.y = 3;
  s.renderOrder = 10;
  return s;
}

function rivalCar(color: string, ghost = false) {
  const g = new THREE.Group();
  const mat = ghost
    ? new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false })
    : new THREE.MeshStandardMaterial({ color: "#0d0e12", metalness: 0.8, roughness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.62, 4.6).translate(0, 0.55, 0), mat);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.5, 2.2).translate(0, 1.1, -0.3), ghost ? mat : new THREE.MeshStandardMaterial({ color: "#050608", roughness: 0.1, metalness: 0.5 }));
  g.add(body, cabin);
  if (!ghost) {
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3), toneMapped: false });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 4.62).translate(0, 0.87, 0), glow);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.05).translate(0, 0.68, 2.31), glow);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.05).translate(0, 0.72, -2.31), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.1, 0.15), toneMapped: false }));
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(stripe, head, tail, under);
  }
  return g;
}

function RivalCars() {
  const phase = useGame((s) => s.phase);
  const m = useGame((s) => s.mission);
  const cars = useMemo(() => {
    if (!m?.rivals || (phase !== "countdown" && phase !== "active")) return [];
    return m.rivals.map((r) => {
      const g = rivalCar(r.color);
      g.add(nameSprite(r.name, r.color));
      return g;
    });
  }, [m, phase]);
  useFrame(() => {
    cars.forEach((g, i) => {
      const r = mission.rivals[i];
      if (!r) return;
      g.position.set(r.x, 0, r.z);
      g.rotation.y = r.h;
    });
  });
  return (
    <>
      {cars.map((g, i) => (
        <primitive key={i} object={g} />
      ))}
    </>
  );
}

function Ghost() {
  const phase = useGame((s) => s.phase);
  const car = useMemo(() => {
    const g = rivalCar("#9fd8ff", true);
    return g;
  }, []);
  const label = useRef<THREE.Sprite | null>(null);
  const lastName = useRef("");
  useFrame(() => {
    const gh = mission.ghost;
    const on = !!gh && gh.samples.length > 1 && phase === "active";
    car.visible = on;
    if (!on || !gh) return;
    if (gh.name !== lastName.current) {
      if (label.current) car.remove(label.current);
      label.current = nameSprite(`👻 ${gh.name}`, "#9fd8ff");
      car.add(label.current);
      lastName.current = gh.name;
    }
    const f = live.time * GHOST_HZ;
    const i = Math.min(gh.samples.length - 2, Math.floor(f));
    const t = Math.min(1, f - i);
    const a = gh.samples[i],
      b = gh.samples[i + 1];
    car.position.set(a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t);
    const dh = Math.atan2(Math.sin(b[2] - a[2]), Math.cos(b[2] - a[2]));
    car.rotation.y = a[2] + dh * t;
  });
  return <primitive object={car} />;
}

function Cores() {
  const MAX = 24;
  const meshes = useMemo(() => {
    const core = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.8, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.15, 0.3), toneMapped: false }), MAX);
    const ring = new THREE.InstancedMesh(new THREE.TorusGeometry(1.4, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2.4), toneMapped: false }), MAX);
    const beam = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.25, 0.25, 40, 6, 1, true).translate(0, 20, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.2), transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      MAX
    );
    [core, ring, beam].forEach((m) => (m.frustumCulled = false));
    return [core, ring, beam];
  }, []);
  const M = useMemo(() => new THREE.Matrix4(), []);
  const Q = useMemo(() => new THREE.Quaternion(), []);
  const E = useMemo(() => new THREE.Euler(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const list = mission.cores;
    for (let i = 0; i < MAX; i++) {
      const c = list[i];
      const on = c && !c.taken;
      const p = new THREE.Vector3(c?.x ?? 0, 2.2 + Math.sin(t * 2 + i) * 0.3, c?.z ?? 0);
      const s = on ? 1 : 0;
      Q.setFromEuler(E.set(0, t * 1.5 + i, 0));
      M.compose(p, Q, new THREE.Vector3(s, s, s));
      meshes[0].setMatrixAt(i, M);
      meshes[1].setMatrixAt(i, M);
      M.compose(new THREE.Vector3(p.x, 0, p.z), Q, new THREE.Vector3(s, s, s));
      meshes[2].setMatrixAt(i, M);
    }
    meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
  });
  return (
    <>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  );
}

// free-roam drone spots (respawn after a while)
const FREE_DRONES = [
  [448, -60], [520, 70], [600, -150], [-60, 70], [70, -70], [130, 190], [-200, -200], [-320, 60], [256, -420], [-130, 380],
];

function Drones() {
  const MAX = 24;
  const phase = useGame((s) => s.phase);
  const m = useGame((s) => s.mission);
  const free = useRef(FREE_DRONES.map(([x, z]) => ({ x, z, alive: true, dead: 0 })));
  const lastStrike = useRef(strike.id);
  const meshes = useMemo(() => {
    const body = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: "#1a1c22", metalness: 0.9, roughness: 0.25 }), MAX);
    const eye = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 12, 8).translate(0, 0, 0.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 4, 0.6), toneMapped: false }), MAX);
    const rotor = new THREE.InstancedMesh(new THREE.TorusGeometry(1.3, 0.06, 6, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 3, 0.8), toneMapped: false }), MAX);
    [body, eye, rotor].forEach((x) => (x.frustumCulled = false));
    return [body, eye, rotor];
  }, []);
  const boom = useExplosions();
  const M = useMemo(() => new THREE.Matrix4(), []);
  const Q = useMemo(() => new THREE.Quaternion(), []);

  useFrame(({ clock }, rawDt) => {
    const g = useGame.getState();
    if (g.paused || g.replay) return;
    const t = clock.elapsedTime;
    const dt = Math.min(rawDt, 0.05);
    const missionDrones = (phase === "active" || phase === "countdown") && m?.type === "smash";
    const list: { x: number; z: number; alive: boolean; dead?: number }[] = missionDrones ? mission.drones : phase === "free" ? free.current : [];
    // respawn free drones
    if (!missionDrones)
      for (const d of free.current)
        if (!d.alive) {
          d.dead += dt;
          if (d.dead > 60) {
            d.alive = true;
            d.dead = 0;
          }
        }
    // strike hits
    if (strike.id !== lastStrike.current) {
      lastStrike.current = strike.id;
      let kills = 0;
      list.forEach((d, i) => {
        if (!d.alive) return;
        const p = dronePos(d, i, t);
        const dx = p.x - strike.x,
          dz = p.z - strike.z;
        const dist = Math.hypot(dx, dz);
        const fx = Math.sin(strike.heading),
          fz = Math.cos(strike.heading);
        const along = dx * fx + dz * fz;
        const ang = Math.acos(Math.max(-1, Math.min(1, along / Math.max(dist, 0.001))));
        let hit = false;
        if (strike.weapon === "cannon") hit = along > 0 && along < 55 && Math.abs(dx * fz - dz * fx) < 3.2;
        else if (strike.weapon === "blade") hit = dist < 11 && ang < 1.9;
        else if (strike.weapon === "shield") hit = dist < 13;
        else hit = dist < 9 && ang < 1.3;
        if (hit) {
          d.alive = false;
          kills++;
          boom.spawn(p);
          audio.explode();
        }
      });
      if (kills) {
        rt.slowmo = 0.45;
        tele.score += 250 * kills * kills;
        if (!missionDrones) g.addCash(60 * kills);
        flash(kills > 1 ? `MULTI-KILL ×${kills}  +${250 * kills * kills}` : "DRONE DOWN  +250");
        rumble(1, 300);
      }
    }
    for (let i = 0; i < MAX; i++) {
      const d = list[i];
      const on = !!d && d.alive;
      const p = d ? dronePos(d, i, t) : new THREE.Vector3();
      Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(PS.pos.x - p.x, PS.pos.z - p.z));
      M.compose(p, Q, new THREE.Vector3(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0));
      meshes[0].setMatrixAt(i, M);
      meshes[1].setMatrixAt(i, M);
      Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 9);
      M.compose(p.clone().setY(p.y + 0.7), Q, new THREE.Vector3(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0));
      meshes[2].setMatrixAt(i, M);
    }
    meshes.forEach((x) => (x.instanceMatrix.needsUpdate = true));
    boom.update(dt);
  });
  return (
    <>
      {meshes.map((x, i) => (
        <primitive key={i} object={x} />
      ))}
      <primitive object={boom.group} />
    </>
  );
}

function dronePos(d: { x: number; z: number }, i: number, t: number) {
  return new THREE.Vector3(d.x + Math.sin(t * 0.7 + i) * 3, 3.4 + Math.sin(t * 1.9 + i * 2) * 0.6, d.z + Math.cos(t * 0.6 + i * 1.3) * 3);
}

function useExplosions() {
  return useMemo(() => {
    const group = new THREE.Group();
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,240,200,1)");
    grd.addColorStop(0.3, "rgba(255,120,30,0.9)");
    grd.addColorStop(1, "rgba(255,20,40,0)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const parts = Array.from({ length: 60 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      s.visible = false;
      group.add(s);
      return { s, life: 0, v: new THREE.Vector3() };
    });
    let idx = 0;
    return {
      group,
      spawn(p: THREE.Vector3) {
        for (let k = 0; k < 14; k++) {
          const q = parts[idx++ % parts.length];
          q.s.position.copy(p);
          q.v.set((Math.random() - 0.5) * 14, Math.random() * 10, (Math.random() - 0.5) * 14);
          q.life = 1;
          q.s.visible = true;
          q.s.scale.setScalar(1.5 + Math.random() * 2);
        }
      },
      update(dt: number) {
        for (const q of parts) {
          if (q.life <= 0) continue;
          q.life -= dt * 1.4;
          q.v.y -= 14 * dt;
          q.s.position.addScaledVector(q.v, dt);
          (q.s.material as THREE.SpriteMaterial).opacity = Math.max(0, q.life);
          if (q.life <= 0) q.s.visible = false;
        }
      },
    };
  }, []);
}

void keys;

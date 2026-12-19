"use client";
// Renders Devil City from world.ts data: districts, ring highway, harbor and
// sea, park, arena, stunt ramps, tunnels, signage and the sky. Static parts are
// instanced or merged so the whole city costs a few dozen draw calls.
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ENV, type DriveEnv } from "./driveState";
import { AREAS, BLOCK, EDGE, HALF, LIMIT, RING_W, ROAD, districtOf, rng, type WorldData } from "./world";

function windowTex(env: DriveEnv) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 128, 256);
  const r = rng(42);
  for (let y = 4; y < 256; y += 8)
    for (let x = 4; x < 128; x += 8) {
      if (r() > 0.45) continue;
      const v = r();
      if (env === "cyber") ctx.fillStyle = v > 0.7 ? "#ff2bd6" : v > 0.4 ? "#00e5ff" : "#5b4a7a";
      else ctx.fillStyle = v > 0.96 ? "#ff3048" : `rgba(${200 + v * 55},${200 + v * 40},${170 + v * 85},${0.35 + v * 0.65})`;
      ctx.fillRect(x, y, 5, 4);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function wareTex() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 64; x += 4) {
    ctx.fillStyle = x % 8 ? "#2a2c33" : "#1d1f25";
    ctx.fillRect(x, 0, 4, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function stripeTex() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#16171c";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#ff1438";
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 128);
    ctx.lineTo(i + 16, 128);
    ctx.lineTo(i + 80, 0);
    ctx.lineTo(i + 64, 0);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** All neon sign texts in one texture so every sign can share one material. */
function signAtlas(entries: string[]) {
  const W = 256,
    H = 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H * entries.length;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  entries.forEach((e, i) => {
    const [text, color] = e.split("|");
    const y = i * H;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, y + 4, W - 8, H - 8);
    ctx.fillStyle = color;
    ctx.font = "bold 29px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, y + H / 2 + 1, W - 20);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const index = new Map(entries.map((e, i) => [e, i]));
  const plane = (entry: string, w: number, h: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const row = index.get(entry) ?? 0;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const n = entries.length;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / n);
    return g;
  };
  return { tex, plane };
}

function matKey(m: THREE.Material) {
  const mm = m as THREE.MeshStandardMaterial;
  return [m.type, mm.color?.r, mm.color?.g, mm.color?.b, mm.map?.uuid, mm.metalness, mm.roughness, m.transparent, m.side, m.blending].join("|");
}

/** Merge every static mesh that shares a look into one geometry. */
function bakeStatic(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const keep: THREE.Object3D[] = [];
  root.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) {
      keep.push(o);
      return;
    }
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g = g.applyMatrix4(m.matrixWorld);
    const key = matKey(mat);
    if (!buckets.has(key)) buckets.set(key, { mat, geos: [] });
    buckets.get(key)!.geos.push(g);
  });
  const out = new THREE.Group();
  keep.forEach((k) => out.add(k));
  buckets.forEach(({ mat, geos }) => {
    const merged = mergeGeometries(geos, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.matrixAutoUpdate = false;
    out.add(mesh);
  });
  return out;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], colors?: THREE.Color[]) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
  mats.forEach((x, i) => m.setMatrixAt(i, x));
  if (colors) colors.forEach((c, i) => m.setColorAt(i, c));
  m.count = mats.length;
  m.computeBoundingSphere();
  return m;
}
const T = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

/** Is this point in an open (lot-less) area like the arena, where streets aren't marked? */
function openArea(x: number, z: number) {
  const i = Math.floor(x / BLOCK);
  const j = Math.floor(z / BLOCK);
  const around = [districtOf(i, j), districtOf(i - 1, j), districtOf(i, j - 1), districtOf(i - 1, j - 1)];
  return around.every((d) => d === "arena") || around.every((d) => d === "stunt");
}

/** Wedge (ramp) geometry: low end at local z = -len/2, rising to h at +len/2. */
function rampGeo(len: number, w: number, h: number) {
  const hw = w / 2,
    hl = len / 2;
  const p = [
    [-hw, 0, -hl],
    [hw, 0, -hl],
    [hw, h, hl],
    [-hw, h, hl],
    [-hw, 0, hl],
    [hw, 0, hl],
  ];
  const tri = (a: number, b: number, c: number) => [...p[a], ...p[b], ...p[c]];
  const pos = [...tri(0, 2, 1), ...tri(0, 3, 2), ...tri(4, 3, 5), ...tri(5, 3, 2), ...tri(0, 4, 3), ...tri(1, 2, 5)];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const uv: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) uv.push((pos[i * 3] + hw) / w, ((pos[i * 3 + 2] + hl) / len) * (len / 4));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function City({ world, env }: { world: WorldData; env: DriveEnv }) {
  const E = ENV[env];
  const wet = env === "rain";
  const cyber = env === "cyber";

  // ---------------- buildings (instanced) ----------------
  const buildingMeshes = useMemo(() => {
    const tex = windowTex(env);
    const out: THREE.InstancedMesh[] = [];
    const repeats: [number, number][] = [
      [2, 1],
      [2, 2.2],
      [3, 4.5],
    ];
    for (let cls = 0; cls < 3; cls++) {
      const list = world.buildings.filter((b) => b.cls === cls && !b.ware);
      const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repeats[cls][0], uv.getY(i) * repeats[cls][1]);
      const t = tex.clone();
      t.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({
        color: cyber ? "#0b0714" : env === "sunset" ? "#1a1c24" : "#090b10",
        roughness: 0.35,
        metalness: 0.7,
        emissive: "#ffffff",
        emissiveMap: t,
        emissiveIntensity: E.windows,
      });
      out.push(instanced(geo, mat, list.map((b) => T(b.x, 0, b.z, b.w, b.h, b.d))));
    }
    const ware = world.buildings.filter((b) => b.ware);
    const wgeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const wt = wareTex();
    wt.repeat.set(6, 1);
    out.push(instanced(wgeo, new THREE.MeshStandardMaterial({ map: wt, color: env === "sunset" ? "#8a8f9a" : "#5c606a", roughness: 0.7, metalness: 0.5 }), ware.map((b) => T(b.x, 0, b.z, b.w, b.h, b.d))));
    return out;
  }, [world, env, E.windows, cyber]);

  // ---------------- ground, roads, props ----------------
  const details = useMemo(() => {
    const g = new THREE.Group();
    const r = rng(7);

    // lots: sidewalks / grass / concrete
    const walkGeo = new THREE.BoxGeometry(1, 0.22, 1);
    const kinds: Record<string, THREE.Matrix4[]> = { walk: [], grass: [], concrete: [] };
    world.lots.forEach((l) => {
      const shrink = (k: number) => (k === -HALF || k === HALF - 1 ? (RING_W - ROAD) / 2 : 0);
      const w = BLOCK - ROAD - shrink(l.i);
      const d = BLOCK - ROAD - shrink(l.j);
      if (l.district === "arena" || l.district === "stunt") return;
      const key = l.district === "park" ? "grass" : l.district === "harbor" || l.district === "industrial" ? "concrete" : "walk";
      kinds[key].push(T(l.x, 0.11, l.z, w, 1, d));
    });
    g.add(instanced(walkGeo, new THREE.MeshStandardMaterial({ color: "#15161b", roughness: wet ? 0.25 : 0.8, metalness: 0.2 }), kinds.walk));
    g.add(instanced(walkGeo, new THREE.MeshStandardMaterial({ color: env === "sunset" ? "#1f3a1c" : "#0d1a0e", roughness: 0.95 }), kinds.grass));
    g.add(instanced(walkGeo, new THREE.MeshStandardMaterial({ color: "#1c1d21", roughness: 0.9, metalness: 0.1 }), kinds.concrete));
    const curbMat = new THREE.MeshBasicMaterial({ color: cyber ? "#ff2bd6" : "#40121a", toneMapped: false });
    const curbs = [...kinds.walk, ...kinds.concrete].map((x) => {
      const p = new THREE.Vector3(),
        q = new THREE.Quaternion(),
        s = new THREE.Vector3();
      x.decompose(p, q, s);
      return T(p.x, 0.02, p.z, s.x + 0.2, 1, s.z + 0.2);
    });
    g.add(instanced(new THREE.BoxGeometry(1, 0.04, 1), curbMat, curbs));

    // lane dashes (city streets) + ring highway lanes
    const dashes: THREE.Matrix4[] = [];
    const lines: THREE.Matrix4[] = [];
    for (let k = -HALF + 1; k <= HALF - 1; k++) {
      for (let s = -EDGE; s < EDGE; s += 6) {
        const local = ((s % BLOCK) + BLOCK) % BLOCK;
        if (local < ROAD / 2 + 1 || local > BLOCK - ROAD / 2 - 1) continue;
        if (!openArea(k * BLOCK, s)) dashes.push(T(k * BLOCK, 0.012, s, 0.18, 1, 2.6));
        if (!openArea(s, k * BLOCK)) dashes.push(T(s, 0.012, k * BLOCK, 2.6, 1, 0.18));
      }
    }
    for (const sgn of [-1, 1]) {
      const c = sgn * EDGE;
      for (let s = -LIMIT; s < LIMIT; s += 7) {
        for (const off of [-RING_W / 4, RING_W / 4]) {
          dashes.push(T(c + off, 0.012, s, 0.2, 1, 3.4));
          dashes.push(T(s, 0.012, c + off, 3.4, 1, 0.2));
        }
      }
      lines.push(T(c - 0.25, 0.013, 0, 0.14, 1, LIMIT * 2), T(c + 0.25, 0.013, 0, 0.14, 1, LIMIT * 2));
      lines.push(T(0, 0.013, c - 0.25, LIMIT * 2, 1, 0.14), T(0, 0.013, c + 0.25, LIMIT * 2, 1, 0.14));
    }
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    g.add(instanced(plane, new THREE.MeshBasicMaterial({ color: "#8a8c92" }), dashes));
    g.add(instanced(plane, new THREE.MeshBasicMaterial({ color: "#c79a2a" }), lines));

    // street lights
    const poles: THREE.Vector3[] = [];
    for (let k = -HALF + 1; k <= HALF - 1; k++)
      for (let s = -EDGE + 12; s < EDGE; s += 32) {
        const local = ((s % BLOCK) + BLOCK) % BLOCK;
        if (local < ROAD || local > BLOCK - ROAD) continue;
        if (!openArea(k * BLOCK, s)) poles.push(new THREE.Vector3(k * BLOCK + ROAD / 2 + 0.4, 0, s));
        if (!openArea(s, k * BLOCK)) poles.push(new THREE.Vector3(s, 0, k * BLOCK - ROAD / 2 - 0.4));
      }
    const hiPoles: THREE.Vector3[] = [];
    for (const sgn of [-1, 1])
      for (let s = -EDGE; s <= EDGE; s += 40) hiPoles.push(new THREE.Vector3(sgn * EDGE, 0, s), new THREE.Vector3(s, 0, sgn * EDGE));
    const poleMat = new THREE.MeshStandardMaterial({ color: "#222329", metalness: 0.8, roughness: 0.4 });
    const headCol = cyber ? new THREE.Color(0, 2.5, 3) : new THREE.Color(3, 2.4, 1.8);
    const headMat = new THREE.MeshBasicMaterial({ color: headCol, toneMapped: false });
    const poolMat = new THREE.MeshBasicMaterial({ color: cyber ? "#0a3a44" : "#3a2c1c", transparent: true, opacity: wet ? 0.55 : env === "sunset" ? 0.12 : 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    g.add(instanced(new THREE.BoxGeometry(0.18, 7, 0.18).translate(0, 3.5, 0), poleMat, poles.map((p) => T(p.x, 0, p.z))));
    g.add(instanced(new THREE.BoxGeometry(1.4, 0.12, 0.4), headMat, poles.map((p) => T(p.x, 7, p.z))));
    g.add(instanced(new THREE.CircleGeometry(4.5, 20).rotateX(-Math.PI / 2), poolMat, poles.map((p) => T(p.x, 0.02, p.z))));
    g.add(instanced(new THREE.BoxGeometry(0.3, 12, 0.3).translate(0, 6, 0), poleMat, hiPoles.map((p) => T(p.x, 0, p.z))));
    g.add(instanced(new THREE.BoxGeometry(6, 0.16, 0.5), headMat, hiPoles.map((p) => T(p.x, 12, p.z, 1, 1, 1, Math.abs(p.x) === EDGE ? 0 : Math.PI / 2))));
    g.add(instanced(new THREE.CircleGeometry(8, 20).rotateX(-Math.PI / 2), poolMat, hiPoles.map((p) => T(p.x, 0.02, p.z))));

    // ring barriers (outer jersey wall with red reflectors) — east side is the sea wall
    const barrier: THREE.Matrix4[] = [];
    const reflect: THREE.Matrix4[] = [];
    for (let s = -LIMIT; s < LIMIT; s += 8) {
      barrier.push(T(-LIMIT + 0.4, 0.5, s + 4, 0.8, 1, 8));
      reflect.push(T(-LIMIT + 0.85, 0.75, s + 4, 0.04, 0.08, 1.2));
      for (const sgn of [-1, 1]) {
        barrier.push(T(s + 4, 0.5, sgn * (LIMIT - 0.4), 8, 1, 0.8));
        reflect.push(T(s + 4, 0.75, sgn * (LIMIT - 0.85), 1.2, 0.08, 0.04));
      }
    }
    g.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#2b2d33", roughness: 0.8 }), barrier));
    g.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.15), toneMapped: false }), reflect));
    const sea = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, LIMIT * 2), new THREE.MeshStandardMaterial({ color: "#2a2c31", roughness: 0.9 }));
    sea.position.set(LIMIT + 1, 0.2, 0);
    g.add(sea);
    const bollardMat = new THREE.MeshStandardMaterial({ color: "#c79a2a", metalness: 0.4, roughness: 0.5 });
    for (let s = -LIMIT + 20; s < LIMIT; s += 60) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 0.8, 10), bollardMat);
      bollard.position.set(LIMIT + 1, 1.4, s);
      g.add(bollard);
    }

    // signs + beacons
    const neonColors = cyber ? ["#ff2bd6", "#00e5ff", "#8a5cff"] : ["#ff1438", "#ff1438", "#1eb4ff", "#ffffff"];
    const words = ["DEVIL", "PROTOCOL", "M5", "EVOLVE", "666", "NEON", "TURBO", "NIGHT", "HELLFIRE", "GARAGE"];
    const extra = ["TUNNEL 01|#ff1438", "TUNNEL 02|#ff1438", "TUNNEL 03|#ff1438", "DEVIL ARENA|#ff1438", "STUNT PARK|#ffb000", "HARBOR|#1eb4ff", "IRONWORKS|#ff8a00", "BLACKWOOD|#7dff3a", "DEV MOHTASHIM|#ffffff"];
    const atlas = signAtlas([...words.flatMap((w) => [...new Set(neonColors)].map((c) => `${w}|${c}`)), ...extra]);
    const signMat = new THREE.MeshBasicMaterial({ map: atlas.tex, toneMapped: false, color: new THREE.Color(2, 2, 2), side: THREE.DoubleSide });
    const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.1, 0.2), toneMapped: false });
    const beaconGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
    world.buildings.forEach((b, i) => {
      if (b.h > 60) {
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(b.x, b.h + 0.3, b.z);
        g.add(beacon);
      }
      if (!b.ware && r() < 0.3) {
        const col = neonColors[i % neonColors.length];
        const sign = new THREE.Mesh(atlas.plane(`${words[i % words.length]}|${col}`, 10, 2.5), signMat);
        const face = Math.floor(r() * 4);
        const y = 8 + r() * Math.min(30, b.h - 10);
        const off = [
          [0, b.d / 2 + 0.15, 0],
          [0, -b.d / 2 - 0.15, Math.PI],
          [b.w / 2 + 0.15, 0, Math.PI / 2],
          [-b.w / 2 - 0.15, 0, -Math.PI / 2],
        ][face];
        sign.position.set(b.x + off[0], y, b.z + off[1]);
        sign.rotation.y = off[2];
        if (r() < 0.5) {
          sign.rotation.z = Math.PI / 2;
          sign.scale.set(0.8, 1, 1);
        }
        g.add(sign);
      }
    });
    const gate = (text: string, x: number, z: number, ry: number) => {
      const s = new THREE.Mesh(atlas.plane(text, 16, 4), signMat);
      s.position.set(x, 11, z);
      s.rotation.y = ry;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 0.4), poleMat);
      post.position.set(x, 4.5, z);
      g.add(s, post);
    };
    gate("DEVIL ARENA|#ff1438", AREAS.arena.x + 100, AREAS.arena.z + 100, Math.PI / 4);
    gate("STUNT PARK|#ffb000", AREAS.stunt.x + 100, AREAS.stunt.z - 100, -Math.PI / 4);
    gate("HARBOR|#1eb4ff", 6 * BLOCK - 12, 12, Math.PI / 2);
    gate("IRONWORKS|#ff8a00", 12, -6 * BLOCK + 12, 0);
    gate("BLACKWOOD|#7dff3a", -6 * BLOCK + 12, 5 * BLOCK + 12, Math.PI / 2);

    // plazas: HQ monuments
    const plazaMat = new THREE.MeshStandardMaterial({ color: "#121318", metalness: 0.8, roughness: 0.3 });
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.1, 0.25), toneMapped: false });
    world.plazas.forEach((p, idx) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 1, 6), plazaMat);
      base.position.set(p.x, 0.5, p.z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 8, 40), ringMat);
      ring.position.set(p.x, 4.5, p.z);
      const ring2 = ring.clone();
      ring2.rotation.y = Math.PI / 2;
      ring2.position.copy(ring.position);
      g.add(base, ring, ring2);
      if (idx === 0) {
        const credit = new THREE.Mesh(atlas.plane("DEV MOHTASHIM|#ffffff", 7, 1.75), signMat);
        credit.position.set(p.x, 1.6, p.z + 3.5);
        g.add(credit);
      }
    });

    // tunnels
    world.tunnels.forEach((t, ti) => {
      const alongZ = t.maxZ - t.minZ > t.maxX - t.minX;
      const len = alongZ ? t.maxZ - t.minZ : t.maxX - t.minX;
      const tg = new THREE.Group();
      tg.position.set((t.minX + t.maxX) / 2, 0, (t.minZ + t.maxZ) / 2);
      if (!alongZ) tg.rotation.y = Math.PI / 2;
      const concrete = new THREE.MeshStandardMaterial({ color: "#1a1b20", roughness: 0.6, metalness: 0.3 });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(ROAD + 2, 1, len), concrete);
      roof.position.y = 8;
      const wallL = new THREE.Mesh(new THREE.BoxGeometry(1, 8, len), concrete);
      wallL.position.set(-ROAD / 2 - 0.5, 4, 0);
      const wallR = wallL.clone();
      wallR.position.x = ROAD / 2 + 0.5;
      tg.add(roof, wallL, wallR);
      const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.6), toneMapped: false });
      const redMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.05, 0.15), toneMapped: false });
      for (let s = -len / 2 + 2; s < len / 2; s += 4) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 2.4), stripMat);
        strip.position.set(0, 7.46, s);
        tg.add(strip);
      }
      for (const sx of [-1, 1]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, len), redMat);
        band.position.set(sx * (ROAD / 2 - 0.02), 1.0, 0);
        tg.add(band);
      }
      const sign = new THREE.Mesh(atlas.plane(`TUNNEL 0${ti + 1}|#ff1438`, 9, 2.2), signMat);
      sign.position.set(0, 9.7, len / 2 + 0.02);
      const sign2 = sign.clone();
      sign2.position.z = -len / 2 - 0.02;
      sign2.rotation.y = Math.PI;
      tg.add(sign, sign2);
      g.add(tg);
    });

    // cranes (harbor)
    const craneMat = new THREE.MeshStandardMaterial({ color: "#b3261e", metalness: 0.6, roughness: 0.5 });
    world.cranes.forEach((c) => {
      const cg = new THREE.Group();
      cg.position.set(c.x, 0, c.z);
      cg.rotation.y = c.ry;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 28, 0.8), craneMat);
          leg.position.set(sx * 8, 14, sz * 5);
          cg.add(leg);
        }
      const top = new THREE.Mesh(new THREE.BoxGeometry(18, 2, 12), craneMat);
      top.position.y = 28;
      const boom = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 48), craneMat);
      boom.position.set(0, 30, 12);
      const light = new THREE.Mesh(beaconGeo, beaconMat);
      light.position.set(0, 31.2, 35.5);
      cg.add(top, boom, light);
      g.add(cg);
    });
    // chimneys (ironworks)
    const chimMat = new THREE.MeshStandardMaterial({ color: "#3a3330", roughness: 0.9 });
    const bandMat = new THREE.MeshStandardMaterial({ color: "#b3261e" });
    world.chimneys.forEach((c) => {
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, c.h, 14), chimMat);
      ch.position.set(c.x, c.h / 2, c.z);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 1.2, 14), bandMat);
      band.position.set(c.x, c.h - 3, c.z);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(c.x, c.h + 0.4, c.z);
      g.add(ch, band, beacon);
    });

    // arena + stunt park floor pads
    const paint = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.1, 0.2), toneMapped: false });
    const padMat = new THREE.MeshStandardMaterial({ color: "#101116", roughness: wet ? 0.1 : 0.5, metalness: 0.4 });
    for (const area of [AREAS.arena, AREAS.stunt]) {
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), padMat);
      pad.position.set(area.x, 0.006, area.z);
      g.add(pad);
    }
    // arena: painted rings, cones, floodlights, grandstands
    const A = AREAS.arena;
    for (const [x, z, rad] of [
      [A.x - 40, A.z - 40, 16],
      [A.x + 40, A.z + 40, 16],
      [A.x - 40, A.z + 40, 12],
      [A.x + 40, A.z - 40, 12],
      [A.x, A.z, 26],
    ] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(rad - 0.3, rad, 64).rotateX(-Math.PI / 2), paint);
      ring.position.set(x, 0.015, z);
      g.add(ring);
    }
    const cones: THREE.Matrix4[] = [];
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      cones.push(T(A.x + Math.cos(a) * 26, 0, A.z + Math.sin(a) * 26));
    }
    for (let k = 0; k < 24; k++) cones.push(T(A.x - 80 + k * 7, 0, A.z + 88));
    g.add(instanced(new THREE.ConeGeometry(0.3, 0.8, 8).translate(0, 0.4, 0), new THREE.MeshStandardMaterial({ color: "#ff5a1f", emissive: "#ff3a00", emissiveIntensity: 0.4 }), cones));
    for (const [x, z, ry] of [
      [A.x, A.z - 104, 0],
      [A.x - 104, A.z, Math.PI / 2],
    ] as const) {
      const stand = new THREE.Group();
      stand.position.set(x, 0, z);
      stand.rotation.y = ry;
      for (let s = 0; s < 5; s++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(120, 1.2, 3), plazaMat);
        step.position.set(0, 0.6 + s * 1.2, -s * 3);
        stand.add(step);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(124, 0.4, 18), new THREE.MeshStandardMaterial({ color: "#0c0d10", metalness: 0.7 }));
      roof.position.set(0, 10, -6);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(124, 0.2, 0.2), ringMat);
      strip.position.set(0, 9.7, 3);
      stand.add(roof, strip);
      g.add(stand);
    }
    for (const [x, z] of [
      [A.x - 96, A.z - 96],
      [A.x + 96, A.z - 96],
      [A.x - 96, A.z + 96],
      [A.x + 96, A.z + 96],
    ]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 22, 0.5).translate(0, 11, 0), poleMat);
      pole.position.set(x, 0, z);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, 0.6), headMat);
      lamp.position.set(x, 22, z);
      lamp.lookAt(A.x, 0, A.z);
      g.add(pole, lamp);
    }

    return bakeStatic(g);
  }, [world, env, wet, cyber]);

  // ---------------- instanced props with colour ----------------
  const props = useMemo(() => {
    const out: THREE.Object3D[] = [];
    const trunk = world.trees.map((t) => T(t.x, 0, t.z, t.s, t.s, t.s));
    out.push(instanced(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ color: "#2a1d14", roughness: 1 }), trunk));
    const leafMat = new THREE.MeshStandardMaterial({ color: env === "sunset" ? "#2f5a26" : cyber ? "#1b0f2e" : "#11261a", roughness: 0.9, emissive: cyber ? "#3a0a5a" : "#000000", emissiveIntensity: 0.3 });
    out.push(instanced(new THREE.ConeGeometry(1.8, 4.2, 7).translate(0, 4.2, 0), leafMat, trunk));
    out.push(instanced(new THREE.ConeGeometry(1.3, 3.2, 7).translate(0, 6.2, 0), leafMat, trunk));
    const palette = ["#b3261e", "#1e5fb3", "#2a8a4a", "#c79a2a", "#5a5f69", "#d4d6da"].map((c) => new THREE.Color(c));
    const cm = world.containers.map((c) => T(c.x, c.y + 1.3, c.z, 1, 1, 1, c.ry));
    out.push(instanced(new THREE.BoxGeometry(2.4, 2.6, 6), new THREE.MeshStandardMaterial({ map: wareTex(), roughness: 0.7, metalness: 0.4 }), cm, world.containers.map((c) => palette[c.c])));
    const st = stripeTex();
    const rampMat = new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.6, 0.1), toneMapped: false });
    world.ramps.forEach((rp) => {
      const mesh = new THREE.Mesh(rampGeo(rp.len, rp.w, rp.h), rampMat);
      mesh.position.set(rp.x, 0, rp.z);
      mesh.rotation.y = rp.angle;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(rp.w, 0.08, 0.12), glow);
      lip.position.set(0, rp.h + 0.02, rp.len / 2 - 0.06);
      mesh.add(lip);
      out.push(mesh);
    });
    return out;
  }, [world, env, cyber]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[-300, 0, 0]} receiveShadow>
        <planeGeometry args={[LIMIT * 2 + 600, LIMIT * 2 + 1200]} />
        <meshStandardMaterial color={wet ? "#07080b" : env === "sunset" ? "#16171b" : "#0c0d11"} roughness={wet ? 0.08 : 0.55} metalness={wet ? 0.6 : 0.25} />
      </mesh>
      <Sea env={env} />
      {buildingMeshes.map((m, i) => (
        <primitive key={`${env}-b${i}`} object={m} />
      ))}
      <primitive object={details} />
      {props.map((p, i) => (
        <primitive key={`${env}-p${i}`} object={p} />
      ))}
      <Sky env={env} />
    </group>
  );
}

function Sea({ env }: { env: DriveEnv }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.emissiveIntensity = 0.12 + Math.sin(clock.elapsedTime * 0.6) * 0.04;
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position={[LIMIT + 2 + 600, -0.6, 0]}>
      <planeGeometry args={[1200, LIMIT * 2 + 1200]} />
      <meshStandardMaterial ref={mat} color={env === "sunset" ? "#1d2a40" : "#050a14"} emissive={env === "sunset" ? "#ff6a2a" : env === "cyber" ? "#3a0c3e" : "#0a1a30"} roughness={0.08} metalness={0.9} />
    </mesh>
  );
}

/** Gradient sky dome that follows the camera (plus a moon or sun disc). */
function Sky({ env }: { env: DriveEnv }) {
  const camera = useThree((s) => s.camera);
  const group = useRef<THREE.Group>(null);
  const E = ENV[env];
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new THREE.Color(E.skyTop) }, horizon: { value: new THREE.Color(E.skyHorizon) } },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vP;
          void main(){ float h = normalize(vP).y; vec3 c = mix(horizon, top, smoothstep(-0.05, 0.45, h)); gl_FragColor = vec4(c, 1.0); }`,
      }),
    [E.skyTop, E.skyHorizon]
  );
  useFrame(() => group.current?.position.set(camera.position.x, 0, camera.position.z));
  const sun = env === "sunset";
  return (
    <group ref={group}>
      <mesh material={mat} renderOrder={-1}>
        <sphereGeometry args={[480, 24, 12]} />
      </mesh>
      {(env === "night" || env === "cyber" || sun) && (
        <mesh position={sun ? [-300, 40, -360] : [220, 260, -300]} onUpdate={(m) => m.lookAt(0, 0, 0)}>
          <circleGeometry args={[sun ? 34 : 14, 32]} />
          <meshBasicMaterial color={sun ? new THREE.Color(3, 1.3, 0.5) : env === "cyber" ? new THREE.Color(2, 0.6, 2) : new THREE.Color(1.6, 1.6, 1.8)} fog={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

"use client";
// Procedural neon city: road grid, building blocks, tunnels, street lights,
// signage and the collision boxes used by the driving physics.
import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { DriveEnv } from "./driveState";

export const BLOCK = 64;
export const ROAD = 16;
export const HALF = 4; // roads at k*BLOCK for k in [-HALF, HALF]
export const LIMIT = HALF * BLOCK + ROAD / 2 - 1;

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export const TUNNELS: AABB[] = [
  { minX: -ROAD / 2, maxX: ROAD / 2, minZ: BLOCK + ROAD / 2, maxZ: 2 * BLOCK - ROAD / 2 },
  { minX: -2 * BLOCK + ROAD / 2, maxX: -BLOCK - ROAD / 2, minZ: -BLOCK - ROAD / 2, maxZ: -BLOCK + ROAD / 2 },
];

interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  cls: 0 | 1 | 2;
}

export interface CityData {
  colliders: AABB[];
  buildings: Building[];
  plazas: { x: number; z: number }[];
  lots: { x: number; z: number }[];
}

export function generateCity(): CityData {
  const r = rng(666);
  const colliders: AABB[] = [];
  const buildings: Building[] = [];
  const plazas: { x: number; z: number }[] = [];
  const lots: { x: number; z: number }[] = [];
  const inner = BLOCK - ROAD;
  for (let i = -HALF; i < HALF; i++) {
    for (let j = -HALF; j < HALF; j++) {
      const cx = (i + 0.5) * BLOCK;
      const cz = (j + 0.5) * BLOCK;
      lots.push({ x: cx, z: cz });
      const plaza = (i === -1 && j === -1) || (i === 0 && j === 0) || r() < 0.08;
      if (plaza) {
        plazas.push({ x: cx, z: cz });
        colliders.push({ minX: cx - 3, maxX: cx + 3, minZ: cz - 3, maxZ: cz + 3 });
        continue;
      }
      colliders.push({ minX: cx - inner / 2, maxX: cx + inner / 2, minZ: cz - inner / 2, maxZ: cz + inner / 2 });
      const centerDist = Math.hypot(cx, cz) / (HALF * BLOCK);
      const n = r() < 0.4 ? 1 : 2;
      const cell = (inner - 4) / n;
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          const w = cell * (0.7 + r() * 0.25);
          const d = cell * (0.7 + r() * 0.25);
          const tall = r() < 0.55 - centerDist * 0.3;
          const h = tall ? 50 + r() * 70 : 12 + r() * 34;
          buildings.push({
            x: cx - (inner - 4) / 2 + cell * (a + 0.5),
            z: cz - (inner - 4) / 2 + cell * (b + 0.5),
            w,
            d,
            h,
            cls: h > 70 ? 2 : h > 30 ? 1 : 0,
          });
        }
    }
  }
  const L = HALF * BLOCK + ROAD / 2;
  colliders.push({ minX: -L - 10, maxX: -L, minZ: -L - 10, maxZ: L + 10 });
  colliders.push({ minX: L, maxX: L + 10, minZ: -L - 10, maxZ: L + 10 });
  colliders.push({ minX: -L - 10, maxX: L + 10, minZ: -L - 10, maxZ: -L });
  colliders.push({ minX: -L - 10, maxX: L + 10, minZ: L, maxZ: L + 10 });
  return { colliders, buildings, plazas, lots };
}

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
    ctx.fillText(text, W / 2, y + H / 2 + 1);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const index = new Map(entries.map((e, i) => [e, i]));
  /** Plane geometry whose UVs point at one atlas row. */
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

/**
 * Merge every static mesh that shares a look into one geometry: hundreds of
 * signs, beacons, tunnel lights and monuments become a handful of draw calls.
 */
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

export function City({ data, env }: { data: CityData; env: DriveEnv }) {
  const wet = env === "rain";

  const buildingMeshes = useMemo(() => {
    const tex = windowTex(env);
    const out: THREE.InstancedMesh[] = [];
    const repeats: [number, number][] = [
      [2, 1],
      [2, 2.2],
      [3, 4.5],
    ];
    for (let cls = 0; cls < 3; cls++) {
      const list = data.buildings.filter((b) => b.cls === cls);
      const geo = new THREE.BoxGeometry(1, 1, 1);
      geo.translate(0, 0.5, 0);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repeats[cls][0], uv.getY(i) * repeats[cls][1]);
      const t = tex.clone();
      t.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({
        color: env === "cyber" ? "#0b0714" : "#090b10",
        roughness: 0.35,
        metalness: 0.7,
        emissive: "#ffffff",
        emissiveMap: t,
        emissiveIntensity: env === "cyber" ? 1.6 : 1.2,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      const m = new THREE.Matrix4();
      list.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, 0, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
      });
      mesh.count = list.length;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      out.push(mesh);
    }
    return out;
  }, [data, env]);

  const details = useMemo(() => {
    const g = new THREE.Group();
    const r = rng(7);
    // sidewalks
    const walkGeo = new THREE.BoxGeometry(BLOCK - ROAD, 0.22, BLOCK - ROAD);
    const walkMat = new THREE.MeshStandardMaterial({ color: "#15161b", roughness: wet ? 0.25 : 0.8, metalness: 0.2 });
    const walks = new THREE.InstancedMesh(walkGeo, walkMat, data.lots.length);
    const curbGeo = new THREE.BoxGeometry(BLOCK - ROAD + 0.2, 0.04, BLOCK - ROAD + 0.2);
    const curbMat = new THREE.MeshBasicMaterial({ color: env === "cyber" ? "#ff2bd6" : "#40121a", toneMapped: false });
    const curbs = new THREE.InstancedMesh(curbGeo, curbMat, data.lots.length);
    const m = new THREE.Matrix4();
    data.lots.forEach((l, i) => {
      m.makeTranslation(l.x, 0.11, l.z);
      walks.setMatrixAt(i, m);
      m.makeTranslation(l.x, 0.02, l.z);
      curbs.setMatrixAt(i, m);
    });
    walks.receiveShadow = true;
    g.add(walks, curbs);

    // lane dashes
    const dashes: THREE.Matrix4[] = [];
    for (let k = -HALF; k <= HALF; k++) {
      for (let s = -HALF * BLOCK; s < HALF * BLOCK; s += 6) {
        const local = ((s % BLOCK) + BLOCK) % BLOCK;
        if (local < ROAD / 2 + 1 || local > BLOCK - ROAD / 2 - 1) continue;
        dashes.push(new THREE.Matrix4().compose(new THREE.Vector3(k * BLOCK, 0.012, s), new THREE.Quaternion(), new THREE.Vector3(0.18, 1, 2.6)));
        dashes.push(new THREE.Matrix4().compose(new THREE.Vector3(s, 0.012, k * BLOCK), new THREE.Quaternion(), new THREE.Vector3(2.6, 1, 0.18)));
      }
    }
    const dashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#8a8c92" }), dashes.length);
    dashes.forEach((d, i) => dashMesh.setMatrixAt(i, d));
    g.add(dashMesh);

    // street lights
    const poles: THREE.Vector3[] = [];
    for (let k = -HALF; k <= HALF; k++)
      for (let s = -HALF * BLOCK + 12; s < HALF * BLOCK; s += 32) {
        const local = ((s % BLOCK) + BLOCK) % BLOCK;
        if (local < ROAD || local > BLOCK - ROAD) continue;
        poles.push(new THREE.Vector3(k * BLOCK + ROAD / 2 + 0.4, 0, s));
        poles.push(new THREE.Vector3(s, 0, k * BLOCK - ROAD / 2 - 0.4));
      }
    const poleMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 7, 0.18).translate(0, 3.5, 0), new THREE.MeshStandardMaterial({ color: "#222329", metalness: 0.8, roughness: 0.4 }), poles.length);
    const headMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.12, 0.4), new THREE.MeshBasicMaterial({ color: env === "cyber" ? new THREE.Color(0, 2.5, 3) : new THREE.Color(3, 2.4, 1.8), toneMapped: false }), poles.length);
    const poolMesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(4.5, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: env === "cyber" ? "#0a3a44" : "#3a2c1c", transparent: true, opacity: wet ? 0.55 : 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
      poles.length
    );
    poles.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z);
      poleMesh.setMatrixAt(i, m);
      m.makeTranslation(p.x, 7, p.z);
      headMesh.setMatrixAt(i, m);
      m.makeTranslation(p.x, 0.02, p.z);
      poolMesh.setMatrixAt(i, m);
    });
    g.add(poleMesh, headMesh, poolMesh);

    // neon signs and rooftop beacons
    const neonColors = env === "cyber" ? ["#ff2bd6", "#00e5ff", "#8a5cff"] : ["#ff1438", "#ff1438", "#1eb4ff", "#ffffff"];
    const words = ["DEVIL", "PROTOCOL", "M5", "EVOLVE", "666", "NEON", "TURBO", "NIGHT"];
    const atlas = signAtlas([...words.flatMap((w) => [...new Set(neonColors)].map((c) => `${w}|${c}`)), "TUNNEL 01|#ff1438", "TUNNEL 02|#ff1438"]);
    const signMat = new THREE.MeshBasicMaterial({ map: atlas.tex, toneMapped: false, color: new THREE.Color(2, 2, 2), side: THREE.DoubleSide });
    const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.1, 0.2), toneMapped: false });
    const beaconGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
    data.buildings.forEach((b, i) => {
      if (b.h > 60) {
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(b.x, b.h + 0.3, b.z);
        g.add(beacon);
      }
      if (r() < 0.35) {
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

    // plazas: neon monument
    const plazaMat = new THREE.MeshStandardMaterial({ color: "#121318", metalness: 0.8, roughness: 0.3 });
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.1, 0.25), toneMapped: false });
    data.plazas.forEach((p) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 1, 6), plazaMat);
      base.position.set(p.x, 0.5, p.z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 8, 48), ringMat);
      ring.position.set(p.x, 4.5, p.z);
      const ring2 = ring.clone();
      ring2.rotation.y = Math.PI / 2;
      ring2.position.copy(ring.position);
      g.add(base, ring, ring2);
    });

    // tunnels
    TUNNELS.forEach((t) => {
      const alongZ = t.maxZ - t.minZ > t.maxX - t.minX;
      const len = alongZ ? t.maxZ - t.minZ : t.maxX - t.minX;
      const cx = (t.minX + t.maxX) / 2;
      const cz = (t.minZ + t.maxZ) / 2;
      const tg = new THREE.Group();
      tg.position.set(cx, 0, cz);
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
      const sign = new THREE.Mesh(atlas.plane("TUNNEL 0" + (TUNNELS.indexOf(t) + 1) + "|#ff1438", 9, 2.2), signMat);
      sign.position.set(0, 9.7, len / 2 + 0.02);
      const sign2 = sign.clone();
      sign2.position.z = -len / 2 - 0.02;
      sign2.rotation.y = Math.PI;
      tg.add(sign, sign2);
      g.add(tg);
    });
    return bakeStatic(g);
  }, [data, env, wet]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[900, 900]} />
        <meshStandardMaterial color={wet ? "#07080b" : "#0c0d11"} roughness={wet ? 0.08 : 0.55} metalness={wet ? 0.6 : 0.25} />
      </mesh>
      {buildingMeshes.map((m, i) => (
        <primitive key={`${env}-${i}`} object={m} />
      ))}
      <primitive object={details} />
    </group>
  );
}

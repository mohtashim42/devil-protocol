// "Devil City" open world: a 1.3 km grid split into districts, a ring
// highway, jump ramps and the collision / ground-height queries used by the
// player, traffic, police and rivals. Pure data: rendering lives in City.tsx.
import * as THREE from "three";

export const BLOCK = 64;
export const ROAD = 16;
export const HALF = 10; // roads at k*BLOCK for k in [-HALF, HALF]
export const RING_W = 26; // outer ring highway width
export const EDGE = HALF * BLOCK; // centre line of the ring highway
export const LIMIT = EDGE + RING_W / 2; // outer wall

export type District = "downtown" | "midtown" | "harbor" | "industrial" | "park" | "arena" | "stunt" | "plaza";

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  cls: 0 | 1 | 2; // window density / height class
  ware?: boolean; // warehouse look
}

export interface Ramp {
  x: number; // centre of the footprint
  z: number;
  angle: number; // heading of the ascent (0 = +z)
  len: number;
  w: number;
  h: number;
}

export interface Lot {
  i: number;
  j: number;
  x: number;
  z: number;
  district: District;
}

export interface WorldData {
  lots: Lot[];
  buildings: Building[];
  colliders: AABB[];
  trees: { x: number; z: number; s: number }[];
  containers: { x: number; z: number; y: number; ry: number; c: number }[];
  cranes: { x: number; z: number; ry: number }[];
  chimneys: { x: number; z: number; h: number }[];
  plazas: { x: number; z: number }[];
  ramps: Ramp[];
  tunnels: AABB[];
  grid: Map<number, AABB[]>;
}

export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function districtOf(i: number, j: number): District {
  if (i >= -9 && i <= -7 && j >= -9 && j <= -7) return "arena";
  if (i >= -9 && i <= -7 && j >= 1 && j <= 3) return "stunt";
  if ((i === -1 && j === -1) || (i === 0 && j === 0)) return "plaza";
  if (i >= 6) return "harbor";
  if (j <= -6) return "industrial";
  if (i <= -6 && j >= 5) return "park";
  if (i >= -3 && i <= 2 && j >= -3 && j <= 2) return "downtown";
  return "midtown";
}

/** District centres used for map labels and mission placement. */
export const AREAS = {
  arena: { x: -480, z: -480, label: "DEVIL ARENA" },
  stunt: { x: -480, z: 160, label: "STUNT PARK" },
  harbor: { x: 512, z: 0, label: "HARBOR" },
  industrial: { x: 0, z: -512, label: "IRONWORKS" },
  park: { x: -480, z: 480, label: "BLACKWOOD PARK" },
  downtown: { x: 0, z: 0, label: "DOWNTOWN" },
};

export const TUNNELS: AABB[] = [
  { minX: -ROAD / 2, maxX: ROAD / 2, minZ: BLOCK + ROAD / 2, maxZ: 2 * BLOCK - ROAD / 2 },
  { minX: -2 * BLOCK + ROAD / 2, maxX: -BLOCK - ROAD / 2, minZ: -BLOCK - ROAD / 2, maxZ: -BLOCK + ROAD / 2 },
  { minX: 4 * BLOCK + ROAD / 2, maxX: 5 * BLOCK - ROAD / 2, minZ: 3 * BLOCK - ROAD / 2, maxZ: 3 * BLOCK + ROAD / 2 },
];

const CELL = 64;
const cellKey = (cx: number, cz: number) => (cx + 100) * 1000 + (cz + 100);

function addToGrid(grid: Map<number, AABB[]>, b: AABB) {
  for (let cx = Math.floor(b.minX / CELL); cx <= Math.floor(b.maxX / CELL); cx++)
    for (let cz = Math.floor(b.minZ / CELL); cz <= Math.floor(b.maxZ / CELL); cz++) {
      const k = cellKey(cx, cz);
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(b);
    }
}

export function generateWorld(): WorldData {
  const r = rng(666);
  const lots: Lot[] = [];
  const buildings: Building[] = [];
  const colliders: AABB[] = [];
  const trees: WorldData["trees"] = [];
  const containers: WorldData["containers"] = [];
  const cranes: WorldData["cranes"] = [];
  const chimneys: WorldData["chimneys"] = [];
  const plazas: WorldData["plazas"] = [];
  const inner = BLOCK - ROAD;
  const box = (cx: number, cz: number, hw: number, hd: number) => colliders.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });

  for (let i = -HALF; i < HALF; i++) {
    for (let j = -HALF; j < HALF; j++) {
      const cx = (i + 0.5) * BLOCK;
      const cz = (j + 0.5) * BLOCK;
      // lots touching the ring highway lose a strip to its extra width
      const shrinkX0 = i === -HALF ? (RING_W - ROAD) / 2 : 0;
      const shrinkX1 = i === HALF - 1 ? (RING_W - ROAD) / 2 : 0;
      const shrinkZ0 = j === -HALF ? (RING_W - ROAD) / 2 : 0;
      const shrinkZ1 = j === HALF - 1 ? (RING_W - ROAD) / 2 : 0;
      const lx = cx + (shrinkX0 - shrinkX1) / 2;
      const lz = cz + (shrinkZ0 - shrinkZ1) / 2;
      const iw = inner - shrinkX0 - shrinkX1;
      const id = inner - shrinkZ0 - shrinkZ1;
      let district = districtOf(i, j);
      if (district === "midtown" && r() < 0.06) district = "plaza";
      lots.push({ i, j, x: lx, z: lz, district });

      if (district === "arena" || district === "stunt") continue;
      if (district === "plaza") {
        plazas.push({ x: lx, z: lz });
        box(lx, lz, 3, 3);
        continue;
      }
      if (district === "park") {
        const n = 7 + Math.floor(r() * 6);
        for (let k = 0; k < n; k++) {
          const tx = lx + (r() - 0.5) * (iw - 6);
          const tz = lz + (r() - 0.5) * (id - 6);
          const s = 0.8 + r() * 0.7;
          trees.push({ x: tx, z: tz, s });
          box(tx, tz, 0.7 * s, 0.7 * s);
        }
        continue;
      }
      box(lx, lz, iw / 2, id / 2);

      if (district === "harbor") {
        if (r() < 0.65) {
          // container yard
          const rows = 3;
          for (let a = 0; a < rows; a++)
            for (let b = 0; b < 6; b++) {
              const stack = 1 + Math.floor(r() * 3);
              for (let y = 0; y < stack; y++)
                containers.push({ x: lx - iw / 2 + 6 + a * ((iw - 12) / (rows - 1)), z: lz - id / 2 + 5 + b * ((id - 10) / 5), y: y * 2.6, ry: 0, c: Math.floor(r() * 6) });
            }
          if (r() < 0.35) cranes.push({ x: lx, z: lz, ry: r() < 0.5 ? 0 : Math.PI / 2 });
        } else {
          buildings.push({ x: lx, z: lz, w: iw * 0.85, d: id * 0.8, h: 12 + r() * 8, cls: 0, ware: true });
        }
        continue;
      }
      if (district === "industrial") {
        buildings.push({ x: lx, z: lz, w: iw * (0.7 + r() * 0.25), d: id * (0.6 + r() * 0.3), h: 9 + r() * 10, cls: 0, ware: true });
        if (r() < 0.45) chimneys.push({ x: lx + (r() - 0.5) * iw * 0.6, z: lz + id * 0.38, h: 30 + r() * 30 });
        continue;
      }

      // downtown + midtown towers
      const downtown = district === "downtown";
      const centerDist = Math.hypot(cx, cz) / EDGE;
      const n = downtown ? 2 : r() < 0.4 ? 1 : 2;
      const cw = (iw - 4) / n;
      const cd = (id - 4) / n;
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          const w = cw * (0.7 + r() * 0.25);
          const d = cd * (0.7 + r() * 0.25);
          const tall = downtown ? r() < 0.85 : r() < 0.5 - centerDist * 0.3;
          const h = downtown ? (tall ? 70 + r() * 90 : 30 + r() * 30) : tall ? 45 + r() * 50 : 12 + r() * 30;
          buildings.push({ x: lx - (iw - 4) / 2 + cw * (a + 0.5), z: lz - (id - 4) / 2 + cd * (b + 0.5), w, d, h, cls: h > 70 ? 2 : h > 30 ? 1 : 0 });
        }
    }
  }

  // outer walls (the harbor side is a sea wall)
  const L = LIMIT;
  colliders.push({ minX: -L - 10, maxX: -L, minZ: -L - 10, maxZ: L + 10 });
  colliders.push({ minX: L, maxX: L + 10, minZ: -L - 10, maxZ: L + 10 });
  colliders.push({ minX: -L - 10, maxX: L + 10, minZ: -L - 10, maxZ: -L });
  colliders.push({ minX: -L - 10, maxX: L + 10, minZ: L, maxZ: L + 10 });

  // ramps: kickers on long streets + the stunt park
  const ramps: Ramp[] = [];
  const street: [number, number, number][] = [
    // [k (road index), segment index, axis 0 = road along z / 1 = along x]
    [2, -5, 0], [-4, 3, 0], [4, -2, 1], [-2, 6, 1], [6, 4, 0], [-5, -3, 1], [1, 7, 0], [3, -8, 1], [-6, -1, 0], [5, 2, 1],
  ];
  for (const [k, seg, axis] of street) {
    const along = (seg + 0.5) * BLOCK;
    const dir = (k + seg) % 2 === 0 ? 1 : -1;
    if (axis === 0) ramps.push({ x: k * BLOCK, z: along, angle: dir > 0 ? 0 : Math.PI, len: 12, w: 5, h: 2.4 });
    else ramps.push({ x: along, z: k * BLOCK, angle: dir > 0 ? Math.PI / 2 : -Math.PI / 2, len: 12, w: 5, h: 2.4 });
  }
  const sp = AREAS.stunt;
  ramps.push({ x: sp.x - 50, z: sp.z - 60, angle: 0, len: 16, w: 10, h: 4.2 });
  ramps.push({ x: sp.x + 50, z: sp.z + 60, angle: Math.PI, len: 16, w: 10, h: 4.2 });
  ramps.push({ x: sp.x, z: sp.z - 20, angle: Math.PI / 2, len: 14, w: 8, h: 3.2 });
  ramps.push({ x: sp.x + 20, z: sp.z + 20, angle: -Math.PI / 2, len: 14, w: 8, h: 3.2 });
  ramps.push({ x: sp.x - 60, z: sp.z + 40, angle: Math.PI / 4, len: 10, w: 6, h: 2.2 });
  ramps.push({ x: sp.x + 60, z: sp.z - 40, angle: (-3 * Math.PI) / 4, len: 10, w: 6, h: 2.2 });

  const grid = new Map<number, AABB[]>();
  colliders.forEach((b) => addToGrid(grid, b));
  return { lots, buildings, colliders, trees, containers, cranes, chimneys, plazas, ramps, tunnels: TUNNELS, grid };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
const _seen = new Set<AABB>();

/** Push a circle out of the world's boxes; returns the impact speed. */
export function collideWorld(world: WorldData, pos: THREE.Vector3, vel: THREE.Vector2, r: number, bounce = 1.35) {
  let hit = 0;
  _seen.clear();
  const cx0 = Math.floor((pos.x - r) / CELL),
    cx1 = Math.floor((pos.x + r) / CELL);
  const cz0 = Math.floor((pos.z - r) / CELL),
    cz1 = Math.floor((pos.z + r) / CELL);
  for (let cx = cx0; cx <= cx1; cx++)
    for (let cz = cz0; cz <= cz1; cz++) {
      const list = world.grid.get(cellKey(cx, cz));
      if (!list) continue;
      for (const b of list) {
        if (_seen.has(b)) continue;
        _seen.add(b);
        hit = Math.max(hit, pushOut(pos, vel, r, b, bounce));
      }
    }
  // ramps are solid from the sides and the tall end
  for (const rp of world.ramps) {
    const dx = pos.x - rp.x;
    const dz = pos.z - rp.z;
    if (dx * dx + dz * dz > (rp.len + r + 2) ** 2) continue;
    const s = Math.sin(rp.angle),
      c = Math.cos(rp.angle);
    const u = dx * s + dz * c + rp.len / 2; // 0 at the low end
    const v = dx * c - dz * s;
    if (u < -r || u > rp.len + r || Math.abs(v) > rp.w / 2 + r) continue;
    const top = (rp.h * Math.min(rp.len, Math.max(0, u))) / rp.len;
    if (pos.y >= top - 0.7) continue; // driving on it
    // push out through the nearest open edge
    const toEnd = rp.len + r - u;
    const toSide = rp.w / 2 + r - Math.abs(v);
    let nx: number, nz: number, pen: number;
    if (toEnd < toSide) {
      nx = s;
      nz = c;
      pen = toEnd;
    } else {
      const sv = Math.sign(v) || 1;
      nx = c * sv;
      nz = -s * sv;
      pen = toSide;
    }
    if (pen <= 0) continue;
    pos.x += nx * pen;
    pos.z += nz * pen;
    const vn = vel.x * nx + vel.y * nz;
    if (vn < 0) {
      vel.x -= bounce * vn * nx;
      vel.y -= bounce * vn * nz;
      vel.multiplyScalar(0.7);
      hit = Math.max(hit, -vn);
    }
  }
  return hit;
}

function pushOut(pos: THREE.Vector3, vel: THREE.Vector2, r: number, b: AABB, bounce: number) {
  const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
  const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return 0;
  let nx: number, nz: number, pen: number;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    nx = dx / d;
    nz = dz / d;
    pen = r - d;
  } else {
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
    vel.x -= bounce * vn * nx;
    vel.y -= bounce * vn * nz;
    vel.multiplyScalar(0.7);
    return -vn;
  }
  return 0;
}

/** Height of the drivable surface under (x,z) for something currently at height y. */
export function groundHeight(world: WorldData, x: number, z: number, y: number) {
  let g = 0;
  for (const rp of world.ramps) {
    const dx = x - rp.x;
    const dz = z - rp.z;
    if (dx * dx + dz * dz > rp.len * rp.len) continue;
    const s = Math.sin(rp.angle),
      c = Math.cos(rp.angle);
    const u = dx * s + dz * c + rp.len / 2;
    const v = dx * c - dz * s;
    if (u < 0 || u > rp.len || Math.abs(v) > rp.w / 2) continue;
    const top = (rp.h * u) / rp.len;
    if (y >= top - 0.7) g = Math.max(g, top);
  }
  return g;
}

export function inTunnel(x: number, z: number) {
  return TUNNELS.some((t) => x > t.minX && x < t.maxX && z > t.minZ && z < t.maxZ);
}

/** Nearest road intersection to a point. */
export function nearestNode(x: number, z: number) {
  const i = Math.max(-HALF, Math.min(HALF, Math.round(x / BLOCK)));
  const j = Math.max(-HALF, Math.min(HALF, Math.round(z / BLOCK)));
  return { i, j, x: i * BLOCK, z: j * BLOCK };
}

/** Is (x,z) on a road surface? */
export function onRoad(x: number, z: number) {
  const half = (k: number) => (Math.abs(k) === HALF ? RING_W / 2 : ROAD / 2);
  const kx = Math.round(x / BLOCK);
  const kz = Math.round(z / BLOCK);
  return Math.abs(x - kx * BLOCK) < half(kx) || Math.abs(z - kz * BLOCK) < half(kz);
}

let cached: WorldData | null = null;
/** The world is deterministic: build it once and share it (scene, minimap, map). */
export function getWorld() {
  if (!cached) cached = generateWorld();
  return cached;
}

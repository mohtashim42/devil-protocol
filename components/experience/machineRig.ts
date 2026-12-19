// Procedural "M5 // Devil Protocol" machine.
// Every visible piece of the car is a Part with a car pose and a robot pose,
// so the transformation physically re-arranges the same panels into the robot.
// Replace these builders with a rigged GLB later without changing the API.
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rt } from "@/stores/experienceStore";
import { ARMORS, EYES, LIVERIES, PAINTS, type MachineConfig } from "@/lib/config";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x: number) => {
  const c1 = 1.70158,
    c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

// ---------------------------------------------------------------------------
// Body profile (side silhouette, z forward, y up)
// ---------------------------------------------------------------------------
const TOP: [number, number][] = [
  [-2.52, 0.88], [-2.4, 0.99], [-2.15, 1.04], [-1.6, 1.045], [-1.0, 1.025],
  [0.0, 1.01], [0.9, 1.0], [1.45, 0.955], [1.95, 0.885], [2.3, 0.8], [2.48, 0.68], [2.58, 0.6],
];
const BASE: [number, number][] = [
  [-2.52, 0.42], [-2.32, 0.25], [-2.0, 0.21], [2.1, 0.21], [2.4, 0.24], [2.58, 0.3],
];
const WHEEL_R = 0.36;
const WHEEL_X = 0.88;
const FRONT_Z = 1.52;
const REAR_Z = -1.45;
const ARCH_R = 0.44;

function contour(pts: [number, number][], z: number) {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, y0] = pts[i];
    const [z1, y1] = pts[i + 1];
    if (z <= z1) {
      const t = (z - z0) / (z1 - z0);
      const s = (1 - Math.cos(t * Math.PI)) / 2;
      return y0 + (y1 - y0) * s;
    }
  }
  return pts[pts.length - 1][1];
}
const topY = (z: number) => contour(TOP, z);
const bodyBottom = (z: number) => {
  let y = contour(BASE, z);
  for (const cz of [FRONT_Z, REAR_Z]) {
    const dz = z - cz;
    if (Math.abs(dz) < ARCH_R) y = Math.max(y, WHEEL_R + Math.sqrt(ARCH_R * ARCH_R - dz * dz));
  }
  return y;
};

type Taper = (x: number, y: number, z: number) => number;

/** Extrude a slice of a side profile across [xMin,xMax]; returns geometry centred on its own bbox centre. */
function profilePiece(
  z0: number,
  z1: number,
  xMin: number,
  xMax: number,
  top: (z: number) => number,
  bottom: (z: number) => number,
  taper?: Taper,
  bevel = 0.025
) {
  const pts: THREE.Vector2[] = [];
  const n = Math.max(3, Math.ceil((z1 - z0) / 0.02));
  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n;
    pts.push(new THREE.Vector2(z, top(z)));
  }
  for (let i = n; i >= 0; i--) {
    const z = z0 + ((z1 - z0) * i) / n;
    pts.push(new THREE.Vector2(z, bottom(z)));
  }
  const shape = new THREE.Shape(pts);
  let geo: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, xMax - xMin - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 4,
    steps: 1,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(xMax - bevel, 0, 0);
  if (taper) {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * taper(p.getX(i), p.getY(i), p.getZ(i)));
  }
  geo.deleteAttribute("normal");
  geo.deleteAttribute("uv");
  geo = mergeVertices(geo, 1e-4);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const center = geo.boundingBox!.getCenter(V());
  geo.translate(-center.x, -center.y, -center.z);
  return { geo, center };
}

// Plan-view rounding of the nose and tail
const bodyTaper: Taper = (_x, y, z) => {
  const front = smooth(2.1, 2.6, z) * 0.11;
  const rear = smooth(-2.15, -2.55, z) * 0.08;
  const lower = smooth(0.45, 0.2, y) * 0.03;
  return 1 - front - rear - lower;
};
const cabinTaper: Taper = (_x, y, z) => 1 - smooth(1.0, 1.46, y) * 0.24 - smooth(0.6, 1.0, z) * 0.04;

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
export interface Mats {
  paint: THREE.MeshPhysicalMaterial;
  carbon: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  caliper: THREE.MeshStandardMaterial;
  eye: THREE.MeshBasicMaterial;
  accent: THREE.MeshBasicMaterial;
  tail: THREE.MeshBasicMaterial;
  robotEye: THREE.MeshBasicMaterial;
  core: THREE.MeshBasicMaterial;
  seat: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
}

function makeMats(): Mats {
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: "#0d0e12",
      metalness: 0.75,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.4,
    }),
    carbon: new THREE.MeshStandardMaterial({ color: "#0b0c0f", metalness: 0.6, roughness: 0.32 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: "#06080c",
      metalness: 0.4,
      roughness: 0.04,
      transparent: true,
      opacity: 0.82,
      clearcoat: 1,
      envMapIntensity: 1.8,
    }),
    chrome: new THREE.MeshStandardMaterial({ color: "#c9ccd2", metalness: 1, roughness: 0.16 }),
    rubber: new THREE.MeshStandardMaterial({ color: "#0b0b0c", metalness: 0, roughness: 0.82 }),
    rim: new THREE.MeshStandardMaterial({ color: "#14151a", metalness: 0.85, roughness: 0.28 }),
    dark: new THREE.MeshStandardMaterial({ color: "#050507", metalness: 0.3, roughness: 0.6 }),
    frame: new THREE.MeshStandardMaterial({ color: "#3a3d45", metalness: 0.9, roughness: 0.3 }),
    caliper: new THREE.MeshStandardMaterial({ color: "#c4101f", metalness: 0.4, roughness: 0.35 }),
    eye: new THREE.MeshBasicMaterial({ color: "#ff1438", toneMapped: false }),
    accent: new THREE.MeshBasicMaterial({ color: "#ff1438", toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.08, 0.12), toneMapped: false }),
    robotEye: new THREE.MeshBasicMaterial({ color: "#ff1438", toneMapped: false }),
    core: new THREE.MeshBasicMaterial({ color: "#ff1438", toneMapped: false }),
    seat: new THREE.MeshStandardMaterial({ color: "#1a1a1e", metalness: 0.1, roughness: 0.7 }),
    glow: new THREE.MeshBasicMaterial({
      color: "#ff1438",
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  };
}

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------
type Kind = "body" | "robot" | "car" | "internal" | "core";
interface Limb {
  type: "leg" | "arm";
  side: 1 | -1;
  lower?: boolean;
}
interface Hinge {
  type: "door" | "hood";
  side?: 1 | -1;
  pivot: THREE.Vector3;
}
export interface Part {
  name: string;
  obj: THREE.Group;
  kind: Kind;
  carP: THREE.Vector3;
  carQ: THREE.Quaternion;
  robP: THREE.Vector3;
  robQ: THREE.Quaternion;
  robS: THREE.Vector3;
  delay: number;
  explode: THREE.Vector3;
  arc: number;
  spin?: { axis: THREE.Vector3; turns: number };
  hinge?: Hinge;
  limb?: Limb;
  center: THREE.Vector3; // world-space centre in car pose (for attaching details)
}

const q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const HALF_PI = Math.PI / 2;
const WHITE = new THREE.Color("#ffffff");
const ORANGE = new THREE.Color("#ff7a00");
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const _pivot = new THREE.Vector3();
const _rotQ = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _carQuat = new THREE.Quaternion();
const _carPos = new THREE.Vector3();

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r: number, h: number, seg = 24, r2 = r) => new THREE.CylinderGeometry(r, r2, h, seg);

export class MachineRig {
  root = new THREE.Group();
  body = new THREE.Group(); // tilts with driving physics
  parts: Part[] = [];
  mats = makeMats();
  spinGroups: THREE.Group[] = [];
  steerGroups: THREE.Group[] = [];
  rimVariants: Record<string, THREE.Object3D[]> = { blade: [], turbine: [], mono: [] };
  spoilerVariants: Record<string, THREE.Object3D[]> = { none: [], lip: [], wing: [] };
  heavyExtras: THREE.Object3D[] = [];
  infernoExtras: THREE.Object3D[] = [];
  headSpots: THREE.SpotLight[] = [];
  neon: THREE.Mesh;
  neonLight: THREE.PointLight;
  coreSpin: THREE.Object3D[] = [];
  flames: THREE.Group[] = [];
  signatures: THREE.Mesh[] = [];
  weaponVariants: Record<string, THREE.Object3D[]> = { fists: [], blade: [], cannon: [], shield: [] };
  plateMesh: THREE.Mesh | null = null;
  private plateCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  private plateTex = this.plateCanvas ? new THREE.CanvasTexture(this.plateCanvas) : null;
  private plateMat = new THREE.MeshStandardMaterial({ map: this.plateTex, roughness: 0.5, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 });
  private plateText = "";
  private sigMat = new THREE.MeshBasicMaterial({ map: signatureTexture(), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  private livery = { uLivery: { value: 0 }, uLivCol: { value: new THREE.Color("#ff1438") }, uLivCol2: { value: new THREE.Color("#060608") } };
  private flameOuter = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.1, 0.15), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private flameInner = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.5, 2.2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private flameGeoOuter = (() => {
    const g = new THREE.ConeGeometry(0.11, 0.9, 12, 1, true);
    g.translate(0, 0.45, 0);
    g.rotateX(-HALF_PI); // apex points backwards (-z)
    return g;
  })();
  private flameGeoInner = (() => {
    const g = new THREE.ConeGeometry(0.06, 0.5, 10, 1, true);
    g.translate(0, 0.25, 0);
    g.rotateX(-HALF_PI);
    return g;
  })();
  private cfg: MachineConfig | null = null;
  private headlightsOn = true;
  private eyeColor = new THREE.Color("#ff1438");
  private tmpP = V();
  private tmpQ = new THREE.Quaternion();
  private tmpQ2 = new THREE.Quaternion();
  private tmpV = V();
  private axisX = V(1, 0, 0);
  private axisY = V(0, 1, 0);
  time = 0;

  constructor() {
    installLivery(this.mats.paint, this.livery);
    this.root.add(this.body);
    this.buildBody();
    this.buildWheels();
    this.buildInterior();
    this.buildInternals();
    this.buildSkeleton();

    // Neon underglow
    const tex = radialTexture();
    this.neon = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 6.4),
      new THREE.MeshBasicMaterial({
        map: tex,
        color: "#ff1438",
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.neon.rotation.x = -HALF_PI;
    this.neon.position.y = 0.015;
    this.neon.renderOrder = 2;
    this.root.add(this.neon);
    this.neonLight = new THREE.PointLight("#ff1438", 3, 6, 1.5);
    this.neonLight.position.set(0, 0.12, 0);
    this.root.add(this.neonLight);

    // Shadows: only larger pieces cast; no self-shadow receiving (big fill-rate saving)
    this.root.traverse((o) => {
      const mm = o as THREE.Mesh;
      if (!mm.isMesh) return;
      mm.receiveShadow = false;
      const g = mm.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      mm.castShadow = (g.boundingSphere?.radius ?? 0) * Math.max(mm.scale.x, mm.scale.y, mm.scale.z) > 0.3 && !(mm.material as THREE.Material).transparent;
    });
  }

  // ---- part helpers -------------------------------------------------------
  private addPart(p: Omit<Part, "obj" | "robS" | "arc" | "explode" | "delay"> & Partial<Pick<Part, "robS" | "arc" | "explode" | "delay">>, ...children: THREE.Object3D[]) {
    const obj = new THREE.Group();
    obj.name = p.name;
    children.forEach((c) => obj.add(c));
    const part: Part = {
      robS: V(1, 1, 1),
      arc: 0.6,
      explode: V(),
      delay: 0,
      ...p,
      obj,
    };
    obj.position.copy(part.carP);
    obj.quaternion.copy(part.carQ);
    this.body.add(obj);
    this.parts.push(part);
    return part;
  }

  /** Attach a detail mesh at a world (car-pose) position to a part. */
  private attach(part: Part, m: THREE.Object3D, wx: number, wy: number, wz: number) {
    m.position.set(wx - part.center.x, wy - part.center.y, wz - part.center.z);
    part.obj.add(m);
    return m;
  }

  private panel(
    name: string,
    z0: number,
    z1: number,
    xMin: number,
    xMax: number,
    bottom: (z: number) => number,
    mat: THREE.Material,
    pose: { robP: THREE.Vector3; robQ: THREE.Quaternion; robS?: THREE.Vector3; delay?: number; explode?: THREE.Vector3; limb?: Limb; hinge?: Hinge; arc?: number; spin?: Part["spin"] },
    top: (z: number) => number = topY,
    taper: Taper = bodyTaper
  ) {
    const { geo, center } = profilePiece(z0, z1, xMin, xMax, top, bottom, taper);
    if (mat === this.mats.paint) tagLivery(geo, center);
    return this.addPart({ name, kind: "body", carP: center.clone(), carQ: q(), center, ...pose }, mesh(geo, mat));
  }

  // ---- body -------------------------------------------------------------------
  private buildBody() {
    const m = this.mats;
    const flat = (y: number) => () => y;

    // NOSE -> chest (headlights become the chest lights)
    const nose = this.panel("nose", 1.95, 2.58, -1.0, 1.0, bodyBottom, m.paint, {
      robP: V(0, 4.42, 0.42),
      robQ: q(0.08, 0, 0),
      robS: V(0.92, 1, 1),
      delay: 0.12,
      explode: V(0, 0.25, 1.1),
      arc: 1.2,
    });
    // headlights: angular "devil eye" hooks
    for (const s of [-1, 1]) {
      const housing = mesh(box(0.5, 0.15, 0.1), m.dark);
      housing.rotation.z = s * -0.12;
      this.attach(nose, housing, s * 0.6, 0.72, 2.43);
      const upper = mesh(box(0.46, 0.028, 0.03), m.eye, false);
      upper.rotation.z = s * -0.16;
      this.attach(nose, upper, s * 0.6, 0.765, 2.49);
      const hook = mesh(box(0.16, 0.026, 0.03), m.eye, false);
      hook.rotation.z = s * 0.75;
      this.attach(nose, hook, s * 0.36, 0.715, 2.5);
      const lower = mesh(box(0.22, 0.022, 0.03), m.eye, false);
      lower.rotation.z = s * -0.1;
      this.attach(nose, lower, s * 0.68, 0.685, 2.485);
      // side intakes + red edge
      const intake = mesh(box(0.34, 0.24, 0.08), m.dark);
      intake.rotation.z = s * 0.2;
      this.attach(nose, intake, s * 0.7, 0.4, 2.5);
      const edge = mesh(box(0.36, 0.018, 0.02), m.accent, false);
      edge.rotation.z = s * 0.55;
      this.attach(nose, edge, s * 0.66, 0.33, 2.54);
    }
    // one wide headlight beam (one light instead of two keeps every shader cheaper)
    const spot = new THREE.SpotLight("#ffffff", 0, 24, 0.62, 0.6, 1.4);
    this.attach(nose, spot, 0, 0.72, 2.5);
    const target = new THREE.Object3D();
    this.attach(nose, target, 0, 0.0, 9);
    spot.target = target;
    this.headSpots.push(spot);
    // "devil grin" upper slit + central intake
    this.attach(nose, mesh(box(0.62, 0.05, 0.06), m.dark), 0, 0.68, 2.5);
    this.attach(nose, mesh(box(0.5, 0.012, 0.02), m.accent, false), 0, 0.68, 2.535);
    const intake = mesh(box(1.0, 0.22, 0.08), m.dark);
    this.attach(nose, intake, 0, 0.42, 2.53);
    for (let i = -4; i <= 4; i++) this.attach(nose, mesh(box(0.012, 0.2, 0.03), m.carbon), i * 0.1, 0.42, 2.57);
    // splitter + red lip line
    this.attach(nose, mesh(box(2.0, 0.035, 0.3), m.carbon), 0, 0.2, 2.47);
    this.attach(nose, mesh(box(1.9, 0.014, 0.015), m.accent, false), 0, 0.215, 2.625);

    // HOOD -> lower chest / abdomen plate
    const hood = this.panel("hood", 0.92, 1.95, -0.86, 0.86, flat(0.76), m.paint, {
      robP: V(0, 3.72, 0.46),
      robQ: q(HALF_PI + 0.08, 0, 0),
      robS: V(0.72, 1, 1),
      delay: 0.16,
      explode: V(0, 1.25, 0.2),
      hinge: { type: "hood", pivot: V(0, 1.0, 0.92) },
      arc: 1.4,
    });
    for (const s of [-1, 1]) {
      const vent = mesh(box(0.2, 0.03, 0.42), m.dark);
      vent.rotation.x = -0.12;
      this.attach(hood, vent, s * 0.42, 0.985, 1.45);
      for (let i = 0; i < 4; i++) this.attach(hood, mesh(box(0.2, 0.012, 0.015), m.carbon), s * 0.42, 1.0, 1.28 + i * 0.1);
    }
    const dome = mesh(box(0.5, 0.06, 0.8), m.paint);
    dome.rotation.x = -0.06;
    this.attach(hood, dome, 0, 0.99, 1.38);

    // TRUNK halves -> thigh plates
    for (const s of [-1, 1] as const) {
      this.panel(`trunk${s}`, -1.95, -1.0, s < 0 ? -0.86 : 0, s < 0 ? 0 : 0.86, flat(0.76), m.paint, {
        robP: V(s * 0.6, 2.2, 0.34),
        robQ: q(HALF_PI, 0, 0),
        delay: 0.22,
        explode: V(s * 0.3, 1.0, -0.4),
        limb: { type: "leg", side: s },
      });
    }

    for (const s of [-1, 1] as const) {
      const xo = s > 0 ? [0.86, 1.02] : [-1.02, -0.86];
      const xd = s > 0 ? [0.84, 0.98] : [-0.98, -0.84];
      // FRONT FENDER -> shoulder pauldron
      const fender = this.panel(`fender${s}`, 0.92, 1.95, xo[0], xo[1], bodyBottom, m.paint, {
        robP: V(s * 1.32, 4.86, 0.02),
        robQ: q(0, 0, s * 0.62),
        robS: V(1.6, 1.15, 1.1),
        delay: 0.05,
        explode: V(s * 0.9, 0.3, 0.3),
        arc: 1.0,
      });
      for (let i = 0; i < 3; i++) {
        const slit = mesh(box(0.03, 0.03, 0.22), m.dark);
        slit.rotation.x = 0.5;
        this.attach(fender, slit, s * 1.03, 0.72 - i * 0.07, 1.05 - i * 0.02);
      }
      // arch trim
      const trim = mesh(new THREE.TorusGeometry(ARCH_R + 0.01, 0.018, 6, 28, Math.PI), m.carbon);
      trim.rotation.y = HALF_PI;
      this.attach(fender, trim, s * 1.0, WHEEL_R, FRONT_Z);

      // FRONT DOOR -> upper arm armour
      const fdoor = this.panel(`fdoor${s}`, -0.2, 0.92, xd[0], xd[1], flat(0.3), m.paint, {
        robP: V(s * 1.52, 3.92, 0.02),
        robQ: q(HALF_PI, 0, 0),
        delay: 0.0,
        explode: V(s * 1.0, 0.15, 0.1),
        hinge: { type: "door", side: s, pivot: V(s * 0.98, 0.6, 0.92) },
        limb: { type: "arm", side: s },
        arc: 0.8,
      });
      const mirror = mesh(box(0.2, 0.11, 0.2), m.paint);
      this.attach(fdoor, mirror, s * 1.1, 1.08, 0.7);
      this.attach(fdoor, mesh(box(0.12, 0.03, 0.03), m.accent, false), s * 1.15, 1.04, 0.79);
      this.attach(fdoor, mesh(box(0.02, 0.03, 0.18), m.chrome), s * 0.99, 0.88, 0.2);
      // RED character line
      this.attach(fdoor, mesh(box(0.01, 0.01, 1.05), m.accent, false), s * 0.985, 0.62, 0.36);
      // Creator Edition signature (only with the secret gold paint)
      const sig = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.17), this.sigMat);
      sig.rotation.y = s * HALF_PI;
      sig.renderOrder = 2;
      this.attach(fdoor, sig, s * 0.995, 0.46, 0.36);
      this.signatures.push(sig);

      // REAR DOOR -> shin armour
      const rdoor = this.panel(`rdoor${s}`, -1.0, -0.2, xd[0], xd[1], flat(0.3), m.paint, {
        robP: V(s * 0.8, 1.12, 0.06),
        robQ: q(HALF_PI, 0, 0),
        robS: V(1.1, 1.3, 1),
        delay: 0.08,
        explode: V(s * 1.0, 0.15, -0.1),
        hinge: { type: "door", side: s, pivot: V(s * 0.98, 0.6, -0.2) },
        limb: { type: "leg", side: s, lower: true },
        arc: 0.5,
      });
      this.attach(rdoor, mesh(box(0.02, 0.03, 0.16), m.chrome), s * 0.99, 0.88, -0.75);
      this.attach(rdoor, mesh(box(0.01, 0.01, 0.8), m.accent, false), s * 0.985, 0.62, -0.6);

      // REAR QUARTER -> forearm armour
      const quarter = this.panel(`quarter${s}`, -1.95, -1.0, xo[0], xo[1], bodyBottom, m.paint, {
        robP: V(s * 1.6, 2.86, 0.02),
        robQ: q(HALF_PI, 0, 0),
        robS: V(1.2, 1, 1.1),
        delay: 0.1,
        explode: V(s * 0.9, 0.3, -0.3),
        limb: { type: "arm", side: s, lower: true },
        arc: 0.8,
      });
      const trimR = mesh(new THREE.TorusGeometry(ARCH_R + 0.01, 0.018, 6, 28, Math.PI), m.carbon);
      trimR.rotation.y = HALF_PI;
      this.attach(quarter, trimR, s * 1.0, WHEEL_R, REAR_Z);
      const intakeR = mesh(box(0.04, 0.12, 0.24), m.dark);
      this.attach(quarter, intakeR, s * 1.02, 0.74, -1.02);

      // REAR BUMPER half -> foot
      const bump = this.panel(`bumper${s}`, -2.52, -1.95, s < 0 ? -1.0 : 0, s < 0 ? 0 : 1.0, bodyBottom, m.paint, {
        robP: V(s * 0.64, 0.36, 0.12),
        robQ: q(0, Math.PI, 0),
        robS: V(0.72, 1, 1.35),
        delay: 0.28,
        explode: V(s * 0.25, 0.2, -1.1),
        limb: { type: "leg", side: s, lower: true },
        arc: 0.4,
      });
      // L-shaped taillight + light bar
      this.attach(bump, mesh(box(0.42, 0.035, 0.03), m.tail, false), s * 0.66, 0.9, -2.49);
      this.attach(bump, mesh(box(0.035, 0.16, 0.03), m.tail, false), s * 0.86, 0.83, -2.47);
      this.attach(bump, mesh(box(0.44, 0.012, 0.02), m.tail, false), s * 0.23, 0.93, -2.5);
      // exhaust tips
      for (const x of [0.5, 0.7]) {
        const tip = mesh(cyl(0.055, 0.14, 20), m.chrome);
        tip.rotation.x = HALF_PI;
        this.attach(bump, tip, s * x, 0.32, -2.5);
        const inner = mesh(cyl(0.042, 0.15, 16), m.dark);
        inner.rotation.x = HALF_PI;
        this.attach(bump, inner, s * x, 0.32, -2.505);
        // exhaust flame (hidden until the engine pops)
        const flame = new THREE.Group();
        const fo = new THREE.Mesh(this.flameGeoOuter, this.flameOuter);
        const fi = new THREE.Mesh(this.flameGeoInner, this.flameInner);
        fo.renderOrder = fi.renderOrder = 3;
        flame.add(fo, fi);
        flame.visible = false;
        this.attach(bump, flame, s * x, 0.32, -2.58);
        this.flames.push(flame);
      }
      // licence plate (one plate, carried by the right bumper half)
      if (s > 0) {
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), this.plateMat);
        plate.rotation.y = Math.PI;
        this.attach(bump, plate, 0, 0.56, -2.537);
        this.plateMesh = plate;
      }
      // diffuser fins
      for (let i = 0; i < 3; i++) this.attach(bump, mesh(box(0.025, 0.16, 0.34), m.carbon), s * (0.1 + i * 0.12), 0.29, -2.33);
      this.attach(bump, mesh(box(0.9, 0.012, 0.012), m.accent, false), s * 0.5, 0.215, -2.52);
    }

    // CHASSIS / floor + side skirts -> back armour
    const { geo: chassisGeo, center: cc } = profilePiece(-1.0, 0.92, -0.84, 0.84, () => 0.5, () => 0.2, undefined, 0.03);
    const chassis = this.addPart(
      { name: "chassis", kind: "body", carP: cc.clone(), carQ: q(), center: cc, robP: V(0, 3.78, -0.42), robQ: q(-HALF_PI, 0, 0), robS: V(0.78, 0.9, 1), delay: 0.2, explode: V(0, -0.05, 0), arc: 1.4 },
      mesh(chassisGeo, m.carbon)
    );
    for (const s of [-1, 1]) {
      this.attach(chassis, mesh(box(0.14, 0.1, 2.0), m.carbon), s * 0.96, 0.24, -0.04);
      this.attach(chassis, mesh(box(0.012, 0.014, 1.95), m.accent, false), s * 1.035, 0.215, -0.04);
    }

    // CABIN (greenhouse + roof) -> backpack
    const cabTop = (z: number) =>
      contour(
        [
          [-1.88, 1.02], [-1.35, 1.25], [-0.75, 1.43], [0.0, 1.45], [0.32, 1.41], [0.98, 0.98],
        ],
        z
      );
    const { geo: cabGeo, center: cabC } = profilePiece(-1.85, 0.97, -0.8, 0.8, cabTop, () => 0.97, cabinTaper, 0.04);
    const cabin = this.addPart(
      { name: "cabin", kind: "body", carP: cabC.clone(), carQ: q(), center: cabC, robP: V(0, 4.4, -0.92), robQ: q(-HALF_PI - 0.12, 0, 0), delay: 0.24, explode: V(0, 1.7, 0), arc: 1.8 },
      mesh(cabGeo, m.glass)
    );
    const { geo: roofGeo, center: roofC } = profilePiece(-0.95, 0.28, -0.8, 0.8, (z) => cabTop(z) + 0.018, (z) => cabTop(z) - 0.03, cabinTaper, 0.012);
    tagLivery(roofGeo, roofC);
    this.attach(cabin, mesh(roofGeo, m.paint), roofC.x, roofC.y, roofC.z);
    // B-pillars
    for (const s of [-1, 1]) {
      const pil = mesh(box(0.03, 0.42, 0.12), m.dark);
      pil.rotation.z = s * 0.2;
      this.attach(cabin, pil, s * 0.72, 1.2, -0.2);
    }
    // shark-fin
    this.attach(cabin, mesh(box(0.05, 0.06, 0.18), m.paint), 0, 1.47, -0.7);

    // SPOILER -> back fins
    const spoiler = this.addPart({ name: "spoiler", kind: "body", carP: V(0, 1.05, -1.95), carQ: q(), center: V(0, 1.05, -1.95), robP: V(0, 5.05, -1.25), robQ: q(-0.35, 0, 0), robS: V(1.25, 1.25, 1.25), delay: 0.3, explode: V(0, 1.2, -0.8), arc: 2.0 });
    const wing = new THREE.Group();
    for (const s of [-1, 1]) {
      const up = mesh(box(0.04, 0.32, 0.16), m.carbon);
      up.position.set(s * 0.55, 0.16, -0.05);
      up.rotation.x = 0.2;
      wing.add(up);
      const plate = mesh(box(0.03, 0.2, 0.42), m.carbon);
      plate.position.set(s * 0.93, 0.34, -0.12);
      wing.add(plate);
    }
    const foil = mesh(box(1.86, 0.035, 0.36), m.carbon);
    foil.position.set(0, 0.33, -0.12);
    foil.rotation.x = -0.12;
    wing.add(foil);
    const foilEdge = mesh(box(1.84, 0.012, 0.012), m.accent, false);
    foilEdge.position.set(0, 0.33, -0.31);
    wing.add(foilEdge);
    spoiler.obj.add(wing);
    this.spoilerVariants.wing.push(wing);
    const lip = mesh(box(1.5, 0.05, 0.14), m.carbon);
    lip.position.set(0, 0.01, -0.33);
    lip.rotation.x = 0.35;
    spoiler.obj.add(lip);
    this.spoilerVariants.lip.push(lip);
  }

  // ---- wheels -----------------------------------------------------------------
  private buildWheels() {
    const m = this.mats;
    const tirePts = [
      [0.25, -0.15], [0.335, -0.152], [0.358, -0.13], [0.362, -0.06], [0.362, 0.06], [0.358, 0.13], [0.335, 0.152], [0.25, 0.15],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const tireGeo = new THREE.LatheGeometry(tirePts, 48);
    tireGeo.rotateZ(HALF_PI);

    const defs: { name: string; s: 1 | -1; z: number; front: boolean }[] = [];
    for (const s of [-1, 1] as const) {
      defs.push({ name: `wheelF${s}`, s, z: FRONT_Z, front: true });
      defs.push({ name: `wheelR${s}`, s, z: REAR_Z, front: false });
    }
    for (const d of defs) {
      const steer = new THREE.Group();
      const spin = new THREE.Group();
      steer.add(spin);
      spin.add(mesh(tireGeo, m.rubber));
      const barrel = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.26, 32, 1, true), m.rim);
      barrel.rotation.z = HALF_PI;
      (barrel.material as THREE.Material).side = THREE.DoubleSide;
      spin.add(barrel);
      const lip = mesh(new THREE.TorusGeometry(0.25, 0.014, 8, 40), m.chrome);
      lip.rotation.y = HALF_PI;
      lip.position.x = d.s * 0.135;
      spin.add(lip);
      for (const style of ["blade", "turbine", "mono"] as const) {
        const face = buildRimFace(style, d.s, m);
        spin.add(face);
        this.rimVariants[style].push(face);
      }
      this.spinGroups.push(spin);
      if (d.front) this.steerGroups.push(steer);
      const carP = V(d.s * WHEEL_X, WHEEL_R, d.z);
      this.addPart(
        {
          name: d.name,
          kind: "body",
          carP,
          carQ: q(),
          center: carP.clone(),
          robP: d.front ? V(d.s * 1.22, 4.62, -0.52) : V(d.s * 0.66, 1.2, -0.46),
          robQ: d.front ? q(0, 0, d.s * 0.5) : q(),
          robS: d.front ? V(0.9, 0.9, 0.9) : V(1, 1, 1),
          delay: d.front ? 0.06 : 0.14,
          explode: V(d.s * 0.95, 0, 0),
          spin: { axis: V(1, 0, 0), turns: 2 },
          limb: d.front ? undefined : { type: "leg", side: d.s, lower: true },
          arc: 0.9,
        },
        steer
      );
    }
  }

  // ---- interior (car only) --------------------------------------------------
  private buildInterior() {
    const m = this.mats;
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      for (const z of [0.15, -0.85]) {
        const base = mesh(box(0.5, 0.14, 0.5), m.seat);
        base.position.set(s * 0.38, 0.6, z);
        const back = mesh(box(0.5, 0.62, 0.12), m.seat);
        back.position.set(s * 0.38, 0.92, z - 0.28);
        back.rotation.x = -0.18;
        const stripe = mesh(box(0.06, 0.6, 0.02), m.accent, false);
        stripe.position.set(s * 0.38, 0.92, z - 0.21);
        stripe.rotation.x = -0.18;
        g.add(base, back, stripe);
      }
    }
    const dash = mesh(box(1.6, 0.22, 0.38), m.dark);
    dash.position.set(0, 0.88, 0.76);
    const screen = mesh(box(0.7, 0.14, 0.02), m.glow);
    screen.position.set(-0.15, 1.0, 0.6);
    screen.rotation.x = -0.4;
    const wheel = mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 28), m.dark);
    wheel.position.set(0.38, 0.92, 0.5);
    wheel.rotation.x = -0.35;
    const console = mesh(box(0.22, 0.2, 1.3), m.dark);
    console.position.set(0, 0.6, -0.1);
    g.add(dash, screen, wheel, console);
    this.addPart({ name: "interior", kind: "car", carP: V(), carQ: q(), center: V(), robP: V(0, 3.6, -0.1), robQ: q(), explode: V(0, 0.45, 0) }, g);
  }

  // ---- internals: engine, suspension, brakes, core ----------------------------
  private buildInternals() {
    const m = this.mats;
    // V8 engine
    const eng = new THREE.Group();
    const block = mesh(box(0.56, 0.3, 0.7), m.frame);
    block.position.y = -0.05;
    eng.add(block);
    for (const s of [-1, 1]) {
      const head = mesh(box(0.2, 0.16, 0.68), m.dark);
      head.position.set(s * 0.22, 0.13, 0);
      head.rotation.z = s * -0.55;
      eng.add(head);
      const turbo = mesh(new THREE.TorusGeometry(0.08, 0.04, 10, 20), m.chrome);
      turbo.position.set(s * 0.38, -0.02, 0.22);
      turbo.rotation.y = HALF_PI;
      eng.add(turbo);
    }
    const plenum = mesh(box(0.34, 0.08, 0.62), m.carbon);
    plenum.position.y = 0.21;
    eng.add(plenum);
    for (const s of [-1, 1]) {
      const strip = mesh(box(0.02, 0.012, 0.6), m.accent, false);
      strip.position.set(s * 0.1, 0.255, 0);
      eng.add(strip);
    }
    const radiator = mesh(box(1.2, 0.36, 0.06), m.frame);
    radiator.position.set(0, -0.02, 0.62);
    eng.add(radiator);
    this.addPart({ name: "engine", kind: "internal", carP: V(0, 0.52, 1.38), carQ: q(), center: V(0, 0.52, 1.38), robP: V(0, 3.9, 0), robQ: q(), explode: V(0, 0.35, 0.1) }, eng);

    // driveshaft + diff
    const ds = new THREE.Group();
    const shaft = mesh(cyl(0.05, 2.5, 12), m.chrome);
    shaft.rotation.x = HALF_PI;
    ds.add(shaft);
    const diff = mesh(box(0.34, 0.22, 0.26), m.frame);
    diff.position.z = -1.35;
    ds.add(diff);
    this.addPart({ name: "driveline", kind: "internal", carP: V(0, 0.33, -0.1), carQ: q(), center: V(0, 0.33, -0.1), robP: V(0, 3.0, 0), robQ: q(), explode: V(0, -0.02, 0) }, ds);

    // coilovers + brakes at each corner
    const helix = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => V(Math.cos(i * 0.62) * 0.075, i * 0.0055, Math.sin(i * 0.62) * 0.075))),
      120,
      0.013,
      6
    );
    helix.translate(0, -0.16, 0);
    for (const s of [-1, 1] as const) {
      for (const z of [FRONT_Z, REAR_Z]) {
        const co = new THREE.Group();
        co.add(mesh(helix, m.caliper));
        co.add(mesh(cyl(0.035, 0.42, 12), m.chrome));
        const top = mesh(cyl(0.09, 0.03, 16), m.frame);
        top.position.y = 0.2;
        co.add(top);
        co.rotation.z = s * 0.15;
        this.addPart({ name: `coil${s}${z}`, kind: "internal", carP: V(s * 0.62, 0.62, z), carQ: q(0, 0, s * 0.15), center: V(s * 0.62, 0.62, z), robP: V(0, 3, 0), robQ: q(), explode: V(s * 0.25, 0.55, 0) }, co);

        const br = new THREE.Group();
        const disc = mesh(cyl(0.2, 0.03, 32), m.frame);
        disc.rotation.z = HALF_PI;
        br.add(disc);
        const hat = mesh(cyl(0.09, 0.05, 20), m.chrome);
        hat.rotation.z = HALF_PI;
        br.add(hat);
        const cal = mesh(box(0.08, 0.13, 0.2), m.caliper);
        cal.position.set(s * 0.02, 0.15, -0.05);
        cal.rotation.x = 0.35;
        br.add(cal);
        this.addPart({ name: `brake${s}${z}`, kind: "internal", carP: V(s * (WHEEL_X - 0.01), WHEEL_R, z), carQ: q(), center: V(s * WHEEL_X, WHEEL_R, z), robP: V(0, 3, 0), robQ: q(), explode: V(s * 0.5, 0, 0) }, br);
      }
    }

    // DP-01 transformation core -> robot reactor
    const core = new THREE.Group();
    const ico = mesh(new THREE.IcosahedronGeometry(0.13, 1), m.core, false);
    core.add(ico);
    const halo = mesh(new THREE.SphereGeometry(0.26, 24, 16), m.glow, false);
    core.add(halo);
    for (let i = 0; i < 3; i++) {
      const ring = mesh(new THREE.TorusGeometry(0.2 + i * 0.05, 0.012, 8, 48), i === 1 ? m.accent : m.frame);
      ring.rotation.set(i * 1.1, i * 0.7, 0);
      core.add(ring);
      this.coreSpin.push(ring);
    }
    this.addPart({ name: "core", kind: "core", carP: V(0, 0.62, -0.35), carQ: q(), center: V(0, 0.62, -0.35), robP: V(0, 4.02, 0.72), robQ: q(), robS: V(1.1, 1.1, 1.1), delay: 0.3, explode: V(0, 1.0, 0), arc: 0.6 }, core);
  }

  // ---- robot-only skeleton ----------------------------------------------------
  private buildSkeleton() {
    const m = this.mats;
    const add = (name: string, robP: THREE.Vector3, obj: THREE.Object3D, extra: Partial<Part> = {}, robQ = q()) =>
      this.addPart({ name, kind: "robot", carP: V(0, 0.6, 0), carQ: q(), center: V(), robP, robQ, delay: 0.4, ...extra }, obj);
    const grp = (...items: THREE.Object3D[]) => {
      const g = new THREE.Group();
      items.forEach((i) => g.add(i));
      return g;
    };
    const at = (o: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      return o;
    };

    // torso frame
    const torso = grp(
      at(mesh(box(1.36, 0.95, 0.82), m.frame), 0, 0, 0),
      at(mesh(box(1.5, 0.22, 0.7), m.dark), 0, 0.45, 0),
      at(mesh(box(0.04, 0.6, 0.02), m.accent, false), -0.5, -0.05, 0.42),
      at(mesh(box(0.04, 0.6, 0.02), m.accent, false), 0.5, -0.05, 0.42)
    );
    add("torso", V(0, 4.25, 0), torso);
    const abs = grp(
      ...[0, 1, 2].map((i) => at(mesh(box(0.8 - i * 0.06, 0.16, 0.56), i % 2 ? m.dark : m.frame), 0, -i * 0.2, 0)),
      at(mesh(cyl(0.14, 0.7, 12), m.chrome), 0, -0.2, -0.1)
    );
    add("abs", V(0, 3.62, 0), abs);
    const pelvis = grp(
      at(mesh(box(1.1, 0.42, 0.66), m.frame), 0, 0, 0),
      at(mesh(box(0.36, 0.5, 0.3), m.dark), 0, -0.12, 0.25),
      at(mesh(box(0.3, 0.02, 0.02), m.accent, false), 0, -0.05, 0.41)
    );
    add("pelvis", V(0, 2.86, 0), pelvis);

    // head
    const horn = (s: number, scale: number) => {
      const h = new THREE.Group();
      const c1 = mesh(cyl(0.035 * scale, 0.22 * scale, 8, 0.06 * scale), m.frame);
      c1.position.set(0, 0.1 * scale, 0);
      const c2 = mesh(new THREE.ConeGeometry(0.035 * scale, 0.24 * scale, 8), m.frame);
      c2.position.set(s * 0.06 * scale, 0.3 * scale, -0.04 * scale);
      c2.rotation.z = -s * 0.5;
      h.add(c1, c2);
      h.rotation.z = -s * 0.6;
      h.rotation.x = -0.3;
      return h;
    };
    const eyeL = at(mesh(box(0.16, 0.035, 0.03), m.robotEye, false), -0.11, 0.05, 0.27, 0, 0, -0.28);
    const eyeR = at(mesh(box(0.16, 0.035, 0.03), m.robotEye, false), 0.11, 0.05, 0.27, 0, 0, 0.28);
    const head = grp(
      at(mesh(box(0.46, 0.44, 0.48), m.frame), 0, 0, 0),
      at(mesh(box(0.38, 0.2, 0.12), m.dark), 0, 0.04, 0.22),
      at(mesh(new THREE.ConeGeometry(0.2, 0.22, 4), m.frame), 0, -0.24, 0.12, Math.PI, Math.PI / 4, 0),
      at(mesh(box(0.06, 0.22, 0.42), m.paint), 0, 0.27, -0.02),
      at(horn(1, 1), 0.2, 0.2, 0),
      at(horn(-1, 1), -0.2, 0.2, 0),
      eyeL,
      eyeR,
      at(mesh(box(0.1, 0.06, 0.06), m.robotEye, false), 0, -0.12, 0.26)
    );
    const neck = mesh(cyl(0.12, 0.3, 12), m.chrome);
    add("neck", V(0, 4.92, 0), neck);
    add("head", V(0, 5.28, 0.05), head, { delay: 0.5 });
    // heavy armour horns
    const bigHorns = grp(at(horn(1, 1.8), 0.24, 0.24, 0), at(horn(-1, 1.8), -0.24, 0.24, 0));
    head.add(bigHorns);
    this.heavyExtras.push(bigHorns);

    // arms
    for (const s of [-1, 1] as const) {
      add(`shoulder${s}`, V(s * 1.0, 4.5, 0), mesh(new THREE.SphereGeometry(0.27, 20, 14), m.chrome), { limb: { type: "arm", side: s } });
      add(`uarm${s}`, V(s * 1.36, 3.92, 0), grp(mesh(cyl(0.16, 1.0, 14), m.frame), at(mesh(box(0.02, 0.7, 0.02), m.accent, false), s * 0.16, 0, 0.08)), { limb: { type: "arm", side: s } });
      add(`elbow${s}`, V(s * 1.42, 3.36, 0), mesh(new THREE.SphereGeometry(0.2, 16, 12), m.dark), { limb: { type: "arm", side: s, lower: true } });
      add(`farm${s}`, V(s * 1.46, 2.86, 0), mesh(cyl(0.19, 0.95, 14, 0.15), m.frame), { limb: { type: "arm", side: s, lower: true } });
      const fingers = [0, 1, 2, 3].map((i) => at(mesh(box(0.07, 0.24, 0.08), m.dark), s * 0.04 * 0 + (i - 1.5) * 0.085, -0.24, 0.04, 0.25, 0, 0));
      const hand = grp(at(mesh(box(0.34, 0.3, 0.34), m.frame), 0, 0, 0), ...fingers, at(mesh(box(0.08, 0.2, 0.08), m.dark), 0, -0.12, 0.2, 0.8, 0, 0), at(mesh(box(0.36, 0.02, 0.02), m.accent, false), 0, 0.1, 0.18));
      add(`hand${s}`, V(s * 1.48, 2.2, 0.04), hand, { limb: { type: "arm", side: s, lower: true } });
      // heavy armour shoulder spikes
      const spikes = grp(
        ...[0, 1, 2].map((i) => at(mesh(new THREE.ConeGeometry(0.07, 0.42, 6), m.frame), (i - 1) * 0.22, 0.25, 0, 0, 0, -s * 0.35))
      );
      add(`spikes${s}`, V(s * 1.45, 5.05, 0), spikes, { delay: 0.55 });
      this.heavyExtras.push(spikes);
    }
    // weapons (one set is visible, chosen in the configurator)
    const weapon = (id: string, name: string, side: 1 | -1, robP: THREE.Vector3, ...items: THREE.Object3D[]) => {
      const inner = grp(...items);
      this.weaponVariants[id].push(inner);
      add(name, robP, inner, { limb: { type: "arm", side, lower: true }, delay: 0.62 });
    };
    weapon(
      "blade",
      "w-blade",
      1,
      V(1.5, 1.35, 0.1),
      at(mesh(box(0.05, 1.7, 0.2), m.chrome), 0, 0, 0),
      at(mesh(new THREE.ConeGeometry(0.1, 0.36, 4), m.chrome), 0, -1.02, 0, Math.PI, Math.PI / 4, 0),
      at(mesh(box(0.014, 1.62, 0.02), m.accent, false), 0, -0.02, 0.11),
      at(mesh(box(0.3, 0.08, 0.3), m.dark), 0, 0.86, 0)
    );
    weapon(
      "cannon",
      "w-cannon",
      1,
      V(1.66, 2.7, 0.14),
      at(mesh(cyl(0.15, 1.1, 16, 0.17), m.frame), 0, 0, 0),
      at(mesh(cyl(0.1, 0.3, 14), m.dark), 0, -0.66, 0),
      at(mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 24), m.accent, false), 0, -0.82, 0, HALF_PI, 0, 0),
      at(mesh(new THREE.CircleGeometry(0.08, 16), m.core, false), 0, -0.83, 0, HALF_PI, 0, 0),
      at(mesh(box(0.02, 0.8, 0.02), m.accent, false), 0.16, 0, 0)
    );
    weapon(
      "shield",
      "w-shield",
      -1,
      V(-1.74, 2.78, 0.1),
      at(mesh(box(0.08, 1.3, 0.86), m.frame), 0, 0, 0),
      at(mesh(box(0.1, 1.1, 0.06), m.accent, false), 0, 0, 0),
      at(mesh(box(0.1, 0.06, 0.66), m.accent, false), 0, 0.2, 0),
      at(mesh(new THREE.ConeGeometry(0.08, 0.3, 6), m.chrome), -0.12, 0.2, 0, 0, 0, HALF_PI)
    );

    // legs
    for (const s of [-1, 1] as const) {
      add(`hip${s}`, V(s * 0.52, 2.66, 0), mesh(new THREE.SphereGeometry(0.24, 16, 12), m.chrome), { limb: { type: "leg", side: s } });
      add(`thigh${s}`, V(s * 0.6, 2.14, 0), grp(mesh(cyl(0.22, 1.0, 14, 0.18), m.frame), at(mesh(cyl(0.06, 0.9, 8), m.chrome), s * 0.18, 0, -0.14)), { limb: { type: "leg", side: s } });
      add(`knee${s}`, V(s * 0.63, 1.6, 0.12), grp(mesh(box(0.38, 0.3, 0.34), m.dark), at(mesh(box(0.2, 0.03, 0.02), m.accent, false), 0, 0, 0.18)), { limb: { type: "leg", side: s, lower: true } });
      add(`shin${s}`, V(s * 0.63, 1.04, 0), mesh(cyl(0.2, 1.1, 14, 0.15), m.frame), { limb: { type: "leg", side: s, lower: true } });
      add(`ankle${s}`, V(s * 0.63, 0.52, 0), mesh(new THREE.SphereGeometry(0.17, 14, 10), m.chrome), { limb: { type: "leg", side: s, lower: true } });
    }
    // inferno (secret) back flames
    const flames = grp(...[-2, -1, 0, 1, 2].map((i) => at(mesh(new THREE.ConeGeometry(0.09, 0.9 - Math.abs(i) * 0.15, 6), m.accent, false), i * 0.28, 0.4 - Math.abs(i) * 0.06, 0, -0.4, 0, -i * 0.25)));
    add("flames", V(0, 5.0, -0.95), flames, { delay: 0.6 });
    this.infernoExtras.push(flames);
  }

  /** Low tier: drop the dynamic lights the car carries (each one costs every pixel). */
  setLightBudget(full: boolean) {
    this.headSpots.forEach((s) => (s.visible = full));
    this.neonLight.visible = full;
  }

  // ---- config -------------------------------------------------------------------
  applyConfig(cfg: MachineConfig, headlights: boolean) {
    const m = this.mats;
    this.cfg = cfg;
    this.headlightsOn = headlights;
    const paint = PAINTS[cfg.paint];
    m.paint.color.set(paint.color);
    m.paint.metalness = paint.metalness;
    m.paint.roughness = paint.roughness;
    this.eyeColor.set(EYES[cfg.eyes].color);
    m.accent.color.copy(this.eyeColor).multiplyScalar(2.2);
    m.glow.color.copy(this.eyeColor);
    m.core.color.copy(this.eyeColor).multiplyScalar(4);
    m.caliper.color.copy(this.eyeColor).lerp(new THREE.Color("#ffffff"), 0.05).multiplyScalar(0.75);
    this.headSpots.forEach((s) => s.color.copy(this.eyeColor).lerp(new THREE.Color("#ffffff"), 0.75));
    const neonCol = new THREE.Color(EYES[cfg.neonColor].color);
    (this.neon.material as THREE.MeshBasicMaterial).color.copy(neonCol);
    this.neonLight.color.copy(neonCol);
    for (const [k, list] of Object.entries(this.rimVariants)) list.forEach((o) => (o.visible = k === cfg.rims));
    for (const [k, list] of Object.entries(this.spoilerVariants)) list.forEach((o) => (o.visible = k === cfg.spoiler));
    this.heavyExtras.forEach((o) => (o.visible = cfg.armor === "heavy" || cfg.armor === "inferno"));
    this.infernoExtras.forEach((o) => (o.visible = cfg.armor === "inferno"));
    const frameColors: Record<string, [string, number, number]> = {
      standard: ["#3a3d45", 0.9, 0.3],
      heavy: ["#4a4e57", 0.95, 0.26],
      stealth: ["#121316", 0.4, 0.62],
      inferno: ["#9b6d24", 1, 0.24],
    };
    const [fc, fm, fr] = frameColors[cfg.armor] ?? frameColors.standard;
    m.frame.color.set(fc);
    m.frame.metalness = fm;
    m.frame.roughness = fr;
    void ARMORS;
    m.robotEye.color.copy(cfg.armor === "inferno" ? new THREE.Color("#ff7a00") : this.eyeColor).multiplyScalar(4);

    // livery, plate, signature, weapon
    const livIdx = Object.keys(LIVERIES).indexOf(cfg.livery ?? "none");
    this.livery.uLivery.value = Math.max(0, livIdx);
    this.livery.uLivCol.value.copy(this.eyeColor);
    this.livery.uLivCol2.value.set(cfg.paint === "creator" ? "#120d05" : "#060608");
    this.signatures.forEach((s) => (s.visible = cfg.paint === "creator"));
    for (const [k, list] of Object.entries(this.weaponVariants)) list.forEach((o) => (o.visible = k === (cfg.weapon ?? "fists")));
    const plate = cfg.plate || "DEVIL 666";
    if (plate !== this.plateText && this.plateCanvas && this.plateTex) {
      this.plateText = plate;
      drawPlate(this.plateCanvas, plate);
      this.plateTex.needsUpdate = true;
    }
  }

  // ---- per-frame --------------------------------------------------------------
  update(dt: number) {
    this.time += dt;
    const t = rt.t;
    const tmpP = this.tmpP;
    const tmpQ = this.tmpQ;
    const time = this.time;
    const m = this.mats;

    // lighting
    const pulse = rt.pulse;
    const head = (this.headlightsOn ? 1 : 0.22) * (0.35 + 0.65 * rt.intro) + pulse * 1.5;
    m.eye.color.copy(this.eyeColor).lerp(WHITE, 0.25).multiplyScalar(1.2 + head * 3.2);
    this.headSpots.forEach((s) => (s.intensity = (this.headlightsOn ? 38 : 0) * rt.intro * (1 - t * 0.6) + pulse * 40));
    const eyeGlow = smooth(0.82, 0.98, t) * rt.eyes;
    m.robotEye.color.copy(this.cfg?.armor === "inferno" ? ORANGE : this.eyeColor).multiplyScalar(0.2 + eyeGlow * 6);
    const coreBeat = 2.5 + Math.sin(time * 3) * 1.2 + rt.red * 3;
    m.core.color.copy(this.eyeColor).multiplyScalar(coreBeat);
    m.glow.opacity = 0.2 + 0.25 * (Math.sin(time * 3) * 0.5 + 0.5);
    const neonOn = this.cfg?.neon ? 1 : 0;
    (this.neon.material as THREE.MeshBasicMaterial).opacity = neonOn * (1 - smooth(0, 0.3, t)) * (0.55 + 0.1 * Math.sin(time * 2)) * rt.intro;
    this.neonLight.intensity = neonOn * (1 - smooth(0, 0.3, t)) * 4 * rt.intro;
    this.coreSpin.forEach((r, i) => {
      r.rotation.x += dt * (0.6 + i * 0.4);
      r.rotation.y += dt * (0.4 + i * 0.3);
    });

    // exhaust flames
    rt.flame *= Math.exp(-dt * 6);
    const fl = rt.flame * (1 - smooth(0, 0.08, t));
    this.flames.forEach((g, i) => {
      g.visible = fl > 0.03;
      if (!g.visible) return;
      const flick = 0.65 + Math.random() * 0.7 * (0.6 + 0.4 * Math.sin(time * 70 + i * 2));
      g.scale.set(0.7 + fl * 0.9, 0.7 + fl * 0.9, fl * flick * 2.2);
    });
    if (fl > 0.03) {
      const blue = rt.flameBlue;
      this.flameOuter.color.setRGB(4 - blue * 3.4, 1.1 + blue * 0.6, 0.15 + blue * 5);
      this.flameInner.color.setRGB(6 - blue * 3, 4.5, 2.2 + blue * 4);
    }

    // wheels
    this.spinGroups.forEach((g) => (g.rotation.x = rt.wheelSpin));
    this.steerGroups.forEach((g) => (g.rotation.y = rt.steer * (1 - t)));

    // robot animation inputs
    const walk = rt.walk;
    const ph = rt.walkPhase;
    let armRaise = 0;
    let bodyDip = 0;
    if (rt.strike >= 0) {
      const s = rt.strike;
      if (s < 0.45) armRaise = -2.7 * easeInOut(s / 0.45);
      else if (s < 0.62) armRaise = -2.7 + 3.0 * easeInOut((s - 0.45) / 0.17);
      else armRaise = 0.3 * (1 - smooth(0.62, 1.2, s));
      bodyDip = s > 0.5 ? 0.25 * (1 - smooth(0.6, 1.2, s)) : 0;
    }
    const idle = Math.sin(time * 1.6) * 0.03;
    const bob = Math.abs(Math.sin(ph)) * 0.1 * walk;

    for (const p of this.parts) {
      const x = easeInOut(clamp((t - p.delay) / 0.55));

      // --- car pose (+ hinges, exploded view, unlock)
      const cp = tmpP.copy(p.carP);
      const cq = tmpQ.copy(p.carQ);
      if (p.hinge && (rt.doors > 0 || rt.hood > 0)) {
        const ang = p.hinge.type === "door" ? -(p.hinge.side ?? 1) * rt.doors * 1.05 : -rt.hood * 0.85;
        const hq = this.tmpQ2.setFromAxisAngle(p.hinge.type === "door" ? this.axisY : this.axisX, ang);
        cp.sub(p.hinge.pivot).applyQuaternion(hq).add(p.hinge.pivot);
        cq.premultiply(hq);
      }
      const exAmt = rt.explode * 1.0 + rt.unlock * 0.14;
      if (exAmt > 0) cp.addScaledVector(p.explode, exAmt);
      if (p.name === "core" && rt.explode > 0) cq.multiply(this.tmpQ2.setFromAxisAngle(this.axisY, time * 1.5 * rt.explode));
      const carPos = _carPos.copy(cp);
      const carQuat = _carQuat.copy(cq);

      // --- robot pose (+ walk / strike)
      const rp = p.obj.position.copy(p.robP);
      const rq = p.obj.quaternion.copy(p.robQ);
      if (t > 0.5) {
        if (p.limb?.type === "leg") {
          const sw = Math.sin(ph + (p.limb.side > 0 ? 0 : Math.PI));
          if (p.limb.lower) {
            const bend = Math.max(0, -Math.cos(ph + (p.limb.side > 0 ? 0 : Math.PI))) * 0.9 * walk + bodyDip * 0.8;
            rotateAbout(rp, rq, _pivot.set(p.limb.side * 0.62, 1.6, 0), this.axisX, bend);
          }
          rotateAbout(rp, rq, _pivot.set(p.limb.side * 0.55, 2.66, 0), this.axisX, -sw * 0.55 * walk - bodyDip * 0.4);
        } else if (p.limb?.type === "arm") {
          const sw = Math.sin(ph + (p.limb.side > 0 ? Math.PI : 0));
          if (p.limb.lower) rotateAbout(rp, rq, _pivot.set(p.limb.side * 1.42, 3.36, 0), this.axisX, -0.25 - 0.35 * walk - (armRaise < -1 ? 0.6 : 0));
          rotateAbout(rp, rq, _pivot.set(p.limb.side * 1.15, 4.5, 0), this.axisX, -sw * 0.45 * walk + armRaise);
          rotateAbout(rp, rq, _pivot.set(p.limb.side * 1.15, 4.5, 0), AXIS_Z, p.limb.side * (0.08 + idle));
        }
        const isLeg = p.limb?.type === "leg";
        if (!isLeg || !p.limb?.lower) rp.y += bob - bodyDip * (isLeg ? 0.2 : 1) + (isLeg ? 0 : idle);
        if (p.name === "head") rq.multiply(_rotQ.setFromEuler(_euler.set(Math.sin(time * 0.7) * 0.06, Math.sin(time * 0.4) * 0.25, 0)));
      }

      // --- blend
      if (p.kind === "robot") {
        const s = easeOutBack(clamp((t - p.delay) / 0.45));
        p.obj.visible = s > 0.001;
        p.obj.scale.setScalar(Math.max(0.0001, s));
        p.obj.position.lerpVectors(p.carP, rp, clamp((t - p.delay + 0.1) / 0.5));
        continue;
      }
      if (p.kind === "car" || p.kind === "internal") {
        const s = 1 - smooth(0.0, 0.22, t);
        p.obj.visible = s > 0.001;
        p.obj.scale.setScalar(Math.max(0.0001, s));
        p.obj.position.copy(carPos);
        p.obj.quaternion.copy(carQuat);
        continue;
      }
      const robPos = this.tmpV.copy(rp);
      const robQuat = this.tmpQ2.copy(rq);
      p.obj.position.lerpVectors(carPos, robPos, x);
      const arcAmt = Math.sin(Math.PI * x);
      if (arcAmt > 0) {
        p.obj.position.y += arcAmt * p.arc;
        const out = this.tmpQ2; // reuse not needed; compute radial push
        void out;
        const rx = carPos.x,
          rz = carPos.z;
        const len = Math.hypot(rx, rz) || 1;
        p.obj.position.x += (rx / len) * arcAmt * 0.6;
        p.obj.position.z += (rz / len) * arcAmt * 0.6;
      }
      p.obj.quaternion.slerpQuaternions(carQuat, robQuat, x);
      if (p.spin && x > 0 && x < 1) p.obj.quaternion.multiply(this.tmpQ2.setFromAxisAngle(p.spin.axis, p.spin.turns * Math.PI * 2 * x));
      p.obj.scale.set(1 + (p.robS.x - 1) * x, 1 + (p.robS.y - 1) * x, 1 + (p.robS.z - 1) * x);
    }

    // body tilt from driving + rev shake
    this.body.rotation.z = rt.roll * (1 - t);
    this.body.rotation.x = rt.pitch * (1 - t);
    this.body.position.y = pulse * 0.012 * Math.sin(time * 60) + (rt.rpm > 1200 && t < 0.01 ? Math.sin(time * 90) * 0.0025 : 0);
  }

  /** Approximate world positions for exploded-view labels. */
  static labelPoints = {
    engine: V(0, 1.55, 1.5),
    suspension: V(1.2, 1.35, FRONT_Z),
    brakes: V(1.9, 0.75, REAR_Z),
    core: V(0, 2.1, -0.35),
  };
}

function rotateAbout(p: THREE.Vector3, qt: THREE.Quaternion, pivot: THREE.Vector3, axis: THREE.Vector3, angle: number) {
  if (angle === 0) return;
  const r = _rotQ.setFromAxisAngle(axis, angle);
  p.sub(pivot).applyQuaternion(r).add(pivot);
  qt.premultiply(r);
}

function buildRimFace(style: "blade" | "turbine" | "mono", s: number, m: Mats) {
  const g = new THREE.Group();
  const fx = s * 0.11;
  const hub = mesh(cyl(0.065, 0.06, 20), m.rim);
  hub.rotation.z = HALF_PI;
  hub.position.x = fx + s * 0.01;
  g.add(hub);
  const cap = mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 20), m.accent, false);
  cap.rotation.y = HALF_PI;
  cap.position.x = fx + s * 0.045;
  g.add(cap);
  if (style === "blade") {
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      for (const off of [-0.13, 0.13]) {
        const sp = mesh(box(0.035, 0.19, 0.04), m.rim);
        const aa = a + off;
        sp.position.set(fx, Math.cos(aa) * 0.15, Math.sin(aa) * 0.15);
        sp.rotation.x = aa;
        g.add(sp);
      }
    }
  } else if (style === "turbine") {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      const sp = mesh(box(0.02, 0.19, 0.05), m.chrome);
      sp.position.set(fx, Math.cos(a) * 0.15, Math.sin(a) * 0.15);
      sp.rotation.set(a, s * 0.45, 0, "XYZ");
      g.add(sp);
    }
  } else {
    const disc = mesh(cyl(0.235, 0.03, 40), m.rim);
    disc.rotation.z = HALF_PI;
    disc.position.x = fx;
    g.add(disc);
    for (let i = 0; i < 7; i++) {
      const a = (i * Math.PI * 2) / 7;
      const hole = mesh(cyl(0.045, 0.034, 16), m.dark);
      hole.rotation.z = HALF_PI;
      hole.position.set(fx + s * 0.002, Math.cos(a) * 0.15, Math.sin(a) * 0.15);
      g.add(hole);
    }
  }
  return g;
}

function radialTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.45, "rgba(255,255,255,0.5)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Livery: painted procedurally in the paint shader from car-space coordinates,
// so stripes and flames stay glued to each panel as it moves into the robot.
// ---------------------------------------------------------------------------
function tagLivery(geo: THREE.BufferGeometry, center: THREE.Vector3) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const car = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    car[i * 3] = p.getX(i) + center.x;
    car[i * 3 + 1] = p.getY(i) + center.y;
    car[i * 3 + 2] = p.getZ(i) + center.z;
  }
  geo.setAttribute("aCar", new THREE.BufferAttribute(car, 3));
  geo.setAttribute("aLiv", new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1));
}

function installLivery(mat: THREE.MeshPhysicalMaterial, uniforms: Record<string, THREE.IUniform>) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aCar;\nattribute float aLiv;\nvarying vec3 vCar;\nvarying float vLiv;\nvarying vec3 vObjN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCar = aCar;\nvLiv = aLiv;\nvObjN = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uLivery;
uniform vec3 uLivCol;
uniform vec3 uLivCol2;
varying vec3 vCar;
varying float vLiv;
varying vec3 vObjN;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (vLiv > 0.5 && uLivery > 0.5) {
  float liv = 0.0;
  vec3 col = uLivCol;
  vec3 n = normalize(vObjN);
  if (uLivery < 1.5) {
    float ax = abs(vCar.x);
    liv = step(0.09, ax) * step(ax, 0.3) * step(0.3, n.y + abs(n.z));
  } else if (uLivery < 2.5) {
    float f = clamp((vCar.z + 0.6) / 3.2, 0.0, 1.0);
    float wav = 0.55 + 0.45 * sin(vCar.z * 10.0 + 1.3) * sin(vCar.z * 3.7 + 0.4);
    float side = step(0.55, abs(n.x)) * step(abs(vCar.y - 0.56), 0.04 + 0.3 * f * wav) * step(-0.6, vCar.z);
    float hood = step(0.5, n.y) * step(0.9, vCar.z) * step(abs(vCar.x), 0.6 * f * wav);
    liv = max(side, hood);
    col = mix(vec3(0.9, 0.08, 0.01), vec3(1.0, 0.62, 0.05), f * wav);
  } else if (uLivery < 3.5) {
    liv = step(vCar.y, 0.52);
    col = uLivCol2;
    if (abs(vCar.y - 0.52) < 0.012) col = uLivCol;
  } else {
    vec2 p = vCar.xz * 9.0;
    vec2 r = vec2(1.0, 1.732);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    float d = max(dot(abs(g), vec2(0.5, 0.866)), abs(g.x));
    liv = step(0.45, n.y);
    col = mix(vec3(0.03, 0.03, 0.035), uLivCol * 0.5, smoothstep(0.42, 0.48, d));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, col, liv);
}`
      );
  };
  mat.customProgramCacheKey = () => "dp-livery";
  mat.needsUpdate = true;
}

function drawPlate(c: HTMLCanvasElement, text: string) {
  c.width = 512;
  c.height = 118;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f4f4f0";
  ctx.fillRect(0, 0, 512, 118);
  ctx.fillStyle = "#0b0c10";
  ctx.fillRect(0, 0, 56, 118);
  ctx.fillStyle = "#ff1438";
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("DP", 28, 59);
  ctx.strokeStyle = "#0b0c10";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 112);
  ctx.fillStyle = "#0b0c10";
  ctx.font = "bold 74px sans-serif";
  ctx.fillText(text, 284, 62, 430);
}

function signatureTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 200;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "italic 600 110px 'Brush Script MT', 'Segoe Script', cursive";
  ctx.shadowColor = "rgba(255,170,60,0.8)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#fff4dc";
  ctx.fillText("Dev Mohtashim", 512, 96);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(220, 168, 584, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

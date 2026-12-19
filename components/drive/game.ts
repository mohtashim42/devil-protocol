// Game layer for Unleashed mode: career save, mission catalogue, runtime
// mission state, heat (wanted level), pause / map / replay UI state and the
// ghost-challenge links that let friends race each other's best times.
import { create } from "zustand";
import { BLOCK } from "./world";

export type MissionType = "race" | "timetrial" | "drift" | "donut" | "escape" | "smash" | "stunt" | "cores";
export type Medal = "gold" | "silver" | "bronze" | null;

export interface MissionDef {
  id: string;
  chapter: number;
  name: string;
  brief: string;
  type: MissionType;
  start: { x: number; z: number; heading: number };
  route?: [number, number][]; // road intersections (i, j)
  laps?: number;
  rivals?: { name: string; color: string; speed: number }[];
  time?: number; // time limit (s)
  target?: number;
  /** gold / silver / bronze thresholds. Times: lower is better; scores: higher is better. */
  medals: [number, number, number];
  lowerIsBetter?: boolean;
  reward: number;
  robot?: boolean;
  area?: { x: number; z: number; r: number };
  heat?: number;
}

const N = (i: number, j: number) => ({ x: i * BLOCK, z: j * BLOCK });
const headingTo = (a: [number, number], b: [number, number]) => Math.atan2(b[0] - a[0], b[1] - a[1]);
const startOf = (route: [number, number][], back = 14) => {
  const h = headingTo(route[0], route[1]);
  const p = N(route[0][0], route[0][1]);
  return { x: p.x - Math.sin(h) * back, z: p.z - Math.cos(h) * back, heading: h };
};

const RIVALS = {
  viper: { name: "VIPER", color: "#1eb4ff", speed: 46 },
  nova: { name: "NOVA", color: "#ffb000", speed: 44 },
  kaze: { name: "KAZE", color: "#7dff3a", speed: 48 },
  ghost: { name: "GHOST-666", color: "#e8f0ff", speed: 58 },
  blaze: { name: "BLAZE", color: "#ff2bd6", speed: 54 },
};

const R1: [number, number][] = [[0, 0], [0, 3], [3, 3], [3, -2], [0, -2], [0, 0]];
const R2: [number, number][] = [[-2, -2], [-2, 4], [4, 4], [4, -2], [-2, -2]];
const R7: [number, number][] = [[6, -9], [6, 4], [9, 4], [9, 9], [3, 9]];
const R10: [number, number][] = [[10, 0], [10, 10], [-10, 10], [-10, -10], [10, -10], [10, 0]];
const R12: [number, number][] = [[-6, -5], [-6, 6], [1, 6], [1, -1], [6, -1], [6, -5], [-6, -5]];

export const MISSIONS: MissionDef[] = [
  { id: "m1", chapter: 1, name: "First Light", brief: "Learn the streets. Hit every checkpoint around downtown before the clock runs out.", type: "timetrial", route: R1, start: startOf(R1), medals: [32, 40, 50], lowerIsBetter: true, time: 50, reward: 600 },
  { id: "m2", chapter: 1, name: "Street Kings", brief: "Three crews. Two laps. Only one king of downtown. Finish first.", type: "race", route: R2, laps: 2, rivals: [RIVALS.viper, RIVALS.nova, RIVALS.kaze], start: startOf(R2, 22), medals: [1, 2, 3], lowerIsBetter: true, reward: 1200 },
  { id: "m3", chapter: 1, name: "Smoke Show", brief: "The Devil Arena crowd wants smoke. Bank 12,000 drift points in 60 seconds.", type: "drift", start: { x: -480, z: -560, heading: 0 }, area: { x: -480, z: -480, r: 100 }, time: 60, target: 12000, medals: [30000, 20000, 12000], reward: 900 },
  { id: "m4", chapter: 2, name: "Donut Royale", brief: "Spin it. Hold W + Space + A/D to pull donuts. Land 4 in 45 seconds.", type: "donut", start: { x: -480, z: -500, heading: 0 }, area: { x: -480, z: -480, r: 100 }, time: 45, target: 4, medals: [10, 7, 4], reward: 900 },
  { id: "m5", chapter: 2, name: "Heat Wave", brief: "Three-star heat is on you. Lose the police. Tip: robot mode makes you hard to identify.", type: "escape", start: { x: 5 * BLOCK, z: -14, heading: 0 }, time: 150, heat: 3, medals: [45, 80, 150], lowerIsBetter: true, reward: 1500 },
  { id: "m6", chapter: 2, name: "Scrap Metal", brief: "Security drones over the harbor. Transform (T) and destroy all 8 with your strike (F).", type: "smash", robot: true, start: { x: 7 * BLOCK, z: 0, heading: Math.PI / 2 }, area: { x: 8 * BLOCK, z: 0, r: 90 }, target: 8, time: 90, medals: [40, 60, 90], lowerIsBetter: true, reward: 1500 },
  { id: "m7", chapter: 3, name: "Dockside Dash", brief: "A sprint through the harbor district. Point to point, no second chances.", type: "race", route: R7, laps: 1, rivals: [RIVALS.kaze, RIVALS.blaze, RIVALS.viper], start: startOf(R7, 22), medals: [1, 2, 3], lowerIsBetter: true, reward: 1800 },
  { id: "m8", chapter: 3, name: "Sky Devil", brief: "Stunt Park is open. Rack up 5 seconds of total airtime off the ramps in 75 seconds.", type: "stunt", start: { x: -480, z: 40, heading: 0 }, area: { x: -480, z: 160, r: 100 }, time: 75, target: 5, medals: [10, 7, 5], reward: 1600 },
  { id: "m9", chapter: 3, name: "Core Breach", brief: "Eight energy cores leaked across Ironworks. Recover them all in 2 minutes.", type: "cores", start: { x: 0, z: -6 * BLOCK + 14, heading: Math.PI }, area: { x: 0, z: -512, r: 200 }, target: 8, time: 120, medals: [60, 85, 120], lowerIsBetter: true, reward: 1800 },
  { id: "m10", chapter: 4, name: "Ring of Fire", brief: "One lap of the ring highway at full throttle. Five kilometres. Nitro is your friend.", type: "race", route: R10, laps: 1, rivals: [RIVALS.blaze, RIVALS.kaze, RIVALS.viper], start: startOf(R10, 22), medals: [1, 2, 3], lowerIsBetter: true, reward: 2500 },
  { id: "m11", chapter: 4, name: "Iron Rain", brief: "A drone swarm over downtown. Twelve targets. Make them rain.", type: "smash", robot: true, start: { x: 0, z: -40, heading: 0 }, area: { x: 0, z: 30, r: 110 }, target: 12, time: 100, medals: [55, 75, 100], lowerIsBetter: true, reward: 2500 },
  { id: "m12", chapter: 4, name: "Final Protocol", brief: "GHOST-666 has never lost. Two laps across the city. End the legend.", type: "race", route: R12, laps: 2, rivals: [RIVALS.ghost], start: startOf(R12, 18), medals: [1, 1, 1], lowerIsBetter: true, reward: 5000 },
];

export const CHAPTERS = ["", "Awakening", "The Hunt", "Hellfire", "Devil Protocol"];
export const TYPE_LABEL: Record<MissionType, string> = {
  race: "Race",
  timetrial: "Time trial",
  drift: "Drift",
  donut: "Donuts",
  escape: "Police escape",
  smash: "Robot combat",
  stunt: "Stunts",
  cores: "Core hunt",
};
export const TYPE_COLOR: Record<MissionType, string> = {
  race: "#ff1438",
  timetrial: "#ffb000",
  drift: "#ff2bd6",
  donut: "#ff2bd6",
  escape: "#1eb4ff",
  smash: "#7dff3a",
  stunt: "#ffb000",
  cores: "#ff1438",
};

export const RANKS: [number, string][] = [
  [0, "Rookie"],
  [2000, "Street Racer"],
  [6000, "Devil Driver"],
  [14000, "Hellfire Legend"],
  [24000, "Devil Protocol"],
];
export function rankOf(xp: number) {
  let r = RANKS[0][1];
  let next = RANKS[1][0];
  for (let i = 0; i < RANKS.length; i++)
    if (xp >= RANKS[i][0]) {
      r = RANKS[i][1];
      next = RANKS[i + 1]?.[0] ?? RANKS[i][0];
    }
  return { name: r, next };
}

// ---------------------------------------------------------------------------
// Career save
// ---------------------------------------------------------------------------
export interface Career {
  cash: number;
  xp: number;
  medals: Record<string, Medal>;
  best: Record<string, number>;
  ghosts: Record<string, string>;
  name: string;
}
const SAVE = "dp-career";
function loadCareer(): Career {
  const empty: Career = { cash: 0, xp: 0, medals: {}, best: {}, ghosts: {}, name: "" };
  if (typeof window === "undefined") return empty;
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(SAVE) || "{}") };
  } catch {
    return empty;
  }
}
function saveCareer(c: Career) {
  try {
    localStorage.setItem(SAVE, JSON.stringify(c));
  } catch {}
}

export function isUnlocked(c: Career, id: string) {
  const i = MISSIONS.findIndex((m) => m.id === id);
  return i <= 0 || !!c.medals[MISSIONS[i - 1].id];
}

// ---------------------------------------------------------------------------
// Ghosts (5 Hz samples of x, z, heading) + challenge links
// ---------------------------------------------------------------------------
export type GhostSample = [number, number, number];
export const GHOST_HZ = 5;

export function encodeGhost(samples: GhostSample[]) {
  const buf = new Uint8Array(samples.length * 5);
  samples.forEach(([x, z, h], i) => {
    const qx = Math.max(-32767, Math.min(32767, Math.round(x * 40)));
    const qz = Math.max(-32767, Math.min(32767, Math.round(z * 40)));
    const qh = Math.round((((h % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 255);
    buf[i * 5] = qx & 255;
    buf[i * 5 + 1] = (qx >> 8) & 255;
    buf[i * 5 + 2] = qz & 255;
    buf[i * 5 + 3] = (qz >> 8) & 255;
    buf[i * 5 + 4] = qh;
  });
  let s = "";
  buf.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeGhost(code: string): GhostSample[] {
  try {
    const s = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    const out: GhostSample[] = [];
    for (let i = 0; i + 4 < s.length; i += 5) {
      let qx = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8);
      let qz = s.charCodeAt(i + 2) | (s.charCodeAt(i + 3) << 8);
      if (qx > 32767) qx -= 65536;
      if (qz > 32767) qz -= 65536;
      out.push([qx / 40, qz / 40, (s.charCodeAt(i + 4) / 255) * Math.PI * 2]);
    }
    return out;
  } catch {
    return [];
  }
}

export interface Challenge {
  mission: string;
  time: number;
  name: string;
  ghost: GhostSample[];
}

export function challengeLink(mission: string, time: number, ghost: string, name: string) {
  const payload = `${mission}.${Math.round(time * 1000)}.${encodeURIComponent(name || "A friend")}.${ghost}`;
  return `${window.location.origin}/drive#challenge=${payload}`;
}

export function parseChallenge(hash: string): Challenge | null {
  const m = hash.match(/challenge=([^&]+)/);
  if (!m) return null;
  const [mission, ms, name, ...rest] = m[1].split(".");
  const ghost = decodeGhost(rest.join("."));
  if (!MISSIONS.some((x) => x.id === mission) || !ghost.length) return null;
  return { mission, time: Number(ms) / 1000, name: decodeURIComponent(name || "A friend"), ghost };
}

// ---------------------------------------------------------------------------
// UI / runtime store
// ---------------------------------------------------------------------------
export type Phase = "free" | "briefing" | "countdown" | "active" | "result";

export interface MissionResult {
  success: boolean;
  medal: Medal;
  value: number; // time, score or position
  label: string; // human readable value
  reward: number;
  newBest: boolean;
  position?: number;
  reason?: string;
}

interface GameState {
  career: Career;
  phase: Phase;
  mission: MissionDef | null;
  result: MissionResult | null;
  challenge: Challenge | null;
  paused: boolean;
  menuTab: "missions" | "map" | "settings" | "controls";
  mapOpen: boolean;
  replay: boolean;
  heat: number; // 0..3 stars (float)
  busted: number; // counter
  setPaused: (p: boolean, tab?: GameState["menuTab"]) => void;
  setMap: (o: boolean) => void;
  briefing: (id: string) => void;
  begin: () => void;
  cancel: () => void;
  finish: (r: MissionResult, ghost?: string) => void;
  addCash: (n: number, xp?: number) => void;
  setName: (n: string) => void;
  setChallenge: (c: Challenge | null) => void;
  setReplay: (r: boolean) => void;
  setHeat: (h: number) => void;
  load: () => void;
}

export const useGame = create<GameState>((set, get) => ({
  career: { cash: 0, xp: 0, medals: {}, best: {}, ghosts: {}, name: "" },
  phase: "free",
  mission: null,
  result: null,
  challenge: null,
  paused: false,
  menuTab: "missions",
  mapOpen: false,
  replay: false,
  heat: 0,
  busted: 0,
  setPaused: (paused, tab) => set((s) => ({ paused, menuTab: tab ?? s.menuTab, mapOpen: false })),
  setMap: (mapOpen) => set({ mapOpen, paused: false }),
  briefing: (id) => {
    const mission = MISSIONS.find((m) => m.id === id) ?? null;
    set({ mission, phase: "briefing", paused: false, mapOpen: false, result: null });
  },
  begin: () => set({ phase: "countdown" }),
  cancel: () => set({ phase: "free", mission: null, result: null, heat: 0 }),
  finish: (r, ghost) => {
    const s = get();
    const m = s.mission;
    if (!m) return;
    const c: Career = { ...s.career, medals: { ...s.career.medals }, best: { ...s.career.best }, ghosts: { ...s.career.ghosts } };
    if (r.success) {
      const order: Medal[] = ["gold", "silver", "bronze", null];
      const prev = c.medals[m.id] ?? null;
      if (order.indexOf(r.medal) < order.indexOf(prev)) c.medals[m.id] = r.medal;
      const prevBest = c.best[m.id];
      const better = prevBest === undefined || (m.lowerIsBetter ? r.value < prevBest : r.value > prevBest);
      if (better) {
        c.best[m.id] = r.value;
        if (ghost) c.ghosts[m.id] = ghost;
      }
      r.newBest = better && prevBest !== undefined;
      c.cash += r.reward;
      c.xp += r.reward;
    }
    saveCareer(c);
    set({ career: c, result: r, phase: "result", heat: 0 });
  },
  addCash: (n, xp = n) => {
    const c = { ...get().career, cash: Math.max(0, get().career.cash + n), xp: get().career.xp + Math.max(0, xp) };
    saveCareer(c);
    set({ career: c });
  },
  setName: (name) => {
    const c = { ...get().career, name };
    saveCareer(c);
    set({ career: c });
  },
  setChallenge: (challenge) => set({ challenge }),
  setReplay: (replay) => set({ replay, paused: false }),
  setHeat: (heat) => set({ heat }),
  load: () => set({ career: loadCareer() }),
}));

/** Mutable per-frame mission values (read by HUD / world, written by the director). */
export const live = {
  time: 0, // mission clock
  countdown: 0,
  cp: 0, // next checkpoint index (into the flattened checkpoint list)
  cpTotal: 0,
  lap: 1,
  progress: 0, // count or score toward target
  position: 1,
  objective: "",
  subtitle: "",
  ghostRecord: [] as GhostSample[],
};

export function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

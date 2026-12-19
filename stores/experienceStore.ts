import { create } from "zustand";
import { DEFAULT_CONFIG, type MachineConfig } from "@/lib/config";

export type MachineMode = "car" | "robot";
export type SequenceKind = "cinematic" | "quick";

export interface ExperienceState {
  config: MachineConfig;
  setConfig: (patch: Partial<MachineConfig>) => void;

  // Boot
  loaded: boolean;
  entered: boolean;
  audioEnabled: boolean;
  enter: (withAudio: boolean) => void;
  setLoaded: () => void;

  // Vehicle systems
  headlights: boolean;
  doorsOpen: boolean;
  engineOn: boolean;
  toggleHeadlights: () => void;
  toggleDoors: () => void;
  setEngine: (on: boolean) => void;

  // Transformation
  mode: MachineMode;
  transforming: boolean;
  sequence: SequenceKind;
  stage: string; // caption for the current transformation stage
  requestTransform: (kind?: SequenceKind) => void;
  setMode: (m: MachineMode) => void;
  setTransforming: (v: boolean) => void;
  setStage: (s: string) => void;
  /** Increments to tell the director a new sequence was requested. */
  transformRequest: number;

  // Misc
  showLabels: boolean;
  setShowLabels: (v: boolean) => void;
  secretUnlocked: boolean;
  unlockSecret: () => void;
  creatorUnlocked: boolean;
  unlockCreator: () => void;
  /** Showcase card: last captured frame (data URL) and whether the card is open. */
  cardImage: string | null;
  cardOpen: boolean;
  openCard: () => void;
  closeCard: () => void;
  toast: { id: number; text: string } | null;
  notify: (text: string) => void;
  captureRequest: number;
  captureMode: "download" | "card";
  requestCapture: (mode?: "download" | "card") => void;
  subtitle: { id: number; text: string } | null;
  say: (text: string) => void;
}

export const useExperience = create<ExperienceState>((set, get) => ({
  config: DEFAULT_CONFIG,
  setConfig: (patch) => set((s) => ({ config: { ...s.config, ...patch } })),

  loaded: false,
  entered: false,
  audioEnabled: false,
  enter: (withAudio) => set({ entered: true, audioEnabled: withAudio }),
  setLoaded: () => set({ loaded: true }),

  headlights: true,
  doorsOpen: false,
  engineOn: false,
  toggleHeadlights: () => set((s) => ({ headlights: !s.headlights })),
  toggleDoors: () => set((s) => ({ doorsOpen: s.mode === "car" ? !s.doorsOpen : false })),
  setEngine: (on) => set({ engineOn: on }),

  mode: "car",
  transforming: false,
  sequence: "cinematic",
  stage: "",
  transformRequest: 0,
  requestTransform: (kind = "cinematic") => {
    if (get().transforming) return;
    set((s) => ({ sequence: kind, transformRequest: s.transformRequest + 1, doorsOpen: false }));
  },
  setMode: (m) => set({ mode: m }),
  setTransforming: (v) => set({ transforming: v }),
  setStage: (stage) => set({ stage }),

  showLabels: false,
  setShowLabels: (v) => (get().showLabels !== v ? set({ showLabels: v }) : undefined),
  secretUnlocked: false,
  unlockSecret: () => {
    if (get().secretUnlocked) return;
    try {
      localStorage.setItem("dp-secret", "1");
    } catch {}
    set((s) => ({ secretUnlocked: true, config: { ...s.config, armor: "inferno" } }));
    get().notify("SECRET UNLOCKED // INFERNO ARMOR");
  },
  creatorUnlocked: false,
  unlockCreator: () => {
    try {
      localStorage.setItem("dp-creator", "1");
    } catch {}
    set((s) => ({ creatorUnlocked: true, config: { ...s.config, paint: "creator", plate: "DEV" } }));
    get().notify("CREATOR EDITION UNLOCKED // SIGNED BY DEV MOHTASHIM");
  },
  cardImage: null,
  cardOpen: false,
  openCard: () => set((s) => ({ cardOpen: true, cardImage: null, captureMode: "card", captureRequest: s.captureRequest + 1 })),
  closeCard: () => set({ cardOpen: false }),
  toast: null,
  notify: (text) => set({ toast: { id: Date.now(), text } }),
  captureRequest: 0,
  captureMode: "download",
  requestCapture: (mode = "download") => set((s) => ({ captureMode: mode, captureRequest: s.captureRequest + 1 })),
  subtitle: null,
  say: (text) => set({ subtitle: { id: Date.now(), text } }),
}));

/**
 * Per-frame mutable values shared by the 3D scene, camera, HUD and audio.
 * Kept outside React so 60fps updates never trigger re-renders.
 */
export const rt = {
  t: 0, // 0 = car, 1 = robot
  unlock: 0, // panel release during the sequence
  doors: 0, // 0..1 door swing
  hood: 0, // 0..1 bonnet lift
  explode: 0, // exploded-view factor
  pulse: 0, // headlight pulse 0..1
  eyes: 1, // robot eye brightness
  intro: 0, // hero reveal (0 = darkness)
  red: 0, // red "protocol" ambience 0..1
  orbit: 0, // cinematic camera orbit 0..1
  shake: 0, // camera shake amount
  yaw: 0, // user-applied rotation (showroom)
  yawVel: 0,
  scroll: 0, // continuous section index on the home page
  wheelSpin: 0,
  steer: 0,
  roll: 0,
  pitch: 0,
  walkPhase: 0,
  walk: 0, // 0..1 walking amount
  strike: -1, // >=0 while the robot strike animation plays (seconds)
  rpm: 900,
  speed: 0,
  throttle: 0,
  flame: 0, // exhaust flame size 0..1
  flameBlue: 0, // nitro flame colour 0..1
  timeScale: 1, // slow-motion factor for the drive game
  slowmo: 0, // seconds of slow motion left (wall clock)
};

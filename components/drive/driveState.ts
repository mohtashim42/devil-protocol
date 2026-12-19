import { create } from "zustand";

export type CamMode = "chase" | "cockpit" | "cinematic";
export type DriveEnv = "night" | "rain" | "cyber" | "sunset" | "fog";

export const ENV: Record<DriveEnv, { label: string; bg: string; fog: number; hemi: number; skyTop: string; skyHorizon: string; windows: number; sun: number; sunColor: string }> = {
  night: { label: "Night", bg: "#04060b", fog: 0.0062, hemi: 0.5, skyTop: "#010207", skyHorizon: "#14101e", windows: 1.2, sun: 0.35, sunColor: "#8ea2ff" },
  rain: { label: "Storm", bg: "#080a10", fog: 0.012, hemi: 0.4, skyTop: "#05070c", skyHorizon: "#1a1d26", windows: 1.1, sun: 0.25, sunColor: "#8ea2ff" },
  cyber: { label: "Cyberpunk", bg: "#0b0313", fog: 0.008, hemi: 0.55, skyTop: "#05010a", skyHorizon: "#3a0c3e", windows: 1.6, sun: 0.35, sunColor: "#c08aff" },
  sunset: { label: "Sunset", bg: "#3a1a22", fog: 0.0045, hemi: 1.0, skyTop: "#1d1540", skyHorizon: "#ff7a3c", windows: 0.5, sun: 2.2, sunColor: "#ffb27a" },
  fog: { label: "Fog", bg: "#20242c", fog: 0.02, hemi: 0.8, skyTop: "#1a1d24", skyHorizon: "#2c313a", windows: 0.9, sun: 0.4, sunColor: "#c8d0e0" },
};
export const ENV_ORDER: DriveEnv[] = ["night", "rain", "cyber", "sunset", "fog"];

interface DriveUI {
  cam: CamMode;
  env: DriveEnv;
  photo: boolean;
  setCam: (c: CamMode) => void;
  cycleCam: () => void;
  setEnv: (e: DriveEnv) => void;
  setPhoto: (p: boolean) => void;
}

export const useDrive = create<DriveUI>((set) => ({
  cam: "chase",
  env: "night",
  photo: false,
  setCam: (cam) => set({ cam }),
  cycleCam: () => set((s) => ({ cam: s.cam === "chase" ? "cockpit" : s.cam === "cockpit" ? "cinematic" : "chase" })),
  setEnv: (env) => set({ env }),
  setPhoto: (photo) => set({ photo }),
}));

/** Mutable per-frame telemetry read by the HUD, minimap and missions. */
export const tele = {
  speed: 0, // m/s
  gear: "N",
  boost: 1,
  score: 0,
  drift: 0, // current unbanked drift points
  combo: 1,
  drifting: false,
  banner: "", // transient message
  bannerTime: 0,
  heading: 0,
  x: 0,
  z: 0,
  y: 0,
  air: 0, // current airtime (s)
  // counters missions read (monotonic)
  driftBanked: 0,
  donuts: 0,
  airTotal: 0,
  strikes: 0,
  // GPS target (NaN = none)
  gpsX: NaN,
  gpsZ: NaN,
  gpsDist: 0,
  gpsBearing: 0,
};

export const keys: Record<string, boolean> = {};

export function flash(text: string) {
  tele.banner = text;
  tele.bannerTime = 2.2;
}

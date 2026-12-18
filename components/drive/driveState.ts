import { create } from "zustand";

export type CamMode = "chase" | "cockpit" | "cinematic";
export type DriveEnv = "night" | "rain" | "cyber";

interface DriveUI {
  cam: CamMode;
  env: DriveEnv;
  photo: boolean;
  cores: number;
  coresTotal: number;
  setCam: (c: CamMode) => void;
  cycleCam: () => void;
  setEnv: (e: DriveEnv) => void;
  setPhoto: (p: boolean) => void;
}

export const useDrive = create<DriveUI>((set) => ({
  cam: "chase",
  env: "night",
  photo: false,
  cores: 0,
  coresTotal: 12,
  setCam: (cam) => set({ cam }),
  cycleCam: () => set((s) => ({ cam: s.cam === "chase" ? "cockpit" : s.cam === "cockpit" ? "cinematic" : "chase" })),
  setEnv: (env) => set({ env }),
  setPhoto: (photo) => set({ photo }),
}));

/** Mutable per-frame telemetry read by the HUD. */
export const tele = {
  speed: 0, // m/s
  rpm: 900,
  gear: "N",
  boost: 1,
  score: 0,
  drift: 0, // current unbanked drift points
  combo: 1,
  drifting: false,
  banner: "", // transient message
  bannerTime: 0,
  coreDist: 0,
  coreBearing: 0, // radians relative to heading
  heading: 0,
  x: 0,
  z: 0,
};

export const keys: Record<string, boolean> = {};

export function flash(text: string) {
  tele.banner = text;
  tele.bannerTime = 2.2;
}

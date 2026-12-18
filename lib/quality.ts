// Adaptive rendering quality. Starts from a device guess, then the
// PerformanceMonitor in each canvas steps it down (or up) based on real FPS.
import { create } from "zustand";

export type Tier = "low" | "medium" | "high";

export interface TierSettings {
  dpr: number; // max device pixel ratio
  reflector: boolean; // mirror floor (renders the scene twice)
  shadows: boolean;
  shadowMap: number;
  bloom: boolean;
  msaa: number;
  envRes: number;
}

export const TIERS: Record<Tier, TierSettings> = {
  high: { dpr: 1.5, reflector: true, shadows: true, shadowMap: 1024, bloom: true, msaa: 2, envRes: 256 },
  medium: { dpr: 1.25, reflector: false, shadows: true, shadowMap: 1024, bloom: true, msaa: 0, envRes: 128 },
  low: { dpr: 1, reflector: false, shadows: false, shadowMap: 512, bloom: false, msaa: 0, envRes: 64 },
};

function guessTier(): Tier {
  if (typeof window === "undefined") return "medium";
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) || window.matchMedia("(pointer: coarse)").matches;
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 8;
  if (mobile || cores <= 4 || mem <= 4) return "low";
  if (cores >= 8 && mem >= 8) return "high";
  return "medium";
}

const ORDER: Tier[] = ["low", "medium", "high"];

interface QualityState {
  tier: Tier;
  auto: boolean;
  ready: boolean;
  init: () => void;
  step: (dir: -1 | 1) => void;
  set: (t: Tier) => void;
}

export const useQuality = create<QualityState>((set, get) => ({
  tier: "medium",
  auto: true,
  ready: false,
  init: () => {
    if (get().ready) return;
    let saved: Tier | null = null;
    try {
      saved = localStorage.getItem("dp-quality") as Tier | null;
    } catch {}
    if (saved && ORDER.includes(saved)) set({ tier: saved, auto: false, ready: true });
    else set({ tier: guessTier(), ready: true });
  },
  step: (dir) => {
    if (!get().auto) return;
    const i = ORDER.indexOf(get().tier) + dir;
    if (i >= 0 && i < ORDER.length) set({ tier: ORDER[i] });
  },
  set: (t) => {
    try {
      localStorage.setItem("dp-quality", t);
    } catch {}
    set({ tier: t, auto: false });
  },
}));

export const useTier = () => TIERS[useQuality((s) => s.tier)];

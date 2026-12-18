// Option catalogue for the machine configurator + share-link encoding.

export type PaintId = "obsidian" | "titanium" | "crimson" | "midnight";
export type EyeId = "devil" | "ice" | "xenon" | "amber" | "venom";
export type RimId = "blade" | "turbine" | "mono";
export type SpoilerId = "none" | "lip" | "wing";
export type ArmorId = "standard" | "heavy" | "stealth" | "inferno";
export type EnvId = "night" | "studio" | "cyber";

export interface MachineConfig {
  paint: PaintId;
  eyes: EyeId;
  rims: RimId;
  spoiler: SpoilerId;
  neon: boolean;
  neonColor: EyeId;
  armor: ArmorId;
  env: EnvId;
}

export const PAINTS: Record<PaintId, { label: string; color: string; metalness: number; roughness: number }> = {
  obsidian: { label: "Obsidian", color: "#1a1c22", metalness: 0.8, roughness: 0.24 },
  titanium: { label: "Titanium", color: "#8d939c", metalness: 0.9, roughness: 0.3 },
  crimson: { label: "Crimson", color: "#6a0612", metalness: 0.7, roughness: 0.26 },
  midnight: { label: "Midnight", color: "#0c1834", metalness: 0.75, roughness: 0.28 },
};

export const EYES: Record<EyeId, { label: string; color: string }> = {
  devil: { label: "Devil red", color: "#ff1438" },
  ice: { label: "Ice blue", color: "#1eb4ff" },
  xenon: { label: "Xenon white", color: "#e8f0ff" },
  amber: { label: "Amber", color: "#ff8a00" },
  venom: { label: "Venom", color: "#7dff3a" },
};

export const RIMS: Record<RimId, { label: string }> = {
  blade: { label: "Blade 5-Y" },
  turbine: { label: "Turbine" },
  mono: { label: "Monoblock" },
};

export const SPOILERS: Record<SpoilerId, { label: string }> = {
  none: { label: "Clean" },
  lip: { label: "Ducktail" },
  wing: { label: "GT wing" },
};

export const ARMORS: Record<ArmorId, { label: string; secret?: boolean }> = {
  standard: { label: "Standard" },
  heavy: { label: "Heavy assault" },
  stealth: { label: "Stealth" },
  inferno: { label: "Inferno", secret: true },
};

export const ENVS: Record<EnvId, { label: string }> = {
  night: { label: "Night city" },
  studio: { label: "Studio" },
  cyber: { label: "Cyberpunk" },
};

export const DEFAULT_CONFIG: MachineConfig = {
  paint: "obsidian",
  eyes: "devil",
  rims: "blade",
  spoiler: "wing",
  neon: true,
  neonColor: "devil",
  armor: "standard",
  env: "night",
};

const KEYS: (keyof MachineConfig)[] = ["paint", "eyes", "rims", "spoiler", "neon", "neonColor", "armor", "env"];
const OPTIONS: Record<keyof MachineConfig, readonly (string | boolean)[]> = {
  paint: Object.keys(PAINTS),
  eyes: Object.keys(EYES),
  rims: Object.keys(RIMS),
  spoiler: Object.keys(SPOILERS),
  neon: [false, true],
  neonColor: Object.keys(EYES),
  armor: Object.keys(ARMORS),
  env: Object.keys(ENVS),
};

/** Compact share code: one index per option, e.g. "0-0-0-2-1-0-0-0". */
export function encodeConfig(c: MachineConfig): string {
  return KEYS.map((k) => OPTIONS[k].indexOf(c[k] as never)).join("-");
}

export function decodeConfig(code: string | null | undefined): Partial<MachineConfig> | null {
  if (!code) return null;
  const parts = code.split("-").map((n) => parseInt(n, 10));
  if (parts.length !== KEYS.length || parts.some((n) => Number.isNaN(n))) return null;
  const out: Record<string, unknown> = {};
  for (let i = 0; i < KEYS.length; i++) {
    const v = OPTIONS[KEYS[i]][parts[i]];
    if (v === undefined) return null;
    out[KEYS[i]] = v;
  }
  return out as Partial<MachineConfig>;
}

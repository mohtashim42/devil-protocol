// Option catalogue for the machine configurator + share-link encoding.

export type PaintId = "obsidian" | "titanium" | "crimson" | "midnight" | "creator";
export type EyeId = "devil" | "ice" | "xenon" | "amber" | "venom";
export type RimId = "blade" | "turbine" | "mono";
export type SpoilerId = "none" | "lip" | "wing";
export type ArmorId = "standard" | "heavy" | "stealth" | "inferno";
export type EnvId = "night" | "studio" | "cyber";
export type EngineId = "v8" | "v10" | "v12" | "i6t" | "sc";
export type LiveryId = "none" | "stripes" | "flames" | "twotone" | "hex";
export type WeaponId = "fists" | "blade" | "cannon" | "shield";

export interface MachineConfig {
  paint: PaintId;
  eyes: EyeId;
  rims: RimId;
  spoiler: SpoilerId;
  neon: boolean;
  neonColor: EyeId;
  armor: ArmorId;
  env: EnvId;
  engine: EngineId;
  livery: LiveryId;
  weapon: WeaponId;
  plate: string;
}

export const PAINTS: Record<PaintId, { label: string; color: string; metalness: number; roughness: number; secret?: boolean }> = {
  obsidian: { label: "Obsidian", color: "#1a1c22", metalness: 0.8, roughness: 0.24 },
  titanium: { label: "Titanium", color: "#8d939c", metalness: 0.9, roughness: 0.3 },
  crimson: { label: "Crimson", color: "#6a0612", metalness: 0.7, roughness: 0.26 },
  midnight: { label: "Midnight", color: "#0c1834", metalness: 0.75, roughness: 0.28 },
  creator: { label: "Creator gold", color: "#b8862b", metalness: 1, roughness: 0.18, secret: true },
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

export const ENGINES: Record<EngineId, { label: string; sub: string; hp: number; nm: number; top: number }> = {
  v8: { label: "V8 Biturbo", sub: "Deep M-style rumble", hp: 727, nm: 1000, top: 330 },
  v10: { label: "V10 Scream", sub: "High-revving race howl", hp: 690, nm: 720, top: 335 },
  v12: { label: "V12 Opera", sub: "Smooth, operatic wail", hp: 780, nm: 850, top: 340 },
  i6t: { label: "I6 Turbo", sub: "Whistle + blow-off", hp: 610, nm: 800, top: 315 },
  sc: { label: "Supercharged", sub: "Blower whine + bark", hp: 760, nm: 950, top: 325 },
};

export const LIVERIES: Record<LiveryId, { label: string }> = {
  none: { label: "Clean" },
  stripes: { label: "Twin stripes" },
  flames: { label: "Hellfire" },
  twotone: { label: "Two-tone" },
  hex: { label: "Carbon hex" },
};

export const WEAPONS: Record<WeaponId, { label: string; sub: string }> = {
  fists: { label: "Fists", sub: "Ground-pound shockwave" },
  blade: { label: "Devil blade", sub: "Wide slashing arc" },
  cannon: { label: "Arm cannon", sub: "Long-range beam" },
  shield: { label: "Riot shield", sub: "360° pulse blast" },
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
  engine: "v8",
  livery: "none",
  weapon: "fists",
  plate: "DEVIL 666",
};

/** Plate text: capital letters, digits and spaces, max 9 characters. */
export function cleanPlate(s: string) {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .slice(0, 9);
}

type IndexKey = Exclude<keyof MachineConfig, "plate">;
const KEYS: IndexKey[] = ["paint", "eyes", "rims", "spoiler", "neon", "neonColor", "armor", "env", "engine", "livery", "weapon"];
const OPTIONS: Record<IndexKey, readonly (string | boolean)[]> = {
  paint: Object.keys(PAINTS),
  eyes: Object.keys(EYES),
  rims: Object.keys(RIMS),
  spoiler: Object.keys(SPOILERS),
  neon: [false, true],
  neonColor: Object.keys(EYES),
  armor: Object.keys(ARMORS),
  env: Object.keys(ENVS),
  engine: Object.keys(ENGINES),
  livery: Object.keys(LIVERIES),
  weapon: Object.keys(WEAPONS),
};

/** Compact share code: one index per option plus the plate, e.g. "0-0-0-2-1-0-0-0-0-1-0~DEVIL_666". */
export function encodeConfig(c: MachineConfig): string {
  return KEYS.map((k) => OPTIONS[k].indexOf(c[k] as never)).join("-") + "~" + cleanPlate(c.plate).replace(/ /g, "_");
}

export function decodeConfig(code: string | null | undefined): Partial<MachineConfig> | null {
  if (!code) return null;
  const [idx, plate] = code.split("~");
  const parts = idx.split("-").map((n) => parseInt(n, 10));
  // older links have fewer fields: missing ones keep their defaults
  if (parts.length < 8 || parts.length > KEYS.length || parts.some((n) => Number.isNaN(n))) return null;
  const out: Record<string, unknown> = {};
  for (let i = 0; i < parts.length; i++) {
    const v = OPTIONS[KEYS[i]][parts[i]];
    if (v === undefined) return null;
    out[KEYS[i]] = v;
  }
  if (plate !== undefined) out.plate = cleanPlate(plate.replace(/_/g, " "));
  return out as Partial<MachineConfig>;
}

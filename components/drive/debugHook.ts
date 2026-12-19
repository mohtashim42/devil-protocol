// Exposes game internals for automated play-testing (only with ?debug in the URL).
import { PS } from "./Player";
import { mission } from "./Missions";
import { live, useGame } from "./game";
import { tele } from "./driveState";
import { useExperience } from "@/stores/experienceStore";

export function install() {
  (window as unknown as Record<string, unknown>).__dp = { PS, mission, live, useGame, tele, useExperience };
}

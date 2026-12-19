"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Systems } from "@/components/ui/Systems";
import { HUD, useDriveKeys } from "@/components/drive/HUD";
import { useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { radio } from "@/lib/radio";
import { MISSIONS, fmtTime, parseChallenge, rankOf, useGame } from "@/components/drive/game";
import { PS } from "@/components/drive/Player";

const DriveExperience = dynamic(() => import("@/components/drive/DriveExperience"), { ssr: false });

export default function DrivePage() {
  const [started, setStarted] = useState(false);
  const challenge = useGame((s) => s.challenge);
  const career = useGame((s) => s.career);
  useDriveKeys();
  useEffect(() => {
    useExperience.setState({ entered: true, loaded: true, doorsOpen: false });
    useGame.getState().load();
    const c = parseChallenge(window.location.hash);
    if (c) useGame.getState().setChallenge(c);
  }, []);

  const start = (sound: boolean) => {
    if (sound) {
      audio.init();
      useExperience.setState({ audioEnabled: true });
      setTimeout(() => radio.set(0), 1600);
    }
    useExperience.getState().setEngine(true);
    setStarted(true);
    const c = useGame.getState().challenge;
    if (c) {
      const m = MISSIONS.find((x) => x.id === c.mission)!;
      PS.teleport(m.start.x, m.start.z, m.start.heading);
      useGame.getState().briefing(m.id);
    }
  };

  const ch = challenge ? MISSIONS.find((m) => m.id === challenge.mission) : null;
  const done = Object.values(career.medals).filter(Boolean).length;

  return (
    <div className="drive-page">
      <DriveExperience />
      {started && <HUD />}
      {!started && (
        <div className="briefing">
          <div className="briefing-card">
            <div className="eyebrow">06 — UNLEASHED MODE</div>
            <h1>
              Devil City is yours<em>.</em>
            </h1>
            {ch && challenge ? (
              <p className="challenge-banner">
                👻 <b>{challenge.name}</b> challenged you to <b>{ch.name}</b> — beat {fmtTime(challenge.time)}.
              </p>
            ) : (
              <p>
                A 1.3 km open city: downtown towers, the harbor, Ironworks, Blackwood Park, the Devil Arena, a stunt park and the ring highway. 12 career missions:
                races against rivals, time trials, drift and donut shows, police chases, robot drone hunts and stunts.
              </p>
            )}
            {done > 0 && (
              <p className="muted small">
                Career: {rankOf(career.xp).name} · ${career.cash.toLocaleString()} · {done}/{MISSIONS.length} missions complete
              </p>
            )}
            <div className="briefing-grid">
              <div>
                <b>Vehicle</b>
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd> drive · <kbd>Shift</kbd> nitro
                </span>
                <span>
                  <kbd>Space</kbd> drift · <kbd>B</kbd> exhaust burst
                </span>
              </div>
              <div>
                <b>Robot</b>
                <span>
                  <kbd>T</kbd> transform · <kbd>F</kbd> strike
                </span>
                <span>
                  <kbd>Space</kbd> jump · <kbd>V</kbd> talk
                </span>
              </div>
              <div>
                <b>Game</b>
                <span>
                  <kbd>Esc</kbd> missions · <kbd>M</kbd> map
                </span>
                <span>
                  <kbd>N</kbd> radio · <kbd>K</kbd> replay
                </span>
              </div>
            </div>
            <p className="muted small">🎮 Controllers supported (Xbox / PlayStation). Drive into a glowing marker and press Enter to start a mission.</p>
            <div className="loader-actions">
              <button className="btn btn-red btn-lg" onClick={() => start(true)}>
                {ch ? "Accept challenge · sound on" : "Start engine · sound on"}
              </button>
              <button className="btn btn-ghost" onClick={() => start(false)}>
                Start muted
              </button>
            </div>
            <div className="briefing-foot">
              <Link href="/" className="link">
                ← Back to the website
              </Link>
              <span className="byline-inline">
                Devil Protocol by <b>Dev Mohtashim</b>
              </span>
            </div>
          </div>
        </div>
      )}
      <Systems />
    </div>
  );
}

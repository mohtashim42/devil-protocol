"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Systems } from "@/components/ui/Systems";
import { HUD, useDriveKeys } from "@/components/drive/HUD";
import { useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";

const DriveExperience = dynamic(() => import("@/components/drive/DriveExperience"), { ssr: false });

export default function DrivePage() {
  const [started, setStarted] = useState(false);
  useDriveKeys();
  useEffect(() => {
    useExperience.setState({ entered: true, loaded: true, doorsOpen: false });
  }, []);

  const start = (sound: boolean) => {
    if (sound) {
      audio.init();
      useExperience.setState({ audioEnabled: true });
    }
    useExperience.getState().setEngine(true);
    setStarted(true);
  };

  return (
    <div className="drive-page">
      <DriveExperience />
      {started && <HUD />}
      {!started && (
        <div className="briefing">
          <div className="briefing-card">
            <div className="eyebrow">06 — UNLEASHED MODE</div>
            <h1>
              The city is yours<em>.</em>
            </h1>
            <p>Secure all 12 energy cores hidden across the grid. Chain drifts for combo multipliers. Transform at any time.</p>
            <div className="briefing-grid">
              <div>
                <b>Vehicle</b>
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd> drive
                </span>
                <span>
                  <kbd>Space</kbd> handbrake / drift
                </span>
                <span>
                  <kbd>Shift</kbd> nitro
                </span>
              </div>
              <div>
                <b>Robot</b>
                <span>
                  <kbd>W</kbd>
                  <kbd>S</kbd> walk · <kbd>Shift</kbd> run
                </span>
                <span>
                  <kbd>Space</kbd> jump · <kbd>F</kbd> strike
                </span>
              </div>
              <div>
                <b>System</b>
                <span>
                  <kbd>T</kbd> transform · <kbd>C</kbd> camera
                </span>
                <span>
                  <kbd>P</kbd> photo · <kbd>1</kbd>
                  <kbd>2</kbd>
                  <kbd>3</kbd> weather
                </span>
              </div>
            </div>
            <div className="loader-actions">
              <button className="btn btn-red btn-lg" onClick={() => start(true)}>
                Start engine · sound on
              </button>
              <button className="btn btn-ghost" onClick={() => start(false)}>
                Start muted
              </button>
            </div>
            <div className="briefing-foot">
              <Link href="/" className="link">
                ← Back to the experience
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

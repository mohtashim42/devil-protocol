"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { keys, tele, useDrive, type DriveEnv } from "./driveState";
import { rt, useExperience } from "@/stores/experienceStore";
import { useStatus } from "@/components/ui/ConfiguratorPanel";
import { SoundToggle } from "@/components/ui/Nav";
import { audio } from "@/lib/audio";
import { ENGINES, type EngineId } from "@/lib/config";
import { exhaustBurst, robotTalk } from "@/components/ui/Systems";

const ENVS: { id: DriveEnv; label: string }[] = [
  { id: "night", label: "Night" },
  { id: "rain", label: "Rain" },
  { id: "cyber", label: "Cyberpunk" },
];

export function HUD() {
  const speedRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  const rpmRef = useRef<SVGCircleElement>(null);
  const rpmTxt = useRef<HTMLSpanElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const driftRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const boostRef = useRef<HTMLElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  const distRef = useRef<HTMLSpanElement>(null);
  const cam = useDrive((s) => s.cam);
  const env = useDrive((s) => s.env);
  const photo = useDrive((s) => s.photo);
  const cores = useDrive((s) => s.cores);
  const total = useDrive((s) => s.coresTotal);
  const mode = useExperience((s) => s.mode);
  const transforming = useExperience((s) => s.transforming);
  const status = useStatus();
  const engine = useExperience((s) => s.config.engine);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const kmh = Math.round(tele.speed * 3.6);
      if (speedRef.current) speedRef.current.textContent = String(kmh).padStart(3, "0");
      if (gearRef.current) gearRef.current.textContent = tele.gear;
      const rpm = useExperience.getState().mode === "robot" ? 0 : rt.rpm;
      const frac = Math.min(1, rpm / 8000);
      if (rpmRef.current) {
        rpmRef.current.style.strokeDashoffset = String(283 * (1 - frac * 0.75));
        rpmRef.current.classList.toggle("redline", frac > 0.85);
      }
      if (rpmTxt.current) rpmTxt.current.textContent = (rpm / 1000).toFixed(1);
      if (scoreRef.current) scoreRef.current.textContent = Math.round(tele.score + tele.drift).toLocaleString();
      if (driftRef.current) {
        driftRef.current.classList.toggle("on", tele.drift > 1);
        driftRef.current.textContent = tele.drift > 1 ? `DRIFT ${Math.round(tele.drift).toLocaleString()}  ×${tele.combo}` : "";
      }
      if (bannerRef.current) {
        bannerRef.current.classList.toggle("on", tele.bannerTime > 0);
        if (tele.bannerTime > 0) bannerRef.current.textContent = tele.banner;
      }
      if (boostRef.current) boostRef.current.style.transform = `scaleX(${tele.boost})`;
      if (arrowRef.current) arrowRef.current.style.transform = `rotate(${-tele.coreBearing}rad)`;
      if (distRef.current) distRef.current.textContent = Number.isFinite(tele.coreDist) ? `${Math.round(tele.coreDist)} m` : "—";
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (photo) {
    return (
      <div className="photo-hud">
        <button className="btn btn-red" onClick={() => useExperience.getState().requestCapture()}>
          Capture 4K ⤓
        </button>
        <button className="btn btn-ghost" onClick={() => useDrive.getState().setPhoto(false)}>
          Exit photo mode
        </button>
        <small>Tip: press C for the cinematic camera</small>
      </div>
    );
  }

  return (
    <div className="hud">
      <div className="hud-top">
        <Link href="/" className="brand">
          DEVIL<b>//</b>PROTOCOL
        </Link>
        <div className="hud-score">
          <small>SCORE</small>
          <span ref={scoreRef}>0</span>
        </div>
        <div className="hud-mission">
          <small>
            MISSION · ENERGY CORES {cores}/{total}
          </small>
          <div className="compass">
            <span ref={arrowRef} className="arrow">
              ▲
            </span>
            <span ref={distRef}>—</span>
          </div>
        </div>
        <SoundToggle />
      </div>

      <div ref={driftRef} className="hud-drift" />
      <div ref={bannerRef} className="hud-banner" />

      <div className="hud-left">
        <span className={`status ${status.cls}`}>
          <i />
          {status.text}
        </span>
        <div className="hud-btns">
          <button className="chip" onClick={() => useExperience.getState().requestTransform("quick")} disabled={transforming}>
            T · {mode === "car" ? "Transform" : "Vehicle"}
          </button>
          <button className="chip" onClick={() => useDrive.getState().cycleCam()}>
            C · Cam: {cam === "chase" ? "Chase" : cam === "cockpit" ? "First person" : "Cinematic"}
          </button>
          <button className="chip" onClick={() => useDrive.getState().setPhoto(true)}>
            P · Photo mode
          </button>
        </div>
        <div className="hud-btns">
          {mode === "car" ? (
            <button className="chip fire" onClick={exhaustBurst} disabled={transforming}>
              B · 🔥 Exhaust burst
            </button>
          ) : (
            <button className="chip" onClick={robotTalk}>
              V · ◉ Talk
            </button>
          )}
          <button
            className="chip"
            onClick={() => {
              const ids = Object.keys(ENGINES) as EngineId[];
              const next = ids[(ids.indexOf(engine) + 1) % ids.length];
              useExperience.getState().setConfig({ engine: next });
            }}
          >
            E · Sound: {ENGINES[engine].label}
          </button>
        </div>
        <div className="hud-btns">
          {ENVS.map((e, i) => (
            <button key={e.id} className={`chip ${env === e.id ? "on" : ""}`} onClick={() => useDrive.getState().setEnv(e.id)}>
              {i + 1} · {e.label}
            </button>
          ))}
        </div>
        <div className="hud-help">
          {mode === "car" ? (
            <>
              <kbd>W A S D</kbd> drive · <kbd>Space</kbd> drift · <kbd>W</kbd>+<kbd>Space</kbd>+<kbd>A/D</kbd> donut · <kbd>Shift</kbd> nitro · <kbd>R</kbd> reset
            </>
          ) : (
            <>
              <kbd>W A S D</kbd> walk · <kbd>Shift</kbd> run · <kbd>Space</kbd> jump · <kbd>F</kbd> devil strike · <kbd>V</kbd> talk
            </>
          )}
        </div>
      </div>

      <div className="hud-dash">
        <svg viewBox="0 0 100 100" className="rpm">
          <circle cx="50" cy="50" r="45" className="track" />
          <circle ref={rpmRef} cx="50" cy="50" r="45" className="bar" />
        </svg>
        <div className="dash-center">
          <span ref={speedRef} className="speed">
            000
          </span>
          <small>KM/H</small>
          <div className="dash-row">
            <span>
              GEAR <b ref={gearRef}>N</b>
            </span>
            <span>
              RPM <b ref={rpmTxt}>0.9</b>k
            </span>
          </div>
          <div className="boost">
            <i ref={boostRef} />
          </div>
        </div>
      </div>

      <TouchControls />
    </div>
  );
}

function TouchControls() {
  const bind = (code: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      keys[code] = true;
    },
    onPointerUp: () => (keys[code] = false),
    onPointerLeave: () => (keys[code] = false),
    onPointerCancel: () => (keys[code] = false),
  });
  return (
    <div className="touch">
      <div className="touch-pad">
        <button {...bind("KeyA")}>◀</button>
        <button {...bind("KeyD")}>▶</button>
      </div>
      <div className="touch-pad">
        <button {...bind("KeyB")}>🔥</button>
        <button {...bind("Space")}>DRIFT</button>
        <button {...bind("KeyS")}>▼</button>
        <button {...bind("KeyW")} className="gas">
          ▲
        </button>
      </div>
    </div>
  );
}

/** Keyboard state + page-level shortcuts. */
export function useDriveKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      keys[e.code] = true;
      if (!audio.enabled && useExperience.getState().audioEnabled) audio.init();
      if (e.repeat) return;
      if (e.code === "KeyP") useDrive.getState().setPhoto(!useDrive.getState().photo);
      if (e.code === "Escape") useDrive.getState().setPhoto(false);
      if (e.code === "Digit1") useDrive.getState().setEnv("night");
      if (e.code === "Digit2") useDrive.getState().setEnv("rain");
      if (e.code === "Digit3") useDrive.getState().setEnv("cyber");
    };
    const up = (e: KeyboardEvent) => (keys[e.code] = false);
    const blur = () => Object.keys(keys).forEach((k) => (keys[k] = false));
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
}

"use client";
import { useEffect, useReducer, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { ENV_ORDER, ENV, keys, tele, useDrive } from "./driveState";
import { rt, useExperience } from "@/stores/experienceStore";
import { useStatus } from "@/components/ui/ConfiguratorPanel";
import { SoundToggle } from "@/components/ui/Nav";
import { audio } from "@/lib/audio";
import { radio } from "@/lib/radio";
import { pad } from "@/lib/gamepad";
import { exhaustBurst, robotTalk } from "@/components/ui/Systems";
import { Minimap } from "./Minimap";
import { mission } from "./Missions";
import { heatState } from "./Traffic";
import { MISSIONS, TYPE_LABEL, fmtTime, live, rankOf, useGame } from "./game";
import { PS, replayBuf, replayState } from "./Player";
import { Menus } from "./Menus";

export function useTicker(hz = 10) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const id = setInterval(force, 1000 / hz);
    return () => clearInterval(id);
  }, [hz]);
}

export function useRadio() {
  return useSyncExternalStore(
    (cb) => radio.subscribe(cb),
    () => `${radio.index}|${radio.track}`,
    () => "-1|"
  );
}

export function exitReplay() {
  useGame.getState().setReplay(false);
  rt.t = useExperience.getState().mode === "robot" ? 1 : 0;
  PS.teleport(PS.pos.x, PS.pos.z, PS.heading);
}

export function HUD() {
  const speedRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  const rpmRef = useRef<SVGCircleElement>(null);
  const rpmTxt = useRef<HTMLSpanElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const driftRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const boostRef = useRef<HTMLElement>(null);
  const photo = useDrive((s) => s.photo);
  const mode = useExperience((s) => s.mode);
  const transforming = useExperience((s) => s.transforming);
  const status = useStatus();
  const replay = useGame((s) => s.replay);
  const phase = useGame((s) => s.phase);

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
        const air = tele.air > 0.35;
        driftRef.current.classList.toggle("on", tele.drift > 1 || air);
        driftRef.current.textContent = air ? `AIR ${tele.air.toFixed(1)}s` : tele.drift > 1 ? `DRIFT ${Math.round(tele.drift).toLocaleString()}  ×${tele.combo}` : "";
      }
      if (bannerRef.current) {
        bannerRef.current.classList.toggle("on", tele.bannerTime > 0);
        if (tele.bannerTime > 0) bannerRef.current.textContent = tele.banner;
      }
      if (boostRef.current) boostRef.current.style.transform = `scaleX(${tele.boost})`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [photo, replay]);

  if (replay) return <ReplayOverlay />;

  if (photo) {
    return (
      <div className="photo-hud">
        <button className="btn btn-red" onClick={() => useExperience.getState().requestCapture()}>
          Capture 4K ⤓
        </button>
        <button className="btn btn-ghost" onClick={() => useExperience.getState().openCard()}>
          Showcase card ★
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
        <div className="hud-top-left">
          <Link href="/" className="exit-btn" title="Back to the website">
            ← Exit
          </Link>
          <Link href="/" className="brand">
            DEVIL<b>//</b>PROTOCOL
          </Link>
          <CareerChip />
        </div>
        <MissionPanel />
        <div className="hud-top-right">
          <Wanted />
          <div className="hud-score">
            <small>SCORE</small>
            <span ref={scoreRef}>0</span>
          </div>
          <SoundToggle />
          <button className="chip menu-btn" onClick={() => useGame.getState().setPaused(true)} aria-label="Pause menu">
            ☰ Menu
          </button>
        </div>
      </div>
      <RadioChip />

      <div ref={driftRef} className="hud-drift" />
      <div ref={bannerRef} className="hud-banner" />
      <Countdown />
      <Prompt />

      <div className="hud-left">
        <Minimap />
        <div className="hud-side">
          <span className={`status ${status.cls}`}>
            <i />
            {status.text}
          </span>
          <div className="hud-btns">
            <button className="chip" onClick={() => useExperience.getState().requestTransform("quick")} disabled={transforming || phase === "countdown"}>
              T · {mode === "car" ? "Transform" : "Vehicle"}
            </button>
            {mode === "car" ? (
              <button className="chip fire" onClick={exhaustBurst} disabled={transforming}>
                B · 🔥 Burst
              </button>
            ) : (
              <button className="chip" onClick={robotTalk}>
                V · ◉ Talk
              </button>
            )}
            <button className="chip" onClick={() => useGame.getState().setMap(true)}>
              M · Map
            </button>
            <button className="chip" onClick={() => radio.cycle()}>
              N · Radio
            </button>
          </div>
          <div className="hud-help">
            {mode === "car" ? (
              <>
                <kbd>WASD</kbd> drive · <kbd>Space</kbd> drift · <kbd>Shift</kbd> nitro · <kbd>Esc</kbd> menu
              </>
            ) : (
              <>
                <kbd>WASD</kbd> walk · <kbd>Space</kbd> jump · <kbd>F</kbd> strike · <kbd>Esc</kbd> menu
              </>
            )}
            {pad.connected && <span className="pad-on"> · 🎮 controller</span>}
          </div>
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
      <Menus />
    </div>
  );
}

function CareerChip() {
  const career = useGame((s) => s.career);
  const r = rankOf(career.xp);
  return (
    <div className="career-chip" title={`${career.xp.toLocaleString()} XP`}>
      <small>{r.name.toUpperCase()}</small>
      <b>${career.cash.toLocaleString()}</b>
    </div>
  );
}

function Wanted() {
  const heat = useGame((s) => s.heat);
  const stars = Math.floor(heat);
  if (heat < 0.05) return null;
  return (
    <div className={`wanted ${stars > 0 ? "hot" : ""}`} title="Wanted level">
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < stars ? "on" : heat > i ? "part" : ""}>
          ★
        </span>
      ))}
    </div>
  );
}

function RadioChip() {
  const r = useRadio();
  const [idx, track] = r.split("|");
  const st = radio.stations[Number(idx)];
  return (
    <button
      className={`radio-chip ${st ? "on" : ""}`}
      onClick={() => {
        if (!audio.enabled) {
          audio.init();
          useExperience.setState({ audioEnabled: true });
        }
        radio.cycle();
      }}
      title="Change station (N)"
    >
      <span className="eq">
        <i />
        <i />
        <i />
      </span>
      {st ? (
        <>
          <b>{st.name}</b>
          <small>{track}</small>
        </>
      ) : (
        <small>Radio off · press N</small>
      )}
    </button>
  );
}

function MissionPanel() {
  useTicker(10);
  const g = useGame.getState();
  const m = g.mission;
  if (!m || (g.phase !== "active" && g.phase !== "countdown")) {
    return (
      <div className="hud-mission free">
        <small>FREE ROAM · DEVIL CITY</small>
        <span>
          Cores {mission.cores.filter((c) => c.taken).length}/{mission.cores.length} · <kbd>Esc</kbd> missions
        </span>
      </div>
    );
  }
  const left = m.time ? Math.max(0, m.time - live.time) : null;
  let objective = "";
  switch (m.type) {
    case "race":
      objective = `POSITION ${live.position}/${(m.rivals?.length ?? 0) + 1}${(m.laps ?? 1) > 1 ? ` · LAP ${live.lap}/${m.laps}` : ""}`;
      break;
    case "timetrial":
      objective = `CHECKPOINT ${Math.min(live.cp + 1, live.cpTotal)}/${live.cpTotal}`;
      break;
    case "drift":
      objective = `${Math.round(live.progress).toLocaleString()} / ${m.medals[2].toLocaleString()} PTS`;
      break;
    case "donut":
      objective = `${live.progress} / ${m.medals[2]} DONUTS`;
      break;
    case "stunt":
      objective = `${live.progress.toFixed(1)} / ${m.medals[2]}s AIRTIME`;
      break;
    case "escape":
      objective = g.heat >= 1 ? `LOSE THE COPS · ${Math.min(100, Math.round((heatState.evade / 10) * 100))}%` : "CLEAR";
      break;
    case "smash":
      objective = `${live.progress} / ${m.target} DRONES${useExperience.getState().mode === "car" ? " · PRESS T" : ""}`;
      break;
    case "cores":
      objective = `${live.progress} / ${m.target} CORES`;
      break;
  }
  return (
    <div className="hud-mission">
      <small>
        {TYPE_LABEL[m.type].toUpperCase()} · {m.name.toUpperCase()}
      </small>
      <b>{objective}</b>
      <span className={left !== null && left < 10 ? "danger" : ""}>{left !== null ? fmtTime(left) : fmtTime(live.time)}</span>
    </div>
  );
}

function Countdown() {
  useTicker(20);
  const phase = useGame.getState().phase;
  if (phase !== "countdown") return null;
  const n = Math.ceil(live.countdown);
  return (
    <div className="countdown" key={n}>
      {n > 3 ? "" : n > 0 ? n : "GO"}
    </div>
  );
}

function Prompt() {
  useTicker(8);
  const g = useGame.getState();
  if (g.phase !== "free" || !mission.near) return null;
  const m = MISSIONS.find((x) => x.id === mission.near);
  if (!m) return null;
  return (
    <button className="prompt" onClick={() => useGame.getState().briefing(m.id)}>
      <kbd>Enter</kbd> {TYPE_LABEL[m.type]} · <b>{m.name}</b>
    </button>
  );
}

function ReplayOverlay() {
  useTicker(4);
  return (
    <div className="replay-hud">
      <div className="replay-bars" />
      <div className="replay-top">
        <span className="rec">● REPLAY</span>
        <span>{Math.round(replayBuf.length / 30)}s · Devil Protocol by Dev Mohtashim</span>
      </div>
      <div className="replay-ctrl">
        {[0.25, 0.5, 1, 2].map((s) => (
          <button key={s} className={`chip ${replayState.speed === s ? "on" : ""}`} onClick={() => (replayState.speed = s)}>
            {s}×
          </button>
        ))}
        <button className="chip" onClick={() => useExperience.getState().requestCapture()}>
          Capture ⤓
        </button>
        <button className="btn btn-red" onClick={exitReplay}>
          Exit replay (Esc)
        </button>
      </div>
    </div>
  );
}

function TouchControls() {
  const mode = useExperience((s) => s.mode);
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
        <button onPointerDown={() => useExperience.getState().requestTransform("quick")}>T</button>
        {mode === "car" ? <button {...bind("KeyB")}>🔥</button> : <button {...bind("KeyF")}>F</button>}
        <button {...bind("Space")}>{mode === "car" ? "DRIFT" : "JUMP"}</button>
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
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
      keys[e.code] = true;
      if (!audio.enabled && useExperience.getState().audioEnabled) audio.init();
      if (e.repeat) return;
      const g = useGame.getState();
      const d = useDrive.getState();
      if (e.code === "Escape") {
        if (useExperience.getState().cardOpen) return;
        if (g.replay) exitReplay();
        else if (d.photo) d.setPhoto(false);
        else if (g.mapOpen) g.setMap(false);
        else if (g.phase === "briefing" || g.phase === "result") g.cancel();
        else g.setPaused(!g.paused);
        return;
      }
      if (g.paused) return;
      if (e.code === "KeyP") d.setPhoto(!d.photo);
      if (e.code === "KeyM") g.setMap(!g.mapOpen);
      if (e.code === "KeyN") {
        if (!audio.enabled) {
          audio.init();
          useExperience.setState({ audioEnabled: true });
        }
        radio.cycle();
      }
      if (e.code === "KeyK" && replayBuf.length > 30) {
        replayState.idx = 0;
        g.setReplay(true);
      }
      const n = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"].indexOf(e.code);
      if (n >= 0) {
        d.setEnv(ENV_ORDER[n]);
        useExperience.getState().notify(`WEATHER // ${ENV[ENV_ORDER[n]].label.toUpperCase()}`);
      }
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
      radio.stop();
      audio.setSiren(0);
    };
  }, []);
}

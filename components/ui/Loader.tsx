"use client";
import { useEffect, useState } from "react";
import { useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";

const ROWS = ["Rendering engine", "Mechanical systems", "Neural interface", "Environment assets"];

export function Loader() {
  const entered = useExperience((s) => s.entered);
  const enter = useExperience((s) => s.enter);
  const setLoaded = useExperience((s) => s.setLoaded);
  const [progress, setProgress] = useState([0, 0, 0, 0]);
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const e = (now - start) / 1000;
      const p = ROWS.map((_, i) => Math.min(100, Math.max(0, ((e - i * 0.12) / 0.75) * 100)));
      setProgress(p.map((v) => Math.round(v)));
      if (p.every((v) => v >= 100)) {
        setReady(true);
        setLoaded();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [setLoaded]);

  useEffect(() => {
    if (!entered) return;
    const id = setTimeout(() => setGone(true), 700);
    return () => clearTimeout(id);
  }, [entered]);

  if (gone) return null;

  const go = (sound: boolean) => {
    if (sound) audio.init();
    enter(sound);
  };

  return (
    <div className={`loader ${entered ? "out" : ""}`}>
      <div className="loader-inner">
        <div className="loader-title">
          <h1>DEVIL</h1>
          <p>PROTOCOL</p>
          <span className="loader-by">
            by <b>Dev Mohtashim</b>
          </span>
        </div>
        <div className="loader-sub">INITIALIZING NEURAL SYSTEMS</div>
        <ul className="loader-rows">
          {ROWS.map((r, i) => (
            <li key={r}>
              <span>{r}</span>
              <span className="mono">{progress[i]}%</span>
              <i style={{ transform: `scaleX(${progress[i] / 100})` }} />
            </li>
          ))}
        </ul>
        <div className={`loader-ready ${ready ? "on" : ""}`}>
          <p>THE MACHINE IS WAKING UP.</p>
          <div className="loader-actions">
            <button className="btn btn-red" onClick={() => go(true)} disabled={!ready}>
              Enter with sound
            </button>
            <button className="btn btn-ghost" onClick={() => go(false)} disabled={!ready}>
              Enter muted
            </button>
          </div>
          <small>Headphones recommended · A Dev Mohtashim project · Unofficial fan concept</small>
        </div>
      </div>
    </div>
  );
}

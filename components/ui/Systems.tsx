"use client";
// Global, non-visual systems shared by every page: engine audio sync,
// share-link loading, secret codes, toast + transformation overlay.
import { useEffect, useState } from "react";
import { rt, useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { decodeConfig, encodeConfig } from "@/lib/config";
import { STAGES } from "@/components/experience/Transformation";

export function Systems() {
  const engineOn = useExperience((s) => s.engineOn);
  const audioEnabled = useExperience((s) => s.audioEnabled);

  // Load ?build= share code and secret flag
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cfg = decodeConfig(params.get("build"));
    let secret = false;
    try {
      secret = localStorage.getItem("dp-secret") === "1";
    } catch {}
    if (secret) useExperience.setState({ secretUnlocked: true });
    if (cfg) {
      if (cfg.armor === "inferno" && !secret) cfg.armor = "standard";
      useExperience.getState().setConfig(cfg);
      useExperience.getState().notify("SHARED BUILD LOADED");
    }
  }, []);

  // Engine audio follows state
  useEffect(() => {
    if (!audioEnabled) {
      audio.setEnabled(false);
      return;
    }
    audio.setEnabled(true);
    if (engineOn && !audio.engineRunning) audio.startEngine();
    if (!engineOn && audio.engineRunning) audio.stopEngine();
  }, [engineOn, audioEnabled]);

  // Secret codes: Konami -> Inferno armour. Typing "666" -> hidden animation.
  useEffect(() => {
    const konami = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
    let idx = 0;
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      idx = k === konami[idx] ? idx + 1 : k === konami[0] ? 1 : 0;
      if (idx === konami.length) {
        idx = 0;
        useExperience.getState().unlockSecret();
        audio.roar();
      }
      typed = (typed + (e.key.length === 1 ? e.key : "")).slice(-3);
      if (typed === "666") {
        typed = "";
        const st = useExperience.getState();
        st.notify("HIDDEN SEQUENCE // HELLFIRE");
        if (st.mode === "robot") {
          rt.strike = 0;
          audio.roar();
          setTimeout(() => {
            audio.boom();
            rt.shake = 0.08;
          }, 560);
        } else {
          if (!audio.engineRunning) {
            st.setEngine(true);
          }
          [0, 450, 900].forEach((d, i) => setTimeout(() => audio.rev(0.7 + i * 0.15, 0.2), 300 + d));
          [0, 450, 900].forEach((d) => setTimeout(() => (rt.pulse = 1), 300 + d));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Strike animation clock (shared by home/configurator/drive)
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (rt.strike >= 0) {
        rt.strike += dt;
        if (rt.strike > 1.3) rt.strike = -1;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      <Toast />
      <TransformOverlay />
    </>
  );
}

function Toast() {
  const toast = useExperience((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const id = setTimeout(() => setVisible(false), 2600);
    return () => clearTimeout(id);
  }, [toast]);
  return (
    <div className={`toast ${visible ? "on" : ""}`} role="status" aria-live="polite">
      <span className="toast-dot" />
      {toast?.text}
    </div>
  );
}

const ORDER = [STAGES.init, STAGES.locks, STAGES.limbs, STAGES.online];

function TransformOverlay() {
  const stage = useExperience((s) => s.stage);
  const transforming = useExperience((s) => s.transforming);
  const sequence = useExperience((s) => s.sequence);
  const cinematic = transforming && sequence === "cinematic";
  const done = stage === STAGES.done;
  const idx = ORDER.indexOf(stage);
  return (
    <div className={`tf-overlay ${cinematic || done ? "on" : ""} ${done ? "done" : ""}`} aria-hidden={!cinematic && !done}>
      <div className="tf-bars" />
      {stage && !done && (
        <div className="tf-caption">
          <span className="tf-code">
            {idx >= 0 ? `0${idx + 1} / 04` : "//"} · {idx >= 0 ? ["00–02s", "02–04s", "04–07s", "07–10s"][idx] : "PROTOCOL"}
          </span>
          <strong>{stage}</strong>
          {idx >= 0 && (
            <div className="tf-steps">
              {ORDER.map((s, i) => (
                <i key={s} className={i <= idx ? "on" : ""} />
              ))}
            </div>
          )}
        </div>
      )}
      {done && (
        <div className="tf-done">
          <span>TRANSFORMATION COMPLETE</span>
          <h2>
            DEVIL PROTOCOL <em>ACTIVATED</em>
          </h2>
        </div>
      )}
    </div>
  );
}

export function shareBuild() {
  const st = useExperience.getState();
  const url = `${window.location.origin}/configurator?build=${encodeConfig(st.config)}`;
  const done = () => st.notify("BUILD LINK COPIED");
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt("Copy your build link", url));
  else window.prompt("Copy your build link", url);
}

"use client";
import { useExperience, type SequenceKind } from "@/stores/experienceStore";
import { ARMORS, ENGINES, ENVS, EYES, LIVERIES, PAINTS, RIMS, SPOILERS, WEAPONS, cleanPlate, type MachineConfig } from "@/lib/config";
import { audio } from "@/lib/audio";
import { exhaustBurst, robotTalk, shareBuild } from "./Systems";

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="cfg-group">
      <div className="cfg-label">{label}</div>
      <div className="cfg-options">{children}</div>
    </div>
  );
}

export function useStatus() {
  const transforming = useExperience((s) => s.transforming);
  const engineOn = useExperience((s) => s.engineOn);
  const mode = useExperience((s) => s.mode);
  if (transforming) return { text: "TRANSFORMING", cls: "warn" };
  if (mode === "robot") return { text: "ROBOT ONLINE", cls: "hot" };
  if (engineOn) return { text: "ENGINE ONLINE", cls: "live" };
  return { text: "STANDBY", cls: "" };
}

export function ConfiguratorPanel({ sequence = "quick", compact = false }: { sequence?: SequenceKind; compact?: boolean }) {
  const config = useExperience((s) => s.config);
  const setConfig = useExperience((s) => s.setConfig);
  const mode = useExperience((s) => s.mode);
  const transforming = useExperience((s) => s.transforming);
  const engineOn = useExperience((s) => s.engineOn);
  const headlights = useExperience((s) => s.headlights);
  const secret = useExperience((s) => s.secretUnlocked);
  const creator = useExperience((s) => s.creatorUnlocked);
  const status = useStatus();

  const set = <K extends keyof MachineConfig>(k: K, v: MachineConfig[K]) => {
    audio.click();
    setConfig({ [k]: v } as Partial<MachineConfig>);
  };
  const transform = (target: "car" | "robot") => {
    if (transforming || mode === target) return;
    useExperience.getState().requestTransform(sequence);
  };

  return (
    <aside className={`cfg ${compact ? "compact" : ""}`}>
      <header className="cfg-head">
        <span className="eyebrow">DEVIL PROTOCOL / CONFIGURATOR</span>
        <div className="cfg-title">
          <h3>Your machine.</h3>
          <span className={`status ${status.cls}`}>
            <i />
            {status.text}
          </span>
        </div>
      </header>

      <div className="seg">
        <button className={mode === "car" ? "on" : ""} disabled={transforming} onClick={() => transform("car")}>
          Vehicle mode
        </button>
        <button className={mode === "robot" ? "on" : ""} disabled={transforming} onClick={() => transform("robot")}>
          Robot mode
        </button>
      </div>

      <Group label="Exterior finish">
        {Object.entries(PAINTS).map(([id, p]) => {
          const locked = p.secret && !creator;
          return (
            <button
              key={id}
              className={`swatch ${config.paint === id ? "on" : ""} ${locked ? "locked" : ""}`}
              disabled={locked}
              onClick={() => set("paint", id as MachineConfig["paint"])}
              title={locked ? "Locked. Type the creator's three letters…" : p.label}
            >
              <span style={{ background: locked ? "#16171c" : `radial-gradient(circle at 35% 30%, #ffffff55, ${p.color} 45%, #000 100%)` }} />
              <small>{locked ? "???" : p.label}</small>
            </button>
          );
        })}
      </Group>

      <Group label="Devil eye lighting">
        {Object.entries(EYES).map(([id, e]) => (
          <button key={id} className={`dot ${config.eyes === id ? "on" : ""}`} onClick={() => set("eyes", id as MachineConfig["eyes"])} title={e.label} aria-label={e.label}>
            <span style={{ background: e.color, boxShadow: `0 0 14px ${e.color}` }} />
          </button>
        ))}
        <button className={`chip ${headlights ? "on" : ""}`} onClick={() => useExperience.getState().toggleHeadlights()}>
          Beams {headlights ? "on" : "off"}
        </button>
      </Group>

      {!compact && (
        <>
          <Group label="Rims">
            {Object.entries(RIMS).map(([id, r]) => (
              <button key={id} className={`chip ${config.rims === id ? "on" : ""}`} onClick={() => set("rims", id as MachineConfig["rims"])}>
                {r.label}
              </button>
            ))}
          </Group>
          <Group label="Aero">
            {Object.entries(SPOILERS).map(([id, r]) => (
              <button key={id} className={`chip ${config.spoiler === id ? "on" : ""}`} onClick={() => set("spoiler", id as MachineConfig["spoiler"])}>
                {r.label}
              </button>
            ))}
          </Group>
          <Group label="Livery">
            {Object.entries(LIVERIES).map(([id, r]) => (
              <button key={id} className={`chip ${config.livery === id ? "on" : ""}`} onClick={() => set("livery", id as MachineConfig["livery"])}>
                {r.label}
              </button>
            ))}
          </Group>
          <Group label="Licence plate">
            <input
              className="plate-input"
              value={config.plate}
              maxLength={9}
              spellCheck={false}
              aria-label="Licence plate text"
              onChange={(e) => setConfig({ plate: cleanPlate(e.target.value) })}
            />
          </Group>
          <Group label="Neon underglow">
            <button className={`chip ${config.neon ? "on" : ""}`} onClick={() => set("neon", !config.neon)}>
              {config.neon ? "On" : "Off"}
            </button>
            {Object.entries(EYES).map(([id, e]) => (
              <button key={id} className={`dot sm ${config.neonColor === id ? "on" : ""}`} onClick={() => set("neonColor", id as MachineConfig["neonColor"])} aria-label={`Neon ${e.label}`}>
                <span style={{ background: e.color }} />
              </button>
            ))}
          </Group>
          <Group label="Robot armour">
            {Object.entries(ARMORS).map(([id, a]) => {
              const locked = a.secret && !secret;
              return (
                <button
                  key={id}
                  className={`chip ${config.armor === id ? "on" : ""} ${locked ? "locked" : ""}`}
                  disabled={locked}
                  title={locked ? "Locked. Try an old-school cheat code." : a.label}
                  onClick={() => set("armor", id as MachineConfig["armor"])}
                >
                  {locked ? "??? LOCKED" : a.label}
                </button>
              );
            })}
          </Group>
          <Group label="Robot weapon">
            {Object.entries(WEAPONS).map(([id, w]) => (
              <button
                key={id}
                className={`chip ${config.weapon === id ? "on" : ""}`}
                title={w.sub}
                onClick={() => {
                  set("weapon", id as MachineConfig["weapon"]);
                  if (mode === "car" && !transforming) useExperience.getState().notify(`${w.label.toUpperCase()} // TRANSFORM TO SEE IT`);
                }}
              >
                {w.label}
              </button>
            ))}
          </Group>
        </>
      )}

      <Group label="Exhaust note">
        {Object.entries(ENGINES).map(([id, e]) => (
          <button key={id} className={`chip ${config.engine === id ? "on" : ""}`} title={e.sub} onClick={() => set("engine", id as MachineConfig["engine"])}>
            {e.label}
          </button>
        ))}
      </Group>

      <Group label="Environment">
        {Object.entries(ENVS).map(([id, e]) => (
          <button key={id} className={`chip ${config.env === id ? "on" : ""}`} onClick={() => set("env", id as MachineConfig["env"])}>
            {e.label}
          </button>
        ))}
      </Group>

      <div className="cfg-actions">
        <button
          className={`btn btn-ghost ${engineOn ? "active" : ""}`}
          disabled={mode !== "car" || transforming}
          onClick={() => {
            const st = useExperience.getState();
            if (!st.audioEnabled) {
              audio.init();
              useExperience.setState({ audioEnabled: true });
            }
            if (st.engineOn) audio.rev(1, 0.35);
            else st.setEngine(true);
          }}
        >
          {engineOn ? "⟳ Rev engine" : "⏻ Start engine"}
        </button>
        <button className="btn btn-red" disabled={transforming} onClick={() => useExperience.getState().requestTransform(sequence)}>
          {mode === "car" ? "⚡ Transform" : "↺ Vehicle"}
        </button>
      </div>
      <div className="cfg-actions">
        {mode === "car" ? (
          <button className="btn btn-ghost fire" disabled={transforming} onClick={exhaustBurst}>
            🔥 Exhaust burst
          </button>
        ) : (
          <button className="btn btn-ghost" disabled={transforming} onClick={robotTalk}>
            ◉ Make it talk
          </button>
        )}
      </div>
      {!compact && (
        <div className="cfg-actions minor">
          <button className="link" onClick={() => useExperience.getState().openCard()}>
            Showcase card ★
          </button>
          <button className="link" onClick={shareBuild}>
            Share build ↗
          </button>
          <button className="link" onClick={() => useExperience.getState().requestCapture()}>
            Capture 4K ⤓
          </button>
        </div>
      )}
    </aside>
  );
}

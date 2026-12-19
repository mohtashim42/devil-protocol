"use client";
// Pause menu (missions / map / settings / controls), full map overlay,
// mission briefing and results cards.
import { useState } from "react";
import Link from "next/link";
import { useExperience } from "@/stores/experienceStore";
import { useQuality } from "@/lib/quality";
import { radio } from "@/lib/radio";
import { audio } from "@/lib/audio";
import { pad } from "@/lib/gamepad";
import { ENGINES, WEAPONS, type EngineId, type WeaponId } from "@/lib/config";
import { ENV, ENV_ORDER, tele, useDrive } from "./driveState";
import { CityMap } from "./Minimap";
import { CHAPTERS, GHOST_HZ, MISSIONS, TYPE_COLOR, TYPE_LABEL, challengeLink, decodeGhost, fmtTime, isUnlocked, rankOf, useGame, type MissionDef } from "./game";
import { PS, replayBuf, replayState } from "./Player";
import { useRadio } from "./HUD";

const MEDAL_ICON = { gold: "🥇", silver: "🥈", bronze: "🥉" } as const;

function targetText(m: MissionDef, i: number) {
  const v = m.medals[i];
  switch (m.type) {
    case "race":
      return `${v}${["st", "nd", "rd"][v - 1] ?? "th"} place`;
    case "timetrial":
    case "escape":
    case "smash":
    case "cores":
      return `under ${fmtTime(v)}`;
    case "drift":
      return `${v.toLocaleString()} pts`;
    case "donut":
      return `${v} donuts`;
    case "stunt":
      return `${v}s air`;
  }
}

function bestText(m: MissionDef, v: number | undefined) {
  if (v === undefined) return "—";
  if (m.type === "race") return `${v}${["st", "nd", "rd"][v - 1] ?? "th"}`;
  if (m.type === "drift") return `${v.toLocaleString()} pts`;
  if (m.type === "donut") return `${v} donuts`;
  if (m.type === "stunt") return `${v}s`;
  return fmtTime(v);
}

export function Menus() {
  const paused = useGame((s) => s.paused);
  const mapOpen = useGame((s) => s.mapOpen);
  const phase = useGame((s) => s.phase);
  return (
    <>
      {paused && <PauseMenu />}
      {mapOpen && (
        <div className="overlay" onClick={() => useGame.getState().setMap(false)}>
          <div className="overlay-box map-box" onClick={(e) => e.stopPropagation()}>
            <div className="overlay-head">
              <h3>City map</h3>
              <button className="link" onClick={() => useGame.getState().setMap(false)}>
                Close (M)
              </button>
            </div>
            <CityMap onTravel={() => useGame.getState().setMap(false)} />
          </div>
        </div>
      )}
      {phase === "briefing" && <Briefing />}
      {phase === "result" && <Result />}
    </>
  );
}

function PauseMenu() {
  const tab = useGame((s) => s.menuTab);
  const phase = useGame((s) => s.phase);
  const career = useGame((s) => s.career);
  const challenge = useGame((s) => s.challenge);
  const r = rankOf(career.xp);
  const medals = Object.values(career.medals).filter(Boolean).length;
  const set = (t: typeof tab) => useGame.setState({ menuTab: t });
  return (
    <div className="overlay">
      <div className="overlay-box pause">
        <aside className="pause-nav">
          <span className="eyebrow">Paused</span>
          <div className="pause-profile">
            <small>{r.name.toUpperCase()}</small>
            <b>${career.cash.toLocaleString()}</b>
            <span>
              {career.xp.toLocaleString()} XP · {medals}/{MISSIONS.length} missions
            </span>
            <i style={{ width: `${Math.min(100, (career.xp / Math.max(1, r.next)) * 100)}%` }} />
          </div>
          <button className="btn btn-red" onClick={() => useGame.getState().setPaused(false)}>
            ▶ Resume
          </button>
          {(["missions", "map", "settings", "controls"] as const).map((t) => (
            <button key={t} className={`pause-tab ${tab === t ? "on" : ""}`} onClick={() => set(t)}>
              {t === "missions" ? "Career missions" : t === "map" ? "City map" : t === "settings" ? "Settings & radio" : "Controls"}
            </button>
          ))}
          {phase === "active" || phase === "countdown" ? (
            <>
              <button className="pause-tab" onClick={() => { const m = useGame.getState().mission; if (m) useGame.getState().briefing(m.id); }}>
                ↺ Restart mission
              </button>
              <button className="pause-tab" onClick={() => useGame.getState().cancel()}>
                ✕ Quit mission
              </button>
            </>
          ) : null}
          <button
            className="pause-tab"
            disabled={replayBuf.length < 30}
            onClick={() => {
              replayState.idx = 0;
              useGame.getState().setReplay(true);
            }}
          >
            ▶ Watch replay (K)
          </button>
          <button className="pause-tab" onClick={() => useExperience.getState().openCard()}>
            ★ Showcase card
          </button>
          <Link href="/configurator" className="pause-tab">
            ⚙ Garage (configurator)
          </Link>
          <Link href="/" className="pause-tab exit">
            ← Exit to website
          </Link>
          <small className="pause-credit">Devil Protocol by Dev Mohtashim</small>
        </aside>
        <section className="pause-body">
          {challenge && (
            <div className="challenge-banner">
              👻 <b>{challenge.name}</b> challenged you: {MISSIONS.find((m) => m.id === challenge.mission)?.name} in {fmtTime(challenge.time)}.
              <button className="btn btn-red" onClick={() => go(challenge.mission)}>
                Accept challenge
              </button>
            </div>
          )}
          {tab === "missions" && <MissionList />}
          {tab === "map" && <CityMap onTravel={() => useGame.getState().setPaused(false)} />}
          {tab === "settings" && <Settings />}
          {tab === "controls" && <Controls />}
        </section>
      </div>
    </div>
  );
}

function go(id: string) {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m) return;
  PS.teleport(m.start.x, m.start.z, m.start.heading);
  useGame.getState().briefing(id);
}

function MissionList() {
  const career = useGame((s) => s.career);
  return (
    <div className="mission-list">
      {[1, 2, 3, 4].map((ch) => (
        <div key={ch} className="chapter">
          <h4>
            <span>Chapter {ch}</span> {CHAPTERS[ch]}
          </h4>
          {MISSIONS.filter((m) => m.chapter === ch).map((m) => {
            const unlocked = isUnlocked(career, m.id);
            const medal = career.medals[m.id];
            return (
              <div key={m.id} className={`mission-row ${unlocked ? "" : "locked"}`}>
                <i style={{ background: TYPE_COLOR[m.type] }} />
                <div className="mr-main">
                  <b>{unlocked ? m.name : "Locked"}</b>
                  <small>
                    {TYPE_LABEL[m.type]} · ${m.reward.toLocaleString()} · best {bestText(m, career.best[m.id])}
                  </small>
                </div>
                <span className="mr-medal">{medal ? MEDAL_ICON[medal] : ""}</span>
                {unlocked ? (
                  <div className="mr-actions">
                    <button
                      className="chip"
                      onClick={() => {
                        tele.gpsX = m.start.x;
                        tele.gpsZ = m.start.z;
                        useGame.getState().setPaused(false);
                      }}
                    >
                      GPS
                    </button>
                    <button className="chip on" onClick={() => go(m.id)}>
                      Play
                    </button>
                  </div>
                ) : (
                  <small className="muted">Finish the previous mission</small>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Settings() {
  const env = useDrive((s) => s.env);
  const cam = useDrive((s) => s.cam);
  const engine = useExperience((s) => s.config.engine);
  const weapon = useExperience((s) => s.config.weapon);
  const tier = useQuality((s) => s.tier);
  const auto = useQuality((s) => s.auto);
  const r = useRadio();
  const idx = Number(r.split("|")[0]);
  return (
    <div className="settings">
      <div className="cfg-group">
        <div className="cfg-label">Weather & time</div>
        <div className="cfg-options">
          {ENV_ORDER.map((e, i) => (
            <button key={e} className={`chip ${env === e ? "on" : ""}`} onClick={() => useDrive.getState().setEnv(e)}>
              {i + 1} · {ENV[e].label}
            </button>
          ))}
        </div>
      </div>
      <div className="cfg-group">
        <div className="cfg-label">Radio</div>
        <div className="cfg-options">
          <button className={`chip ${idx < 0 ? "on" : ""}`} onClick={() => radio.stop()}>
            Off
          </button>
          {radio.stations.map((s, i) => (
            <button
              key={s.id}
              className={`chip ${idx === i ? "on" : ""}`}
              title={s.genre}
              onClick={() => {
                if (!audio.enabled) {
                  audio.init();
                  useExperience.setState({ audioEnabled: true });
                }
                radio.set(i);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>
      <div className="cfg-group">
        <div className="cfg-label">Camera</div>
        <div className="cfg-options">
          {(["chase", "cockpit", "cinematic"] as const).map((c) => (
            <button key={c} className={`chip ${cam === c ? "on" : ""}`} onClick={() => useDrive.getState().setCam(c)}>
              {c === "cockpit" ? "First person" : c[0].toUpperCase() + c.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <div className="cfg-group">
        <div className="cfg-label">Exhaust note</div>
        <div className="cfg-options">
          {(Object.keys(ENGINES) as EngineId[]).map((id) => (
            <button key={id} className={`chip ${engine === id ? "on" : ""}`} onClick={() => useExperience.getState().setConfig({ engine: id })}>
              {ENGINES[id].label}
            </button>
          ))}
        </div>
      </div>
      <div className="cfg-group">
        <div className="cfg-label">Robot weapon</div>
        <div className="cfg-options">
          {(Object.keys(WEAPONS) as WeaponId[]).map((id) => (
            <button key={id} className={`chip ${weapon === id ? "on" : ""}`} title={WEAPONS[id].sub} onClick={() => useExperience.getState().setConfig({ weapon: id })}>
              {WEAPONS[id].label}
            </button>
          ))}
        </div>
      </div>
      <div className="cfg-group">
        <div className="cfg-label">Graphics quality</div>
        <div className="cfg-options">
          {(["low", "medium", "high"] as const).map((t) => (
            <button key={t} className={`chip ${tier === t && !auto ? "on" : ""}`} onClick={() => useQuality.getState().set(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
          {auto && <span className="muted small">Auto ({tier})</span>}
        </div>
      </div>
      <p className="muted small">Controller: {pad.connected ? `connected (${pad.name.slice(0, 40)})` : "plug in an Xbox / PlayStation pad and press any button"}</p>
    </div>
  );
}

function Controls() {
  const rows: [string, string, string][] = [
    ["Drive / walk", "W A S D · arrows", "Left stick · RT / LT"],
    ["Handbrake / drift / jump", "Space", "A / Cross"],
    ["Donut", "W + Space + A/D", "RT + A + stick"],
    ["Nitro / run", "Shift", "X / Square"],
    ["Exhaust burst", "B", "B / Circle"],
    ["Transform", "T", "Y / Triangle"],
    ["Devil strike (robot)", "F", "RB"],
    ["Robot talk", "V", "LB"],
    ["Camera", "C", "View / Share"],
    ["Map", "M", "D-pad down"],
    ["Radio station", "N", "D-pad up"],
    ["Exhaust note", "E", "D-pad left"],
    ["Photo mode", "P", "D-pad right"],
    ["Replay", "K", "—"],
    ["Weather", "1 – 5", "—"],
    ["Reset to road", "R", "L3"],
    ["Start mission", "Enter (at a marker)", "—"],
    ["Pause menu", "Esc", "Menu / Options"],
  ];
  return (
    <table className="controls">
      <thead>
        <tr>
          <th>Action</th>
          <th>Keyboard</th>
          <th>Controller</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, k, c]) => (
          <tr key={a}>
            <td>{a}</td>
            <td>
              <kbd>{k}</kbd>
            </td>
            <td>{c}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Briefing() {
  const m = useGame((s) => s.mission);
  const career = useGame((s) => s.career);
  const challenge = useGame((s) => s.challenge);
  if (!m) return null;
  const ghost = challenge?.mission === m.id ? `👻 Racing ${challenge.name}'s ghost (${fmtTime(challenge.time)})` : career.ghosts[m.id] ? "👻 Your personal-best ghost will race with you" : null;
  return (
    <div className="overlay">
      <div className="overlay-box brief">
        <span className="eyebrow" style={{ color: TYPE_COLOR[m.type] }}>
          Chapter {m.chapter} · {CHAPTERS[m.chapter]} · {TYPE_LABEL[m.type]}
        </span>
        <h2>{m.name}</h2>
        <p>{m.brief}</p>
        <div className="medal-row">
          {(["gold", "silver", "bronze"] as const).map((md, i) => (
            <div key={md}>
              <span>{MEDAL_ICON[md]}</span>
              <small>{targetText(m, i)}</small>
            </div>
          ))}
        </div>
        <div className="brief-meta">
          <span>Reward ${m.reward.toLocaleString()}</span>
          <span>Best {bestText(m, career.best[m.id])}</span>
          {m.robot && <span>Robot mission · press T</span>}
        </div>
        {ghost && <p className="ghost-note">{ghost}</p>}
        <div className="row">
          <button className="btn btn-red btn-lg" onClick={() => useGame.getState().begin()}>
            Start (Enter)
          </button>
          <button className="btn btn-ghost" onClick={() => useGame.getState().cancel()}>
            Not now (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}

function Result() {
  const r = useGame((s) => s.result);
  const m = useGame((s) => s.mission);
  const career = useGame((s) => s.career);
  const [name, setName] = useState(career.name);
  const [copied, setCopied] = useState(false);
  if (!r || !m) return null;
  const idx = MISSIONS.findIndex((x) => x.id === m.id);
  const next = MISSIONS[idx + 1];
  const canChallenge = r.success && (m.type === "race" || m.type === "timetrial") && career.ghosts[m.id];
  const share = async () => {
    useGame.getState().setName(name.trim().slice(0, 18));
    const time = decodeGhost(career.ghosts[m.id]).length / GHOST_HZ;
    const link = challengeLink(m.id, time, career.ghosts[m.id], name.trim() || "A friend");
    try {
      if (navigator.share) await navigator.share({ title: "Devil Protocol challenge", text: `Beat my ${fmtTime(time)} on ${m.name}! Devil Protocol by Dev Mohtashim`, url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      /* cancelled */
    }
  };
  return (
    <div className="overlay">
      <div className={`overlay-box result ${r.success ? "win" : "lose"}`}>
        <span className="eyebrow">{m.name}</span>
        <h2>{r.success ? (r.medal ? `${MEDAL_ICON[r.medal]} ${r.medal.toUpperCase()}` : "COMPLETE") : "MISSION FAILED"}</h2>
        <p className="result-value">{r.label}</p>
        {!r.success && r.reason && <p className="muted">{r.reason}</p>}
        {r.success && (
          <div className="brief-meta">
            <span>+${r.reward.toLocaleString()}</span>
            <span>+{r.reward.toLocaleString()} XP</span>
            {r.newBest && <span className="pb">NEW PERSONAL BEST</span>}
          </div>
        )}
        {canChallenge && (
          <div className="challenge-box">
            <b>Challenge a friend</b>
            <small>Send a link: they race your ghost on this exact mission.</small>
            <div className="row">
              <input className="plate-input" placeholder="Your name" value={name} maxLength={18} onChange={(e) => setName(e.target.value)} />
              <button className="btn btn-ghost" onClick={share}>
                {copied ? "Link copied ✓" : "Share challenge ↗"}
              </button>
            </div>
          </div>
        )}
        <div className="row">
          <button className="btn btn-red" onClick={() => go(m.id)}>
            ↺ Retry
          </button>
          {r.success && next && isUnlocked(career, next.id) && (
            <button className="btn btn-ghost" onClick={() => go(next.id)}>
              Next: {next.name} →
            </button>
          )}
          <button
            className="btn btn-ghost"
            disabled={replayBuf.length < 30}
            onClick={() => {
              replayState.idx = Math.max(0, replayBuf.length - 30 * 12);
              useGame.getState().cancel();
              useGame.getState().setReplay(true);
            }}
          >
            ▶ Replay
          </button>
          <button className="link" onClick={() => useGame.getState().cancel()}>
            Free roam
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";
// Minimap (rotating, player-centred) and the full city map with GPS / fast travel.
import { useEffect, useMemo, useRef, useState } from "react";
import { AREAS, BLOCK, HALF, LIMIT, RING_W, ROAD, getWorld, type District } from "./world";
import { tele } from "./driveState";
import { PS } from "./Player";
import { trafficView } from "./Traffic";
import { mission } from "./Missions";
import { MISSIONS, TYPE_COLOR, TYPE_LABEL, isUnlocked, live, useGame } from "./game";
import { useExperience } from "@/stores/experienceStore";

const DCOL: Record<District, string> = {
  downtown: "#1c1e27",
  midtown: "#16171c",
  harbor: "#13202c",
  industrial: "#231b15",
  park: "#10251a",
  arena: "#2c0c13",
  stunt: "#2a2109",
  plaza: "#241016",
};
const EXT = LIMIT + 60; // drawn extent (m) from the centre
const PPM = 1; // pixels per metre in the base map

let base: HTMLCanvasElement | null = null;
/** Static map image (built once). */
function baseMap() {
  if (base) return base;
  const w = getWorld();
  const c = document.createElement("canvas");
  c.width = c.height = EXT * 2 * PPM;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#07080b";
  ctx.fillRect(0, 0, c.width, c.height);
  // draw in world metres; the transform mirrors both axes so +z is up and +x is left
  ctx.setTransform(-PPM, 0, 0, -PPM, EXT * PPM, EXT * PPM);
  ctx.fillStyle = "#071526";
  ctx.fillRect(LIMIT, -EXT, EXT, EXT * 2);
  ctx.fillStyle = "#30333b";
  ctx.fillRect(-LIMIT, -LIMIT, LIMIT * 2, LIMIT * 2);
  for (const l of w.lots) {
    const shrink = (k: number) => (k === -HALF || k === HALF - 1 ? (RING_W - ROAD) / 2 : 0);
    const lw = BLOCK - ROAD - shrink(l.i);
    const ld = BLOCK - ROAD - shrink(l.j);
    ctx.fillStyle = DCOL[l.district];
    if (l.district === "arena" || l.district === "stunt") ctx.fillRect(l.x - BLOCK / 2, l.z - BLOCK / 2, BLOCK, BLOCK);
    else ctx.fillRect(l.x - lw / 2, l.z - ld / 2, lw, ld);
  }
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  for (const b of w.buildings) ctx.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
  ctx.fillStyle = "rgba(125,255,58,0.18)";
  for (const t of w.trees) ctx.fillRect(t.x - 1.5, t.z - 1.5, 3, 3);
  ctx.strokeStyle = "#c79a2a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-HALF * BLOCK, -HALF * BLOCK, HALF * BLOCK * 2, HALF * BLOCK * 2);
  ctx.fillStyle = "#ffb000";
  for (const r of w.ramps) ctx.fillRect(r.x - 2.5, r.z - 2.5, 5, 5);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/** World (x,z) → map pixel. The map's "up" is +z (north) so x is mirrored for a natural reading. */
const mx = (x: number) => (EXT - x) * PPM;
const mz = (z: number) => (EXT - z) * PPM;

export function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const gpsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const img = baseMap();
    let raf = 0;
    let frame = 0;
    const R = c.width / 2;
    const scale = 0.55; // px per metre
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (frame++ % 2) return; // 30 Hz is plenty
      const h = PS.heading;
      ctx.save();
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.beginPath();
      ctx.arc(R, R, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#07080b";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.translate(R, R);
      ctx.rotate(h);
      ctx.scale(scale, scale);
      ctx.drawImage(img, -mx(PS.pos.x), -mz(PS.pos.z));
      const P = (x: number, z: number) => [mx(x) - mx(PS.pos.x), mz(z) - mz(PS.pos.z)] as const;
      const dot = (x: number, z: number, col: string, r: number) => {
        const [px, py] = P(x, z);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(px, py, r / scale, 0, Math.PI * 2);
        ctx.fill();
      };
      const g = useGame.getState();
      // traffic + police
      const t = performance.now() / 1000;
      for (const v of trafficView) {
        if (!v.active) continue;
        if (v.police) dot(v.x, v.z, Math.floor(t * 6) % 2 ? "#ff1438" : "#1e7bff", 4);
        else dot(v.x, v.z, "rgba(255,255,255,0.35)", 1.6);
      }
      // mission markers
      if (g.phase === "free") for (const m of MISSIONS) if (isUnlocked(g.career, m.id)) dot(m.start.x, m.start.z, TYPE_COLOR[m.type], 5);
      for (const k of mission.cores) if (!k.taken) dot(k.x, k.z, "#ff1438", 3.4);
      for (const d of mission.drones) if (d.alive) dot(d.x, d.z, "#7dff3a", 3.6);
      // route
      const Rt = mission.route;
      if (Rt && (g.phase === "active" || g.phase === "countdown")) {
        ctx.strokeStyle = "rgba(255,20,56,0.75)";
        ctx.lineWidth = 3 / scale;
        ctx.beginPath();
        const start = Math.max(0, live.cp);
        const [sx, sy] = P(PS.pos.x, PS.pos.z);
        ctx.moveTo(sx, sy);
        for (let i = start; i < Rt.cps.length && i < start + 6; i++) {
          const [px, py] = P(Rt.cps[i].p.x, Rt.cps[i].p.y);
          ctx.lineTo(px, py);
        }
        ctx.stroke();
        const cp = Rt.cps[live.cp];
        if (cp) {
          const [px, py] = P(cp.p.x, cp.p.y);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 2 / scale;
          ctx.beginPath();
          ctx.arc(px, py, 7 / scale, 0, Math.PI * 2);
          ctx.stroke();
        }
        for (const r of mission.rivals) dot(r.x, r.z, r.color, 4);
      }
      // GPS target
      if (Number.isFinite(tele.gpsX)) {
        const [px, py] = P(tele.gpsX, tele.gpsZ);
        ctx.strokeStyle = "#ffb000";
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([6 / scale, 5 / scale]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
      // player arrow (always up)
      ctx.fillStyle = useExperience.getState().mode === "robot" ? "#ffb000" : "#fff";
      ctx.beginPath();
      ctx.moveTo(R, R - 9);
      ctx.lineTo(R + 6, R + 7);
      ctx.lineTo(R, R + 3);
      ctx.lineTo(R - 6, R + 7);
      ctx.closePath();
      ctx.fill();
      // north marker
      const nx = R + Math.sin(h) * (R - 10);
      const ny = R - Math.cos(h) * (R - 10);
      ctx.fillStyle = "#ff1438";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", nx, ny);

      // GPS distance + bearing
      if (gpsRef.current) {
        if (Number.isFinite(tele.gpsX)) {
          const d = Math.hypot(tele.gpsX - PS.pos.x, tele.gpsZ - PS.pos.z);
          tele.gpsDist = d;
          gpsRef.current.textContent = `GPS ${d > 999 ? (d / 1000).toFixed(1) + " km" : Math.round(d) + " m"}`;
          gpsRef.current.style.opacity = "1";
        } else gpsRef.current.style.opacity = "0";
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="minimap">
      <canvas ref={ref} width={190} height={190} />
      <div ref={gpsRef} className="minimap-gps" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Full map (pause menu tab or M key)
// ---------------------------------------------------------------------------
export function CityMap({ onTravel }: { onTravel?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const career = useGame((s) => s.career);
  const [sel, setSel] = useState<string | null>(null);
  const size = 760;
  const scale = size / (EXT * 2);
  const markers = useMemo(() => MISSIONS.filter((m) => isUnlocked(career, m.id)), [career]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.scale(scale, scale);
      ctx.drawImage(baseMap(), 0, 0);
      const t = performance.now() / 1000;
      const dot = (x: number, z: number, col: string, r: number) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(mx(x), mz(z), r / scale, 0, Math.PI * 2);
        ctx.fill();
      };
      // labels
      ctx.font = `bold ${11 / scale}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      for (const a of Object.values(AREAS)) ctx.fillText(a.label, mx(a.x), mz(a.z));
      ctx.fillStyle = "rgba(30,180,255,0.5)";
      ctx.fillText("THE BAY", mx(LIMIT + 40), mz(0));
      for (const k of mission.cores) if (!k.taken) dot(k.x, k.z, "#ff1438", 3);
      for (const v of trafficView) if (v.active && v.police) dot(v.x, v.z, Math.floor(t * 6) % 2 ? "#ff1438" : "#1e7bff", 4);
      for (const m of markers) {
        dot(m.start.x, m.start.z, TYPE_COLOR[m.type], sel === m.id ? 9 : 6.5);
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 1.5 / scale;
        ctx.stroke();
      }
      if (Number.isFinite(tele.gpsX)) {
        ctx.strokeStyle = "#ffb000";
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([6 / scale, 5 / scale]);
        ctx.beginPath();
        ctx.moveTo(mx(PS.pos.x), mz(PS.pos.z));
        ctx.lineTo(mx(tele.gpsX), mz(tele.gpsZ));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // player
      ctx.save();
      ctx.translate(mx(PS.pos.x), mz(PS.pos.z));
      ctx.rotate(-PS.heading);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      const s = 1 / scale;
      ctx.moveTo(0, -10 * s);
      ctx.lineTo(7 * s, 8 * s);
      ctx.lineTo(0, 4 * s);
      ctx.lineTo(-7 * s, 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [markers, scale, sel]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * size;
    const py = ((e.clientY - rect.top) / rect.height) * size;
    // pixel -> world
    const wx = EXT - px / scale / PPM;
    const wz = EXT - py / scale / PPM;
    let best: string | null = null;
    let bd = 40;
    for (const m of markers) {
      const d = Math.hypot(m.start.x - wx, m.start.z - wz);
      if (d < bd) {
        bd = d;
        best = m.id;
      }
    }
    setSel(best);
    if (!best) {
      // free waypoint
      tele.gpsX = wx;
      tele.gpsZ = wz;
    }
  };

  const m = MISSIONS.find((x) => x.id === sel);
  return (
    <div className="citymap">
      <canvas ref={ref} width={size} height={size} onClick={onClick} />
      <div className="citymap-side">
        <span className="eyebrow">Devil City</span>
        <p className="muted small">Click a mission marker to set GPS or travel there. Click anywhere else to drop a waypoint.</p>
        <div className="legend">
          {(["race", "timetrial", "drift", "escape", "smash", "stunt", "cores"] as const).map((t) => (
            <span key={t}>
              <i style={{ background: TYPE_COLOR[t] }} />
              {TYPE_LABEL[t]}
            </span>
          ))}
          <span>
            <i style={{ background: "#ffb000", borderRadius: 0 }} />
            Jump ramp
          </span>
        </div>
        {m && (
          <div className="citymap-card">
            <small>
              {TYPE_LABEL[m.type]} · Chapter {m.chapter}
            </small>
            <b>{m.name}</b>
            <p>{m.brief}</p>
            <div className="row">
              <button
                className="btn btn-ghost"
                onClick={() => {
                  tele.gpsX = m.start.x;
                  tele.gpsZ = m.start.z;
                  useGame.getState().setPaused(false);
                }}
              >
                Set GPS
              </button>
              <button
                className="btn btn-red"
                onClick={() => {
                  PS.teleport(m.start.x, m.start.z - 0.01, m.start.heading);
                  onTravel?.();
                  useGame.getState().briefing(m.id);
                }}
              >
                Go now
              </button>
            </div>
          </div>
        )}
        {Number.isFinite(tele.gpsX) && (
          <button
            className="link"
            onClick={() => {
              tele.gpsX = NaN;
              setSel(null);
            }}
          >
            Clear GPS
          </button>
        )}
      </div>
    </div>
  );
}

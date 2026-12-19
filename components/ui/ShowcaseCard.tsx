"use client";
// Garage showcase card: a poster of the user's build (live 3D render + specs +
// creator credit) that can be downloaded or shared to social apps.
import { useEffect, useRef, useState } from "react";
import { useExperience } from "@/stores/experienceStore";
import { ARMORS, ENGINES, EYES, LIVERIES, PAINTS, RIMS, SPOILERS, WEAPONS, encodeConfig, type MachineConfig } from "@/lib/config";

const W = 1080;
const H = 1350;

function fonts() {
  const css = getComputedStyle(document.documentElement);
  const head = css.getPropertyValue("--font-head").trim() || "sans-serif";
  const body = css.getPropertyValue("--font-body").trim() || "sans-serif";
  return { head, body };
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

async function drawCard(c: HTMLCanvasElement, img: string, cfg: MachineConfig) {
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const { head, body } = fonts();
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, W, H);

  // render (cover-crop into the top area)
  const photo = await loadImage(img);
  const ih = 780;
  const scale = Math.max(W / photo.width, ih / photo.height);
  const sw = W / scale;
  const sh = ih / scale;
  ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, 0, 0, W, ih);
  const fade = ctx.createLinearGradient(0, ih - 260, 0, ih);
  fade.addColorStop(0, "rgba(5,5,7,0)");
  fade.addColorStop(1, "rgba(5,5,7,1)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, ih - 260, W, 260);
  const top = ctx.createLinearGradient(0, 0, 0, 160);
  top.addColorStop(0, "rgba(5,5,7,0.85)");
  top.addColorStop(1, "rgba(5,5,7,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 160);

  const red = EYES[cfg.eyes].color;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  ctx.font = `800 34px ${head}`;
  ctx.fillText("DEVIL", 60, 84);
  ctx.fillStyle = red;
  ctx.fillText("//", 60 + ctx.measureText("DEVIL").width + 8, 84);
  ctx.fillStyle = "#fff";
  ctx.fillText("PROTOCOL", 60 + ctx.measureText("DEVIL//").width + 20, 84);
  ctx.textAlign = "right";
  ctx.font = `500 18px ${head}`;
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fillText("GARAGE SHOWCASE", W - 60, 70);
  ctx.fillStyle = red;
  ctx.fillText(`BUILD ${encodeConfig(cfg).split("~")[0]}`, W - 60, 98);
  ctx.textAlign = "left";

  // title + plate
  ctx.fillStyle = red;
  ctx.font = `600 20px ${head}`;
  ctx.fillText("MY MACHINE", 60, 830);
  ctx.fillStyle = "#fff";
  ctx.font = `900 76px ${head}`;
  ctx.fillText(`${PAINTS[cfg.paint].label.toUpperCase()}`, 60, 910, 620);
  // plate badge
  const px = W - 60 - 330;
  ctx.fillStyle = "#f4f4f0";
  ctx.fillRect(px, 852, 330, 72);
  ctx.fillStyle = "#0b0c10";
  ctx.fillRect(px, 852, 40, 72);
  ctx.fillStyle = "#ff1438";
  ctx.font = `700 16px ${head}`;
  ctx.textAlign = "center";
  ctx.fillText("DP", px + 20, 895);
  ctx.fillStyle = "#0b0c10";
  ctx.font = `800 40px ${head}`;
  ctx.fillText(cfg.plate || "DEVIL 666", px + 185, 903, 270);
  ctx.textAlign = "left";

  // spec grid
  const specs: [string, string][] = [
    ["EYES", EYES[cfg.eyes].label],
    ["RIMS", RIMS[cfg.rims].label],
    ["AERO", SPOILERS[cfg.spoiler].label],
    ["LIVERY", LIVERIES[cfg.livery].label],
    ["ARMOUR", ARMORS[cfg.armor].label],
    ["WEAPON", WEAPONS[cfg.weapon].label],
  ];
  specs.forEach(([k, v], i) => {
    const x = 60 + (i % 3) * 330;
    const y = 990 + Math.floor(i / 3) * 74;
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = `600 15px ${head}`;
    ctx.fillText(k, x, y);
    ctx.fillStyle = "#fff";
    ctx.font = `600 28px ${body}`;
    ctx.fillText(v, x, y + 34, 300);
  });

  // stat bars
  const eng = ENGINES[cfg.engine];
  const stats: [string, string, number][] = [
    ["POWER", `${eng.hp} HP`, eng.hp / 800],
    ["TORQUE", `${eng.nm} NM`, eng.nm / 1000],
    ["TOP SPEED", `${eng.top} KM/H`, eng.top / 350],
  ];
  stats.forEach(([k, v, f], i) => {
    const y = 1150 + i * 44;
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = `600 15px ${head}`;
    ctx.fillText(k, 60, y);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(250, y - 12, 560, 8);
    ctx.fillStyle = red;
    ctx.fillRect(250, y - 12, 560 * Math.min(1, f), 8);
    ctx.fillStyle = "#fff";
    ctx.font = `700 18px ${head}`;
    ctx.textAlign = "right";
    ctx.fillText(v, W - 60, y);
    ctx.textAlign = "left";
  });
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = `500 15px ${head}`;
  ctx.fillText(`EXHAUST · ${eng.label.toUpperCase()}`, 60, 1286);

  // footer credit
  ctx.fillStyle = red;
  ctx.fillRect(0, H - 8, W, 8);
  ctx.textAlign = "right";
  ctx.fillStyle = "#fff";
  ctx.font = `600 20px ${body}`;
  ctx.fillText("Devil Protocol by Dev Mohtashim", W - 60, 1286);
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = `400 14px ${body}`;
  ctx.fillText(`${window.location.host} · Unofficial fan concept`, W - 60, 1312);
  ctx.textAlign = "left";
}

export function ShowcaseCard() {
  const open = useExperience((s) => s.cardOpen);
  const img = useExperience((s) => s.cardImage);
  const config = useExperience((s) => s.config);
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    if (!open || !img || !ref.current) return;
    let alive = true;
    drawCard(ref.current, img, config).then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [open, img, config]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && useExperience.getState().closeCard();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const toBlob = () => new Promise<Blob | null>((res) => ref.current?.toBlob(res, "image/png"));
  const download = async () => {
    const blob = await toBlob();
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `devil-protocol-${(config.plate || "build").replace(/ /g, "-").toLowerCase()}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const link = () => `${window.location.origin}/configurator?build=${encodeConfig(config)}`;
  const share = async () => {
    const blob = await toBlob();
    const file = blob ? new File([blob], "devil-protocol.png", { type: "image/png" }) : null;
    const data: ShareData = { title: "My Devil Protocol build", text: "Check out my machine — Devil Protocol by Dev Mohtashim", url: link() };
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ ...data, files: [file] });
      else if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(link());
        useExperience.getState().notify("BUILD LINK COPIED");
      }
    } catch {
      /* user cancelled */
    }
  };

  return (
    <div className="card-modal" onClick={() => useExperience.getState().closeCard()}>
      <div className="card-box" onClick={(e) => e.stopPropagation()}>
        <div className="card-preview">
          <canvas ref={ref} className={ready ? "on" : ""} />
          {!ready && <span className="card-wait">Rendering your machine…</span>}
        </div>
        <div className="card-side">
          <span className="eyebrow">Garage showcase</span>
          <h3>Show off your build.</h3>
          <p className="muted">A poster of your exact machine, ready for Instagram, WhatsApp or anywhere else. The link opens your build in the configurator.</p>
          <button className="btn btn-red" disabled={!ready} onClick={download}>
            Download PNG ⤓
          </button>
          <button className="btn btn-ghost" disabled={!ready} onClick={share}>
            Share ↗
          </button>
          <button
            className="link"
            onClick={() => {
              navigator.clipboard?.writeText(link());
              useExperience.getState().notify("BUILD LINK COPIED");
            }}
          >
            Copy build link
          </button>
          <button className="link" onClick={() => useExperience.getState().closeCard()}>
            Close (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}

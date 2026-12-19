"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { rt, useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";
import { ConfiguratorPanel } from "@/components/ui/ConfiguratorPanel";
import { exhaustBurst } from "@/components/ui/Systems";
import { STAGES } from "@/components/experience/Transformation";

const SECTION_IDS = ["top", "showroom", "inside", "protocol", "configure", "unleashed"];

/** Computes rt.scroll (camera keyframe index) and the exploded-view factor. */
function useScrollDirector(setStep: (n: number) => void) {
  useEffect(() => {
    let raf = 0;
    let lastStep = -1;
    const measure = () => {
      raf = 0;
      const vh = window.innerHeight;
      const y = window.scrollY;
      const els = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
      const tops = els.map((e) => e.getBoundingClientRect().top + y);
      const hs = els.map((e) => e.offsetHeight);
      let s = 0;
      for (let i = 0; i < els.length; i++) {
        const plateauEnd = tops[i] + Math.max(0, hs[i] - vh);
        const nextTop = i + 1 < els.length ? tops[i + 1] : Infinity;
        if (y < tops[i]) break;
        if (y <= plateauEnd) {
          s = i;
          break;
        }
        if (y < nextTop) {
          s = i + (y - plateauEnd) / Math.max(1, nextTop - plateauEnd);
          break;
        }
        s = i + 1;
      }
      rt.scroll = Math.min(s, els.length - 1);

      // Exploded view inside the "inside" section
      const ii = 2;
      if (els[ii]) {
        const local = Math.min(1, Math.max(0, (y - (tops[ii] - vh * 0.5)) / Math.max(1, hs[ii] - vh * 0.5)));
        const ramp = (a: number, b: number) => {
          const t = Math.min(1, Math.max(0, (local - a) / (b - a)));
          return t * t * (3 - 2 * t);
        };
        rt.explode = ramp(0.12, 0.42) * (1 - ramp(0.9, 1.0));
        useExperience.getState().setShowLabels(rt.explode > 0.8);
        const step = local < 0.3 ? 0 : Math.min(3, Math.floor((local - 0.3) / 0.15));
        if (step !== lastStep) {
          lastStep = step;
          setStep(step);
        }
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
      rt.explode = 0;
    };
  }, [setStep]);
}

function useReveals(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".reveal").forEach((el) => {
        gsap.fromTo(
          el,
          { autoAlpha: 0, y: 46 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 1.1,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 88%", toggleActions: "play none none reverse" },
          }
        );
      });
    }, root);
    return () => ctx.revert();
  }, [root]);
}

export function HomeSections() {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  useScrollDirector(setStep);
  useReveals(root);
  return (
    <main ref={root} className="home-main">
      <Hero />
      <Showroom />
      <Inside step={step} />
      <Protocol />
      <Configure />
      <Unleashed />
      <Features />
      <Footer />
    </main>
  );
}

// ---------------------------------------------------------------------------
function Hero() {
  const entered = useExperience((s) => s.entered);
  return (
    <section id="top" className={`sec hero ${entered ? "awake" : ""}`}>
      <div className="hero-copy">
        <div className="eyebrow">M5 // DEVIL PROTOCOL · UNOFFICIAL FAN CONCEPT</div>
        <h1 className="hero-title">
          <span>Not built.</span>
          <span className="outline">Engineered</span>
          <span>
            to evolve<em>.</em>
          </span>
        </h1>
        <p className="lead">Beyond automotive engineering. Beyond human imagination. One machine. Two identities.</p>
        <div className="hero-actions">
        <a
          className="btn btn-red btn-lg"
          href="#showroom"
          onClick={() => {
            if (useExperience.getState().engineOn) audio.rev(0.9, 0.3);
          }}
        >
          Enter the experience <span aria-hidden>↘</span>
        </a>
        <div className="byline">
          <span>Devil Protocol by</span>
          <b>Dev Mohtashim</b>
          <small>Design · 3D · Development</small>
        </div>
        </div>
      </div>
      <div className="hero-foot">
        <span>01 — THE AWAKENING</span>
        <span className="scroll-cue">
          SCROLL <i />
        </span>
        <span>REAL-TIME 3D · WEBGL</span>
      </div>
    </section>
  );
}

function Showroom() {
  const doors = useExperience((s) => s.doorsOpen);
  const lights = useExperience((s) => s.headlights);
  const engine = useExperience((s) => s.engineOn);
  const mode = useExperience((s) => s.mode);
  const st = useExperience.getState;
  return (
    <section id="showroom" className="sec showroom">
      <div className="sec-head reveal">
        <div className="eyebrow">02 — INTERACTIVE SHOWROOM</div>
        <h2>
          Meet the machine<em>.</em>
        </h2>
        <p>Drag to rotate. Open it up, light it up, wake it up.</p>
      </div>
      <div className="showroom-bar reveal">
        <button className={`tool ${doors ? "on" : ""}`} disabled={mode !== "car"} onClick={() => (audio.clank(0.2), st().toggleDoors())}>
          <b>⟷</b> Doors {doors ? "open" : "closed"}
        </button>
        <button className={`tool ${lights ? "on" : ""}`} onClick={() => (audio.click(), st().toggleHeadlights())}>
          <b>◐</b> Headlights {lights ? "on" : "off"}
        </button>
        <button
          className={`tool ${engine ? "on" : ""}`}
          disabled={mode !== "car"}
          onClick={() => {
            if (!st().audioEnabled) {
              audio.init();
              useExperience.setState({ audioEnabled: true });
            }
            if (engine) {
              audio.rev(1, 0.35);
              rt.pulse = 1;
            } else st().setEngine(true);
          }}
        >
          <b>⏻</b> {engine ? "Rev engine" : "Start engine"}
        </button>
        <button className="tool fire" disabled={mode !== "car"} onClick={exhaustBurst}>
          <b>🔥</b> Exhaust burst
        </button>
        <button className={`tool ${engine ? "" : "on"}`} disabled={!engine} onClick={() => st().setEngine(false)}>
          <b>■</b> Engine off
        </button>
        <span className="hint">⟲ Drag the car to rotate</span>
      </div>
      <dl className="specs reveal">
        <div>
          <dt>Power</dt>
          <dd>
            727<small>PS*</small>
          </dd>
        </div>
        <div>
          <dt>0–100 km/h</dt>
          <dd>
            3.1<small>s*</small>
          </dd>
        </div>
        <div>
          <dt>Top speed</dt>
          <dd>
            318<small>km/h*</small>
          </dd>
        </div>
        <div>
          <dt>Identities</dt>
          <dd>
            02<small>forms</small>
          </dd>
        </div>
      </dl>
      <small className="fineprint reveal">*Fictional concept figures.</small>
    </section>
  );
}

const PARTS = [
  { code: "A", title: "Powertrain", body: "A hot-vee twin-turbo V8 sits low behind the axle line. In robot form, it powers the torso actuators." },
  { code: "B", title: "Adaptive suspension", body: "Four active coilovers carry the car on the road — and become the shock absorbers of the robot's limbs." },
  { code: "C", title: "Braking system", body: "Carbon-ceramic discs with 6-piston calipers, visible behind every spoke in the chosen accent colour." },
  { code: "D", title: "DP-01 transformation core", body: "The fictional heart of the protocol. It sequences 40+ panels and becomes the robot's chest reactor." },
];

function Inside({ step }: { step: number }) {
  return (
    <section id="inside" className="sec inside">
      <div className="inside-sticky">
        <div className="inside-panel">
          <div className="eyebrow">03 — INSIDE THE MACHINE</div>
          <h2>
            Every panel
            <br />
            has a purpose<em>.</em>
          </h2>
          <p>Keep scrolling. The body separates into its exploded view, revealing the systems underneath.</p>
          <ol className="parts">
            {PARTS.map((p, i) => (
              <li key={p.code} className={i === step ? "on" : i < step ? "past" : ""}>
                <span className="mono">{p.code}</span>
                <div>
                  <b>{p.title}</b>
                  <p>{p.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

const TIMELINE = [
  { t: "00–02s", title: "System initialization", body: "Headlights pulse. The engine revs.", stage: STAGES.init },
  { t: "02–04s", title: "Locks release", body: "Doors, bonnet and armour panels unfold.", stage: STAGES.locks },
  { t: "04–07s", title: "Limbs extend", body: "The chassis rises and becomes the robot.", stage: STAGES.limbs },
  { t: "07–10s", title: "Neural link", body: "Eyes ignite. Systems lock. Camera orbit.", stage: STAGES.online },
];

function Protocol() {
  const mode = useExperience((s) => s.mode);
  const transforming = useExperience((s) => s.transforming);
  const stage = useExperience((s) => s.stage);
  const current = TIMELINE.findIndex((x) => x.stage === stage);
  const activate = () => {
    const st = useExperience.getState();
    if (st.transforming) return;
    if (!st.audioEnabled) {
      audio.init();
      useExperience.setState({ audioEnabled: true });
    }
    document.getElementById("protocol")?.scrollIntoView({ behavior: "smooth" });
    st.requestTransform("cinematic");
  };
  return (
    <section id="protocol" className={`sec protocol ${transforming ? "running" : ""}`}>
      <div className="protocol-copy reveal">
        <div className="eyebrow">04 — THE MAIN EVENT</div>
        <h2 className="mega">
          Activate
          <br />
          <span className="red">Devil Protocol</span>
        </h2>
        <button className={`activate ${mode === "robot" ? "rev" : ""}`} onClick={activate} disabled={transforming}>
          <span className="ring" />
          <span className="label">{transforming ? "IN PROGRESS" : mode === "car" ? "ACTIVATE" : "REVERT"}</span>
        </button>
        <p className="muted">{mode === "car" ? "10 seconds. Sound on recommended." : "Robot online. Revert to return to vehicle form."}</p>
      </div>
      <ol className="timeline reveal">
        {TIMELINE.map((x, i) => (
          <li key={x.t} className={current === i ? "on" : current > i ? "past" : ""}>
            <span className="mono">{x.t}</span>
            <b>{x.title}</b>
            <p>{x.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Configure() {
  return (
    <section id="configure" className="sec configure">
      <div className="configure-copy reveal">
        <div className="eyebrow">05 — BUILD YOUR MACHINE</div>
        <h2>
          Make it
          <br />
          yours<em>.</em>
        </h2>
        <p>Paint, light signature, rims, aero, underglow and robot armour — all applied live to the 3D model.</p>
        <Link href="/configurator" className="btn btn-ghost">
          Open full-screen configurator ↗
        </Link>
      </div>
      <div className="configure-panel reveal">
        <ConfiguratorPanel sequence="quick" />
      </div>
    </section>
  );
}

function Unleashed() {
  return (
    <section id="unleashed" className="sec unleashed">
      <div className="unleashed-copy reveal">
        <div className="eyebrow">06 — UNLEASHED MODE</div>
        <h2 className="mega">
          Take the
          <br />
          wheel<em>.</em>
        </h2>
        <p>Drive the M5 through a neon city. Drift for points, hunt energy cores, punch through the tunnel — then transform and walk the streets as a 6-metre machine.</p>
        <div className="keys">
          <span>
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> drive
          </span>
          <span>
            <kbd>Space</kbd> drift
          </span>
          <span>
            <kbd>T</kbd> transform
          </span>
          <span>
            <kbd>C</kbd> camera
          </span>
        </div>
        <Link href="/drive" className="btn btn-red btn-lg">
          Launch unleashed mode <span aria-hidden>→</span>
        </Link>
      </div>
    </section>
  );
}

const FEATURES = [
  ["Free drive", "Drive the M5 through a futuristic city", "/drive"],
  ["Drift mode", "Perform drifts and earn combo points", "/drive"],
  ["Robot control", "Walk, run, jump and strike", "/drive"],
  ["First-person mode", "Experience it from the driver's seat", "/drive"],
  ["Engine sounds", "Synthesised V8 that reacts to throttle", "#showroom"],
  ["Photo mode", "Capture cinematic 4K wallpapers", "/configurator"],
  ["Environment switch", "Night city, studio, cyberpunk, rain", "/configurator"],
  ["Performance dashboard", "Live speed, RPM, gear and status", "/drive"],
  ["Secret interactions", "Hidden animations and alternative armour", "#features"],
  ["Share configuration", "Send your machine to a friend", "/configurator"],
] as const;

function Features() {
  return (
    <section id="features" className="sec features">
      <div className="features-art reveal">
        <Image src="/images/concept.webp" alt="Concept artwork: the black widebody sedan beside its robot form in a rainy neon city" fill sizes="(max-width: 900px) 100vw, 50vw" />
        <span className="art-tag">CONCEPT ART</span>
      </div>
      <div className="features-list">
        <div className="eyebrow reveal">07 — WHY YOU&apos;LL STAY</div>
        <h2 className="reveal">
          Not a car site.
          <br />
          An experience<em>.</em>
        </h2>
        <ul>
          {FEATURES.map(([title, body, href], i) => (
            <li key={title} className="reveal">
              <a href={href}>
                <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                <b>{title}</b>
                <small>{body}</small>
              </a>
            </li>
          ))}
        </ul>
        <p className="secret-hint reveal">
          Psst. Old-school cheat codes still work here. So does the number of the beast.
        </p>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div>
        <div className="brand">
          DEVIL<b>//</b>PROTOCOL
        </div>
        <small className="footer-by">
          Designed &amp; developed by <b>Dev Mohtashim</b> · <a href="/about" className="link">About the creator</a>
        </small>
        <small>Engineered to evolve. © 2026 Dev Mohtashim</small>
      </div>
      <p>
        Unofficial fan concept and portfolio project. Not affiliated with, endorsed by, or sponsored by BMW AG. BMW and M5 are trademarks of their respective owner and are used here only to describe the inspiration. All 3D models are original and procedurally generated; specifications are fictional.
      </p>
    </footer>
  );
}

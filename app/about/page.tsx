import type { Metadata } from "next";
import Link from "next/link";
import { Nav } from "@/components/ui/Nav";
import { CREATOR } from "@/lib/creator";

export const metadata: Metadata = {
  title: "About the creator — Devil Protocol by Dev Mohtashim",
  description: "How Devil Protocol was designed and built: a real-time 3D automotive experience and open-world driving game in the browser.",
};

const LINK_LABEL: Record<string, string> = { portfolio: "Portfolio", github: "GitHub", linkedin: "LinkedIn", instagram: "Instagram", email: "Email" };

export default function About() {
  const links = Object.entries(CREATOR.links).filter(([, v]) => v);
  return (
    <>
      <Nav />
      <main className="about">
        <div>
          <div className="eyebrow">About the creator</div>
          <h1>
            {CREATOR.name}
            <em>.</em>
          </h1>
          <p className="about-lead">
            {CREATOR.role}. {CREATOR.tagline} Devil Protocol is a concept project: one machine, two identities, built entirely in the browser.
          </p>
          {links.length > 0 && (
            <div className="about-links">
              {links.map(([k, v]) => (
                <a key={k} className="btn btn-ghost" href={k === "email" ? `mailto:${v}` : v} target="_blank" rel="noreferrer">
                  {LINK_LABEL[k]} ↗
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="about-stats">
          <div>
            <b>0</b>
            <span>3D model files</span>
          </div>
          <div>
            <b>0</b>
            <span>Audio files</span>
          </div>
          <div>
            <b>12</b>
            <span>Career missions</span>
          </div>
          <div>
            <b>1.3 km</b>
            <span>Open city</span>
          </div>
        </div>

        <div className="about-grid">
          <div>
            <b>Procedural machine</b>
            <p>Every panel of the car is generated in code and has two poses, so the transformation physically rearranges the same parts into the robot.</p>
          </div>
          <div>
            <b>Synthesised sound</b>
            <p>Five engine notes, exhaust pops, servos, the robot voice and four radio stations are all generated live with the Web Audio API.</p>
          </div>
          <div>
            <b>Open-world game</b>
            <p>Districts, traffic, police chases, AI rivals, ghost challenges, drones, stunts and a career with medals, all running at real time in a web page.</p>
          </div>
          <div>
            <b>Design</b>
            <p>Obsidian black, devil red and titanium silver. Orbitron and Space Grotesk. Cinematic scroll storytelling on the home page.</p>
          </div>
          <div>
            <b>Tech stack</b>
            <p>Next.js, React, TypeScript, Three.js with React Three Fiber, GSAP, Zustand and custom shaders.</p>
          </div>
          <div>
            <b>Performance</b>
            <p>Instanced and merged geometry, adaptive quality tiers, GPU rain and a paused canvas when it is off screen.</p>
          </div>
        </div>

        <div className="about-links">
          <Link href="/drive" className="btn btn-red btn-lg">
            Play Unleashed mode
          </Link>
          <Link href="/configurator" className="btn btn-ghost">
            Build your machine
          </Link>
        </div>
        <p className="muted small">Unofficial fan concept and portfolio project. Not affiliated with, endorsed by, or sponsored by BMW AG.</p>
      </main>
    </>
  );
}

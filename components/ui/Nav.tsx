"use client";
import Link from "next/link";
import { useExperience } from "@/stores/experienceStore";
import { audio } from "@/lib/audio";

export function SoundToggle() {
  const on = useExperience((s) => s.audioEnabled);
  return (
    <button
      className={`sound ${on ? "on" : ""}`}
      onClick={() => {
        if (!on) audio.init();
        useExperience.setState({ audioEnabled: !on });
      }}
      aria-pressed={on}
      aria-label={on ? "Mute sound" : "Enable sound"}
    >
      <span className="eq">
        <i />
        <i />
        <i />
        <i />
      </span>
      {on ? "SOUND ON" : "SOUND OFF"}
    </button>
  );
}

export function Nav({ home = false }: { home?: boolean }) {
  return (
    <nav className="nav">
      <Link href="/" className="brand" title="Devil Protocol by Dev Mohtashim">
        DEVIL<b>//</b>PROTOCOL
        <span className="brand-by">by Dev Mohtashim</span>
      </Link>
      <div className="nav-links">
        {home ? (
          <>
            <a href="#showroom">Showroom</a>
            <a href="#inside">Inside</a>
            <a href="#protocol">Protocol</a>
            <a href="#configure">Configure</a>
          </>
        ) : (
          <Link href="/">Experience</Link>
        )}
        <Link href="/configurator">Configurator</Link>
        <Link href="/about">About</Link>
        <Link href="/drive" className="nav-drive">
          Drive ↗
        </Link>
      </div>
      <SoundToggle />
    </nav>
  );
}

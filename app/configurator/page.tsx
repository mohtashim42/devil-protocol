"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect } from "react";
import { Nav } from "@/components/ui/Nav";
import { Systems } from "@/components/ui/Systems";
import { ConfiguratorPanel } from "@/components/ui/ConfiguratorPanel";
import { useExperience } from "@/stores/experienceStore";

const ConfiguratorExperience = dynamic(() => import("@/components/experience/ConfiguratorExperience"), { ssr: false });

export default function ConfiguratorPage() {
  useEffect(() => {
    useExperience.setState({ entered: true, loaded: true });
  }, []);
  return (
    <div className="config-page">
      <ConfiguratorExperience />
      <Nav />
      <div className="config-hud">
        <div className="config-intro">
          <div className="eyebrow">05 — BUILD YOUR MACHINE</div>
          <h1>
            Your machine<em>.</em>
          </h1>
          <p>Drag to orbit · scroll to zoom. Every option updates the live model, lighting and environment.</p>
          <Link href="/drive" className="btn btn-red">
            Drive this build →
          </Link>
        </div>
        <ConfiguratorPanel sequence="cinematic" />
      </div>
      <Systems />
    </div>
  );
}

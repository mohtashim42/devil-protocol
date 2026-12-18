"use client";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { MachineRig } from "./machineRig";
import { useExperience } from "@/stores/experienceStore";
import { useQuality } from "@/lib/quality";

export function Machine({ onRig }: { onRig?: (rig: MachineRig) => void }) {
  const rig = useMemo(() => new MachineRig(), []);
  const config = useExperience((s) => s.config);
  const headlights = useExperience((s) => s.headlights);

  useEffect(() => {
    rig.applyConfig(config, headlights);
  }, [rig, config, headlights]);

  useEffect(() => {
    onRig?.(rig);
  }, [rig, onRig]);

  const tier = useQuality((s) => s.tier);
  useEffect(() => {
    rig.setLightBudget(tier !== "low");
  }, [rig, tier]);

  useFrame((_, dt) => rig.update(Math.min(dt, 0.05)));

  return <primitive object={rig.root} />;
}

const LABELS: { key: keyof typeof MachineRig.labelPoints; title: string; sub: string }[] = [
  { key: "engine", title: "4.4L TWIN-TURBO V8", sub: "Hot-vee layout · concept spec" },
  { key: "suspension", title: "ADAPTIVE COILOVERS", sub: "Active damping · 4 corners" },
  { key: "brakes", title: "CARBON-CERAMIC BRAKES", sub: "6-piston front calipers" },
  { key: "core", title: "DP-01 TRANSFORMATION CORE", sub: "Fictional · drives the protocol" },
];

/** Floating callouts for the exploded view. */
export function ExplodedLabels() {
  const show = useExperience((s) => s.showLabels);
  if (!show) return null;
  return (
    <>
      {LABELS.map((l) => (
        <Html key={l.key} position={MachineRig.labelPoints[l.key]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <div className="callout on">
            <span className="callout-dot" />
            <div>
              <b>{l.title}</b>
              <small>{l.sub}</small>
            </div>
          </div>
        </Html>
      ))}
    </>
  );
}

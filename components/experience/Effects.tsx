"use client";
import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useExperience } from "@/stores/experienceStore";
import { useQuality, useTier } from "@/lib/quality";

export function Effects({ bloom = 1.1 }: { bloom?: number }) {
  const tier = useTier();
  if (!tier.bloom) return null;
  return (
    <EffectComposer multisampling={tier.msaa}>
      <Bloom mipmapBlur intensity={bloom} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.7} levels={6} />
      <Vignette eskil={false} offset={0.22} darkness={0.85} />
    </EffectComposer>
  );
}

/** Watches real FPS and steps the quality tier; applies DPR + shadow settings. */
export function AdaptiveQuality() {
  const tier = useTier();
  const step = useQuality((s) => s.step);
  const { gl, setDpr } = useThree();

  useEffect(() => {
    useQuality.getState().init();
  }, []);

  useEffect(() => {
    setDpr(Math.min(window.devicePixelRatio || 1, tier.dpr));
    gl.shadowMap.enabled = tier.shadows;
    gl.shadowMap.needsUpdate = true;
  }, [tier, gl, setDpr]);

  return <PerformanceMonitor bounds={() => [38, 58]} flipflops={3} onDecline={() => step(-1)} onIncline={() => step(1)} />;
}

/** Renders one frame at ~4K width and downloads it as a PNG. */
export function PhotoCapture({ name = "devil-protocol" }: { name?: string }) {
  const req = useExperience((s) => s.captureRequest);
  const { gl, scene, camera, size } = useThree();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const prev = gl.getPixelRatio();
    const card = useExperience.getState().captureMode === "card";
    const ratio = card ? Math.min(2, 1600 / Math.max(1, size.width)) : Math.min(4, 3840 / Math.max(1, size.width));
    gl.setPixelRatio(ratio);
    gl.render(scene, camera);
    const url = gl.domElement.toDataURL(card ? "image/jpeg" : "image/png", 0.92);
    gl.setPixelRatio(prev);
    if (card) {
      useExperience.setState({ cardImage: url });
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}-${Date.now()}.png`;
    a.click();
    useExperience.getState().notify(`CAPTURED ${Math.round(size.width * ratio)}×${Math.round(size.height * ratio)} PNG`);
  }, [req]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

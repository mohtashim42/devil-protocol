// Procedural audio: synthesised engines (5 profiles), exhaust bursts,
// mechanical transformation sounds and a robot voice. Everything is generated
// with the Web Audio API + Speech Synthesis, so no audio files are needed.
import type { EngineId } from "./config";

interface Profile {
  fire: number; // firing pulses per revolution (cylinders / 2), scaled for the synth
  ratios: number[];
  types: OscillatorType[];
  levels: number[];
  dist: number;
  cutoff: number; // base filter cutoff
  rumble: number; // exhaust noise level
  gain: number;
  turbo?: boolean;
  whine?: boolean;
}

const PROFILES: Record<EngineId, Profile> = {
  v8: { fire: 2, ratios: [0.5, 1, 2.01, 3.02], types: ["square", "sawtooth", "sawtooth", "triangle"], levels: [0.45, 0.4, 0.18, 0.08], dist: 40, cutoff: 260, rumble: 0.35, gain: 1 },
  v10: { fire: 2.5, ratios: [1, 2, 3.01, 4.02], types: ["sawtooth", "square", "sawtooth", "sawtooth"], levels: [0.4, 0.22, 0.2, 0.12], dist: 22, cutoff: 520, rumble: 0.18, gain: 0.85 },
  v12: { fire: 3, ratios: [1, 2, 3, 6.01], types: ["sawtooth", "triangle", "sawtooth", "sine"], levels: [0.38, 0.3, 0.14, 0.1], dist: 10, cutoff: 700, rumble: 0.12, gain: 0.8 },
  i6t: { fire: 1.5, ratios: [1, 2, 3, 0.5], types: ["sawtooth", "square", "triangle", "sine"], levels: [0.42, 0.18, 0.12, 0.3], dist: 28, cutoff: 360, rumble: 0.22, gain: 0.9, turbo: true },
  sc: { fire: 2, ratios: [0.5, 1, 2, 3], types: ["square", "square", "sawtooth", "triangle"], levels: [0.5, 0.35, 0.2, 0.1], dist: 60, cutoff: 240, rumble: 0.45, gain: 1, whine: true },
};

const VOICE_LINES = {
  online: ["Devil Protocol activated. All systems online.", "Transformation complete. I am the machine."],
  quick: ["Robot mode engaged.", "Systems online. Let's ride.", "Devil Protocol. Online."],
  revert: ["Returning to vehicle form.", "Reconfiguring. Vehicle mode."],
  strike: ["Devil strike!", "Feel the fire!", "Hellfire!"],
  taunt: [
    "I was engineered to evolve.",
    "One machine. Two identities.",
    "You built me. Now watch me move.",
    "Scanning. Threat level: zero.",
    "Designed by Dev Mohtashim.",
    "Do not mistake me for a car.",
  ],
};
export type VoiceKind = keyof typeof VOICE_LINES;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: {
    oscs: OscillatorNode[];
    ratios: number[];
    filter: BiquadFilterNode;
    gain: GainNode;
    rumble: AudioBufferSourceNode;
    rumbleGain: GainNode;
    extra?: { osc: OscillatorNode; gain: GainNode };
    profile: Profile;
  } | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = false;
  private rpm = 900;
  private profileId: EngineId = "v8";
  private lastLoad = 0;
  /** Called on every exhaust pop/bang (strength 0..1): drives the flame visuals. */
  onPop: ((strength: number) => void) | null = null;
  /** Called when the robot speaks, so the UI can show a subtitle. */
  onSpeak: ((text: string) => void) | null = null;

  init() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    if (this.master) this.master.gain.setTargetAtTime(0.8, this.ctx.currentTime, 0.05);
    this.enabled = true;
  }

  setEnabled(on: boolean) {
    if (on) this.init();
    else {
      this.enabled = false;
      this.stopEngine();
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.1);
  }

  get engineRunning() {
    return !!this.engine;
  }

  get profile() {
    return this.profileId;
  }

  /** Switch engine note. A running engine restarts with a quick blip. */
  setProfile(id: EngineId) {
    if (id === this.profileId) return;
    this.profileId = id;
    if (this.engine) {
      this.stopEngine(true);
      this.startEngine(true);
    }
  }

  private distortion(amount: number) {
    const ctx = this.ctx!;
    const shaper = ctx.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    shaper.curve = curve;
    return shaper;
  }

  startEngine(quick = false) {
    if (!this.enabled || !this.ctx || !this.master || this.engine) return;
    const ctx = this.ctx;
    const p = PROFILES[this.profileId];
    const delay = quick ? 0.02 : 0.45;
    const t = ctx.currentTime;
    if (!quick) this.servo(0.55, 180, 420, 0.06); // starter motor

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 2.5;
    filter.frequency.value = p.cutoff * 2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const shaper = this.distortion(p.dist);
    const base = (900 / 60) * p.fire;
    const oscs = p.ratios.map((r, i) => {
      const o = ctx.createOscillator();
      o.type = p.types[i];
      o.frequency.value = base * r;
      const g = ctx.createGain();
      g.gain.value = p.levels[i];
      o.connect(g).connect(shaper);
      o.start(t + delay);
      return o;
    });
    shaper.connect(filter).connect(gain).connect(this.master);

    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuf;
    rumble.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = "lowpass";
    rf.frequency.value = 170;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumble.connect(rf).connect(rumbleGain).connect(this.master);
    rumble.start(t + delay);

    // turbo whistle / supercharger whine
    let extra: { osc: OscillatorNode; gain: GainNode } | undefined;
    if (p.turbo || p.whine) {
      const osc = ctx.createOscillator();
      osc.type = p.turbo ? "sine" : "triangle";
      osc.frequency.value = p.turbo ? 1800 : 900;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(g).connect(this.master);
      osc.start(t + delay);
      extra = { osc, gain: g };
    }

    gain.gain.setTargetAtTime(0.11 * p.gain, t + delay, 0.05);
    rumbleGain.gain.setTargetAtTime(p.rumble, t + delay, 0.1);
    this.engine = { oscs, ratios: p.ratios, filter, gain, rumble, rumbleGain, extra, profile: p };
    this.rpm = 900;
    if (!quick) setTimeout(() => this.rev(0.9, 0.5), 600);
    else setTimeout(() => this.rev(0.6, 0.15), 60);
  }

  stopEngine(fast = false) {
    if (!this.engine || !this.ctx) return;
    const e = this.engine;
    const t = this.ctx.currentTime;
    const tc = fast ? 0.03 : 0.15;
    e.gain.gain.setTargetAtTime(0, t, tc);
    e.rumbleGain.gain.setTargetAtTime(0, t, tc);
    e.oscs.forEach((o) => {
      if (!fast) o.frequency.setTargetAtTime(20, t, 0.3);
      o.stop(t + (fast ? 0.2 : 1.2));
    });
    e.rumble.stop(t + (fast ? 0.2 : 1.2));
    if (e.extra) {
      e.extra.gain.gain.setTargetAtTime(0, t, tc);
      e.extra.osc.stop(t + (fast ? 0.2 : 1.2));
    }
    this.engine = null;
  }

  /** Continuous control used by the driving game. load = throttle 0..1 */
  setRpm(rpm: number, load: number) {
    if (!this.engine || !this.ctx) return;
    const e = this.engine;
    const p = e.profile;
    this.rpm = rpm;
    const t = this.ctx.currentTime;
    const f = (rpm / 60) * p.fire;
    e.oscs.forEach((o, i) => o.frequency.setTargetAtTime(f * e.ratios[i], t, 0.04));
    e.filter.frequency.setTargetAtTime(p.cutoff + load * 2200 + rpm * 0.25, t, 0.05);
    e.gain.gain.setTargetAtTime((0.07 + load * 0.09 + (rpm / 8000) * 0.05) * p.gain, t, 0.05);
    if (e.extra) {
      if (p.turbo) {
        e.extra.osc.frequency.setTargetAtTime(1400 + rpm * 0.7, t, 0.15);
        e.extra.gain.gain.setTargetAtTime(load * (rpm / 8000) * 0.035, t, 0.25);
      } else {
        e.extra.osc.frequency.setTargetAtTime(rpm * 0.32, t, 0.05);
        e.extra.gain.gain.setTargetAtTime(0.008 + (rpm / 8000) * 0.03, t, 0.08);
      }
    }
    // lift-off at high rpm: turbo blow-off or backfire crackle
    if (this.lastLoad > 0.7 && load < 0.3 && rpm > 4200) {
      if (p.turbo) this.blowOff();
      this.crackle(3 + Math.floor(Math.random() * 3));
    }
    this.lastLoad = load;
  }

  /** A throttle blip: rpm surges then falls back to idle, then crackles. */
  rev(intensity = 1, hold = 0.25) {
    if (!this.engine || !this.ctx) return;
    const e = this.engine;
    const p = e.profile;
    const t = this.ctx.currentTime;
    const peak = 900 + 6400 * intensity;
    e.oscs.forEach((o, i) => {
      const r = e.ratios[i] * p.fire;
      o.frequency.cancelScheduledValues(t);
      o.frequency.setValueAtTime(o.frequency.value, t);
      o.frequency.linearRampToValueAtTime((peak / 60) * r, t + 0.18);
      o.frequency.setTargetAtTime((900 / 60) * r, t + 0.18 + hold, 0.35);
    });
    const f = e.filter.frequency;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.linearRampToValueAtTime(2800, t + 0.18);
    f.setTargetAtTime(p.cutoff * 2, t + 0.18 + hold, 0.4);
    const g = e.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.2 * p.gain, t + 0.15);
    g.setTargetAtTime(0.11 * p.gain, t + 0.2 + hold, 0.4);
    if (e.extra) {
      const eg = e.extra.gain.gain;
      eg.cancelScheduledValues(t);
      eg.setValueAtTime(eg.value, t);
      eg.linearRampToValueAtTime(p.turbo ? 0.04 : 0.04, t + 0.18);
      eg.setTargetAtTime(p.turbo ? 0 : 0.008, t + 0.2 + hold, 0.3);
      e.extra.osc.frequency.setTargetAtTime(p.turbo ? 5200 * intensity : peak * 0.32, t, 0.12);
      if (p.turbo) setTimeout(() => this.blowOff(), (0.2 + hold) * 1000);
    }
    const n = 2 + Math.floor(intensity * 3);
    setTimeout(() => this.crackle(n), (0.3 + hold) * 1000);
  }

  /** Exhaust bang: thump + crack + flame callback. */
  bang(strength = 1) {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // low thump
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110 + Math.random() * 40, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.7 * strength, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.18);
    // crack
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 700 + Math.random() * 900;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07 + Math.random() * 0.05);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + 0.14);
    this.onPop?.(strength);
  }

  /** A burst of irregular pops (lift-off backfire). */
  crackle(count = 4) {
    for (let i = 0; i < count; i++) setTimeout(() => this.bang(0.35 + Math.random() * 0.45), i * (50 + Math.random() * 90));
  }

  /** Big showpiece: rev to the limiter, then a volley of flame-spitting bangs. */
  burst() {
    if (!this.enabled) return;
    this.duck(0.3, 2.2);
    if (!this.engine) this.startEngine(true);
    this.rev(1, 0.45);
    const shots = [0, 120, 210, 380, 450, 600, 760, 840, 1000, 1200];
    shots.forEach((d, i) => setTimeout(() => this.bang(i % 3 === 0 ? 1 : 0.6 + Math.random() * 0.3), 650 + d));
  }

  private blowOff() {
    this.noiseBurst(0.35, 3800, 0.25, "highpass");
  }

  /** Metallic clank: inharmonic partials with fast decay. */
  clank(volume = 0.35) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const base = 180 + Math.random() * 260;
    [1, 2.76, 5.4, 8.93].forEach((r, i) => {
      const o = this.ctx!.createOscillator();
      o.type = "sine";
      o.frequency.value = base * r;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(volume / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35 / (i * 0.5 + 1));
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 0.4);
    });
    this.noiseBurst(0.06, 2400, volume * 0.8);
  }

  /** Rapid mechanical ratchet: the signature "transforming" chatter. */
  ratchet(duration = 1.2, volume = 0.3) {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuf) return;
    const steps = Math.floor(duration / 0.045);
    for (let i = 0; i < steps; i++) {
      const at = i * (0.035 + Math.random() * 0.02);
      setTimeout(() => {
        if (!this.ctx || !this.master) return;
        const t = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        o.type = "square";
        o.frequency.value = 900 + Math.random() * 1600 + i * 12;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(volume * (0.4 + Math.random() * 0.6) * 0.35, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + 0.04);
        if (i % 5 === 0) this.noiseBurst(0.03, 4000, volume * 0.5);
      }, at * 1000);
    }
  }

  /** Servo / hydraulic whine sweeping between two frequencies. */
  servo(duration = 1, from = 220, to = 680, volume = 0.1) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    const o2 = this.ctx.createOscillator();
    o2.type = "square";
    o2.frequency.setValueAtTime(from * 1.5, t);
    o2.frequency.exponentialRampToValueAtTime(to * 1.5, t + duration);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1100;
    f.Q.value = 2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.08);
    g.gain.setValueAtTime(volume, t + duration - 0.1);
    g.gain.linearRampToValueAtTime(0, t + duration);
    o.connect(f);
    o2.connect(f);
    f.connect(g).connect(this.master);
    o.start(t);
    o2.start(t);
    o.stop(t + duration + 0.05);
    o2.stop(t + duration + 0.05);
  }

  noiseBurst(duration = 0.3, freq = 800, volume = 0.3, type: BiquadFilterType = "bandpass") {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + duration + 0.02);
  }

  hiss(duration = 0.8) {
    this.noiseBurst(duration, 5200, 0.3, "highpass");
  }

  boom(volume = 0.9) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 1.5);
    this.noiseBurst(0.5, 120, 0.6, "lowpass");
  }

  charge(duration = 2) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(60, t);
    o.frequency.exponentialRampToValueAtTime(900, t + duration);
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(4000, t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + duration * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration + 0.1);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration + 0.15);
  }

  /** Deep mechanical growl. */
  roar() {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    [55, 82.4, 110.7].forEach((fr) => {
      const o = this.ctx!.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(fr, t);
      o.frequency.linearRampToValueAtTime(fr * 0.8, t + 1.6);
      const f = this.ctx!.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 450;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(f).connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 1.9);
    });
  }

  /**
   * Robot voice: speech synthesis pitched right down, layered with a
   * synthesised "vocoder" buzz whose formants jump like syllables.
   */
  speak(kindOrText: VoiceKind | string) {
    const lines = (VOICE_LINES as Record<string, string[]>)[kindOrText];
    const text = lines ? lines[Math.floor(Math.random() * lines.length)] : kindOrText;
    this.onSpeak?.(text);
    if (!this.enabled || !this.ctx || !this.master) return;
    const dur = Math.max(0.9, text.length * 0.068);
    this.duck(0.35, dur + 0.6);

    // vocoder buzz layer
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.05;
    const src = ctx.createOscillator();
    src.type = "sawtooth";
    src.frequency.setValueAtTime(68, t);
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    f1.type = f2.type = "bandpass";
    f1.Q.value = f2.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    const ring = ctx.createOscillator(); // ring-mod tremolo for the metallic edge
    ring.frequency.value = 42;
    const ringGain = ctx.createGain();
    ringGain.gain.value = 0.5;
    const vca = ctx.createGain();
    vca.gain.value = 0.5;
    ring.connect(ringGain).connect(vca.gain);
    src.connect(f1);
    src.connect(f2);
    f1.connect(vca);
    f2.connect(vca);
    vca.connect(g).connect(this.master);
    const formants = [
      [700, 1200], [400, 2200], [300, 900], [600, 1700], [500, 1000], [350, 2600],
    ];
    for (let s = 0; s < dur; s += 0.09 + Math.random() * 0.06) {
      const [a, b] = formants[Math.floor(Math.random() * formants.length)];
      f1.frequency.setValueAtTime(a, t + s);
      f2.frequency.setValueAtTime(b, t + s);
      const on = Math.random() > 0.18 ? 0.12 : 0.02;
      g.gain.setTargetAtTime(on, t + s, 0.015);
      src.frequency.setTargetAtTime(62 + Math.random() * 14, t + s, 0.03);
    }
    g.gain.setTargetAtTime(0, t + dur, 0.05);
    src.start(t);
    ring.start(t);
    src.stop(t + dur + 0.3);
    ring.stop(t + dur + 0.3);
    this.servo(0.25, 400, 900, 0.05);

    // spoken words
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices();
      const pick =
        voices.find((v) => /en/i.test(v.lang) && /male|david|daniel|guy|george|fred|alex/i.test(v.name)) ?? voices.find((v) => /^en/i.test(v.lang));
      if (pick) u.voice = pick;
      u.pitch = 0.05;
      u.rate = 0.82;
      u.volume = 1;
      synth.speak(u);
    }
  }

  click() {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "square";
    o.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.06);
  }

  footstep(heavy = 1) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45 * heavy, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
    this.clank(0.1 * heavy);
    // hydraulic step hiss
    this.noiseBurst(0.12, 3000, 0.06 * heavy, "highpass");
  }

  get currentRpm() {
    return this.rpm;
  }

  // ---- game sounds ------------------------------------------------------------
  private music: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private siren: { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;

  get context() {
    return this.ctx;
  }

  /** Bus for the in-game radio (ducked under bursts and voice lines). */
  musicBus() {
    if (!this.ctx || !this.master) return null;
    if (!this.music) {
      this.duckGain = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.music.gain.value = 0.55;
      this.music.connect(this.duckGain).connect(this.master);
    }
    return this.music;
  }

  duck(amount = 0.35, seconds = 1.5) {
    if (!this.ctx || !this.duckGain) return;
    const g = this.duckGain.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(amount, t, 0.05);
    g.setTargetAtTime(1, t + seconds, 0.4);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = "sine", glideTo?: number, delay = 0) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Upshift: a quick ignition cut with a small pop. */
  shift() {
    if (!this.engine) return;
    this.noiseBurst(0.07, 900, 0.18, "bandpass");
    this.onPop?.(0.15);
  }

  beep(high = false) {
    this.tone(high ? 1320 : 660, high ? 0.5 : 0.22, 0.2, "square");
  }

  chime() {
    this.tone(880, 0.25, 0.14, "triangle");
    this.tone(1320, 0.35, 0.12, "triangle", undefined, 0.08);
  }

  cash() {
    [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.3, 0.1, "triangle", undefined, i * 0.07));
  }

  fail() {
    this.tone(330, 0.5, 0.15, "sawtooth", 160);
  }

  laser() {
    this.tone(1900, 0.5, 0.18, "sawtooth", 110);
    this.tone(950, 0.45, 0.12, "square", 80);
    this.noiseBurst(0.35, 2400, 0.2, "bandpass");
  }

  slash() {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 3;
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(6000, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + 0.35);
    this.tone(2400, 0.4, 0.05, "sine", 3200);
  }

  pulseBlast() {
    this.tone(60, 0.9, 0.5, "sine", 28);
    this.tone(400, 0.6, 0.1, "sawtooth", 1600);
    this.noiseBurst(0.6, 300, 0.4, "lowpass");
  }

  explode() {
    this.noiseBurst(0.7, 500, 0.55, "lowpass");
    this.tone(90, 0.6, 0.4, "sine", 30);
    this.clank(0.2);
  }

  /** Police siren loop (wail). */
  setSiren(level: number) {
    if (!this.enabled || !this.ctx || !this.master) level = 0;
    if (level <= 0) {
      if (this.siren && this.ctx) {
        const s = this.siren;
        s.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
        setTimeout(() => {
          s.osc.stop();
          s.lfo.stop();
        }, 800);
        this.siren = null;
      }
      return;
    }
    const ctx = this.ctx!;
    if (!this.siren) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = 900;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.45;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 380;
      lfo.connect(lfoGain).connect(osc.frequency);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain).connect(this.master!);
      osc.start();
      lfo.start();
      this.siren = { osc, lfo, gain };
    }
    this.siren.gain.gain.setTargetAtTime(Math.min(0.09, level * 0.09), ctx.currentTime, 0.2);
  }
}

export const audio = new AudioEngine();

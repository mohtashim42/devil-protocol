// Procedural audio: a synthesized V8 + mechanical transformation sounds.
// Everything is generated with the Web Audio API, so no audio files are needed.
// (Swap in Howler.js + recorded samples later without touching the callers.)

type Osc = OscillatorNode;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: {
    oscs: Osc[];
    ratios: number[];
    filter: BiquadFilterNode;
    gain: GainNode;
    rumble: AudioBufferSourceNode;
    rumbleGain: GainNode;
  } | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = false;
  private rpm = 900;

  init() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    this.enabled = true;
  }

  setEnabled(on: boolean) {
    if (on) this.init();
    else {
      this.enabled = false;
      this.stopEngine();
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.1);
  }

  get engineRunning() {
    return !!this.engine;
  }

  private now() {
    return this.ctx ? this.ctx.currentTime : 0;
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

  startEngine() {
    if (!this.enabled || !this.ctx || !this.master || this.engine) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // Starter motor whine
    this.servo(0.55, 180, 420, 0.05);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 2.5;
    filter.frequency.value = 500;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const shaper = this.distortion(40);
    const ratios = [0.5, 1, 2.01, 3.02];
    const types: OscillatorType[] = ["square", "sawtooth", "sawtooth", "triangle"];
    const levels = [0.45, 0.4, 0.18, 0.08];
    const oscs = ratios.map((r, i) => {
      const o = ctx.createOscillator();
      o.type = types[i];
      o.frequency.value = (900 / 60) * 2 * r;
      const g = ctx.createGain();
      g.gain.value = levels[i];
      o.connect(g).connect(shaper);
      o.start(t + 0.45);
      return o;
    });
    shaper.connect(filter).connect(gain).connect(this.master);

    // Exhaust rumble (filtered noise)
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuf;
    rumble.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = "lowpass";
    rf.frequency.value = 160;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumble.connect(rf).connect(rumbleGain).connect(this.master);
    rumble.start(t + 0.45);

    gain.gain.setTargetAtTime(0.11, t + 0.45, 0.05);
    rumbleGain.gain.setTargetAtTime(0.35, t + 0.45, 0.1);
    this.engine = { oscs, ratios, filter, gain, rumble, rumbleGain };
    // ignition flare
    this.rpm = 900;
    setTimeout(() => this.rev(0.9, 0.5), 600);
  }

  stopEngine() {
    if (!this.engine || !this.ctx) return;
    const e = this.engine;
    const t = this.ctx.currentTime;
    e.gain.gain.setTargetAtTime(0, t, 0.15);
    e.rumbleGain.gain.setTargetAtTime(0, t, 0.15);
    e.oscs.forEach((o) => {
      o.frequency.setTargetAtTime(20, t, 0.3);
      o.stop(t + 1.2);
    });
    e.rumble.stop(t + 1.2);
    this.engine = null;
  }

  /** Continuous control used by the driving game. load = throttle 0..1 */
  setRpm(rpm: number, load: number) {
    if (!this.engine || !this.ctx) return;
    this.rpm = rpm;
    const t = this.ctx.currentTime;
    const f = (rpm / 60) * 2;
    this.engine.oscs.forEach((o, i) => o.frequency.setTargetAtTime(f * this.engine!.ratios[i], t, 0.04));
    this.engine.filter.frequency.setTargetAtTime(260 + load * 2200 + rpm * 0.25, t, 0.05);
    this.engine.gain.gain.setTargetAtTime(0.07 + load * 0.09 + (rpm / 8000) * 0.05, t, 0.05);
  }

  /** A throttle blip: rpm surges then falls back to idle. */
  rev(intensity = 1, hold = 0.25) {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const peak = 900 + 6200 * intensity;
    this.engine.oscs.forEach((o, i) => {
      const r = this.engine!.ratios[i] * 2;
      o.frequency.cancelScheduledValues(t);
      o.frequency.setValueAtTime(o.frequency.value, t);
      o.frequency.linearRampToValueAtTime((peak / 60) * r, t + 0.18);
      o.frequency.setTargetAtTime((900 / 60) * r, t + 0.18 + hold, 0.35);
    });
    const f = this.engine.filter.frequency;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.linearRampToValueAtTime(2600, t + 0.18);
    f.setTargetAtTime(500, t + 0.18 + hold, 0.4);
    const g = this.engine.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.2, t + 0.15);
    g.setTargetAtTime(0.11, t + 0.2 + hold, 0.4);
    // exhaust pops on lift-off
    for (let i = 0; i < 3; i++) setTimeout(() => this.pop(), (0.35 + hold + i * 0.09) * 1000);
  }

  private pop() {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 300 + Math.random() * 400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * Math.random() + 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + 0.1);
  }

  /** Metallic clank: a few inharmonic partials with fast decay. */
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

  /** Servo / hydraulic whine sweeping between two frequencies. */
  servo(duration = 1, from = 220, to = 680, volume = 0.06) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 900;
    f.Q.value = 3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.08);
    g.gain.setValueAtTime(volume, t + duration - 0.1);
    g.gain.linearRampToValueAtTime(0, t + duration);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration + 0.05);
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

  /** Hydraulic hiss as locks release. */
  hiss(duration = 0.8) {
    this.noiseBurst(duration, 5200, 0.18, "highpass");
  }

  /** Deep sub impact for the final lock-in. */
  boom(volume = 0.8) {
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
    this.noiseBurst(0.5, 120, 0.5, "lowpass");
  }

  /** Rising charge used at the start of the protocol. */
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
    g.gain.exponentialRampToValueAtTime(0.08, t + duration * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration + 0.1);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration + 0.15);
  }

  /** Low, ominous drone for the robot's awakening. */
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
      f.frequency.value = 400;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(f).connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 1.9);
    });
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
    g.gain.setValueAtTime(0.35 * heavy, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
    this.clank(0.08 * heavy);
  }

  get currentRpm() {
    return this.rpm;
  }
}

export const audio = new AudioEngine();

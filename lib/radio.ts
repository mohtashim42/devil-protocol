// In-game radio: four procedurally composed stations (synthwave, phonk,
// darksynth, lo-fi). A small step sequencer schedules drum, bass, chord and
// lead voices on the Web Audio clock, so no music files are needed.
import { audio } from "./audio";

type Note = number | null; // MIDI note

interface Pattern {
  kick: number[];
  snare: number[];
  hat: number[];
  bell: Note[];
  bass: Note[];
  lead: Note[];
  chords: number[][]; // one chord per bar
}

interface Station {
  id: string;
  name: string;
  genre: string;
  bpm: number;
  swing: number;
  tracks: string[];
  build: (seed: () => number, variant: number) => Pattern;
  voice: { bass: "saw" | "808" | "square"; lead: OscillatorType; pad: boolean; crackle?: boolean; dist?: number };
}

const S = 64; // 4 bars of 16ths
const empty = <T,>(v: T) => Array.from({ length: S }, () => v);
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const STATIONS: Station[] = [
  {
    id: "nightdrive",
    name: "NIGHTDRIVE FM",
    genre: "Synthwave",
    bpm: 104,
    swing: 0,
    tracks: ["Neon Requiem", "Midnight Protocol", "Chrome Horizon", "Afterglow 1986", "Red Line Lovers"],
    voice: { bass: "saw", lead: "square", pad: true },
    build: (r, v) => {
      const roots = [[57, 53, 48, 55], [57, 53, 55, 52]][v % 2]; // Am F C G / Am F G Em
      const chords = roots.map((n, i) => (i === 3 && v % 2 ? [n, n + 3, n + 7] : [n, n + (n === 57 || n === 52 ? 3 : 4), n + 7]));
      const p: Pattern = { kick: empty(0), snare: empty(0), hat: empty(0), bell: empty(null), bass: empty(null), lead: empty(null), chords };
      for (let i = 0; i < S; i++) {
        const bar = Math.floor(i / 16);
        const st = i % 16;
        if (st % 8 === 0) p.kick[i] = 1;
        if (st === 4 || st === 12) p.snare[i] = 1;
        if (st % 2 === 0) p.hat[i] = st % 4 === 2 ? 0.6 : 0.3;
        if (st % 2 === 0) p.bass[i] = roots[bar] - 24 + (st % 4 === 2 ? 12 : 0);
        const arp = chords[bar];
        if (r() < 0.85) p.lead[i] = arp[(st + Math.floor(r() * 2)) % 3] + 12 + (st >= 8 && v % 3 === 1 ? 12 : 0);
      }
      return p;
    },
  },
  {
    id: "phonk",
    name: "PHONK 666",
    genre: "Drift phonk",
    bpm: 132,
    swing: 0.08,
    tracks: ["Devil In The Mirror", "Sideways Sermon", "Cowbell Inferno", "Tandem Til Death", "Smoke Signal"],
    voice: { bass: "808", lead: "square", pad: false, dist: 30 },
    build: (r, v) => {
      const key = [49, 46, 51][v % 3];
      const scale = [0, 3, 5, 7, 10, 12, 15];
      const p: Pattern = { kick: empty(0), snare: empty(0), hat: empty(0), bell: empty(null), bass: empty(null), lead: empty(null), chords: [] };
      const motif: Note[] = Array.from({ length: 16 }, (_, i) => (r() < (i % 2 ? 0.45 : 0.8) ? key + 12 + scale[Math.floor(r() * scale.length)] : null));
      const kickPat = [0, 3, 6, 10, 11];
      for (let i = 0; i < S; i++) {
        const st = i % 16;
        if (kickPat.includes(st)) p.kick[i] = 1;
        if (st === 8) p.snare[i] = 1;
        p.hat[i] = st % 2 === 0 ? 0.5 : 0.25;
        if (Math.floor(i / 16) === 3 && st >= 12) p.hat[i] = 0.6;
        p.bell[i] = motif[st];
        if (kickPat.includes(st)) p.bass[i] = key - 12 + (st === 10 ? 3 : st === 11 ? 5 : 0);
      }
      return p;
    },
  },
  {
    id: "darkgrid",
    name: "DARK GRID",
    genre: "Darksynth",
    bpm: 114,
    swing: 0,
    tracks: ["Hellgate Overdrive", "Iron Choir", "Protocol Zero", "Black Ice", "The Machine Wakes"],
    voice: { bass: "saw", lead: "sawtooth", pad: true, dist: 14 },
    build: (r, v) => {
      const roots = [[50, 46, 43, 45], [50, 48, 46, 45]][v % 2]; // Dm Bb Gm A
      const chords = roots.map((n, i) => [n, n + (i === 3 ? 4 : 3), n + 7]);
      const p: Pattern = { kick: empty(0), snare: empty(0), hat: empty(0), bell: empty(null), bass: empty(null), lead: empty(null), chords };
      for (let i = 0; i < S; i++) {
        const bar = Math.floor(i / 16);
        const st = i % 16;
        if (st % 4 === 0) p.kick[i] = 1;
        if (st === 4 || st === 12) p.snare[i] = 1;
        if (st % 4 === 2) p.hat[i] = 0.5;
        p.bass[i] = roots[bar] - 24 + (st % 8 === 6 ? 12 : 0);
        if (st % 4 === 0 && r() < 0.6) p.lead[i] = chords[bar][Math.floor(r() * 3)] + 12;
      }
      return p;
    },
  },
  {
    id: "lofi",
    name: "LO-FI GARAGE",
    genre: "Chill lo-fi",
    bpm: 78,
    swing: 0.16,
    tracks: ["Oil Change At 3AM", "Garage Rain", "Soft Idle", "Polishing Chrome", "Sleepy Turbo"],
    voice: { bass: "square", lead: "triangle", pad: true, crackle: true },
    build: (r, v) => {
      const sets = [
        [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]],
        [[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [57, 60, 64, 67]],
      ];
      const chords = sets[v % 2];
      const p: Pattern = { kick: empty(0), snare: empty(0), hat: empty(0), bell: empty(null), bass: empty(null), lead: empty(null), chords };
      for (let i = 0; i < S; i++) {
        const bar = Math.floor(i / 16);
        const st = i % 16;
        if (st === 0 || st === 7 || st === 10) p.kick[i] = 1;
        if (st === 4 || st === 12) p.snare[i] = 0.7;
        if (st % 2 === 0) p.hat[i] = 0.25;
        if (st === 0 || st === 10) p.bass[i] = chords[bar][0] - 12;
        if (r() < 0.22) p.lead[i] = chords[bar][Math.floor(r() * 4)] + 12;
      }
      return p;
    },
  },
];

type Listener = () => void;

class Radio {
  index = -1; // -1 = off
  track = "";
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private loops = 0;
  private next = 0;
  private pattern: Pattern | null = null;
  private trackIdx = 0;
  private listeners = new Set<Listener>();
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  get stations() {
    return STATIONS;
  }
  get station() {
    return this.index >= 0 ? STATIONS[this.index] : null;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((l) => l());
  }

  /** Cycle OFF → station 1 → … → OFF. */
  cycle() {
    this.set(this.index + 1 >= STATIONS.length ? -1 : this.index + 1);
  }

  set(i: number) {
    this.stopClock();
    this.index = i;
    if (i < 0) {
      this.track = "";
      this.emit();
      return;
    }
    const ctx = audio.context;
    const music = audio.musicBus();
    if (!ctx || !music) {
      this.index = -1;
      this.emit();
      return;
    }
    if (!this.bus) {
      // gentle "car stereo" colour
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 9000;
      this.bus = ctx.createGain();
      this.bus.gain.value = 0.9;
      this.bus.connect(lp).connect(music);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let k = 0; k < len; k++) d[k] = Math.random() * 2 - 1;
    }
    this.trackIdx = Math.floor(Math.random() * STATIONS[i].tracks.length);
    this.newTrack();
    this.step = 0;
    this.loops = 0;
    this.next = ctx.currentTime + 0.12;
    this.timer = setInterval(() => this.tick(), 25);
    audio.click();
    this.emit();
  }

  stop() {
    this.set(-1);
  }

  private newTrack() {
    const st = STATIONS[this.index];
    this.track = st.tracks[this.trackIdx % st.tracks.length];
    this.pattern = st.build(rng(1000 + this.index * 77 + this.trackIdx * 13), this.trackIdx);
  }

  private stopClock() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private tick() {
    const ctx = audio.context;
    const st = this.station;
    if (!ctx || !st || !this.pattern) return;
    const stepDur = 60 / st.bpm / 4;
    while (this.next < ctx.currentTime + 0.12) {
      const i = this.step % S;
      const swing = i % 2 === 1 ? st.swing * stepDur : 0;
      this.play(i, this.next + swing, stepDur);
      this.next += stepDur;
      this.step++;
      if (this.step % S === 0) {
        this.loops++;
        // a new "track" every 16 bars, with a new arrangement
        if (this.loops % 4 === 0) {
          this.trackIdx++;
          this.newTrack();
          this.emit();
        }
      }
    }
  }

  private play(i: number, t: number, stepDur: number) {
    const p = this.pattern!;
    const st = this.station!;
    const breakdown = this.loops % 4 === 3 && i >= 48; // drop the drums for the last bar of a track
    if (p.kick[i] && !breakdown) this.kick(t);
    if (p.snare[i] && !breakdown) this.snare(t, p.snare[i]);
    if (p.hat[i]) this.hat(t, p.hat[i]);
    if (p.bell[i] != null) this.bell(t, p.bell[i]!);
    if (p.bass[i] != null) this.bass(t, p.bass[i]!, stepDur * (st.voice.bass === "808" ? 3 : 1.8));
    if (p.lead[i] != null) this.lead(t, p.lead[i]!, stepDur * 1.6);
    if (st.voice.pad && i % 16 === 0 && p.chords.length) this.pad(t, p.chords[Math.floor(i / 16)], stepDur * 16);
    if (st.voice.crackle && Math.random() < 0.35) this.crackle(t);
  }

  // ---- voices ------------------------------------------------------------------
  private env(t: number, peak: number, attack: number, decay: number) {
    const g = audio.context!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.bus!);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, out: AudioNode) {
    const o = audio.context!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private noiseSrc(t: number, dur: number, out: AudioNode) {
    const s = audio.context!.createBufferSource();
    s.buffer = this.noise;
    s.connect(out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  private kick(t: number) {
    const g = this.env(t, 0.9, 0.003, 0.32);
    const o = this.osc("sine", 150, t, 0.35, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  }

  private snare(t: number, v: number) {
    const ctx = audio.context!;
    const g = this.env(t, 0.35 * v, 0.002, 0.18);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1900;
    f.Q.value = 0.8;
    f.connect(g);
    this.noiseSrc(t, 0.2, f);
    this.osc("triangle", 190, t, 0.1, this.env(t, 0.18 * v, 0.002, 0.08));
  }

  private hat(t: number, v: number) {
    const ctx = audio.context!;
    const g = this.env(t, 0.09 * v, 0.001, 0.04);
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 8000;
    f.connect(g);
    this.noiseSrc(t, 0.06, f);
  }

  private bell(t: number, m: number) {
    const ctx = audio.context!;
    const g = this.env(t, 0.07, 0.002, 0.22);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = hz(m) * 1.5;
    f.Q.value = 2;
    f.connect(g);
    this.osc("square", hz(m), t, 0.25, f);
    this.osc("square", hz(m) * 1.48, t, 0.25, f);
  }

  private bass(t: number, m: number, dur: number) {
    const ctx = audio.context!;
    const st = this.station!;
    if (st.voice.bass === "808") {
      const g = this.env(t, 0.5, 0.004, dur);
      const sh = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let k = 0; k < 256; k++) {
        const x = (k / 128) - 1;
        curve[k] = Math.tanh(x * (st.voice.dist ?? 10) * 0.2);
      }
      sh.curve = curve;
      sh.connect(g);
      const o = this.osc("sine", hz(m) * 1.5, t, dur, sh);
      o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.06);
      return;
    }
    const g = this.env(t, st.voice.bass === "square" ? 0.12 : 0.16, 0.005, dur);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(st.voice.bass === "square" ? 500 : 1400, t);
    f.frequency.exponentialRampToValueAtTime(180, t + dur);
    f.Q.value = 4;
    f.connect(g);
    this.osc(st.voice.bass === "square" ? "square" : "sawtooth", hz(m), t, dur, f);
  }

  private lead(t: number, m: number, dur: number) {
    const ctx = audio.context!;
    const st = this.station!;
    const g = this.env(t, st.id === "lofi" ? 0.07 : 0.05, 0.006, dur);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = st.id === "lofi" ? 1800 : 3200;
    f.connect(g);
    this.osc(st.voice.lead, hz(m), t, dur, f);
    if (st.id === "nightdrive") this.osc(st.voice.lead, hz(m) * 1.005, t, dur, f);
  }

  private pad(t: number, notes: number[], dur: number) {
    const ctx = audio.context!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045, t + dur * 0.2);
    g.gain.setValueAtTime(0.045, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = this.station!.id === "lofi" ? 1500 : 1100;
    f.connect(g).connect(this.bus!);
    for (const n of notes) {
      this.osc(this.station!.id === "lofi" ? "triangle" : "sawtooth", hz(n), t, dur, f);
      if (this.station!.id !== "lofi") this.osc("sawtooth", hz(n) * 1.006, t, dur, f);
    }
  }

  private crackle(t: number) {
    const ctx = audio.context!;
    const g = this.env(t, 0.03 * Math.random(), 0.001, 0.01);
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 3000;
    f.connect(g);
    this.noiseSrc(t, 0.012, f);
  }
}

export const radio = new Radio();

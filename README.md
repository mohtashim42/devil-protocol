# M5 // DEVIL PROTOCOL

**Designed & developed by Dev Mohtashim.**

**Engineered to evolve.** An immersive, real-time 3D automotive experience: explore, customise, drive and transform a futuristic M5-inspired super sedan into a robot.

> Unofficial fan concept / portfolio project. Not affiliated with, endorsed by, or sponsored by BMW AG. All 3D models are original and procedurally generated; specifications are fictional.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

## Pages

| Route           | What it is                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `/`             | Loader → The awakening → Showroom → Inside the machine (exploded view) → Devil Protocol → Configurator → Unleashed |
| `/configurator` | Full-screen configurator with orbit controls, share link and 4K capture                                     |
| `/drive`        | Unleashed mode: neon city, drifting, energy-core mission, robot mode, first-person, photo mode, weather      |

## Architecture

```
app/                      page.tsx, configurator/, drive/, globals.css
components/
  experience/
    machineRig.ts         procedural car + robot. Every panel has a car pose and a robot pose
    Machine.tsx           React wrapper + exploded-view labels
    Transformation.tsx    10-second sequence director (stages, rt.* values, audio cues)
    CinematicCamera.tsx   scroll-driven camera keyframes + transformation orbit
    Environment.tsx       night city / studio / cyberpunk stages, reflective floor
    Effects.tsx           bloom, vignette, 4K photo capture
  drive/                  City generator, arcade physics, HUD, touch controls
  sections/               home page sections (GSAP ScrollTrigger reveals)
  ui/                     loader, nav, configurator panel, global systems (audio, secrets, overlay)
stores/experienceStore.ts zustand state + `rt` (mutable per-frame values)
lib/audio.ts              Web Audio synthesised V8, servos, clanks, impacts
lib/config.ts             option catalogue + share-link encoding
```

### Notes on the stack
- **3D:** Three.js + React Three Fiber + Drei + postprocessing.
- **Physics:** the drive mode uses custom arcade physics (grip/slip model, AABB collisions). That keeps the bundle small. Rapier can be swapped in later for full rigid-body physics.
- **Audio:** fully synthesised with the Web Audio API, so there are no audio assets yet. Recorded samples (e.g. via Howler.js) can replace the methods in `lib/audio.ts`.
- **Models:** the machine is procedural. To use a Blender GLB later, keep the `MachineRig` API (`applyConfig`, `update`, the `rt.*` inputs) and drive the GLB's animation clips from `rt.t`.

## Secrets
- `↑ ↑ ↓ ↓ ← → ← → B A` unlocks the **Inferno** armour.
- Type `666` for a hidden sequence (car: launch-control revs, robot: devil strike).
- Type `dev` to unlock the gold **Creator Edition** (signed doors, "DEV" plate).

## Drive controls
| Key | Vehicle | Robot |
| --- | --- | --- |
| W A S D | drive | walk |
| Space | handbrake drift | jump |
| W + Space + A/D | **donut** (chained spins multiply points) | — |
| Shift | nitro (blue exhaust flames) | run |
| B | **exhaust burst** (rev + flame-spitting backfire) | — |
| E | cycle **exhaust note**: V8 Biturbo, V10 Scream, V12 Opera, I6 Turbo, Supercharged | |
| V | — | **robot talks** |
| F | — | fire equipped weapon (fists / blade / cannon / shield) |
| T / C / P | transform / camera / photo mode | |
| 1-5 | weather: night, rain, cyber, sunset, fog | |
| Esc | pause menu (missions, map, settings, controls, exit to website) | |
| Enter | start / accept the mission at a marker | |
| M / N / K / R | city map / radio station / replay / reset to road | |

A gamepad also works (A drift, X nitro, Y transform, RB strike, Menu pause; rumble is supported).

## Game mode (/drive)
- **Devil City:** a large open world with downtown, midtown, a harbour, an industrial zone, a park, a stunt park with ramps, a race arena, tunnels and a ring highway. It has traffic and police (wanted stars, evade or get busted).
- **Career:** 12 missions across 4 chapters (time trials, races vs AI rivals, drift, airtime, robot drone combat, escapes). Bronze/silver/gold medals, cash, ranks and progress are saved in localStorage.
- **Ghost challenges:** after a mission, share a link. A friend who opens it races against your ghost.
- **Radio:** 4 procedurally generated stations (press N).
- **Replay:** cinematic replay of the last 25 seconds (press K).
- The **← Exit** button (top-left) or the pause menu's **Exit to website** returns to the main site.

The robot voice uses the browser's speech synthesis (pitched down) layered with a synthesised vocoder buzz, and every line is shown as a subtitle.

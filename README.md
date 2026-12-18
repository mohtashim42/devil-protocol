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
| F | — | devil strike |
| T / C / P / 1-3 | transform / camera / photo mode / weather | |

The robot voice uses the browser's speech synthesis (pitched down) layered with a synthesised vocoder buzz, and every line is shown as a subtitle.

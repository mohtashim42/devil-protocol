// Controller support (Xbox / PlayStation / generic "standard" mapping).
// Analog values go into `pad`; buttons are turned into the same keyboard
// events the game already understands, so every feature works on a pad.

export const pad = {
  connected: false,
  steer: 0, // -1 (left) .. 1 (right)
  throttle: 0, // 0..1
  brake: 0, // 0..1
  name: "",
};

// standard-mapping button index -> keyboard code
const MAP: Record<number, string> = {
  0: "Space", // A / Cross: handbrake, jump
  1: "KeyB", // B / Circle: exhaust burst
  2: "ShiftLeft", // X / Square: nitro, run
  3: "KeyT", // Y / Triangle: transform
  4: "KeyV", // LB: robot talk
  5: "KeyF", // RB: devil strike
  8: "KeyC", // View / Share: camera
  9: "Escape", // Menu / Options: pause
  10: "KeyR", // L3: reset
  11: "KeyH", // R3: headlights
  12: "KeyN", // d-pad up: radio
  13: "KeyM", // d-pad down: map
  14: "KeyE", // d-pad left: exhaust note
  15: "KeyP", // d-pad right: photo mode
};

const prev: Record<number, boolean> = {};

function send(type: "keydown" | "keyup", code: string) {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code === "Escape" ? "Escape" : "", bubbles: true }));
}

/** Call once per frame. */
export function pollGamepad() {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return;
  const gp = Array.from(navigator.getGamepads()).find((g) => g && g.connected) ?? null;
  if (!gp) {
    if (pad.connected) {
      pad.connected = false;
      pad.steer = pad.throttle = pad.brake = 0;
    }
    return;
  }
  pad.connected = true;
  pad.name = gp.id;
  const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
  pad.steer = dz(gp.axes[0] ?? 0);
  pad.throttle = gp.buttons[7]?.value ?? 0;
  pad.brake = gp.buttons[6]?.value ?? 0;
  for (const [idxStr, code] of Object.entries(MAP)) {
    const idx = Number(idxStr);
    const down = !!gp.buttons[idx]?.pressed;
    if (down !== !!prev[idx]) {
      prev[idx] = down;
      send(down ? "keydown" : "keyup", code);
    }
  }
}

/** Short rumble on supported controllers. */
export function rumble(strength = 0.6, ms = 180) {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return;
  const gp = Array.from(navigator.getGamepads()).find((g) => g && g.connected) as (Gamepad & { vibrationActuator?: { playEffect: (t: string, o: object) => Promise<unknown> } }) | undefined;
  gp?.vibrationActuator?.playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.7 }).catch(() => {});
}

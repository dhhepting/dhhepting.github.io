// state.mjs -- everything the interface can change, in one plain object.  DOM-free.
//
// Each fly-by option (1, 2, 3) has its OWN settings for the flight path, the light and the
// shading, as the assignment asks: switching option switches the whole set, and the control
// panel (ui.mjs) always shows the set of the option that is active ("cur.*" paths).
//
// New code for Assignment 3; the idea of one state object driven by a table of controls is
// taken from the Assignment 2 framework (state.mjs / ui.mjs, course-provided).

export const MODE_NAMES = {
  1: 'Fly-by 1: straight line (light follows the camera)',
  2: 'Fly-by 2: circular spiral (light is stationary)',
  3: 'Fly-by 3: manual (you are at the controls)',
};

const shading = () => ({
  interp: 'phong',          // 'flat' | 'gouraud' | 'phong'
  specularModel: 'blinn',   // 'blinn' | 'phong'
  shininess: 1.0,           // multiplies every material's shininess exponent
});

export function createState() {
  return {
    mode: 1,
    paused: false,
    time: { 1: 0, 2: 0 },   // seconds flown on each autopilot

    projection: { type: 'perspective', fovy: 60, size: 6, near: 0.3, far: 200 },

    scene: { animateHinges: true, hingeAngle: 90, hingeRate: 0.2, showLightMarker: true },

    // The pose used in manual mode (not a slider except roll).
    manual: { position: [0, 5, 30], pitch: -5, yaw: 0, roll: 0 },

    modes: {
      // ---- 1: straight line; the light is attached to the camera ----
      1: {
        flight: { speed: 8, height: 5, lateral: 0, zStart: 45, zEnd: -45, pitch: -8 },
        light: {
          follow: true,                       // fixed for this option
          offset: [0.8, 0.6, -1.5],           // eye space: +x right, +y up, -z forward
          position: [10, 14, 10],             // (unused while following)
          colour: '#fff1d6', ambient: 0.25, diffuse: 1.0, specular: 0.9,
          attenuation: 0.03, quadratic: 0.003,
        },
        shading: shading(),
      },
      // ---- 2: circular spiral; the light is stationary in the world ----
      2: {
        flight: { angularSpeed: 20, startRadius: 34, endRadius: 9, startHeight: 17, endHeight: 4.5, duration: 30, targetY: 2 },
        light: {
          follow: false,                      // fixed for this option
          offset: [0, 1, -2],
          position: [12, 16, 12],
          colour: '#ffe2a8', ambient: 0.22, diffuse: 1.1, specular: 1.0,
          attenuation: 0.0, quadratic: 0.0004,
        },
        shading: shading(),
      },
      // ---- 3: manual; the light can do either ----
      3: {
        flight: { moveSpeed: 10, turnSpeed: 80, mouseSensitivity: 0.25 },
        light: {
          follow: true,                       // selectable in this option
          offset: [0.8, 0.6, -1.5],
          position: [0, 12, 0],
          colour: '#ffffff', ambient: 0.25, diffuse: 1.0, specular: 0.9,
          attenuation: 0.02, quadratic: 0.002,
        },
        shading: shading(),
      },
    },
  };
}

// Settings of the option that is active now.
export const current = state => state.modes[state.mode];

// Does the light ride with the camera?  Option 1: always.  Option 2: never.  Option 3: the user's choice.
export function lightFollowsCamera(state) {
  if (state.mode === 1) return true;
  if (state.mode === 2) return false;
  return state.modes[3].light.follow;
}

export const INTERP_CODE = { flat: 0, gouraud: 1, phong: 2 };

// '#rrggbb' -> [r, g, b] in 0..1
export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

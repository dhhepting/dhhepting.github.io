// main.mjs -- the controller: owns the DOM, the input, the animation loop and the WebGL context.
// Dependencies point one way: main -> state / ui / camera / scene / renderer (none of those
// except ui.mjs touch the DOM; only renderer.mjs calls WebGL).
//
// Each frame:
//   1. advance the autopilot clock (options 1 and 2) or the manual camera (option 3)
//   2. ask camera.mjs for V and P (built with the Assignment 2 functions)
//   3. place the light (attached to the camera, or fixed in the world)
//   4. ask scene.mjs for the list of things to draw, and hand everything to the renderer
//
// WebGL2 functions used directly here: canvas.getContext('webgl2') (create the context) and
// requestAnimationFrame (call frame() before each repaint).  All other GL calls are in
// renderer.mjs, where each one is explained.
//
// SOURCES: the loop structure (requestAnimationFrame with a clamped dt, resizing the drawing
// buffer to the displayed size with devicePixelRatio, pointer-capture dragging to orbit) follows
// the course-provided hinged-cubes main.mjs and Assignment 2's main.mjs.  The input handling,
// light placement and HUD are new for Assignment 3.

import { mult, translate } from '../../../common/MV.mjs';
import { scaleMatrix } from '../model-view-projection/matrixUtil.mjs';
import { createState, current, lightFollowsCamera, INTERP_CODE, hexToRgb, MODE_NAMES } from './state.mjs';
import { buildPanel, syncControls } from './ui.mjs';
import { FlyRenderer } from './renderer.mjs';
import { createScene } from './scene.mjs';
import { Camera } from './camera.mjs';
import { stepManual, mouseLook } from './flight.mjs';

const canvas = document.getElementById('gl-canvas');
const hud = document.getElementById('hud');
const gl = canvas.getContext('webgl2');   // WebGL2 context; null if the browser lacks support
if (!gl) {
  document.getElementById('error').textContent = 'This browser does not support WebGL2.';
  throw new Error('WebGL2 not available');
}

const state = createState();
const initialManual = structuredClone(state.manual);
const camera = new Camera();
const scene = createScene();
const renderer = new FlyRenderer(gl);

// ---- control panel -----------------------------------------------------------------
let previousMode = state.mode;

const actions = {
  restart: () => { state.time[state.mode] = 0; },
  levelRoll: () => { state.manual.roll = 0; },
  resetManual: () => { Object.assign(state.manual, structuredClone(initialManual)); },
};

function onPanelChange() {
  if (state.mode !== previousMode) {
    // Going from an autopilot to manual flight: start from where the camera is, looking the same way.
    if (state.mode === 3) camera.startManualFromHere(state.manual);
    previousMode = state.mode;
  }
  syncControls(state);
}
buildPanel(document.getElementById('panel'), state, onPanelChange, actions);

// ---- keyboard and mouse (manual flight, option 3) ------------------------------------
const keys = new Set();
const handled = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
window.addEventListener('keydown', event => {
  if (event.target.closest('input, select, textarea, button')) return;   // let the controls keep their own keys
  if (!handled.has(event.code)) return;
  keys.add(event.code);
  if (state.mode === 3) event.preventDefault();
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

const held = code => (keys.has(code) ? 1 : 0);
const readInput = () => ({
  forward: held('KeyW') - held('KeyS'),
  strafe: held('KeyD') - held('KeyA'),
  rise: held('KeyE') - held('KeyQ'),
  yawRate: held('ArrowLeft') - held('ArrowRight'),      // positive yaw turns left
  pitchRate: held('ArrowUp') - held('ArrowDown'),
});

let dragging = false;
canvas.addEventListener('pointerdown', event => {
  canvas.focus();
  dragging = true;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (dragging && state.mode === 3) mouseLook(state.manual, event.movementX, event.movementY, state.modes[3].flight.mouseSensitivity);
});
const endDrag = () => { dragging = false; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// ---- drawing --------------------------------------------------------------------------
function fitCanvas() {
  const scale = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * scale));
  const h = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

// Point (x,y,z) in world space -> eye space: the first three entries of V * (x,y,z,1).
const toEye = (V, p) => [0, 1, 2].map(r => V[r][0] * p[0] + V[r][1] * p[1] + V[r][2] * p[2] + V[r][3]);
const fmt = v => v.map(x => x.toFixed(1)).join(', ');

let previousTime = performance.now();
let hudText = '';

function frame(now) {
  const dt = Math.min((now - previousTime) / 1000, 0.1);
  previousTime = now;

  // 1. move the camera
  if (state.mode === 3) stepManual(state.manual, readInput(), state.modes[3].flight, dt);
  else if (!state.paused) state.time[state.mode] += dt;

  fitCanvas();

  // 2. V and P
  const view = camera.viewMatrix(state);
  const projection = camera.projectionMatrix(state, canvas.width / canvas.height);

  // 3. the light.  Lighting is computed in eye space, so:
  //    * attached to the camera: its eye-space position is the fixed offset;
  //    * stationary: transform its world position by V every frame.
  const cur = current(state);
  const L = cur.light;
  const follows = lightFollowsCamera(state);
  const colour = hexToRgb(L.colour);
  const light = {
    posEye: follows ? [...L.offset] : toEye(view, L.position),
    colour, ambient: L.ambient, diffuse: L.diffuse, specular: L.specular,
    attenLinear: L.attenuation, attenQuad: L.quadratic,
  };

  // 4. what to draw
  const items = scene.build(now / 1000, state.scene);
  if (state.scene.showLightMarker) {
    items.push({
      mesh: scene.markerMesh, unlit: true, unlitColour: colour,
      eyeSpace: follows,   // an attached light is placed directly in eye space
      model: follows ? mult(translate(...L.offset), scaleMatrix(0.08, 0.08, 0.08)) : mult(translate(...L.position), scaleMatrix(0.5, 0.5, 0.5)),
    });
  }

  renderer.render({
    clear: [0.08, 0.1, 0.16],
    view, projection, light,
    shading: { interp: INTERP_CODE[cur.shading.interp], blinn: cur.shading.specularModel === 'blinn', shininessScale: cur.shading.shininess },
    items,
  });

  // heads-up text
  const text = [
    MODE_NAMES[state.mode],
    `camera at (${fmt(camera.eye)})${state.mode === 3 ? `   pitch ${state.manual.pitch.toFixed(0)}  yaw ${state.manual.yaw.toFixed(0)}  roll ${state.manual.roll.toFixed(0)}` : ''}`,
    `light: ${follows ? 'moves with the camera' : `stationary at (${fmt(L.position)})`}   shading: ${cur.shading.interp}, ${cur.shading.specularModel === 'blinn' ? 'Blinn-Phong' : 'Phong'} highlights`,
    camera.warning,
  ].filter(Boolean).join('\n');
  if (text !== hudText) { hudText = text; hud.textContent = text; }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

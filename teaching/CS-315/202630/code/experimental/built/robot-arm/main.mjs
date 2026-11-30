/**
 * main.mjs  (controller)
 *
 * Wires the page's sliders, animation panel and camera buttons to the model
 * (robot-arm-model.mjs) and the three.js view (robot-arm-view.mjs).
 *
 * Every angle change, from a slider or from the animation, goes through
 * moveJoint(), which stops at the last collision-free pose.
 */

import { RobotView } from './robot-arm-view.mjs';
import { moveJoint, jointRange, ANIMATIONS, MAX_RATE } from './robot-arm-model.mjs';

const $ = (id) => document.getElementById(id);

const JOINT_NAMES = ['Body', 'Lower arm', 'Upper arm'];
const OBSTACLES = { base: 'the base', floor: 'the floor', self: 'itself' };

// ---------------------------------------------------------------------------
// State and elements
// ---------------------------------------------------------------------------

const angles = [0, 0, 0]; // [body, lower arm, upper arm] in degrees
const anim = { on: false, mode: 'wave', speed: 1, time: 0 };

const sliders = [$('slider1'), $('slider2'), $('slider3')];
const readouts = [$('out1'), $('out2'), $('out3')];
const rangeNotes = [$('range1'), $('range2'), $('range3')];
const statusEl = $('status');
const animButton = $('anim-toggle');

const fmt = (deg) => `${Math.round(deg)}°`.replace('-', '−');

let view;
try {
  view = new RobotView($('gl-canvas'));
} catch (err) {
  statusEl.textContent = "WebGL 2.0 isn't available in this browser.";
  throw err;
}
$('info').textContent = `three.js r${view.revision} · ${view.isWebGL2 ? 'WebGL2' : 'WebGL (not 2.0!)'}`;

// ---------------------------------------------------------------------------
// UI sync
// ---------------------------------------------------------------------------

let statusUntil = 0;
const IDLE_MESSAGE = 'Drag a slider, or press Animate.';

function showBlocked(joint, reason) {
  statusEl.textContent = `${JOINT_NAMES[joint]} stopped: it would hit ${OBSTACLES[reason]}.`;
  statusEl.classList.add('blocked');
  statusUntil = performance.now() + 1600;
}

function syncSliders() {
  angles.forEach((a, j) => {
    const v = Math.round(a);
    if (Number(sliders[j].value) !== v) sliders[j].value = v;
    readouts[j].textContent = fmt(a);
  });
}

/** Paint each slider's collision-free band, given where the other joints are now. */
function updateRanges() {
  for (let j = 1; j <= 2; j++) {
    const [lo, hi] = jointRange(angles, j);
    // a bound at the slider's own end is pushed off-scale so the band runs flush to the edge
    sliders[j].style.setProperty('--lo', lo <= -180 ? -1 : (lo + 180) / 360);
    sliders[j].style.setProperty('--hi', hi >= 180 ? 2 : (hi + 180) / 360);
    rangeNotes[j].textContent = `free: ${fmt(lo)} … ${fmt(hi)}`;
  }
  rangeNotes[0].textContent = 'free: any angle';
}

// ---------------------------------------------------------------------------
// Sliders
// ---------------------------------------------------------------------------

sliders.forEach((slider, j) => {
  slider.addEventListener('input', () => {
    setAnimating(false); // touching a slider takes over from the animation
    const blocked = moveJoint(angles, j, Number(slider.value));
    if (blocked) showBlocked(j, blocked);
    syncSliders(); // snaps the thumb back if the move was cut short
    updateRanges();
  });
});

// ---------------------------------------------------------------------------
// Animation panel
// ---------------------------------------------------------------------------

function setAnimating(on) {
  anim.on = on;
  animButton.setAttribute('aria-pressed', String(on));
  animButton.textContent = on ? '❚❚ Pause' : '▶ Animate';
}

animButton.addEventListener('click', () => setAnimating(!anim.on));

$('anim-mode').addEventListener('change', (event) => {
  anim.mode = event.target.value;
  anim.time = 0;
});

$('anim-speed').addEventListener('input', (event) => {
  anim.speed = Number(event.target.value);
  $('speed-out').textContent = `${anim.speed}×`;
});

// ---------------------------------------------------------------------------
// Camera panel
// ---------------------------------------------------------------------------

$('cam-auto').addEventListener('change', (event) => {
  view.autoRotate = event.target.checked;
});
for (const name of ['home', 'front', 'side', 'top']) {
  $(`cam-${name}`).addEventListener('click', () => view.setView(name));
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

function resize() {
  view.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let lastRangeUpdate = 0;

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (anim.on) {
    anim.time += dt * anim.speed;
    const target = ANIMATIONS[anim.mode](anim.time);
    for (let j = 0; j < 3; j++) {
      const blocked = moveJoint(angles, j, target[j], MAX_RATE * dt);
      if (blocked) showBlocked(j, blocked);
    }
    syncSliders();
    if (now - lastRangeUpdate > 100) { // the free-range bands don't need 60 Hz
      updateRanges();
      lastRangeUpdate = now;
    }
  }

  if (statusUntil && now > statusUntil) {
    statusUntil = 0;
    statusEl.textContent = IDLE_MESSAGE;
    statusEl.classList.remove('blocked');
  }

  view.setAngles(...angles);
  view.render(dt);
  requestAnimationFrame(frame);
}

statusEl.textContent = IDLE_MESSAGE;
syncSliders();
updateRanges();
requestAnimationFrame(frame);

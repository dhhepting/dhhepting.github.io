// ui.mjs -- the control panel.  One table (GROUPS) describes every control; buildPanel()
// makes the DOM from it and syncControls() keeps it in step with the state object.
// To add a control, add a line to GROUPS.
//
// Paths such as 'cur.light.ambient' mean "the light.ambient setting of the fly-by option that
// is active right now", so the same slider edits the settings of option 1, 2 or 3 depending
// on which one you have selected -- each option keeps its own values.
//
// SOURCES: the table-driven design (GROUPS, buildPanel, syncControls, the `when` predicates and
// the range/checkbox/choice controls) is from the Assignment 2 framework's ui.mjs
// (course-provided).  I added the 'cur.' paths, the colour, button and note controls,
// and all the groups below.

import { lightFollowsCamera, MODE_NAMES } from './state.mjs';

const xyz = (path, name, min, max, step, when) =>
  ['x', 'y', 'z'].map((axis, i) => ({ type: 'range', path: `${path}.${i}`, label: `${name} ${axis}`, min, max, step, when }));

const mode = n => s => s.mode === n;
const follows = s => lightFollowsCamera(s);
const stationary = s => !lightFollowsCamera(s);
const projection = type => s => s.projection.type === type;
const autopilot = s => s.mode !== 3;

export const GROUPS = [
  { title: 'Fly-by option', controls: [
    { type: 'choice', path: 'mode', number: true, options: [[1, MODE_NAMES[1]], [2, MODE_NAMES[2]], [3, MODE_NAMES[3]]] },
    { type: 'checkbox', path: 'paused', label: 'Pause the autopilot', when: autopilot },
    { type: 'button', label: 'Restart the fly-by', action: 'restart', when: autopilot },
  ] },

  // ---- flight parameters: one group per option ----
  { title: 'Straight-line path', when: mode(1), controls: [
    { type: 'range', path: 'cur.flight.speed', label: 'speed (units/s)', min: 1, max: 30, step: 0.5 },
    { type: 'range', path: 'cur.flight.height', label: 'height', min: 0.8, max: 20, step: 0.1 },
    { type: 'range', path: 'cur.flight.lateral', label: 'sideways offset', min: -5, max: 5, step: 0.1 },
    { type: 'range', path: 'cur.flight.zStart', label: 'start z', min: -50, max: 50, step: 1 },
    { type: 'range', path: 'cur.flight.zEnd', label: 'end z', min: -50, max: 50, step: 1 },
    { type: 'range', path: 'cur.flight.pitch', label: 'look up/down (deg)', min: -45, max: 45, step: 1 },
  ] },
  { title: 'Circular spiral path', when: mode(2), controls: [
    { type: 'range', path: 'cur.flight.angularSpeed', label: 'orbit speed (deg/s)', min: -90, max: 90, step: 1 },
    { type: 'range', path: 'cur.flight.startRadius', label: 'outer radius', min: 3, max: 45, step: 0.5 },
    { type: 'range', path: 'cur.flight.endRadius', label: 'inner radius', min: 3, max: 45, step: 0.5 },
    { type: 'range', path: 'cur.flight.startHeight', label: 'height at outer radius', min: 1, max: 40, step: 0.5 },
    { type: 'range', path: 'cur.flight.endHeight', label: 'height at inner radius', min: 1, max: 40, step: 0.5 },
    { type: 'range', path: 'cur.flight.duration', label: 'seconds, outer to inner', min: 5, max: 120, step: 1 },
    { type: 'range', path: 'cur.flight.targetY', label: 'look-at height', min: 0, max: 8, step: 0.1 },
  ] },
  { title: 'Manual controls', when: mode(3), controls: [
    { type: 'note', text: 'Click the picture first. W/S fly forward/back, A/D strafe, Q/E down/up, arrow keys turn, or drag the mouse to look.' },
    { type: 'range', path: 'cur.flight.moveSpeed', label: 'move speed', min: 1, max: 40, step: 0.5 },
    { type: 'range', path: 'cur.flight.turnSpeed', label: 'key turn speed (deg/s)', min: 10, max: 240, step: 5 },
    { type: 'range', path: 'cur.flight.mouseSensitivity', label: 'mouse sensitivity', min: 0.05, max: 1, step: 0.05 },
    { type: 'range', path: 'manual.roll', label: 'roll (deg)', min: -90, max: 90, step: 1 },
    { type: 'button', label: 'Level the horizon', action: 'levelRoll' },
    { type: 'button', label: 'Back to start position', action: 'resetManual' },
  ] },

  // ---- the light ----
  { title: 'Light', controls: [
    { type: 'note', text: s => (s.mode === 1
      ? 'In this option the light is attached to the camera and moves with it.'
      : s.mode === 2 ? 'In this option the light is stationary in the world.' : '') },
    { type: 'checkbox', path: 'cur.light.follow', label: 'Light follows the camera', when: mode(3) },
    ...xyz('cur.light.offset', 'offset from camera', -4, 4, 0.1, follows),
    ...xyz('cur.light.position', 'world position', -40, 40, 0.5, stationary),
    { type: 'color', path: 'cur.light.colour', label: 'light colour' },
    { type: 'range', path: 'cur.light.ambient', label: 'ambient', min: 0, max: 1, step: 0.01 },
    { type: 'range', path: 'cur.light.diffuse', label: 'diffuse', min: 0, max: 2, step: 0.01 },
    { type: 'range', path: 'cur.light.specular', label: 'specular', min: 0, max: 2, step: 0.01 },
    { type: 'range', path: 'cur.light.attenuation', label: 'attenuation (linear)', min: 0, max: 0.3, step: 0.001 },
    { type: 'range', path: 'cur.light.quadratic', label: 'attenuation (quadratic)', min: 0, max: 0.05, step: 0.0005 },
  ] },

  // ---- shading ----
  { title: 'Shading', controls: [
    { type: 'choice', path: 'cur.shading.interp', options: [['flat', 'Flat'], ['gouraud', 'Gouraud (per vertex)'], ['phong', 'Phong (per pixel)']] },
    { type: 'choice', path: 'cur.shading.specularModel', options: [['blinn', 'Blinn-Phong (N.H)'], ['phong', 'Phong (R.V)']] },
    { type: 'range', path: 'cur.shading.shininess', label: 'shininess scale', min: 0.1, max: 4, step: 0.05 },
  ] },

  // ---- projection and scene ----
  { title: 'Projection', controls: [
    { type: 'choice', path: 'projection.type', options: [['perspective', 'Perspective'], ['parallel', 'Parallel']] },
    { type: 'range', path: 'projection.fovy', label: 'field of view', min: 20, max: 120, step: 1, when: projection('perspective') },
    { type: 'range', path: 'projection.size', label: 'half height', min: 1, max: 30, step: 0.5, when: projection('parallel') },
    { type: 'range', path: 'projection.near', label: 'near', min: 0.1, max: 5, step: 0.1 },
    { type: 'range', path: 'projection.far', label: 'far', min: 20, max: 300, step: 5 },
  ] },
  { title: 'Scene', controls: [
    { type: 'checkbox', path: 'scene.animateHinges', label: 'Swing the hinged cubes' },
    { type: 'range', path: 'scene.hingeRate', label: 'swing rate (cycles/s)', min: 0.02, max: 1, step: 0.01, when: s => s.scene.animateHinges },
    { type: 'range', path: 'scene.hingeAngle', label: 'hinge angle (deg)', min: 0, max: 180, step: 0.5, when: s => !s.scene.animateHinges },
    { type: 'checkbox', path: 'scene.showLightMarker', label: 'Show the light as a small ball' },
  ] },
];

// 'cur.' is shorthand for state.modes[state.mode].
function locate(state, path) {
  const keys = path.split('.');
  let object = state;
  if (keys[0] === 'cur') { object = state.modes[state.mode]; keys.shift(); }
  const last = keys.pop();
  for (const key of keys) object = object[key];
  return [object, last];
}
export const getPath = (state, path) => { const [o, k] = locate(state, path); return o[k]; };
const setPath = (state, path, value) => { const [o, k] = locate(state, path); o[k] = value; };
const decimals = step => (String(step).split('.')[1] || '').length;

const bindings = [];
const sections = [];

// actions = { restart(), levelRoll(), resetManual() } supplied by main.mjs for the buttons.
export function buildPanel(root, state, onChange, actions) {
  for (const group of GROUPS) {
    const section = document.createElement('section');
    section.className = 'group';
    const heading = document.createElement('h2');
    heading.textContent = group.title;
    section.append(heading);
    sections.push({ element: section, group });

    for (const control of group.controls) {
      const row = document.createElement(control.type === 'choice' || control.type === 'note' ? 'div' : 'label');
      row.className = `control ${control.type}`;
      const binding = { control, row, group, path: control.path };

      if (control.type === 'range') {
        const name = document.createElement('span');
        name.textContent = control.label;
        const input = Object.assign(document.createElement('input'), { type: 'range', min: control.min, max: control.max, step: control.step });
        const output = document.createElement('output');
        input.addEventListener('input', () => { setPath(state, control.path, Number(input.value)); onChange(); });
        row.append(name, input, output);
        Object.assign(binding, { input, output, places: decimals(control.step) });
      } else if (control.type === 'checkbox') {
        const input = Object.assign(document.createElement('input'), { type: 'checkbox' });
        input.addEventListener('change', () => { setPath(state, control.path, input.checked); onChange(); });
        row.append(input, document.createTextNode(` ${control.label}`));
        binding.input = input;
      } else if (control.type === 'color') {
        const name = document.createElement('span');
        name.textContent = control.label;
        const input = Object.assign(document.createElement('input'), { type: 'color' });
        input.addEventListener('input', () => { setPath(state, control.path, input.value); onChange(); });
        row.append(name, input);
        binding.input = input;
      } else if (control.type === 'choice') {
        binding.radios = control.options.map(([value, text]) => {
          const option = document.createElement('label');
          const radio = Object.assign(document.createElement('input'), { type: 'radio', name: control.path, value });
          radio.addEventListener('change', () => { setPath(state, control.path, control.number ? Number(value) : value); onChange(); });
          option.append(radio, document.createTextNode(` ${text}`));
          row.append(option);
          return radio;
        });
      } else if (control.type === 'button') {
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: control.label });
        button.addEventListener('click', () => { actions[control.action](); onChange(); });
        row.append(button);
      } else if (control.type === 'note') {
        binding.note = row;
      }
      section.append(row);
      bindings.push(binding);
    }
    root.append(section);
  }
  syncControls(state);
}

// Copy the state into the controls and show only the controls that apply to the current option.
export function syncControls(state) {
  for (const { element, group } of sections) element.hidden = group.when ? !group.when(state) : false;
  for (const b of bindings) {
    // A control is shown only if its group and its own `when` allow it.  Hidden controls are not
    // read: they may belong to another option's settings, which do not exist for this one.
    const visible = (b.group.when ? b.group.when(state) : true) && (b.control.when ? b.control.when(state) : true);
    if (b.control.type === 'note') {
      const text = typeof b.control.text === 'function' ? b.control.text(state) : b.control.text;
      b.row.textContent = text;
      b.row.hidden = !visible || !text;
      continue;
    }
    b.row.hidden = !visible;
    if (!visible || b.control.type === 'button') continue;
    const value = getPath(state, b.path);
    if (b.control.type === 'range') {
      b.input.value = value;
      b.output.textContent = Number(value).toFixed(b.places);
    } else if (b.control.type === 'checkbox') {
      b.input.checked = value;
    } else if (b.control.type === 'color') {
      b.input.value = value;
    } else {
      for (const radio of b.radios) radio.checked = radio.value === String(value);
    }
  }
}

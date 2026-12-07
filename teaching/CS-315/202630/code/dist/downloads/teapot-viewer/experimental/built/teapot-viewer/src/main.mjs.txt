// Teapot viewer controller: owns the UI, camera and render loop.
// Combines teapot1-7 + teapotInstance1-2 into one program with a model switcher.
//
// URL parameters (all optional, handy for bookmarks and tests):
//   model=bezier|obj|gltf  shading=wire|hidden|flat|gouraud|phong|toon1|toon2|normals|check
//   layout=single|pair|grid  projection=ortho|perspective  rotate=0|1  axis=x|y|z
//   method=evaluate|subdivide  n=1..32  fix=0|1  overlay=0|1  tint=0|1

import { TeapotRenderer, MODE } from './renderer.mjs';
import { buildBezierTeapot, MAX_DIVISIONS } from './bezier-teapot.mjs';
import { loadObj } from './obj-loader.mjs';
import { loadGltf } from './gltf-loader.mjs';
import { normalizeMesh, auditWinding, meshStats } from './mesh.mjs';
import { multiply, translation, rotation, ortho, perspective } from './math.mjs';

const MODELS = {
  bezier: { label: 'Bezier patches (Newell, 32 patches)', up: 'z' },
  obj: { label: 'OBJ (Yuksel 2026, 35,634 triangles)', up: 'y', url: new URL('../models/utah-teapot.obj', import.meta.url), load: loadObj },
  // This glTF stores the teapot Z-up (height is along z), unlike the glTF convention of Y-up.
  gltf: { label: 'glTF (Yuksel 2026, indexed triangles)', up: 'z', url: new URL('../models/utah-teapot.gltf', import.meta.url), load: loadGltf },
};

const SHADINGS = {
  wire: { kind: 'wire' },                                    // teapot1-3
  hidden: { kind: 'hidden' },
  flat: { kind: 'solid', mode: MODE.FLAT },                  // teapot5
  gouraud: { kind: 'solid', mode: MODE.GOURAUD },            // teapot4
  phong: { kind: 'solid', mode: MODE.PHONG },
  toon1: { kind: 'solid', mode: MODE.TOON, toon: { dark: [0, 0, 1], lit: [1, 1, 0] } },  // teapot6
  toon2: { kind: 'solid', mode: MODE.TOON, toon: { dark: [1, 1, 0], lit: [1, 0, 0] } },  // teapot7
  normals: { kind: 'solid', mode: MODE.NORMALS },
  check: { kind: 'solid', mode: MODE.CHECK },
};

const LAYOUTS = {
  single: [1, 1, 1],
  pair: [2, 1, 1],     // teapotInstance1: two teapots
  grid: [3, 3, 3],     // teapotInstance2: 3 x 3 x 3
};
const SPACING = 2.3;   // distance between instance centres; models are normalised to radius 1
const AXES = ['x', 'y', 'z'];

const $ = (id) => document.getElementById(id);
const pick = (value, table, fallback) => (value !== null && value in table ? value : fallback);

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

function initialState() {
  const q = new URLSearchParams(location.search);
  const num = (k, d, lo, hi) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : d; };
  return {
    model: pick(q.get('model'), MODELS, 'bezier'),
    shading: pick(q.get('shading'), SHADINGS, 'phong'),
    layout: pick(q.get('layout'), LAYOUTS, 'single'),
    projection: q.get('projection') === 'perspective' ? 'perspective' : 'ortho',
    method: q.get('method') === 'subdivide' ? 'subdivide' : 'evaluate',
    divisions: Math.round(num('n', 8, 1, MAX_DIVISIONS)),
    fixCusps: q.get('fix') !== '0',
    overlay: q.get('overlay') === '1',
    tint: q.get('tint') === '1',
    rotating: q.get('rotate') !== '0',
    axis: Math.max(0, AXES.indexOf(q.get('axis') ?? 'y')),
    theta: [num('rx', 20, -360, 360), num('ry', -25, -360, 360), num('rz', 0, -360, 360)],
    zoom: 1,
  };
}

function cameraMatrices(state) {
  const dims = LAYOUTS[state.layout];
  // radius of a sphere around all instances (each model has radius 1 after normalisation)
  const sceneRadius = Math.hypot(...dims.map((n) => ((n - 1) / 2) * SPACING + 1)) * 1.05;
  let projection, dist;
  if (state.projection === 'ortho') {
    dist = sceneRadius * 3;
    const h = sceneRadius / state.zoom;
    projection = ortho(-h, h, -h, h, dist - sceneRadius * 2, dist + sceneRadius * 2);
  } else {
    const fov = 40;
    dist = sceneRadius / Math.sin((fov * Math.PI) / 360) / state.zoom;
    projection = perspective(fov, 1, Math.max(dist * 0.05, 0.01), dist + sceneRadius * 2);
  }
  // same order as the originals: Rx * Ry * Rz, then pull the scene back from the camera
  let modelView = translation(0, 0, -dist);
  modelView = multiply(modelView, rotation(state.theta[0], 'x'));
  modelView = multiply(modelView, rotation(state.theta[1], 'y'));
  modelView = multiply(modelView, rotation(state.theta[2], 'z'));
  return { modelView, projection };
}

async function main() {
  const status = $('status');
  const canvas = $('gl-canvas');
  const state = initialState();

  const [vs, fs] = await Promise.all([
    fetchText(new URL('../shaders/teapot.vert', import.meta.url)),
    fetchText(new URL('../shaders/teapot.frag', import.meta.url)),
  ]);
  const renderer = new TeapotRenderer(canvas, vs, fs);

  // ---- meshes ---------------------------------------------------------------------------------
  const cache = new Map();   // loaded models (the Bezier mesh is rebuilt whenever its options change)
  let meshToken = 0;         // ignore results of superseded async loads
  let currentMesh = null;

  function finish(raw, up, ms) {
    const mesh = normalizeMesh(raw, up);
    const reoriented = auditWinding(mesh, { fix: true });
    mesh.info = { ...mesh.info, reorientedTriangles: reoriented, buildMs: ms };
    return mesh;
  }

  async function buildCurrentMesh() {
    const spec = MODELS[state.model];
    const t0 = performance.now();
    if (state.model === 'bezier') {
      const raw = buildBezierTeapot({ divisions: state.divisions, method: state.method, fixCusps: state.fixCusps });
      return finish(raw, spec.up, performance.now() - t0);
    }
    if (!cache.has(state.model)) {
      status.textContent = `Loading ${spec.label}...`;
      const raw = await spec.load(spec.url);
      cache.set(state.model, finish(raw, spec.up, performance.now() - t0));
    }
    return cache.get(state.model);
  }

  async function refreshMesh() {
    const token = ++meshToken;
    try {
      const mesh = await buildCurrentMesh();
      if (token !== meshToken) return;
      currentMesh = mesh;
      renderer.setMesh(mesh);
      status.textContent = '';
      status.classList.remove('error');
      updateStats();
      dirty = true;
    } catch (err) {
      if (token !== meshToken) return;
      console.error(err);
      status.classList.add('error');
      status.textContent = `${err.message}\n(Open this page through a web server, not file://.)`;
    }
  }

  // ---- UI -----------------------------------------------------------------------------------
  let dirty = true;
  const fmt = (n) => n.toLocaleString('en-US');

  function updateStats() {
    if (!currentMesh) return;
    const s = meshStats(currentMesh), info = currentMesh.info;
    const inst = renderer.instanceCount;
    const lines = [
      `Model: ${MODELS[state.model].label}`,
      `Vertices ${fmt(s.vertices)}   Triangles ${fmt(s.triangles)}   Line segments ${fmt(s.wireSegments)}`,
      `Instances ${inst}  ->  ${fmt(s.triangles * inst)} triangles per frame`,
      `Non-finite normals: ${s.badNormals}`,
      `Triangles re-oriented to match normals: ${info.reorientedTriangles}`,
    ];
    if (state.model === 'bezier') {
      lines.push(`Tessellation: ${info.divisions} x ${info.divisions} per patch (${info.method}${info.depth !== null ? `, depth ${info.depth}` : ''})`);
      lines.push(`Pole-edge normal points: ${info.collapsedNormalPoints} in patches ${info.collapsedPatches.join(', ') || '-'}  [fix ${info.fixCusps ? 'on' : 'OFF'}]`);
    } else {
      lines.push(`Source: ${info.source}${info.quads !== undefined ? `, ${fmt(info.quads)} quads + ${fmt(info.triangles)} triangles` : ''}`);
    }
    lines.push(`Built in ${info.buildMs.toFixed(1)} ms`);
    $('stats').textContent = lines.join('\n');
  }

  function syncControls() {
    $('model').value = state.model;
    $('method').value = state.method;
    $('divisions').max = String(MAX_DIVISIONS);
    $('divisions').value = String(state.divisions);
    $('fix-cusps').checked = state.fixCusps;
    $('shading').value = state.shading;
    $('overlay').checked = state.overlay;
    $('layout').value = state.layout;
    $('tint').checked = state.tint;
    $('projection').value = state.projection;
    $('bezier-options').hidden = state.model !== 'bezier';
    const n = state.divisions;
    $('divisions-label').textContent = state.method === 'subdivide'
      ? `${2 ** Math.floor(Math.log2(n))} per edge (depth ${Math.floor(Math.log2(n))})`
      : `${n} per edge`;
    $('overlay').disabled = state.shading === 'wire' || state.shading === 'hidden';
    AXES.forEach((a, i) => $(`btn-${a}`).classList.toggle('active', state.axis === i));
    $('btn-toggle').classList.toggle('active', state.rotating);
  }

  function applyLayout() {
    renderer.setInstances({ dims: LAYOUTS[state.layout], spacing: SPACING });
    updateStats();
  }

  const on = (id, event, fn) => $(id).addEventListener(event, fn);
  on('model', 'change', (e) => { state.model = e.target.value; syncControls(); refreshMesh(); });
  on('method', 'change', (e) => { state.method = e.target.value; syncControls(); refreshMesh(); });
  on('divisions', 'input', (e) => { state.divisions = Number(e.target.value); syncControls(); refreshMesh(); });
  on('fix-cusps', 'change', (e) => { state.fixCusps = e.target.checked; refreshMesh(); });
  on('shading', 'change', (e) => { state.shading = e.target.value; syncControls(); dirty = true; });
  on('overlay', 'change', (e) => { state.overlay = e.target.checked; dirty = true; });
  on('layout', 'change', (e) => { state.layout = e.target.value; applyLayout(); dirty = true; });
  on('tint', 'change', (e) => { state.tint = e.target.checked; dirty = true; });
  on('projection', 'change', (e) => { state.projection = e.target.value; dirty = true; });
  AXES.forEach((a, i) => on(`btn-${a}`, 'click', () => { state.axis = i; state.rotating = true; syncControls(); }));
  on('btn-toggle', 'click', () => { state.rotating = !state.rotating; syncControls(); });
  on('btn-reset', 'click', () => { state.theta = [20, -25, 0]; state.zoom = 1; dirty = true; });

  // drag to rotate, wheel to zoom
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    state.theta[1] += (e.clientX - drag.x) * 0.5;
    state.theta[0] += (e.clientY - drag.y) * 0.5;
    drag = { x: e.clientX, y: e.clientY };
    dirty = true;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.zoom = Math.min(Math.max(state.zoom * Math.exp(-e.deltaY * 0.001), 0.3), 6);
    dirty = true;
  }, { passive: false });

  // ---- loop -----------------------------------------------------------------------------------
  function frame() {
    if (state.rotating) { state.theta[state.axis] = (state.theta[state.axis] + 0.5) % 360; dirty = true; }
    if (dirty && currentMesh) {
      dirty = false;
      const { modelView, projection } = cameraMatrices(state);
      const err = renderer.draw({ modelView, projection, shading: SHADINGS[state.shading], tint: state.tint });
      if (err !== 0) console.error(`WebGL error 0x${err.toString(16)}`);
      document.body.dataset.frames = String((Number(document.body.dataset.frames) || 0) + 1);
    }
    requestAnimationFrame(frame);
  }

  syncControls();
  applyLayout();
  await refreshMesh();
  document.body.dataset.ready = '1';
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  const status = document.getElementById('status');
  status.classList.add('error');
  status.textContent = `${err.message}\n(Open this page through a web server, not file://.)`;
});

// main.js
// Side-by-side comparison, driven by one shared line or circle:
//
//   LEFT  — Bresenham cells shaded by a selectable coverage method
//           (None = hard on/off, Wu, or Supersampling). Context is never
//           multisampled; all smoothing here is done by the algorithm.
//
//   RIGHT — the SAME hard Bresenham cells, rendered into a context whose
//           `antialias` attribute you toggle (true/false). This isolates what
//           context MSAA does to a cell rasterization: because the cells are
//           axis-aligned squares with no sloped silhouette, the answer is
//           "essentially nothing" — the point the pane is built to show.
//
// Both canvases print getContextAttributes().antialias so the granted value is
// visible.
import {
  bresenhamLine, bresenhamCircle,
  wuLine, wuCircle,
  supersampleLine, supersampleCircle,
} from './raster.js';
import { GridRenderer } from './renderer.js';

const CANVAS_CSS = 440;        // size of each canvas, CSS px
const HANDLE_GRAB_PX = 16;     // pointer grab radius for a handle, CSS px

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cellCentre = (c) => [c[0] + 0.5, c[1] + 0.5];

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

function init() {
  const dpr = window.devicePixelRatio || 1;

  function setupCanvas(id, antialias) {
    const canvas = document.getElementById(id);
    const gl = canvas.getContext('webgl2', { antialias });
    if (!gl) return null;
    canvas.style.width = `${CANVAS_CSS}px`;
    canvas.style.height = `${CANVAS_CSS}px`;
    canvas.width = Math.round(CANVAS_CSS * dpr);
    canvas.height = Math.round(CANVAS_CSS * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const renderer = new GridRenderer(gl);
    renderer.handleSize = 12 * dpr;
    return { canvas, gl, renderer };
  }

  const state = {
    N: 24,
    mode: 'line',                 // 'line' | 'circle'
    fill: [0, 0, 0],
    leftMethod: 'none',           // 'none' | 'wu' | 'supersample'
    samples: 4,
    rightAA: true,                // context antialias on the right canvas
    showIdeal: false,
    line: { p0: [3, 3], p1: [20, 15] },
    circle: { center: [12, 12], radius: 8 },
    pending: null,
  };

  const left = setupCanvas('glLeft', false);   // left context never multisamples
  let right = null;                            // rebuilt when rightAA toggles
  let drag = null;                             // active drag handle id

  if (!left) {
    document.getElementById('hint').textContent = 'WebGL2 is not available in this browser.';
    return;
  }

  // ---------------------------------------------------------------- geometry
  function hardCells() {
    if (state.pending) return [state.pending];
    if (state.mode === 'line') {
      if (!state.line) return [];
      const { p0, p1 } = state.line;
      return bresenhamLine(p0[0], p0[1], p1[0], p1[1]);
    }
    if (!state.circle) return [];
    const { center, radius } = state.circle;
    return bresenhamCircle(center[0], center[1], radius);
  }

  function leftCells() {
    if (state.pending) return [state.pending];
    if (state.leftMethod === 'none') return hardCells();
    if (state.mode === 'line') {
      if (!state.line) return [];
      const { p0, p1 } = state.line;
      return state.leftMethod === 'supersample'
        ? supersampleLine(p0[0], p0[1], p1[0], p1[1], state.samples)
        : wuLine(p0[0], p0[1], p1[0], p1[1]);
    }
    if (!state.circle) return [];
    const { center, radius } = state.circle;
    return state.leftMethod === 'supersample'
      ? supersampleCircle(center[0], center[1], radius, state.samples)
      : wuCircle(center[0], center[1], radius);
  }

  function overlayGeometry() {
    if (!state.showIdeal || state.pending) return null;
    if (state.mode === 'line') {
      if (!state.line) return null;
      return { mode: WebGL2RenderingContext.LINES, verts: [...cellCentre(state.line.p0), ...cellCentre(state.line.p1)] };
    }
    if (!state.circle) return null;
    const { center, radius } = state.circle;
    const [gx, gy] = cellCentre(center);
    const verts = [];
    for (let s = 0; s < 128; s += 1) {
      const t = (s / 128) * Math.PI * 2;
      verts.push(gx + radius * Math.cos(t), gy + radius * Math.sin(t));
    }
    return { mode: WebGL2RenderingContext.LINE_LOOP, verts };
  }

  function currentHandles() {
    const h = [];
    if (state.mode === 'line' && state.line) {
      h.push({ id: 'line.p0', pos: cellCentre(state.line.p0) });
      h.push({ id: 'line.p1', pos: cellCentre(state.line.p1) });
    } else if (state.mode === 'circle' && state.circle) {
      const { center, radius } = state.circle;
      h.push({ id: 'circle.center', pos: cellCentre(center) });
      h.push({ id: 'circle.radius', pos: cellCentre([center[0] + radius, center[1]]) });
    }
    return h;
  }

  // ---------------------------------------------------------------- rendering
  function applyShared(r) {
    r.setResolution(state.N);
    r.setFillColor(state.fill);
    const overlay = overlayGeometry();
    if (overlay) r.setOverlay(overlay.verts, overlay.mode);
    else r.clearOverlay();
    if (state.pending) {
      r.clearHandles();
    } else {
      const verts = currentHandles().flatMap((hnd) => hnd.pos);
      if (verts.length) r.setHandles(verts);
      else r.clearHandles();
    }
  }

  function refresh() {
    applyShared(left.renderer);
    left.renderer.setCells(leftCells());
    left.renderer.render();

    if (right) {
      applyShared(right.renderer);
      right.renderer.setCells(hardCells());   // right is always hard Bresenham
      right.renderer.render();
    }
    updateLabels();
  }

  function updateContextReadout() {
    const la = left?.gl?.getContextAttributes().antialias;
    const ra = right?.gl?.getContextAttributes().antialias;
    const el = document.getElementById('ctxInfo');
    if (el) el.textContent = `getContextAttributes().antialias — left: ${la} · right: ${ra}`;
  }

  function updateLabels() {
    const leftNames = { none: 'Bresenham (no AA)', wu: 'Bresenham + Wu', supersample: 'Bresenham + supersampling' };
    document.getElementById('leftLabel').textContent = leftNames[state.leftMethod];
    document.getElementById('rightLabel').textContent =
      `Bresenham cells · context antialias: ${state.rightAA}`;
    document.getElementById('hint').textContent = state.pending
      ? (state.mode === 'line' ? 'Click the end point.' : 'Click a point on the circle to set the radius.')
      : 'Click a cell on either grid to place a shape, or drag the blue handles.';
  }

  // Right context must be recreated to change its `antialias` attribute, since
  // getContext ignores attributes once a context exists. Swap in a fresh canvas
  // node (which drops the old context), rebuild the renderer, re-wire pointers.
  function buildRight(antialias) {
    const old = document.getElementById('glRight');
    const fresh = old.cloneNode(false);
    old.replaceWith(fresh);
    right = setupCanvas('glRight', antialias);
    drag = null;
    if (right) attachPointer(right);
    updateContextReadout();
  }

  // ------------------------------------------------------------- interaction
  function pixelToCellF(canvas, evt) {
    const rect = canvas.getBoundingClientRect();
    const fx = (evt.clientX - rect.left) / rect.width;
    const fy = (evt.clientY - rect.top) / rect.height;
    return [fx * state.N, (1 - fy) * state.N];
  }

  function pixelToCell(canvas, evt) {
    const [fx, fy] = pixelToCellF(canvas, evt);
    return [clamp(Math.floor(fx), 0, state.N - 1), clamp(Math.floor(fy), 0, state.N - 1)];
  }

  function findHandleAt(fpos) {
    const grab = HANDLE_GRAB_PX / (CANVAS_CSS / state.N);
    let best = null;
    let bestDist = grab;
    for (const handle of currentHandles()) {
      const d = Math.hypot(handle.pos[0] - fpos[0], handle.pos[1] - fpos[1]);
      if (d <= bestDist) { bestDist = d; best = handle.id; }
    }
    return best;
  }

  function applyDrag(id, cell) {
    if (id === 'line.p0') state.line.p0 = cell;
    else if (id === 'line.p1') state.line.p1 = cell;
    else if (id === 'circle.center') state.circle.center = cell;
    else if (id === 'circle.radius') {
      const [cx, cy] = state.circle.center;
      state.circle.radius = Math.max(1, Math.round(Math.hypot(cell[0] - cx, cell[1] - cy)));
    }
  }

  function placeClick(cell) {
    if (!state.pending) {
      state.pending = cell;
    } else if (state.mode === 'line') {
      state.line = { p0: state.pending, p1: cell };
      state.pending = null;
    } else {
      const [cx, cy] = state.pending;
      state.circle = { center: state.pending, radius: Math.max(1, Math.round(Math.hypot(cell[0] - cx, cell[1] - cy))) };
      state.pending = null;
    }
  }

  function attachPointer(side) {
    const { canvas } = side;
    canvas.addEventListener('pointerdown', (e) => {
      const hit = findHandleAt(pixelToCellF(canvas, e));
      if (hit) {
        drag = hit;
        state.pending = null;
        canvas.setPointerCapture(e.pointerId);
        refresh();
      } else {
        drag = null;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      applyDrag(drag, pixelToCell(canvas, e));
      refresh();
    });
    canvas.addEventListener('pointerup', (e) => {
      if (drag) {
        drag = null;
        canvas.releasePointerCapture?.(e.pointerId);
      } else {
        placeClick(pixelToCell(canvas, e));
        refresh();
      }
    });
  }
  attachPointer(left);

  // ------------------------------------------------------------------ UI wiring
  const subInput = document.getElementById('subdivisions');
  const subLabel = document.getElementById('subLabel');
  const colorInput = document.getElementById('fill');
  const methodInput = document.getElementById('method');
  const samplesInput = document.getElementById('samples');
  const samplesLabel = document.getElementById('samplesLabel');
  const samplesRow = document.getElementById('samplesRow');
  const aaInput = document.getElementById('rightAA');
  const idealInput = document.getElementById('ideal');
  const clearButton = document.getElementById('clear');
  const modeInputs = [...document.querySelectorAll('input[name="mode"]')];

  function syncSamplesVisibility() {
    const on = state.leftMethod === 'supersample';
    samplesRow.style.opacity = on ? '1' : '0.4';
    samplesInput.disabled = !on;
  }

  subInput.addEventListener('input', () => {
    state.N = Number(subInput.value);
    subLabel.textContent = `${state.N} × ${state.N}`;
    const c = (p) => [clamp(p[0], 0, state.N - 1), clamp(p[1], 0, state.N - 1)];
    if (state.line) state.line = { p0: c(state.line.p0), p1: c(state.line.p1) };
    if (state.circle) {
      state.circle.center = c(state.circle.center);
      state.circle.radius = clamp(state.circle.radius, 1, state.N - 1);
    }
    state.pending = null;
    refresh();
  });

  colorInput.addEventListener('input', () => { state.fill = hexToRgb(colorInput.value); refresh(); });

  methodInput.addEventListener('change', () => {
    state.leftMethod = methodInput.value;
    syncSamplesVisibility();
    refresh();
  });

  samplesInput.addEventListener('input', () => {
    state.samples = Number(samplesInput.value);
    samplesLabel.textContent = `${state.samples} × ${state.samples}`;
    refresh();
  });

  aaInput.addEventListener('change', () => {
    state.rightAA = aaInput.checked;
    buildRight(state.rightAA);     // recreate the right context with the new attribute
    refresh();
  });

  idealInput.addEventListener('change', () => { state.showIdeal = idealInput.checked; refresh(); });

  clearButton.addEventListener('click', () => {
    state.line = null;
    state.circle = null;
    state.pending = null;
    refresh();
  });

  modeInputs.forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked) { state.mode = input.value; state.pending = null; refresh(); }
    });
  });

  // initial UI + first paint
  subInput.value = String(state.N);
  subLabel.textContent = `${state.N} × ${state.N}`;
  colorInput.value = '#000000';
  methodInput.value = state.leftMethod;
  samplesInput.value = String(state.samples);
  samplesLabel.textContent = `${state.samples} × ${state.samples}`;
  aaInput.checked = state.rightAA;
  idealInput.checked = state.showIdeal;
  syncSamplesVisibility();
  buildRight(state.rightAA);   // creates the right canvas + first readout
  refresh();
}

document.addEventListener('DOMContentLoaded', init);

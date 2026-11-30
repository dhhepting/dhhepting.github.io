// main.mjs
// Controller for a side-by-side comparison: a LEFT canvas with no antialiasing
// (hard Bresenham) and a RIGHT canvas antialiased by a selectable method.
// Both share one set of geometry (subdivisions, shape, endpoints, colour), so
// any change updates the two canvases together.
import {
  bresenhamLine, bresenhamCircle,
  wuLine, wuCircle,
  supersampleLine, supersampleCircle,
} from './raster.mjs';
import { GridRenderer } from './renderer.mjs';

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

  // One renderer per canvas. The right context requests hardware multisampling
  // so the MSAA method's filled stroke gets smoothed; the left never does.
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

  // The right context is multisampled ONLY for the MSAA method. MSAA applies to
  // the whole backbuffer and can't be scoped per draw, so leaving it on for the
  // coverage methods would stack a second AA technique (feathering cell edges,
  // grid lines, overlay). Matching the context to the method keeps exactly one
  // technique acting at a time. Switching across that boundary needs a fresh
  // context, so we swap in a new canvas node (getContext ignores attributes on
  // a context that already exists).
  const left = setupCanvas('glLeft', false);
  let right = null;
  let rightAA = null;
  let drag = null;   // active drag { side, id }; declared here so buildRight can reset it

  function updateContextReadout() {
    const la = left?.gl?.getContextAttributes().antialias;
    const ra = right?.gl?.getContextAttributes().antialias;
    const el = document.getElementById('ctxInfo');
    if (el) el.textContent = `getContextAttributes().antialias — left: ${la} · right: ${ra}`;
  }

  function buildRight(antialias) {
    const old = document.getElementById('glRight');
    const fresh = old.cloneNode(false);   // copies attributes, drops the context
    old.replaceWith(fresh);
    right = setupCanvas('glRight', antialias);
    rightAA = antialias;
    drag = null;
    if (right) attachPointer(right);
    updateContextReadout();
  }

  buildRight(false);   // initial method is Wu -> no context MSAA
  if (!left || !right) {
    document.getElementById('hint').textContent = 'WebGL2 is not available in this browser.';
    return;
  }

  const state = {
    N: 24,
    mode: 'line',                          // 'line' | 'circle'
    fill: [0, 0, 0],
    method: 'wu',                          // 'wu' | 'supersample' | 'msaa'
    samples: 4,
    showIdeal: false,
    line: { p0: [3, 3], p1: [20, 15] },
    circle: { center: [12, 12], radius: 8 },
    pending: null,
  };

  // ---------------------------------------------------- geometry / coverage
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

  function aaCells() {
    if (state.pending) return [state.pending];
    const line = state.line;
    const circ = state.circle;
    if (state.mode === 'line') {
      if (!line) return [];
      const { p0, p1 } = line;
      return state.method === 'supersample'
        ? supersampleLine(p0[0], p0[1], p1[0], p1[1], state.samples)
        : wuLine(p0[0], p0[1], p1[0], p1[1]);
    }
    if (!circ) return [];
    const { center, radius } = circ;
    return state.method === 'supersample'
      ? supersampleCircle(center[0], center[1], radius, state.samples)
      : wuCircle(center[0], center[1], radius);
  }

  // Filled 1-cell-wide stroke geometry for the hardware-MSAA method.
  function strokeGeometry() {
    if (state.pending) return null;
    if (state.mode === 'line') {
      if (!state.line) return null;
      const [ax, ay] = cellCentre(state.line.p0);
      const [bx, by] = cellCentre(state.line.p1);
      let dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 0.5;   // half of a 1-cell width
      const ny = (dx / len) * 0.5;
      return {
        mode: 'triangles',
        verts: [
          ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny,
          ax + nx, ay + ny, bx - nx, by - ny, ax - nx, ay - ny,
        ],
      };
    }
    if (!state.circle) return null;
    const { center, radius } = state.circle;
    const [ox, oy] = cellCentre(center);
    const ro = radius + 0.5;
    const ri = Math.max(0, radius - 0.5);
    const segments = 180;
    const verts = [];
    for (let s = 0; s <= segments; s += 1) {
      const t = (s / segments) * Math.PI * 2;
      const c = Math.cos(t), sn = Math.sin(t);
      verts.push(ox + ro * c, oy + ro * sn, ox + ri * c, oy + ri * sn);
    }
    return { mode: 'strip', verts };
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

  // -------------------------------------------------------------- rendering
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
    // left: hard Bresenham, never a stroke
    applyShared(left.renderer);
    left.renderer.setCells(hardCells());
    left.renderer.clearStroke();
    left.renderer.render();

    // right: selected method. 'msaa' and 'stroke' both draw the true shape as
    // filled geometry (no cells); they differ only in whether the context is
    // multisampled. 'wu' and 'supersample' shade cells by coverage.
    applyShared(right.renderer);
    const strokeMethod = state.method === 'msaa' || state.method === 'stroke';
    if (strokeMethod) {
      right.renderer.setCells([]);
      const stroke = strokeGeometry();
      if (stroke) right.renderer.setStroke(stroke.verts, stroke.mode);
      else right.renderer.clearStroke();
    } else {
      right.renderer.setCells(aaCells());
      right.renderer.clearStroke();
    }
    right.renderer.render();

    updateLabels();
  }

  function updateLabels() {
    const captions = {
      wu: 'Antialiased — Area coverage (Wu)',
      supersample: 'Antialiased — Supersampling',
      msaa: 'Antialiased — MSAA (hardware)',
      stroke: 'Geometry, no antialiasing',
    };
    document.getElementById('rightLabel').textContent = captions[state.method];
    document.getElementById('hint').textContent = state.pending
      ? (state.mode === 'line' ? 'Click the end point.' : 'Click a point on the circle to set the radius.')
      : 'Click a cell on either grid to place a shape, or drag the blue handles.';
  }

  // ------------------------------------------------------------ interaction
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

  // Both canvases accept clicks and drags; they edit the shared geometry.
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
  attachPointer(left);   // right is wired inside buildRight()

  // ---------------------------------------------------------------- UI wiring
  const subInput = document.getElementById('subdivisions');
  const subLabel = document.getElementById('subLabel');
  const colorInput = document.getElementById('fill');
  const methodInput = document.getElementById('method');
  const samplesInput = document.getElementById('samples');
  const samplesLabel = document.getElementById('samplesLabel');
  const samplesRow = document.getElementById('samplesRow');
  const idealInput = document.getElementById('ideal');
  const clearButton = document.getElementById('clear');
  const modeInputs = [...document.querySelectorAll('input[name="mode"]')];

  function syncSamplesVisibility() {
    samplesRow.style.opacity = state.method === 'supersample' ? '1' : '0.4';
    samplesInput.disabled = state.method !== 'supersample';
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
    state.method = methodInput.value;
    const wantAA = state.method === 'msaa';
    if (wantAA !== rightAA) buildRight(wantAA);   // recreate context only when AA need changes
    syncSamplesVisibility();
    refresh();
  });

  samplesInput.addEventListener('input', () => {
    state.samples = Number(samplesInput.value);
    samplesLabel.textContent = `${state.samples} × ${state.samples}`;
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
  methodInput.value = state.method;
  samplesInput.value = String(state.samples);
  samplesLabel.textContent = `${state.samples} × ${state.samples}`;
  idealInput.checked = state.showIdeal;
  syncSamplesVisibility();
  refresh();
}

document.addEventListener('DOMContentLoaded', init);
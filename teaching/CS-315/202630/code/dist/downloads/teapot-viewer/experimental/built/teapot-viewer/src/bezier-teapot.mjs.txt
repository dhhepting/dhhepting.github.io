// Newell teapot: 32 bicubic Bezier patches -> indexed triangle mesh.
//
// Replaces the tessellation code duplicated across teapot1.js ... teapotInstance2.js.
// Two interchangeable ways to place the grid vertices (they give identical positions):
//   'evaluate'  : Bernstein basis, as teapot2-5.js
//   'subdivide' : recursive de Casteljau splitting, as teapot1.js (grid is 2^depth cells)
//
// Parameterisation (differs from the originals only by u,v -> 1-u,1-v, which keeps orientation):
//   P(u,v) = sum_ij B_i(u) B_j(v) P[i][j]      P[i][j] = control point PATCHES[k][4*i + j]
//   outward normal (verified against the reference OBJ for all 32 patches) = dP/dv x dP/du
//
// The data is Z-up. The result is NOT rotated here; main.mjs calls normalizeMesh(mesh, 'z').

import { CONTROL_POINTS, PATCHES } from './teapot-data.mjs';

export const MAX_DIVISIONS = 32;

// A patch edge is "collapsed" (a pole) when a tangent is shorter than this, in data units.
// Legit tangents in this data set are >= ~0.2, the lid-top pole row has |dP/dv| ~ 0.006 and the
// bottom pole has exactly 0.
const COLLAPSED_TANGENT = 0.02;
// How far (in u,v) to step inside the patch to get the limit normal at a collapsed edge.
const INSET = 1e-3;

// ---------------------------------------------------------------------------------------------
// Bernstein basis and derivatives (cubic)

function bernstein(t, B, dB) {
  const a = 1 - t;
  B[0] = a * a * a; B[1] = 3 * a * a * t; B[2] = 3 * a * t * t; B[3] = t * t * t;
  dB[0] = -3 * a * a; dB[1] = 3 * a * (a - 2 * t); dB[2] = 3 * t * (2 * a - t); dB[3] = 3 * t * t;
}

/** 4x4 control net of patch k as Float64Array(48), element (i,j) at [(4i + j) * 3]. */
export function patchNet(k) {
  const P = new Float64Array(48);
  for (let s = 0; s < 16; s++) {
    const c = PATCHES[k][s] * 3;
    P[s * 3] = CONTROL_POINTS[c]; P[s * 3 + 1] = CONTROL_POINTS[c + 1]; P[s * 3 + 2] = CONTROL_POINTS[c + 2];
  }
  return P;
}

/** out = [px,py,pz, dux,duy,duz, dvx,dvy,dvz] from precomputed basis values. */
function evalWithBasis(P, bu, dbu, bv, dbv, out) {
  out.fill(0);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const o = (i * 4 + j) * 3;
      const w = bu[i] * bv[j], wu = dbu[i] * bv[j], wv = bu[i] * dbv[j];
      const x = P[o], y = P[o + 1], z = P[o + 2];
      out[0] += w * x; out[1] += w * y; out[2] += w * z;
      out[3] += wu * x; out[4] += wu * y; out[5] += wu * z;
      out[6] += wv * x; out[7] += wv * y; out[8] += wv * z;
    }
  }
}

const _bu = new Float64Array(4), _dbu = new Float64Array(4);
const _bv = new Float64Array(4), _dbv = new Float64Array(4);
const _d = new Float64Array(9);

function derivativesAt(P, u, v) {
  bernstein(u, _bu, _dbu);
  bernstein(v, _bv, _dbv);
  evalWithBasis(P, _bu, _dbu, _bv, _dbv, _d);
}

/**
 * Unit outward normal at (u,v) written to out[0..2]. Returns true when the point sits on a
 * collapsed edge (a pole).
 *
 * fixCusps = true : at a collapsed edge the normal is taken a hair inside the patch (the limit
 *                   normal, exactly +-z at the lid top / bottom), so it is always finite.
 * fixCusps = false: the original behaviour, normalize(cross(...)); at the bottom pole the
 *                   cross product is exactly 0 so the result is NaN, and on the lid-top pole row
 *                   it is dominated by the 0.002 perturbation of the control points.
 */
export function surfaceNormal(P, u, v, fixCusps, out) {
  derivativesAt(P, u, v);
  let lu = Math.hypot(_d[3], _d[4], _d[5]), lv = Math.hypot(_d[6], _d[7], _d[8]);
  const collapsed = lu < COLLAPSED_TANGENT || lv < COLLAPSED_TANGENT;
  if (fixCusps && collapsed) {
    derivativesAt(P, Math.min(Math.max(u, INSET), 1 - INSET), Math.min(Math.max(v, INSET), 1 - INSET));
  }
  // dP/dv x dP/du
  const nx = _d[7] * _d[5] - _d[8] * _d[4];
  const ny = _d[8] * _d[3] - _d[6] * _d[5];
  const nz = _d[6] * _d[4] - _d[7] * _d[3];
  const l = Math.hypot(nx, ny, nz);
  out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; // l === 0 -> NaN, deliberately (legacy mode)
  return collapsed;
}

// ---------------------------------------------------------------------------------------------
// Grid placement: 'evaluate'

function evaluateGrid(P, n, gridPos) {
  const B = [], dB = [];
  for (let i = 0; i <= n; i++) { const b = new Float64Array(4), d = new Float64Array(4); bernstein(i / n, b, d); B.push(b); dB.push(d); }
  const out = new Float64Array(9);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      evalWithBasis(P, B[i], dB[i], B[j], dB[j], out);
      const o = (i * (n + 1) + j) * 3;
      gridPos[o] = out[0]; gridPos[o + 1] = out[1]; gridPos[o + 2] = out[2];
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Grid placement: 'subdivide' (de Casteljau, same structure as teapot1.js dividePatch)

const mix3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** Split a cubic curve at t = 1/2: [left[4], right[4]]. (teapot1.js divideCurve) */
function splitCurve(c) {
  const mid = mix3(c[1], c[2]);
  const l1 = mix3(c[0], c[1]), r2 = mix3(c[2], c[3]);
  const l2 = mix3(l1, mid), r1 = mix3(mid, r2);
  const m = mix3(l2, r1);
  return [[c[0], l1, l2, m], [m, r1, r2, c[3]]];
}

/** Split a 4x4 net net[i][j] into four nets q{u-half}{v-half}. */
function splitNet(net) {
  const lo = [], hi = []; // v halves, indexed by row i
  for (let i = 0; i < 4; i++) { const [l, r] = splitCurve(net[i]); lo.push(l); hi.push(r); }
  const splitAlongU = (rows) => {
    const low = [[], [], [], []], high = [[], [], [], []];
    for (let j = 0; j < 4; j++) {
      const [l, r] = splitCurve([rows[0][j], rows[1][j], rows[2][j], rows[3][j]]);
      for (let i = 0; i < 4; i++) { low[i][j] = l[i]; high[i][j] = r[i]; }
    }
    return [low, high];
  };
  const [q00, q10] = splitAlongU(lo);
  const [q01, q11] = splitAlongU(hi);
  return { q00, q01, q10, q11 };
}

function subdivideGrid(P, depth, n, gridPos) {
  const net = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => {
    const o = (i * 4 + j) * 3; return [P[o], P[o + 1], P[o + 2]];
  }));
  const put = (I, J, p) => { const o = (I * (n + 1) + J) * 3; gridPos[o] = p[0]; gridPos[o + 1] = p[1]; gridPos[o + 2] = p[2]; };
  const recurse = (q, d, I, J, size) => {
    if (d === 0) {
      // a leaf's corner control points lie on the surface
      put(I, J, q[0][0]); put(I + 1, J, q[3][0]); put(I, J + 1, q[0][3]); put(I + 1, J + 1, q[3][3]);
      return;
    }
    const s = splitNet(q), h = size / 2;
    recurse(s.q00, d - 1, I, J, h);
    recurse(s.q01, d - 1, I, J + h, h);
    recurse(s.q10, d - 1, I + h, J, h);
    recurse(s.q11, d - 1, I + h, J + h, h);
  };
  recurse(net, depth, 0, 0, n);
}

// ---------------------------------------------------------------------------------------------

// The lid-top control points are offset by +-0.002 from the pole so the cross product never
// vanishes. That leaves a pole "edge" spread over ~0.002 whose sliver triangles wind the wrong
// way. Any patch edge whose grid points all lie within POLE_SNAP of its first point is a pole:
// snap it onto that point so its triangles are exactly degenerate and get dropped.
const POLE_SNAP = 0.01;

function snapCollapsedEdges(grid, n) {
  const stride = n + 1;
  const edges = [
    (t) => t * stride,            // i = t, j = 0   -> walk along i
    (t) => t * stride + n,        // j = n
    (t) => t,                     // i = 0          -> walk along j
    (t) => n * stride + t,        // i = n
  ];
  for (const at of edges) {
    const first = at(0) * 3;
    let spread = 0;
    for (let t = 1; t <= n; t++) {
      const o = at(t) * 3;
      spread = Math.max(spread, Math.hypot(grid[o] - grid[first], grid[o + 1] - grid[first + 1], grid[o + 2] - grid[first + 2]));
    }
    if (spread > 0 && spread < POLE_SNAP) {
      for (let t = 1; t <= n; t++) {
        const o = at(t) * 3;
        grid[o] = grid[first]; grid[o + 1] = grid[first + 1]; grid[o + 2] = grid[first + 2];
      }
    }
  }
}

/**
 * @param {object}  opts
 * @param {number}  opts.divisions  grid cells per patch edge (1..32). For 'subdivide' it is
 *                                  rounded down to a power of two (depth = log2).
 * @param {'evaluate'|'subdivide'} opts.method
 * @param {boolean} opts.fixCusps   limit normals at the poles (default). false = legacy NaNs.
 */
export function buildBezierTeapot({ divisions = 8, method = 'evaluate', fixCusps = true } = {}) {
  let n = Math.min(Math.max(Math.round(divisions), 1), MAX_DIVISIONS);
  let depth = null;
  if (method === 'subdivide') { depth = Math.floor(Math.log2(n)); n = 2 ** depth; }
  else if (method !== 'evaluate') throw new Error(`unknown method "${method}"`);

  const nv = (n + 1) * (n + 1);
  const numPatches = PATCHES.length;
  const positions = new Float32Array(numPatches * nv * 3);
  const normals = new Float32Array(numPatches * nv * 3);
  const indices = [];
  const wire = [];
  let collapsedPoints = 0, skippedTriangles = 0;
  const collapsedPatches = new Set();

  const grid = new Float64Array(nv * 3);
  const nrm = new Float64Array(3);

  for (let k = 0; k < numPatches; k++) {
    const P = patchNet(k);
    if (method === 'evaluate') evaluateGrid(P, n, grid); else subdivideGrid(P, depth, n, grid);
    snapCollapsedEdges(grid, n);

    const base = k * nv;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        const g = (i * (n + 1) + j) * 3, o = (base + i * (n + 1) + j) * 3;
        positions[o] = grid[g]; positions[o + 1] = grid[g + 1]; positions[o + 2] = grid[g + 2];
        if (surfaceNormal(P, i / n, j / n, fixCusps, nrm)) { collapsedPoints++; collapsedPatches.add(k); }
        normals[o] = nrm[0]; normals[o + 1] = nrm[1]; normals[o + 2] = nrm[2];
      }
    }

    const samePos = (a, b) => grid[a * 3] === grid[b * 3] && grid[a * 3 + 1] === grid[b * 3 + 1] && grid[a * 3 + 2] === grid[b * 3 + 2];
    const vid = (i, j) => i * (n + 1) + j;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const a = vid(i, j), b = vid(i, j + 1), c = vid(i + 1, j + 1), d = vid(i + 1, j);
        // counter-clockwise seen from outside (outward normal = dP/dv x dP/du)
        if (samePos(a, b) || samePos(b, c) || samePos(a, c)) skippedTriangles++; else indices.push(base + a, base + b, base + c);
        if (samePos(a, c) || samePos(c, d) || samePos(a, d)) skippedTriangles++; else indices.push(base + a, base + c, base + d);
      }
    }
    // grid lines (quad edges, no diagonals); skip zero-length edges at the poles
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        if (j < n && !samePos(vid(i, j), vid(i, j + 1))) wire.push(base + vid(i, j), base + vid(i, j + 1));
        if (i < n && !samePos(vid(i, j), vid(i + 1, j))) wire.push(base + vid(i, j), base + vid(i + 1, j));
      }
    }
  }

  return {
    name: 'Bezier patches',
    positions,
    normals,
    indices: new Uint32Array(indices),
    wireIndices: new Uint32Array(wire),
    info: {
      source: 'Newell Bezier patches',
      patches: numPatches,
      method,
      divisions: n,
      depth,
      fixCusps,
      collapsedNormalPoints: collapsedPoints,
      collapsedPatches: [...collapsedPatches],
      skippedDegenerateTriangles: skippedTriangles,
    },
  };
}

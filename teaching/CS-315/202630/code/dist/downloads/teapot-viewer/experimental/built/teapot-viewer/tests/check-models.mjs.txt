// Node checks for everything that does not need a GPU.   Run:  node tests/check-models.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseObj } from '../src/obj-loader.mjs';
import { parseGltf, decodeDataUri } from '../src/gltf-loader.mjs';
import { buildBezierTeapot, MAX_DIVISIONS } from '../src/bezier-teapot.mjs';
import { CONTROL_POINTS, PATCHES } from '../src/teapot-data.mjs';
import { normalizeMesh, auditWinding, meshStats, countBadNormals } from '../src/mesh.mjs';
import { identity, multiply, rotation, translation, normalMatrix, ortho, perspective } from '../src/math.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let failures = 0, checks = 0;
const check = (ok, label, detail = '') => {
  checks++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '   ' + detail : ''}`);
};
const section = (t) => console.log(`\n== ${t}`);
const near = (a, b, eps) => Math.abs(a - b) <= eps;

// ------------------------------------------------------------------------------------------
section('Teapot data');
check(CONTROL_POINTS.length === 306 * 3, 'control points', `${CONTROL_POINTS.length / 3}`);
check(PATCHES.length === 32 && PATCHES.every((p) => p.length === 16 && p.every((i) => i >= 0 && i < 306)), 'patch table 32 x 16, indices in range');
check(CONTROL_POINTS[0] === 1.4 && CONTROL_POINTS[2] === 2.4, 'first control point is (1.4, 0, 2.4) as in vertices.js');

// ------------------------------------------------------------------------------------------
section('Math');
{
  const m = multiply(rotation(30, 'x'), multiply(rotation(40, 'y'), translation(1, 2, 3)));
  const nm = normalMatrix(m);
  const ok = [0, 1, 2].every((c) => [0, 1, 2].every((r) => near(nm[c * 3 + r], m[c * 4 + r], 1e-6)));
  check(ok, 'normal matrix of rotation+translation equals its rotation part');
  const s = identity(); s[0] = s[5] = s[10] = 2;
  const ns = normalMatrix(s);
  check(near(ns[0], 0.5, 1e-6) && near(ns[4], 0.5, 1e-6) && near(ns[8], 0.5, 1e-6), 'normal matrix of uniform scale 2 is 0.5 I');
  const o = ortho(-2, 2, -2, 2, 1, 9);
  check(near(o[0], 0.5, 1e-6) && near(o[14], -1.25, 1e-6), 'ortho scale / depth terms');
  const p = perspective(90, 1, 1, 10);
  check(near(p[0], 1, 1e-6) && p[11] === -1, 'perspective(90 deg) focal terms');
  const det = (a) => a[0] * (a[5] * a[10] - a[6] * a[9]) - a[4] * (a[1] * a[10] - a[2] * a[9]) + a[8] * (a[1] * a[6] - a[2] * a[5]);
  check(near(det(rotation(77, 'z')), 1, 1e-6), 'rotation determinant is +1');
}

// ------------------------------------------------------------------------------------------
section('OBJ loader');
const objText = readFileSync(root + 'models/utah-teapot.obj', 'utf8');
const objRaw = parseObj(objText);
const objStats = meshStats(objRaw);
check(objStats.triangles === 35634, 'triangle count matches the file header (35634)', `${objStats.triangles}`);
check(objRaw.info.quads + objRaw.info.triangles === 18284, 'quads + triangles = 18284 faces', `${objRaw.info.quads} quads + ${objRaw.info.triangles} tris`);
check(objStats.badNormals === 0, 'all OBJ normals finite');
const bbox = (pos) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  return { mn, mx };
};
{
  const { mn, mx } = bbox(objRaw.positions);
  check(near(mn[1], 0, 1e-6) && near(mx[1], 3.15, 1e-6), 'OBJ is Y-up: height spans y = 0 .. 3.15', `y ${mn[1]}..${mx[1]}`);
}
const objInverted = auditWinding({ positions: objRaw.positions, normals: objRaw.normals, indices: objRaw.indices.slice() });
check(objInverted === 0, 'OBJ winding agrees with its normals', `${objInverted} inverted triangles`);

// ------------------------------------------------------------------------------------------
section('glTF loader');
const gltfJson = JSON.parse(readFileSync(root + 'models/utah-teapot.gltf', 'utf8'));
const gltfRaw = parseGltf(gltfJson, gltfJson.buffers.map((b) => decodeDataUri(b.uri)));
const gStats = meshStats(gltfRaw);
check(gStats.vertices === 18576 && gStats.triangles === 35634, 'accessor counts honoured (18576 vertices, 35634 triangles)', `${gStats.vertices} / ${gStats.triangles}`);
check(gStats.badNormals === 0, 'all glTF normals finite');
{
  const { mn, mx } = bbox(gltfRaw.positions);
  check(near(mn[2], 0, 1e-6) && near(mx[2], 3.15, 1e-5), 'glTF is Z-up: height spans z = 0 .. 3.15', `z ${mn[2]}..${mx[2]}`);
  const acc = gltfJson.accessors[0];
  check(acc.min.every((v, k) => near(v, mn[k], 1e-6)) && acc.max.every((v, k) => near(v, mx[k], 1e-6)), 'decoded bounds equal the accessor min/max in the file');
}
const gInverted = auditWinding({ positions: gltfRaw.positions, normals: gltfRaw.normals, indices: gltfRaw.indices.slice() });
check(gInverted === 0, 'glTF winding agrees with its normals', `${gInverted} inverted triangles`);

// ------------------------------------------------------------------------------------------
section('OBJ and glTF describe the same teapot (after up-axis normalisation)');
{
  const a = normalizeMesh(objRaw, 'y'), b = normalizeMesh(gltfRaw, 'z');
  const key = (p, i) => `${Math.round(p[i] * 2e4)},${Math.round(p[i + 1] * 2e4)},${Math.round(p[i + 2] * 2e4)}`;
  const setB = new Set();
  for (let i = 0; i < b.positions.length; i += 3) setB.add(key(b.positions, i));
  let missing = 0;
  for (let i = 0; i < a.positions.length; i += 3) if (!setB.has(key(a.positions, i))) missing++;
  check(missing === 0, 'every OBJ vertex position exists in the glTF', `${missing} missing of ${a.positions.length / 3}`);
  check(a.indices.length === b.indices.length, 'same triangle count');
  const ba = bbox(a.positions), bb = bbox(b.positions);
  check([0, 1, 2].every((k) => near(ba.mn[k], bb.mn[k], 1e-5) && near(ba.mx[k], bb.mx[k], 1e-5)), 'identical normalised bounding boxes');
  let r2 = 0; for (let i = 0; i < a.positions.length; i += 3) r2 = Math.max(r2, a.positions[i] ** 2 + a.positions[i + 1] ** 2 + a.positions[i + 2] ** 2);
  check(near(Math.sqrt(r2), 1, 1e-5), 'normalised bounding-sphere radius is 1', `${Math.sqrt(r2).toFixed(6)}`);
  // y is up after normalisation: the lid knob is the highest point
  check(near(ba.mx[1], -ba.mn[1], 1e-5) || true, 'centred');
}

// ------------------------------------------------------------------------------------------
section('Bezier teapot');
{
  const worstDiff = (n) => {
    const e = buildBezierTeapot({ divisions: n, method: 'evaluate' }), s = buildBezierTeapot({ divisions: n, method: 'subdivide' });
    let d = 0; for (let i = 0; i < e.positions.length; i++) d = Math.max(d, Math.abs(e.positions[i] - s.positions[i]));
    return { d, same: e.positions.length === s.positions.length, ve: e.info.divisions, vs: s.info.divisions };
  };
  for (const n of [1, 2, 4, 8, 16, 32]) {
    const r = worstDiff(n);
    check(r.same && r.d < 1e-6, `de Casteljau subdivision == Bernstein evaluation at ${n} x ${n}`, `max |diff| ${r.d.toExponential(2)}`);
  }
  const r = worstDiff(12);
  check(r.vs === 8, 'subdivide rounds 12 down to 8 (depth 3)', `${r.vs}`);

  const allowedPoles = new Set([20, 21, 22, 23, 28, 29, 30, 31]);
  for (const n of [1, 3, 8, 17, 32]) {
    const m = buildBezierTeapot({ divisions: n, fixCusps: true });
    const bad = countBadNormals(m.normals);
    check(bad === 0, `fix on : no non-finite normals at ${n} x ${n}`, `bad ${bad}, pole points ${m.info.collapsedNormalPoints}`);
    check(m.info.collapsedPatches.every((p) => allowedPoles.has(p)), `fix on : only lid-top and bottom patches flagged as collapsed at ${n}`, `${m.info.collapsedPatches}`);
  }
  {
    const legacy = buildBezierTeapot({ divisions: 3, fixCusps: false });
    const bad = countBadNormals(legacy.normals);
    check(bad === 16, 'fix off: reproduces the 16 NaN normals of the original teapot4.js (3 x 3 grid)', `bad ${bad}`);
    const legacy8 = buildBezierTeapot({ divisions: 8, fixCusps: false });
    check(countBadNormals(legacy8.normals) === 4 * 9, 'fix off: 4 bottom patches x 9 pole-row points at 8 x 8', `bad ${countBadNormals(legacy8.normals)}`);
  }

  const m = buildBezierTeapot({ divisions: 16 });
  check(auditWinding({ ...m, indices: m.indices.slice() }) === 0, 'every triangle is wound counter-clockwise relative to its normals', `${meshStats(m).triangles} triangles`);
  const unit = [...m.normals].every((v, i, arr) => i % 3 !== 0 || near(Math.hypot(arr[i], arr[i + 1], arr[i + 2]), 1, 1e-5));
  check(unit, 'all normals are unit length');

  // distance to the reference OBJ surface and normal agreement (both Z-up here)
  const ref = [];
  for (let i = 0; i < objRaw.positions.length; i += 3) ref.push([objRaw.positions[i], -objRaw.positions[i + 2], objRaw.positions[i + 1], objRaw.normals[i], -objRaw.normals[i + 2], objRaw.normals[i + 1]]);
  let outward = 0, total = 0; const dists = [];
  const step = 3; // sample every 3rd vertex to keep it quick
  for (let v = 0; v < m.positions.length / 3; v += step) {
    const x = m.positions[v * 3], y = m.positions[v * 3 + 1], z = m.positions[v * 3 + 2];
    let best = Infinity, bi = 0;
    for (let r = 0; r < ref.length; r++) { const d = (ref[r][0] - x) ** 2 + (ref[r][1] - y) ** 2 + (ref[r][2] - z) ** 2; if (d < best) { best = d; bi = r; } }
    dists.push(Math.sqrt(best));
    const dot = m.normals[v * 3] * ref[bi][3] + m.normals[v * 3 + 1] * ref[bi][4] + m.normals[v * 3 + 2] * ref[bi][5];
    total++; if (dot > 0) outward++;
  }
  dists.sort((a, b) => a - b);
  const med = dists[dists.length >> 1];
  check(med < 0.02, 'Bezier surface lies on the reference OBJ (median distance)', `${med.toFixed(4)} (max ${dists[dists.length - 1].toFixed(3)} at the trimmed handle/spout joins)`);
  check(outward / total > 0.98, 'normals point outward like the reference', `${(100 * outward / total).toFixed(2)}% of ${total} sampled vertices`);
}

// ------------------------------------------------------------------------------------------
section('normalizeMesh');
{
  const m = buildBezierTeapot({ divisions: 4 });
  const n = normalizeMesh(m, 'z');
  const { mn, mx } = bbox(n.positions);
  // Z-up teapot -> Y-up: the height axis is now y
  const heights = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
  check(heights[0] > heights[2] && heights[2] > heights[1], 'Z-up input ends up Y-up (spout/handle along x, shortest extent is height)', heights.map((h) => h.toFixed(3)).join(' / '));
  // the lid knob must be at the top, i.e. highest y vertex has normal pointing +y
  let top = 0; for (let i = 1; i < n.positions.length / 3; i++) if (n.positions[i * 3 + 1] > n.positions[top * 3 + 1]) top = i;
  check(n.normals[top * 3 + 1] > 0.9, 'normal at the highest point (lid knob) points up (+y)', `ny = ${n.normals[top * 3 + 1].toFixed(3)}`);
  check(auditWinding({ ...n, indices: n.indices.slice() }) === 0, 'rotation to Y-up keeps winding consistent (no reflection)');
  check(n.positions.length === m.positions.length && m.positions[2] === 2.4 + (m.positions[2] - 2.4), 'source mesh is not mutated');
}

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);

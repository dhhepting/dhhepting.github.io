// Shared mesh representation and helpers.
//
//   mesh = {
//     name,
//     positions : Float32Array (3 per vertex)
//     normals   : Float32Array (3 per vertex)
//     indices   : Uint32Array  (3 per triangle, counter-clockwise seen from outside)
//     wireIndices? : Uint32Array (2 per line segment); derived from triangles when absent
//     info      : { ... } free-form facts shown in the stats panel
//   }
//
// Every loader/generator produces this shape; the renderer only knows about this shape.

/** Rotate to Y-up, centre on the bounding box and scale so the bounding sphere has radius 1. */
export function normalizeMesh(mesh, up) {
  const n = mesh.positions.length / 3;
  const positions = new Float32Array(mesh.positions.length);
  const normals = new Float32Array(mesh.normals.length);

  // Rotation (never a reflection, so triangle winding and normal sides are preserved):
  //   'z' -> (x, y, z) -> (x,  z, -y)    (-90 degrees about x)
  //   'y' -> unchanged
  const rotate = up === 'z'
    ? (src, dst, i) => { dst[i] = src[i]; dst[i + 1] = src[i + 2]; dst[i + 2] = -src[i + 1]; }
    : (src, dst, i) => { dst[i] = src[i]; dst[i + 1] = src[i + 1]; dst[i + 2] = src[i + 2]; };
  if (up !== 'y' && up !== 'z') throw new Error(`normalizeMesh: up must be 'y' or 'z', got "${up}"`);

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < n; v++) {
    const i = v * 3;
    rotate(mesh.positions, positions, i);
    rotate(mesh.normals, normals, i);
    for (let k = 0; k < 3; k++) {
      const x = positions[i + k];
      if (x < min[k]) min[k] = x;
      if (x > max[k]) max[k] = x;
    }
  }
  const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);

  let r2 = 0;
  for (let v = 0; v < n; v++) {
    const i = v * 3;
    let d2 = 0;
    for (let k = 0; k < 3; k++) { positions[i + k] -= center[k]; d2 += positions[i + k] ** 2; }
    if (d2 > r2) r2 = d2;
  }
  const scale = r2 > 0 ? 1 / Math.sqrt(r2) : 1;
  for (let i = 0; i < positions.length; i++) positions[i] *= scale;

  return { ...mesh, positions, normals, info: { ...mesh.info, up, sourceScale: 1 / scale } };
}

/** Unique triangle edges as a flat line-index array. */
export function trianglesToEdges(indices) {
  const seen = new Set();
  const out = [];
  const add = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const key = lo * 4294967296 + hi;
    if (!seen.has(key)) { seen.add(key); out.push(lo, hi); }
  };
  for (let t = 0; t < indices.length; t += 3) {
    add(indices[t], indices[t + 1]);
    add(indices[t + 1], indices[t + 2]);
    add(indices[t + 2], indices[t]);
  }
  return new Uint32Array(out);
}

/** Area-weighted smooth vertex normals (fallback for files that carry none). */
export function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; // area-weighted
    for (const v of [a, b, c]) { normals[v] += nx; normals[v + 1] += ny; normals[v + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
  }
  return normals;
}

/**
 * Winding vs. normals audit. A triangle is "inverted" when its geometric normal (from the
 * winding order) disagrees with the average of its vertex normals. With `fix` the triangle's
 * winding is flipped in place so every triangle is counter-clockwise seen from outside.
 * Returns the number of inverted triangles. Non-finite normals never count as inverted.
 */
export function auditWinding(mesh, { fix = false } = {}) {
  const { positions: p, normals: nrm, indices } = mesh;
  let inverted = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
    const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
    const gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
    const sx = nrm[a] + nrm[b] + nrm[c], sy = nrm[a + 1] + nrm[b + 1] + nrm[c + 1], sz = nrm[a + 2] + nrm[b + 2] + nrm[c + 2];
    const d = gx * sx + gy * sy + gz * sz;
    if (d < 0) {
      inverted++;
      if (fix) { const tmp = indices[t + 1]; indices[t + 1] = indices[t + 2]; indices[t + 2] = tmp; }
    }
  }
  return inverted;
}

/** Count vertices whose normal contains NaN/Infinity (these shade as garbage/black). */
export function countBadNormals(normals) {
  let bad = 0;
  for (let i = 0; i < normals.length; i += 3) {
    if (!Number.isFinite(normals[i] + normals[i + 1] + normals[i + 2])) bad++;
  }
  return bad;
}

export function meshStats(mesh) {
  return {
    vertices: mesh.positions.length / 3,
    triangles: mesh.indices.length / 3,
    wireSegments: (mesh.wireIndices ?? []).length / 2,
    badNormals: countBadNormals(mesh.normals),
  };
}

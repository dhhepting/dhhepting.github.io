// Wavefront OBJ -> mesh.
//
// OBJ indexes positions, texture coordinates and normals separately; the GPU wants one index per
// *combination*, so every distinct "v/vt/vn" triple becomes one output vertex. Polygons
// (this file mixes quads and triangles) are fan-triangulated, which preserves winding.
// The polygon outlines are kept as the wireframe so quads show as quads.

import { computeSmoothNormals } from './mesh.mjs';

export function parseObj(text, name = 'OBJ') {
  const pos = [], nor = [];
  const outPos = [], outNor = [];
  const vertexOf = new Map();
  const tris = [];
  const edgeSeen = new Set();
  const wire = [];
  let polygons = 0, quads = 0, triangles = 0, hasNormals = false;

  const resolve = (token, count) => {
    if (token === '') return -1;
    const i = parseInt(token, 10);
    return i < 0 ? count + i : i - 1; // negative = relative to end
  };
  const addEdge = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const key = lo * 4294967296 + hi;
    if (!edgeSeen.has(key)) { edgeSeen.add(key); wire.push(lo, hi); }
  };

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.charCodeAt(0) === 35 /* # */) continue;
    const t = line.split(/\s+/);
    switch (t[0]) {
      case 'v': pos.push(+t[1], +t[2], +t[3]); break;
      case 'vn': nor.push(+t[1], +t[2], +t[3]); break;
      case 'f': {
        const poly = [];
        for (let k = 1; k < t.length; k++) {
          const [v, , n] = t[k].split('/');
          const vi = resolve(v, pos.length / 3);
          const ni = resolve(n ?? '', nor.length / 3);
          const key = `${vi}/${ni}`;
          let id = vertexOf.get(key);
          if (id === undefined) {
            id = outPos.length / 3;
            vertexOf.set(key, id);
            outPos.push(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
            if (ni >= 0) { hasNormals = true; outNor.push(nor[ni * 3], nor[ni * 3 + 1], nor[ni * 3 + 2]); }
            else outNor.push(0, 0, 0);
          }
          poly.push(id);
        }
        if (poly.length < 3) break;
        polygons++;
        if (poly.length === 4) quads++; else if (poly.length === 3) triangles++;
        for (let k = 1; k + 1 < poly.length; k++) tris.push(poly[0], poly[k], poly[k + 1]);
        for (let k = 0; k < poly.length; k++) addEdge(poly[k], poly[(k + 1) % poly.length]);
        break;
      }
      default: break; // o, g, s, vt, usemtl, mtllib ... not needed
    }
  }

  const positions = new Float32Array(outPos);
  const indices = new Uint32Array(tris);
  const normals = hasNormals ? new Float32Array(outNor) : computeSmoothNormals(positions, indices);
  return {
    name,
    positions,
    normals,
    indices,
    wireIndices: new Uint32Array(wire),
    info: {
      source: 'OBJ',
      polygons, quads, triangles,
      normalsFromFile: hasNormals,
    },
  };
}

export async function loadObj(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OBJ: ${url} -> HTTP ${res.status}`);
  return parseObj(await res.text(), 'OBJ');
}

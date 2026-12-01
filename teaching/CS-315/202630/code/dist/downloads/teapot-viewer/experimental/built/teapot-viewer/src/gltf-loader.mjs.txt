// glTF 2.0 (.gltf with embedded or external buffers) -> mesh.
//
// Reads POSITION / NORMAL / indices of every triangle primitive (mode 4) of every mesh and merges
// them. Handles interleaved bufferViews (byteStride) and 8/16/32-bit index types.
// Node transforms are NOT applied (the teapot file has none); a warning is logged if present.

import { computeSmoothNormals, trianglesToEdges } from './mesh.mjs';

const COMPONENT = {
  5120: { ctor: Int8Array, size: 1 },
  5121: { ctor: Uint8Array, size: 1 },
  5122: { ctor: Int16Array, size: 2 },
  5123: { ctor: Uint16Array, size: 2 },
  5125: { ctor: Uint32Array, size: 4 },
  5126: { ctor: Float32Array, size: 4 },
};
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function decodeDataUri(uri) {
  const comma = uri.indexOf(',');
  if (comma < 0 || !/;base64$/.test(uri.slice(0, comma))) throw new Error('glTF: only base64 data URIs are supported');
  const bin = atob(uri.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Copy an accessor out as a tightly packed typed array. */
function readAccessor(gltf, buffers, index) {
  const acc = gltf.accessors[index];
  const view = gltf.bufferViews[acc.bufferView];
  const comp = COMPONENT[acc.componentType];
  if (!comp) throw new Error(`glTF: unsupported componentType ${acc.componentType}`);
  const n = TYPE_SIZE[acc.type];
  const elementBytes = comp.size * n;
  const stride = view.byteStride || elementBytes;
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const buffer = buffers[view.buffer];
  const out = new comp.ctor(acc.count * n);
  const dv = new DataView(buffer);
  const getters = {
    5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32',
  };
  const get = dv[getters[acc.componentType]].bind(dv);
  for (let e = 0; e < acc.count; e++) {
    const o = start + e * stride;
    for (let c = 0; c < n; c++) out[e * n + c] = get(o + c * comp.size, true);
  }
  return out;
}

function concat(Ctor, chunks) {
  const out = new Ctor(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** @param {object} gltf parsed JSON;  @param {ArrayBuffer[]} buffers resolved buffers in order */
export function parseGltf(gltf, buffers, name = 'glTF') {
  const posChunks = [], norChunks = [], idxChunks = [];
  let offset = 0, primitives = 0, sawNormals = true, uvs = false;

  for (const node of gltf.nodes ?? []) {
    if (node.matrix || node.translation || node.rotation || node.scale) {
      console.warn('glTF: node transforms are ignored by this loader');
    }
  }

  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives) {
      if ((prim.mode ?? 4) !== 4) continue; // triangles only
      const p = readAccessor(gltf, buffers, prim.attributes.POSITION);
      const vCount = p.length / 3;
      posChunks.push(p);
      if (prim.attributes.NORMAL !== undefined) norChunks.push(readAccessor(gltf, buffers, prim.attributes.NORMAL));
      else { sawNormals = false; norChunks.push(new Float32Array(p.length)); }
      if (prim.attributes.TEXCOORD_0 !== undefined) uvs = true;
      const src = prim.indices !== undefined ? readAccessor(gltf, buffers, prim.indices) : Uint32Array.from({ length: vCount }, (_, i) => i);
      const shifted = new Uint32Array(src.length);
      for (let i = 0; i < src.length; i++) shifted[i] = src[i] + offset;
      idxChunks.push(shifted);
      offset += vCount;
      primitives++;
    }
  }
  if (primitives === 0) throw new Error('glTF: no triangle primitives found');

  const pos = concat(Float32Array, posChunks);
  const idx = concat(Uint32Array, idxChunks);
  return {
    name,
    positions: pos,
    normals: sawNormals ? concat(Float32Array, norChunks) : computeSmoothNormals(pos, idx),
    indices: idx,
    wireIndices: trianglesToEdges(idx),
    info: {
      source: 'glTF',
      generator: gltf.asset?.generator ?? 'unknown',
      primitives,
      normalsFromFile: sawNormals,
      hasTexcoords: uvs,
    },
  };
}

export async function loadGltf(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`glTF: ${url} -> HTTP ${res.status}`);
  const gltf = await res.json();
  const buffers = await Promise.all((gltf.buffers ?? []).map(async (b) => {
    if (b.uri?.startsWith('data:')) return decodeDataUri(b.uri);
    const r = await fetch(new URL(b.uri, new URL(url, globalThis.location?.href ?? 'http://localhost/')));
    if (!r.ok) throw new Error(`glTF: buffer ${b.uri} -> HTTP ${r.status}`);
    return r.arrayBuffer();
  }));
  return parseGltf(gltf, buffers, 'glTF');
}

export { decodeDataUri };

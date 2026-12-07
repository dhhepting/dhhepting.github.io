// geometry.mjs -- DOM-free, GL-free mesh builders for the fly-by scene (Assignment 3).
//
// Why a new geometry file?  Assignment 2's colouredCube() only stores positions and
// colours.  Lighting needs a surface NORMAL at every vertex, so every mesh built here
// carries normals as well.
//
// Vertex layout (12 floats = 48 bytes per vertex), interleaved in one buffer:
//
//    position (3)  smooth normal (3)  face normal (3)  base colour (3)
//
//  * smooth normal -- used by Gouraud and Phong shading (varies across a curved surface,
//                     so a sphere looks round even though it is made of triangles).
//  * face normal   -- the true normal of the triangle; used by flat shading, where every
//                     triangle gets one colour and the facets stay visible.
//  * base colour   -- the surface colour that the material then lights.
//
// A mesh is { data: Float32Array, count: number of vertices }; draw with gl.TRIANGLES.
//
// SOURCES: the cube corner/face tables and the six-face colour palette are taken from
// colouredCube() in the Assignment 2 framework's geometry.mjs (course-provided).  Their
// triangle order (a,b,c),(a,c,d) is the same one used in the provided hinged-cubes
// example.  Everything else in this file (normals, ground grid, UV sphere, cone) is new
// code for Assignment 3 -- see README.md, "Sources and attribution".

export const FLOATS_PER_VERTEX = 12;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = v => Math.hypot(v[0], v[1], v[2]);
const normalize = v => { const l = length(v); return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0]; };

// Un-normalised normal of the triangle (a, b, c); counter-clockwise = pointing at the viewer.
export const triangleNormal = (a, b, c) => cross(sub(b, a), sub(c, a));

// Turn a list of triangles into an interleaved mesh.
// Each triangle is three vertices { p: [x,y,z], c: [r,g,b], n?: [x,y,z] }.
// If a vertex has no smooth normal `n`, it gets the face normal (a flat-looking surface).
function pack(triangles) {
  const good = triangles.filter(([a, b, c]) => length(triangleNormal(a.p, b.p, c.p)) > 1e-12); // drop degenerate (pole) triangles
  const data = new Float32Array(good.length * 3 * FLOATS_PER_VERTEX);
  let i = 0;
  for (const tri of good) {
    const faceNormal = normalize(triangleNormal(tri[0].p, tri[1].p, tri[2].p));
    for (const v of tri) {
      data.set(v.p, i);
      data.set(v.n ? normalize(v.n) : faceNormal, i + 3);
      data.set(faceNormal, i + 6);
      data.set(v.c, i + 9);
      i += FLOATS_PER_VERTEX;
    }
  }
  return { data, count: good.length * 3 };
}

// ---- Cube -------------------------------------------------------------------------

// Face colours from Assignment 2's colouredCube(): +x red, +y green, +z blue, darker for the negative sides.
export const FACE_PALETTE = [
  [0.25, 0.45, 0.95],  // +z
  [0.12, 0.22, 0.55],  // -z
  [0.93, 0.30, 0.30],  // +x
  [0.50, 0.14, 0.14],  // -x
  [0.30, 0.80, 0.40],  // +y
  [0.14, 0.42, 0.20],  // -y
];

// A cube centred on the origin, edge length 1 (like colouredCube()), now with normals.
// `colours` is either one [r,g,b] for the whole cube or six [r,g,b], in the order of FACE_PALETTE.
export function litCube(colours = FACE_PALETTE) {
  const h = 0.5;
  const corners = [
    [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h],
    [-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h],
  ];
  const quads = [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]]; // +z -z +x -x +y -y
  const perFace = Array.isArray(colours[0]) ? colours : quads.map(() => colours);
  const tris = [];
  quads.forEach(([a, b, c, d], f) => {
    for (const [i, j, k] of [[a, b, c], [a, c, d]]) {
      tris.push([i, j, k].map(idx => ({ p: corners[idx], c: perFace[f] })));
    }
  });
  return pack(tris);
}

// ---- Ground -----------------------------------------------------------------------

// A flat square in the y = 0 plane, cut into divisions x divisions tiles in a
// checkerboard of two colours.  The fine tessellation matters: Gouraud shading only
// evaluates light at the vertices, so a highlight that falls in the middle of a tile is
// lost -- you can see that by switching the shading to "Gouraud" under a shiny light.
export function ground(size = 120, divisions = 48, colourA = [0.2, 0.32, 0.3], colourB = [0.27, 0.42, 0.37]) {
  const step = size / divisions;
  const up = [0, 1, 0];
  const tris = [];
  for (let i = 0; i < divisions; i++) {
    for (let j = 0; j < divisions; j++) {
      const x0 = -size / 2 + i * step, x1 = x0 + step;
      const z0 = -size / 2 + j * step, z1 = z0 + step;
      const c = (i + j) % 2 === 0 ? colourA : colourB;
      const a = { p: [x0, 0, z0], c, n: up }, b = { p: [x0, 0, z1], c, n: up };
      const cc = { p: [x1, 0, z1], c, n: up }, d = { p: [x1, 0, z0], c, n: up };
      tris.push([a, b, cc], [a, cc, d]);   // counter-clockwise seen from above (+y)
    }
  }
  return pack(tris);
}

// ---- Sphere -----------------------------------------------------------------------

// A UV sphere (latitude/longitude bands).  The smooth normal of a point on a sphere is
// just the point itself (for radius 1), which is why the sphere shades so well.
export function sphere(radius = 1, stacks = 20, slices = 32, colour = [0.9, 0.9, 0.9]) {
  const point = (i, j) => {
    const theta = (i / stacks) * Math.PI, phi = (j / slices) * 2 * Math.PI;
    const n = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
    return { p: n.map(v => v * radius), n, c: colour };
  };
  const tris = [];
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
      tris.push([a, c, b], [a, d, c]);   // counter-clockwise seen from outside
    }
  }
  return pack(tris);
}

// ---- Cone -------------------------------------------------------------------------

// A cone standing on y = 0: base radius `radius`, apex at y = `height`, plus a flat base.
export function cone(radius = 0.5, height = 1, slices = 24, colour = [0.2, 0.6, 0.3]) {
  const apex = [0, height, 0];
  // The side normal tilts up by the slope: proportional to (height*cos, radius, height*sin).
  const sideNormal = phi => [height * Math.cos(phi), radius, height * Math.sin(phi)];
  const tris = [];
  for (let j = 0; j < slices; j++) {
    const phi0 = (j / slices) * 2 * Math.PI, phi1 = ((j + 1) / slices) * 2 * Math.PI;
    const p0 = [radius * Math.cos(phi0), 0, radius * Math.sin(phi0)];
    const p1 = [radius * Math.cos(phi1), 0, radius * Math.sin(phi1)];
    tris.push([
      { p: p0, n: sideNormal(phi0), c: colour },
      { p: apex, n: sideNormal((phi0 + phi1) / 2), c: colour },
      { p: p1, n: sideNormal(phi1), c: colour },
    ]);
    const down = [0, -1, 0], centre = [0, 0, 0];
    tris.push([{ p: centre, n: down, c: colour }, { p: p0, n: down, c: colour }, { p: p1, n: down, c: colour }]);
  }
  return pack(tris);
}

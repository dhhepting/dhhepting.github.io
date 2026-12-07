// scene.mjs -- what is in the world: meshes, materials and where everything is placed.
// DOM-free and GL-free: build() returns a list of items for renderer.mjs to draw.
//
// The scene (all in world space, y is up, the ground is y = 0):
//   * a checkerboard ground
//   * a central "monument": the Assignment 2 hinged-cube model, scaled up, in gold/copper
//   * an avenue along the z axis (x = +-6.5) alternating hinged-cube pairs, pillars and spheres
//   * a ring of eight spheres around the monument
//   * cones ("trees") along both sides
// Fly-by 1 flies down the middle of the avenue; fly-by 2 spirals in around the monument.
//
// HINGED CUBES: the two-cube model is NOT re-written here.  buildModelParts() from the
// Assignment 2 solution (model-view-projection/student.mjs) returns the matrices that
// place cube A and cube B so that they share a hinge edge; this file only chooses the
// meshes (now with normals) and where to put each hinged pair.
//
// MATERIALS: every object has a material (ka, kd, ks, shininess, specTint).  The assignment
// allows one material for the whole scene; this scene uses several so the effect of each
// parameter is visible: matte clay, plastic, very glossy plastic, and gold-tinted metal.
//
// New code for Assignment 3 (see README.md, "Sources and attribution").

import { mat4, mult, translate } from '../../../common/MV.mjs';
import { scaleMatrix, rotateY } from '../model-view-projection/matrixUtil.mjs';
import { buildModelParts } from '../model-view-projection/student.mjs';
import { litCube, ground, sphere, cone, FACE_PALETTE } from './geometry.mjs';

// ka/kd/ks: how strongly the surface reflects ambient / diffuse / specular light.
// shininess: the specular exponent (large = small, sharp highlight).
// specTint: colour of the highlight (white for plastics, tinted for metals).
export const MATERIALS = {
  clay:    { ka: 0.35, kd: 0.90, ks: 0.04, shininess: 6,   specTint: [1, 1, 1] },
  plastic: { ka: 0.25, kd: 0.80, ks: 0.55, shininess: 48,  specTint: [1, 1, 1] },
  glossy:  { ka: 0.20, kd: 0.70, ks: 0.90, shininess: 160, specTint: [1, 1, 1] },
  gold:    { ka: 0.30, kd: 0.55, ks: 1.00, shininess: 80,  specTint: [1.0, 0.82, 0.45] },
  ground:  { ka: 0.30, kd: 0.85, ks: 0.12, shininess: 14,  specTint: [1, 1, 1] },
};

const COLOURS = {
  red: [0.90, 0.25, 0.25], green: [0.30, 0.80, 0.40], blue: [0.25, 0.45, 0.95], purple: [0.65, 0.35, 0.85],
  cyan: [0.25, 0.80, 0.85], orange: [0.95, 0.60, 0.20], yellow: [0.95, 0.85, 0.30], pink: [0.95, 0.50, 0.70],
  gold: [0.95, 0.78, 0.30], copper: [0.85, 0.45, 0.30], leaf: [0.18, 0.55, 0.28], leafDark: [0.12, 0.42, 0.22],
};
const CYCLE = ['red', 'green', 'blue', 'purple', 'cyan', 'orange', 'yellow', 'pink'];

// Place something: translate * rotateY * scale (read right to left, like buildModelMatrix in Assignment 2).
const place = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) =>
  mult(translate(x, y, z), mult(rotateY(ry), scaleMatrix(sx, sy, sz)));

export function createScene() {
  const cubes = new Map();
  const spheres = new Map();
  const cube = name => { if (!cubes.has(name)) cubes.set(name, litCube(COLOURS[name])); return cubes.get(name); };
  const ball = name => { if (!spheres.has(name)) spheres.set(name, sphere(1, 20, 32, COLOURS[name])); return spheres.get(name); };

  // Three pairs of meshes for the hinged model.  Names match what buildModelParts() expects.
  const hingeSets = {
    metal: { cubeA: litCube(COLOURS.gold), cubeB: litCube(COLOURS.copper) },
    duo: { cubeA: litCube(COLOURS.blue), cubeB: litCube(COLOURS.orange) },   // the two colours of the hinged-cubes example
    faces: { cubeA: litCube(FACE_PALETTE), cubeB: litCube([...FACE_PALETTE.slice(2), ...FACE_PALETTE.slice(0, 2)]) },
  };

  const statics = [];   // never move
  const hinges = [];    // hinged pairs: { set, material, placement, phase }
  const add = (mesh, model, material) => statics.push({ mesh, model, material });

  add(ground(120, 48), mat4(), MATERIALS.ground);

  // Monument: the hinge edge (model-space Y axis) stands at the world origin, which is
  // also what the spiral looks at.
  hinges.push({ set: hingeSets.metal, material: MATERIALS.gold, placement: place(0, 1.5, 0, 0, 3), phase: 0 });

  // Avenue.
  const stations = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  stations.forEach((z, k) => {
    for (const side of [-1, 1]) {
      const x = side * 6.5;
      if ((k + (side > 0 ? 1 : 0)) % 2 === 0) {
        const kind = ['duo', 'faces', 'duo'][k % 3];
        hinges.push({
          set: hingeSets[kind], material: kind === 'faces' ? MATERIALS.glossy : MATERIALS.plastic,
          placement: place(x, 1, z, side * 40, 2), phase: (k * 0.17 + (side > 0 ? 0.5 : 0)) % 1,
        });
      } else {
        const h = 2.5 + (k % 3) * 1.2;
        add(cube(CYCLE[(k + (side > 0 ? 3 : 0)) % CYCLE.length]), place(x, h / 2, z, 0, 1.4, h, 1.4), k % 2 ? MATERIALS.plastic : MATERIALS.clay);
      }
      // a sphere between stations
      add(ball(CYCLE[(k * 2 + (side > 0 ? 1 : 0)) % CYCLE.length]), place(x, 0.8, z + 5, 0, 0.8), k % 2 ? MATERIALS.gold : MATERIALS.glossy);
    }
  });

  // Ring of spheres around the monument.
  const ringMaterials = [MATERIALS.plastic, MATERIALS.glossy, MATERIALS.gold, MATERIALS.clay];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * Math.PI;
    add(ball(CYCLE[i]), place(14 * Math.sin(a), 1.4, 14 * Math.cos(a), 0, 1.4), ringMaterials[i % 4]);
  }

  // Trees (cones) on both sides of the avenue.
  const treeMesh = [cone(0.5, 1, 24, COLOURS.leaf), cone(0.5, 1, 24, COLOURS.leafDark)];
  for (let z = -40, i = 0; z <= 40; z += 8, i++) {
    for (const side of [-1, 1]) {
      add(treeMesh[(i + (side > 0 ? 1 : 0)) % 2], place(side * 18, 0, z, 0, 3.5, 6 + (i % 3), 3.5), MATERIALS.clay);
    }
  }

  // The little ball that shows where the light is.
  const markerMesh = sphere(1, 10, 16, [1, 1, 1]);

  // `t` is time in seconds; `params` is state.scene.
  function build(t, params) {
    const items = statics.slice();
    for (const h of hinges) {
      // Hinge angle between 0 and 180 degrees: 90 + 90 sin(...) swings the cubes together and apart.
      const angle = params.animateHinges ? 90 + 90 * Math.sin(2 * Math.PI * (params.hingeRate * t + h.phase)) : params.hingeAngle;
      for (const part of buildModelParts(h.set, t, { angle })) {
        items.push({ mesh: part.mesh, model: mult(h.placement, part.matrix), material: h.material });
      }
    }
    return items;
  }

  return { build, markerMesh };
}

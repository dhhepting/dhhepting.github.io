// STUDENT FILE: solution for Assignment 2.
//
// Matrices come from Common/MV.mjs (mat4, translate, mult, lookAt, perspective, ortho)
// and matrixUtil.mjs (rotateX/Y/Z, scaleMatrix).
import { mat4, translate, mult, lookAt } from '../../../../common/MV.mjs';
import { colouredCube } from './geometry.mjs';
import { scaleMatrix, rotateX, rotateY, rotateZ } from './matrixUtil.mjs';

// ---- Model: two cubes joined by a hinge ----------------------------------------
//
// The hinged-cubes model. The hinge is the vertical edge on the model's Y axis.
// Cube A fills the quadrant between +X and +Z (seen from above); cube B is the
// same cube swung about the hinge. With theta the hinge angle in degrees:
//
//   theta =   0  B sits flush against A (a 2x1x1 slab)
//   theta =  90  B is in the opposite quadrant, touching A only along the hinge edge
//   theta = 180  B sits flush against A's other face
//
// colouredCube() is centred on the origin with edge length 1, so each part first
// translates the cube by (0.5, 0, 0.5) to put its hinge edge on the Y axis.

const HINGE_DEFAULT = { angle: 90 };

// Called once. Build every mesh the model needs.
// Two separate meshes so the cubes can have different edge colours.
export function createModelMeshes() {
  return {
    cubeA: colouredCube(0.5),
    cubeB: colouredCube(0.5, [1.0, 0.78, 0.28]),
  };
}

// Called every frame. Return the parts of the model as [{ mesh, matrix }].
// `matrix` places a part inside the model's own space (before M is applied).
// `hinge` = { angle } (degrees) comes from the UI; it is the only thing that moves B
// relative to A. Everything else (M, V, P) moves the pair together, which is
// what shows they are attached.
export function buildModelParts(meshes, seconds, hinge = HINGE_DEFAULT) {
  // Move the unit cube so its edge at (-0.5, *, -0.5) lands on the Y axis.
  const toHingeQuadrant = translate(0.5, 0, 0.5);

  // A is fixed in model space.
  const matrixA = toHingeQuadrant;

  // B = the same placement, then swung about the hinge (the Y axis).
  // rotateY(phi) moves a point at angle psi (measured from +X toward +Z) to psi - phi,
  // hence the minus sign: B starts at psi in [90, 180] and opens by theta.
  const swing = rotateY(-(90 + hinge.angle));
  const matrixB = mult(swing, toHingeQuadrant);

  return [
    { mesh: meshes.cubeA, matrix: matrixA },
    { mesh: meshes.cubeB, matrix: matrixB },
  ];
}

// M: model space -> world space (already done for you).
// model = { translate: [x,y,z], rotate: [rx,ry,rz] (degrees), scale: [x,y,z] }
export function buildModelMatrix(model) {
  const [tx, ty, tz] = model.translate;
  const [rx, ry, rz] = model.rotate;
  const [sx, sy, sz] = model.scale;
  // Read right to left: scale, then rotate about x, y, z, then translate.
  return mult(translate(tx, ty, tz), mult(rotateZ(rz), mult(rotateY(ry), mult(rotateX(rx), scaleMatrix(sx, sy, sz)))));
}

// ---- View: two ways to set up the camera ------------------------------------

// Camera setup 1: eye, at and up are vec3 objects. One call to lookAt().
// (lookAt builds the camera's n, u, v axes from eye/at/up and returns R * T(-eye).)
export function buildViewLookAt(eye, at, up) {
  return lookAt(eye, at, up);
}

// Camera setup 2: position + Euler angles (degrees).
// The camera's own placement is "orient, then move to position":
//     C = T(position) * Ry(yaw) * Rx(pitch) * Rz(roll)
// The view matrix is its inverse. The inverse of a product reverses the order and
// inverts each factor (rotations invert by negating the angle, T by negating the offset):
//     V = C^-1 = Rz(-roll) * Rx(-pitch) * Ry(-yaw) * T(-position)
// With all angles 0 this is just T(-position).
export function buildViewEuler(position, pitch, yaw, roll) {
  const T = translate(-position[0], -position[1], -position[2]);
  const R = mult(rotateZ(-roll), mult(rotateX(-pitch), rotateY(-yaw)));
  return mult(R, T);
}

// ---- Projection: two kinds ----------------------------------------------------

// Perspective. fovy in degrees; aspect = canvas width / height.
// Maps the frustum (camera looks down -z) to the NDC cube [-1,1]^3 after the divide by w = -z_eye:
//   | f/aspect  0       0                    0                  |
//   |    0      f       0                    0                  |   f = 1 / tan(fovy / 2)
//   |    0      0   -(far+near)/(far-near)  -2*far*near/(far-near)|
//   |    0      0      -1                    0                  |
export function buildPerspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan((fovy * Math.PI) / 360);   // fovy/2 in radians
  const d = far - near;
  return mat4(
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, -(far + near) / d, -2 * far * near / d,
    0, 0, -1, 0);
}

// Parallel (orthographic). `size` is half the height of the view volume, so
// top = size, bottom = -size, left/right = -+size * aspect. ortho() with those
// bounds simplifies to a scale and a shift in z only:
//   | 1/(size*aspect)   0        0              0             |
//   |       0         1/size     0              0             |
//   |       0           0    -2/(far-near)  -(far+near)/(far-near) |
//   |       0           0        0              1             |
export function buildParallel(size, aspect, near, far) {
  const right = size * aspect;
  const d = far - near;
  return mat4(
    1 / right, 0, 0, 0,
    0, 1 / size, 0, 0,
    0, 0, -2 / d, -(far + near) / d,
    0, 0, 0, 1);
}

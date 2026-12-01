// Minimal 4x4 / 3x3 matrix helpers.
//
// Matrices are column-major Float32Arrays, i.e. exactly the layout WebGL wants, so no
// flatten() step is needed. m[column * 4 + row].
//
// This replaces the handful of MV.js calls the original demos used (mat4, mult, rotate,
// ortho, normalMatrix). Swap in Common/MV.mjs later if you prefer; only main.mjs uses these.

export function identity() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

/** Returns a * b (apply b first, then a). */
export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

export function translation(x, y, z) {
  const m = identity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

/** Rotation by `degrees` about the principal axis 'x', 'y' or 'z' (right-handed). */
export function rotation(degrees, axis) {
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const m = identity();
  if (axis === 'x') { m[5] = c; m[6] = s; m[9] = -s; m[10] = c; }
  else if (axis === 'y') { m[0] = c; m[2] = -s; m[8] = s; m[10] = c; }
  else if (axis === 'z') { m[0] = c; m[1] = s; m[4] = -s; m[5] = c; }
  else throw new Error(`rotation: unknown axis "${axis}"`);
  return m;
}

export function ortho(left, right, bottom, top, near, far) {
  const m = new Float32Array(16);
  m[0] = 2 / (right - left);
  m[5] = 2 / (top - bottom);
  m[10] = -2 / (far - near);
  m[12] = -(right + left) / (right - left);
  m[13] = -(top + bottom) / (top - bottom);
  m[14] = -(far + near) / (far - near);
  m[15] = 1;
  return m;
}

export function perspective(fovyDegrees, aspect, near, far) {
  const f = 1 / Math.tan((fovyDegrees * Math.PI) / 360);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

/** Inverse-transpose of the upper-left 3x3 of a 4x4 (column-major 3x3 result). */
export function normalMatrix(m) {
  const a00 = m[0], a10 = m[1], a20 = m[2];
  const a01 = m[4], a11 = m[5], a21 = m[6];
  const a02 = m[8], a12 = m[9], a22 = m[10];

  const c00 = a11 * a22 - a12 * a21;
  const c01 = -(a10 * a22 - a12 * a20);
  const c02 = a10 * a21 - a11 * a20;
  const c10 = -(a01 * a22 - a02 * a21);
  const c11 = a00 * a22 - a02 * a20;
  const c12 = -(a00 * a21 - a01 * a20);
  const c20 = a01 * a12 - a02 * a11;
  const c21 = -(a00 * a12 - a02 * a10);
  const c22 = a00 * a11 - a01 * a10;

  const det = a00 * c00 + a01 * c01 + a02 * c02;
  const inv = det === 0 ? 0 : 1 / det;

  // inverse-transpose = cofactor matrix / det; store column-major
  const out = new Float32Array(9);
  out[0] = c00 * inv; out[1] = c10 * inv; out[2] = c20 * inv;
  out[3] = c01 * inv; out[4] = c11 * inv; out[5] = c21 * inv;
  out[6] = c02 * inv; out[7] = c12 * inv; out[8] = c22 * inv;
  return out;
}

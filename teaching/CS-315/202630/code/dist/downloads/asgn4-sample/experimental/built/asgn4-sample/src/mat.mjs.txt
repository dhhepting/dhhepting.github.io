// Minimal column-major 4x4 matrix helpers (same layout as Common/MV.mjs once flattened).
// Swap these for MV.mjs's perspective / translate / rotate / mult if preferred.

export function identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function multiply(a, b) {            // returns a * b
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 4; row++) {
            let sum = 0;
            for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
            out[col * 4 + row] = sum;
        }
    }
    return out;
}

export function translate(x, y, z) {
    const m = identity();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
}

export function rotateX(deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), m = identity();
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
    return m;
}

export function rotateY(deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), m = identity();
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
    return m;
}

export function rotateZ(deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), m = identity();
    m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
    return m;
}

export function perspective(fovyDeg, aspect, near, far) {
    const f = 1 / Math.tan(fovyDeg * Math.PI / 360), nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
    return m;
}

// Upper-left 3x3 of a rigid (rotation + translation) 4x4, column-major.
export function upper3x3(m) {
    return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}

export function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

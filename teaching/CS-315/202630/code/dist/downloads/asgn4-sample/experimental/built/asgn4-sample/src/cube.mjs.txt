// A unit cube with per-face normal, tangent and texture coordinates, drawn with the
// bump-mapped, lit shader. Every face shows the same evolving diffusion texture.

import { createProgram, uniformLocations } from './gl-util.mjs';
import { hexToRgb } from './mat.mjs';
import cubeVert from '../shaders/cube.vert?raw';
import cubeFrag from '../shaders/cube.frag?raw';

// [normal, s-axis, t-axis] for each face. In every row s x t = normal, so the winding is
// counter-clockwise seen from outside, and cross(normal, tangent) points along +t.
const FACES = [
    [[ 0,  0,  1], [ 1, 0,  0], [0, 1,  0]],   // +Z
    [[ 0,  0, -1], [-1, 0,  0], [0, 1,  0]],   // -Z
    [[ 1,  0,  0], [ 0, 0, -1], [0, 1,  0]],   // +X
    [[-1,  0,  0], [ 0, 0,  1], [0, 1,  0]],   // -X
    [[ 0,  1,  0], [ 1, 0,  0], [0, 0, -1]],   // +Y
    [[ 0, -1,  0], [ 1, 0,  0], [0, 0,  1]],   // -Y
];

function buildGeometry() {
    const verts = [];      // interleaved: position(3) normal(3) tangent(3) uv(2)
    const indices = [];
    FACES.forEach(([n, s, t], f) => {
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const pos = [0, 1, 2].map(i => 0.5 * n[i] + 0.5 * (a * s[i] + b * t[i]));
            verts.push(...pos, ...n, ...s, (a + 1) / 2, (b + 1) / 2);
        }
        const o = f * 4;
        indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
}

export class Cube {
    constructor(gl) {
        this.gl = gl;
        this.program = createProgram(gl, cubeVert, cubeFrag, 'cube');
        this.uniforms = uniformLocations(gl, this.program);

        const { verts, indices } = buildGeometry();
        this.indexCount = indices.length;

        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);

        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

        const stride = 11 * 4;
        const attrib = (name, size, offset) => {
            const loc = gl.getAttribLocation(this.program, name);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset * 4);
        };
        attrib('aPosition', 3, 0);
        attrib('aNormal', 3, 3);
        attrib('aTangent', 3, 6);
        attrib('aUv', 2, 9);

        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
    }

    draw({ fieldTexture, texelSize, modelView, projection, normalMatrix, p, lightPos }) {
        const gl = this.gl, u = this.uniforms;
        gl.useProgram(this.program);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
        gl.uniform1i(u.uField, 0);
        gl.uniform2f(u.uTexel, texelSize, texelSize);

        gl.uniformMatrix4fv(u.uModelView, false, modelView);
        gl.uniformMatrix4fv(u.uProjection, false, projection);
        gl.uniformMatrix3fv(u.uNormalMatrix, false, normalMatrix);

        gl.uniform3fv(u.uColorLow, hexToRgb(p.colorLow));
        gl.uniform3fv(u.uColorHigh, hexToRgb(p.colorHigh));
        gl.uniform3fv(u.uLightPos, lightPos);
        gl.uniform1f(u.uAmbient, p.ambient);
        gl.uniform1f(u.uDiffuse, p.diffuse);
        gl.uniform1f(u.uSpecular, p.specular);
        gl.uniform1f(u.uShininess, p.shininess);
        gl.uniform1f(u.uBump, p.bump);
        gl.uniform1i(u.uUseLighting, p.useLighting ? 1 : 0);
        gl.uniform1i(u.uUseBump, p.useBump ? 1 : 0);

        gl.bindVertexArray(this.vao);
        gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
    }
}

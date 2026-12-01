// WebGL2 renderer for indexed meshes with instancing. No DOM access besides the canvas it is
// given: the controller (main.mjs) owns all UI, the renderer only draws.

import { normalMatrix } from './math.mjs';

export const MODE = {
  CONSTANT: 0, FLAT: 1, GOURAUD: 2, PHONG: 3, TOON: 4, NORMALS: 5, CHECK: 6,
};

// Light and material from the original demos (teapot4/5.js).
const LIGHT_AMBIENT = [0.2, 0.2, 0.2, 1.0];
const LIGHT_DIFFUSE = [1.0, 1.0, 1.0, 1.0];
const LIGHT_SPECULAR = [1.0, 1.0, 1.0, 1.0];
const MATERIAL_AMBIENT = [1.0, 0.0, 1.0, 1.0];
const MATERIAL_DIFFUSE = [1.0, 0.8, 0.0, 1.0];
const MATERIAL_SPECULAR = [1.0, 0.8, 0.0, 1.0];
const MATERIAL_SHININESS = 10.0;
// Directional light from upper right, in front of the screen (teapot5.js used (10, 10, 10, 0)).
const LIGHT_EYE = (() => { const v = [10, 10, 10]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l, 0]; })();

const product = (a, b) => a.map((x, i) => x * b[i]);

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source.trim());
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error:\n${log}`);
  }
  return shader;
}

export class TeapotRenderer {
  constructor(canvas, vertexSource, fragmentSource) {
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) throw new Error('WebGL 2.0 is not available in this browser');
    this.gl = gl;
    this.canvas = canvas;

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Program link error:\n${gl.getProgramInfoLog(program)}`);
    this.program = program;
    gl.useProgram(program);

    this.u = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(program, i).name;
      this.u[name] = gl.getUniformLocation(program, name);
    }

    // Shared vertex buffers; one VAO per primitive type (triangles / lines) differing only in the
    // element array buffer.
    this.positionBuffer = gl.createBuffer();
    this.normalBuffer = gl.createBuffer();
    this.offsetBuffer = gl.createBuffer();
    this.triangleBuffer = gl.createBuffer();
    this.lineBuffer = gl.createBuffer();
    this.triangleVao = this.#makeVao(this.triangleBuffer);
    this.lineVao = this.#makeVao(this.lineBuffer);

    this.triangleCount = 0; // index count
    this.lineCount = 0;
    this.instanceCount = 1;

    // Constant lighting uniforms
    gl.uniform4fv(this.u.uLight, LIGHT_EYE);
    gl.uniform4fv(this.u.uAmbientProduct, product(LIGHT_AMBIENT, MATERIAL_AMBIENT));
    gl.uniform4fv(this.u.uDiffuseProduct, product(LIGHT_DIFFUSE, MATERIAL_DIFFUSE));
    gl.uniform4fv(this.u.uSpecularProduct, product(LIGHT_SPECULAR, MATERIAL_SPECULAR));
    gl.uniform1f(this.u.uShininess, MATERIAL_SHININESS);
    gl.uniform1f(this.u.uToonThreshold, 0.5);

    this.setInstances({ dims: [1, 1, 1], spacing: 1 });
  }

  #makeVao(elementBuffer) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.offsetBuffer);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1); // advance once per instance, not per vertex
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elementBuffer);
    gl.bindVertexArray(null);
    return vao;
  }

  /** Upload a mesh (see mesh.mjs). */
  setMesh(mesh) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    // The element array buffer binding lives in the VAO, so bind through it.
    gl.bindVertexArray(this.triangleVao);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    this.triangleCount = mesh.indices.length;
    gl.bindVertexArray(this.lineVao);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.wireIndices, gl.STATIC_DRAW);
    this.lineCount = mesh.wireIndices.length;
    gl.bindVertexArray(null);
  }

  /** dims = [nx, ny, nz] teapots on a grid centred on the origin, `spacing` apart. */
  setInstances({ dims, spacing }) {
    const gl = this.gl;
    const [nx, ny, nz] = dims;
    const offsets = new Float32Array(nx * ny * nz * 3);
    // same id order the shader uses to decompose gl_InstanceID: id = (ix*ny + iy)*nz + iz
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          const o = ((ix * ny + iy) * nz + iz) * 3;
          offsets[o] = (ix - (nx - 1) / 2) * spacing;
          offsets[o + 1] = (iy - (ny - 1) / 2) * spacing;
          offsets[o + 2] = (iz - (nz - 1) / 2) * spacing;
        }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.offsetBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, offsets, gl.STATIC_DRAW);
    this.instanceCount = nx * ny * nz;
    gl.uniform3i(this.u.uGrid, nx, ny, nz);
  }

  /**
   * @param {object} s
   * @param {Float32Array} s.modelView
   * @param {Float32Array} s.projection
   * @param {object} s.shading  { kind: 'wire'|'hidden'|'solid', mode, overlay, toon? : {dark, lit} }
   * @param {boolean} s.tint
   */
  draw({ modelView, projection, shading, tint }) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.u.uModelView, false, modelView);
    gl.uniformMatrix4fv(this.u.uProjection, false, projection);
    gl.uniformMatrix3fv(this.u.uNormalMatrix, false, normalMatrix(modelView));
    gl.uniform1i(this.u.uTint, tint ? 1 : 0);
    if (shading.toon) {
      gl.uniform3fv(this.u.uToonDark, shading.toon.dark);
      gl.uniform3fv(this.u.uToonLit, shading.toon.lit);
    }

    const drawTriangles = () => {
      gl.bindVertexArray(this.triangleVao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.triangleCount, gl.UNSIGNED_INT, 0, this.instanceCount);
    };
    const drawLines = (r, g, b) => {
      gl.uniform1i(this.u.uMode, MODE.CONSTANT);
      gl.uniform4f(this.u.uColor, r, g, b, 1);
      gl.bindVertexArray(this.lineVao);
      gl.drawElementsInstanced(gl.LINES, this.lineCount, gl.UNSIGNED_INT, 0, this.instanceCount);
    };

    if (shading.kind === 'wire') {
      // see-through wireframe, like teapot1-3: no depth test, one draw call for ALL lines
      gl.disable(gl.DEPTH_TEST);
      drawLines(1, 0, 0);
    } else if (shading.kind === 'hidden') {
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.uniform1i(this.u.uMode, MODE.CONSTANT);
      gl.uniform4f(this.u.uColor, 1, 1, 1, 1);
      drawTriangles();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthFunc(gl.LEQUAL);
      drawLines(1, 0, 0);
    } else {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      if (shading.overlay) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); }
      gl.uniform1i(this.u.uMode, shading.mode);
      drawTriangles();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (shading.overlay) drawLines(0.08, 0.08, 0.08);
    }
    gl.bindVertexArray(null);
    return gl.getError();
  }
}

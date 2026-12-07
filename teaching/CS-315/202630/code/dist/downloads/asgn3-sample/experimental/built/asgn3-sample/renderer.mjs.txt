// renderer.mjs -- the only file that calls WebGL2.  DOM-free: it is given a context.
//
// Give it matrices, a light, shading settings and a list of items; it draws them.
//
// WebGL2 FUNCTIONS USED (what each one does)
// ------------------------------------------
//  Setup (once)
//   initShaders(gl, vs, fs)        course helper (common/initShadersJS.mjs): createShader +
//                                  shaderSource + compileShader for each stage, then
//                                  createProgram + attachShader + linkProgram.
//   gl.getAttribLocation           index of a vertex-shader `in` variable (aPosition ...).
//   gl.getUniformLocation          handle of a `uniform` variable, needed to set its value.
//   gl.enable(gl.DEPTH_TEST)       hidden-surface removal: keep the fragment nearest the camera.
//  Uploading a mesh (once per mesh)
//   gl.createVertexArray           a Vertex Array Object (VAO): remembers which buffer feeds
//                                  which attribute and how it is laid out, so drawing a mesh
//                                  later needs only one bindVertexArray call.
//   gl.bindVertexArray             make a VAO current.
//   gl.createBuffer / gl.bindBuffer(gl.ARRAY_BUFFER, ...)   a GPU buffer for vertex data.
//   gl.bufferData(..., gl.STATIC_DRAW)   copy the Float32Array to the GPU; STATIC_DRAW tells
//                                  the driver it will be written once and drawn many times.
//   gl.enableVertexAttribArray     switch an attribute on (off by default).
//   gl.vertexAttribPointer(loc, size, type, normalize, stride, offset)
//                                  describes the interleaved layout: 3 floats per attribute,
//                                  48-byte stride, starting at the given byte offset.
//  Every frame
//   gl.viewport                    which part of the canvas to draw into.
//   gl.clearColor / gl.clear       fill colour and depth buffers before drawing.
//   gl.useProgram                  select the shader program.
//   gl.uniform1f / 1i / 3f / 3fv, gl.uniformMatrix4fv
//                                  set shader uniforms. uniformMatrix4fv's 2nd argument
//                                  (transpose) must be false in WebGL; MV.mjs's flatten()
//                                  already writes the matrix in column-major order.
//   gl.drawArrays(gl.TRIANGLES, 0, n)   run the pipeline on n vertices, three per triangle.
//
// SOURCES: the structure (upload once into a VAO, draw with drawArrays, matrices composed
// in JavaScript and passed as uniforms) follows the Assignment 2 framework's renderer.mjs
// and the hinged-cubes example, both course-provided.  The material/light uniforms and the
// per-item draw loop are new for Assignment 3.

import { flatten, mult } from '../../../common/MV.mjs';
import { initShaders } from '../../../common/initShadersJS.mjs';
import { VERTEX_SHADER, FRAGMENT_SHADER } from './shaders.mjs';
import { FLOATS_PER_VERTEX } from './geometry.mjs';

const FLOAT = Float32Array.BYTES_PER_ELEMENT;
const UNIFORMS = [
  'uModelView', 'uProjection', 'uInterp', 'uUnlit', 'uUnlitColor',
  'uLightPosEye', 'uLightColor', 'uAmbient', 'uDiffuse', 'uSpecular', 'uAttenLinear', 'uAttenQuad', 'uBlinn',
  'uKa', 'uKd', 'uKs', 'uSpecTint', 'uShininess',
];

export class FlyRenderer {
  #gl;
  #loc = {};
  #uploaded = new WeakMap();   // mesh -> { vao, count }, so each mesh is uploaded once

  constructor(gl) {
    this.#gl = gl;
    const program = initShaders(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    gl.useProgram(program);
    for (const name of UNIFORMS) this.#loc[name] = gl.getUniformLocation(program, name);
    this.#loc.aPosition = gl.getAttribLocation(program, 'aPosition');
    this.#loc.aNormal = gl.getAttribLocation(program, 'aNormal');
    this.#loc.aFaceNormal = gl.getAttribLocation(program, 'aFaceNormal');
    this.#loc.aColor = gl.getAttribLocation(program, 'aColor');
    gl.enable(gl.DEPTH_TEST);
  }

  // frame = {
  //   clear:      [r,g,b],
  //   view:       mat4  (V, from student.mjs),
  //   projection: mat4  (P, from student.mjs),
  //   light:      { posEye:[x,y,z], colour:[r,g,b], ambient, diffuse, specular, attenLinear, attenQuad },
  //   shading:    { interp: 0|1|2 (flat|Gouraud|Phong), blinn: boolean, shininessScale },
  //   items:      [{ mesh, model: mat4, material, unlit?, unlitColour?, eyeSpace? }]
  // }
  // `eyeSpace: true` means `model` is already a modelview matrix (used for a light that rides with the camera).
  render({ clear, view, projection, light, shading, items }) {
    const gl = this.#gl;
    const L = this.#loc;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(clear[0], clear[1], clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Uniforms that are the same for every object this frame.
    gl.uniformMatrix4fv(L.uProjection, false, flatten(projection));
    gl.uniform1i(L.uInterp, shading.interp);
    gl.uniform1i(L.uBlinn, shading.blinn ? 1 : 0);
    gl.uniform3fv(L.uLightPosEye, light.posEye);
    gl.uniform3fv(L.uLightColor, light.colour);
    gl.uniform1f(L.uAmbient, light.ambient);
    gl.uniform1f(L.uDiffuse, light.diffuse);
    gl.uniform1f(L.uSpecular, light.specular);
    gl.uniform1f(L.uAttenLinear, light.attenLinear);
    gl.uniform1f(L.uAttenQuad, light.attenQuad);

    for (const item of items) {
      const gpu = this.#upload(item.mesh);
      const modelView = item.eyeSpace ? item.model : mult(view, item.model);
      gl.uniformMatrix4fv(L.uModelView, false, flatten(modelView));

      gl.uniform1i(L.uUnlit, item.unlit ? 1 : 0);
      if (item.unlit) gl.uniform3fv(L.uUnlitColor, item.unlitColour);
      else {
        const m = item.material;           // per-object material: this is how objects differ in "shininess"
        gl.uniform1f(L.uKa, m.ka);
        gl.uniform1f(L.uKd, m.kd);
        gl.uniform1f(L.uKs, m.ks);
        gl.uniform3fv(L.uSpecTint, m.specTint);
        gl.uniform1f(L.uShininess, Math.max(1, m.shininess * shading.shininessScale));
      }

      gl.bindVertexArray(gpu.vao);
      gl.drawArrays(gl.TRIANGLES, 0, gpu.count);
    }
    gl.bindVertexArray(null);
  }

  #upload(mesh) {
    let gpu = this.#uploaded.get(mesh);
    if (gpu) return gpu;
    const gl = this.#gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    const stride = FLOATS_PER_VERTEX * FLOAT;
    // attribute, byte offset inside one vertex: position 0, smooth normal 3, face normal 6, colour 9 floats
    for (const [location, floats] of [[this.#loc.aPosition, 0], [this.#loc.aNormal, 3], [this.#loc.aFaceNormal, 6], [this.#loc.aColor, 9]]) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, stride, floats * FLOAT);
    }
    gl.bindVertexArray(null);
    gpu = { vao, count: mesh.count };
    this.#uploaded.set(mesh, gpu);
    return gpu;
  }
}

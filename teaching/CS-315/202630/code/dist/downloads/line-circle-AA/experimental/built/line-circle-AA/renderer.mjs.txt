// renderer.mjs
// DOM-free WebGL2 renderer for a square grid of cells. One instance per
// canvas/context. Dependency flows controller -> renderer only: this module
// never touches `document` or `window`; it is handed a WebGL2 context.

const CELL_VERT = `#version 300 es
in vec2 aCorner;   // unit-quad corner, in [0,1]
in vec2 aCell;     // per-instance cell coordinate (integer, as float)
in float aAlpha;   // per-instance coverage, in (0,1]
uniform float uGridSize;
out float vAlpha;
void main() {
  vec2 gridPos = aCell + aCorner;
  vec2 ndc = (gridPos / uGridSize) * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  vAlpha = aAlpha;
}`;

// Cells are composited against a white background IN LINEAR LIGHT and then
// re-encoded to sRGB, so partial-coverage greys read correctly instead of too
// dark. Output is opaque: each pixel belongs to exactly one cell (the circle
// is deduped by max coverage upstream), so no blend state is needed, and a
// coverage of 1 round-trips to exactly uColor.
const CELL_FRAG = `#version 300 es
precision highp float;
uniform vec3 uColor;
in float vAlpha;
out vec4 fragColor;
float toLinear(float c) { return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4); }
float toSrgb(float c)   { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }
vec3 toLinear3(vec3 c)  { return vec3(toLinear(c.r), toLinear(c.g), toLinear(c.b)); }
vec3 toSrgb3(vec3 c)    { return vec3(toSrgb(c.r), toSrgb(c.g), toSrgb(c.b)); }
void main() {
  vec3 outLin = mix(vec3(1.0), toLinear3(uColor), vAlpha);
  fragColor = vec4(toSrgb3(outLin), 1.0);
}`;

// Shared by grid lines, the filled stroke (MSAA method), the overlay, and the
// handles. gl_PointSize only matters for POINTS, so setting it is harmless.
const LINE_VERT = `#version 300 es
in vec2 aPos;      // grid-space position, 0 .. uGridSize
uniform float uGridSize;
uniform float uPointSize;
void main() {
  vec2 ndc = (aPos / uGridSize) * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = uPointSize;
}`;

const SOLID_FRAG = `#version 300 es
precision highp float;
uniform vec3 uColor;
out vec4 fragColor;
void main() { fragColor = vec4(uColor, 1.0); }`;

function compile(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'shader compile failed');
  }
  return shader;
}

function link(gl, vertSrc, fragSrc) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertSrc));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragSrc));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'program link failed');
  }
  return program;
}

const INSTANCE_STRIDE = 3 * 4;   // x, y, alpha -> 12 bytes

export class GridRenderer {
  constructor(gl) {
    this.gl = gl;
    this.gridSize = 1;
    this.cellCount = 0;
    this.gridLineVertexCount = 0;
    this.strokeVertexCount = 0;
    this.strokeMode = gl.TRIANGLES;
    this.overlayVertexCount = 0;
    this.overlayMode = gl.LINES;
    this.handleCount = 0;
    this.handleSize = 12;
    this.fillColor = [0, 0, 0];
    this.gridColor = [0.82, 0.82, 0.86];
    this.overlayColor = [0.85, 0.15, 0.15];
    this.handleColor = [0.11, 0.45, 0.95];

    this.cellProgram = link(gl, CELL_VERT, CELL_FRAG);
    this.lineProgram = link(gl, LINE_VERT, SOLID_FRAG);

    this.cellLoc = {
      aCorner: gl.getAttribLocation(this.cellProgram, 'aCorner'),
      aCell: gl.getAttribLocation(this.cellProgram, 'aCell'),
      aAlpha: gl.getAttribLocation(this.cellProgram, 'aAlpha'),
      uGridSize: gl.getUniformLocation(this.cellProgram, 'uGridSize'),
      uColor: gl.getUniformLocation(this.cellProgram, 'uColor'),
    };
    this.lineLoc = {
      aPos: gl.getAttribLocation(this.lineProgram, 'aPos'),
      uGridSize: gl.getUniformLocation(this.lineProgram, 'uGridSize'),
      uColor: gl.getUniformLocation(this.lineProgram, 'uColor'),
      uPointSize: gl.getUniformLocation(this.lineProgram, 'uPointSize'),
    };

    // unit quad shared by every cell instance
    this.quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      0, 0,  1, 0,  1, 1,
      0, 0,  1, 1,  0, 1,
    ]), gl.STATIC_DRAW);

    // per-instance [x, y, alpha]
    this.instanceBuffer = gl.createBuffer();
    this.cellVAO = gl.createVertexArray();
    gl.bindVertexArray(this.cellVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(this.cellLoc.aCorner);
    gl.vertexAttribPointer(this.cellLoc.aCorner, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(this.cellLoc.aCorner, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.enableVertexAttribArray(this.cellLoc.aCell);
    gl.vertexAttribPointer(this.cellLoc.aCell, 2, gl.FLOAT, false, INSTANCE_STRIDE, 0);
    gl.vertexAttribDivisor(this.cellLoc.aCell, 1);
    gl.enableVertexAttribArray(this.cellLoc.aAlpha);
    gl.vertexAttribPointer(this.cellLoc.aAlpha, 1, gl.FLOAT, false, INSTANCE_STRIDE, 2 * 4);
    gl.vertexAttribDivisor(this.cellLoc.aAlpha, 1);
    gl.bindVertexArray(null);

    // line-program geometry: grid, stroke, overlay, handles
    this.gridBuffer = gl.createBuffer();
    this.gridVAO = this._lineVAO(this.gridBuffer);
    this.strokeBuffer = gl.createBuffer();
    this.strokeVAO = this._lineVAO(this.strokeBuffer);
    this.overlayBuffer = gl.createBuffer();
    this.overlayVAO = this._lineVAO(this.overlayBuffer);
    this.handleBuffer = gl.createBuffer();
    this.handleVAO = this._lineVAO(this.handleBuffer);

    gl.clearColor(1, 1, 1, 1);
  }

  _lineVAO(buffer) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(this.lineLoc.aPos);
    gl.vertexAttribPointer(this.lineLoc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  }

  setResolution(n) {
    const gl = this.gl;
    this.gridSize = n;
    const verts = [];
    for (let x = 0; x <= n; x += 1) { verts.push(x, 0, x, n); }
    for (let y = 0; y <= n; y += 1) { verts.push(0, y, n, y); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    this.gridLineVertexCount = verts.length / 2;
  }

  // cells: [i, j] (hard) or [i, j, coverage] (antialiased).
  setCells(cells) {
    const gl = this.gl;
    const data = new Float32Array(cells.length * 3);
    for (let k = 0; k < cells.length; k += 1) {
      const c = cells[k];
      data[3 * k] = c[0];
      data[3 * k + 1] = c[1];
      data[3 * k + 2] = c.length > 2 ? c[2] : 1;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    this.cellCount = cells.length;
  }

  // Filled geometry drawn in the fill colour (used for the hardware-MSAA
  // method, where the context's own multisampling smooths its edges).
  // vertices: flat grid-space [x,y,...]; mode: 'triangles' | 'strip'.
  setStroke(vertices, mode) {
    const gl = this.gl;
    this.strokeMode = mode === 'strip' ? gl.TRIANGLE_STRIP : gl.TRIANGLES;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.strokeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    this.strokeVertexCount = vertices.length / 2;
  }

  clearStroke() { this.strokeVertexCount = 0; }

  setFillColor(rgb) { this.fillColor = rgb; }

  setOverlay(vertices, mode) {
    const gl = this.gl;
    this.overlayMode = mode;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.overlayBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    this.overlayVertexCount = vertices.length / 2;
  }

  clearOverlay() { this.overlayVertexCount = 0; }

  setHandles(vertices) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.handleBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    this.handleCount = vertices.length / 2;
  }

  clearHandles() { this.handleCount = 0; }

  render() {
    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1. coverage-shaded cells
    if (this.cellCount > 0) {
      gl.useProgram(this.cellProgram);
      gl.uniform1f(this.cellLoc.uGridSize, this.gridSize);
      gl.uniform3fv(this.cellLoc.uColor, this.fillColor);
      gl.bindVertexArray(this.cellVAO);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.cellCount);
    }

    gl.useProgram(this.lineProgram);
    gl.uniform1f(this.lineLoc.uGridSize, this.gridSize);
    gl.uniform1f(this.lineLoc.uPointSize, 1.0);

    // 2. grid lines. Drawn AFTER the cells (so cell borders stay visible) but
    // BEFORE the stroke (so the filled stroke reads as a clean band instead of
    // being hatched by the grid).
    gl.uniform3fv(this.lineLoc.uColor, this.gridColor);
    gl.bindVertexArray(this.gridVAO);
    gl.drawArrays(gl.LINES, 0, this.gridLineVertexCount);

    // 3. filled stroke (the geometry methods: MSAA and aliased-geometry)
    if (this.strokeVertexCount > 0) {
      gl.uniform3fv(this.lineLoc.uColor, this.fillColor);
      gl.bindVertexArray(this.strokeVAO);
      gl.drawArrays(this.strokeMode, 0, this.strokeVertexCount);
    }

    // 4. ideal-shape overlay
    if (this.overlayVertexCount > 0) {
      gl.uniform3fv(this.lineLoc.uColor, this.overlayColor);
      gl.bindVertexArray(this.overlayVAO);
      gl.drawArrays(this.overlayMode, 0, this.overlayVertexCount);
    }

    // 5. drag handles
    if (this.handleCount > 0) {
      gl.uniform3fv(this.lineLoc.uColor, this.handleColor);
      gl.uniform1f(this.lineLoc.uPointSize, this.handleSize);
      gl.bindVertexArray(this.handleVAO);
      gl.drawArrays(gl.POINTS, 0, this.handleCount);
    }
    gl.bindVertexArray(null);
  }
}
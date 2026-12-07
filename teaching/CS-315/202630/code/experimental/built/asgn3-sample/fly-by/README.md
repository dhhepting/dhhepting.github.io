# Fly-by: lighting and shading (WebGL2) — Assignment 3

A WebGL2 program (HTML + JavaScript modules) that builds on Assignment 2. A camera flies through a
lit scene, and the page lets you change the flight, the light and the shading.

## Run it

Serve the top folder with any static web server (modules and files cannot load from `file://`):

    python3 -m http.server 8000

then open `http://localhost:8000/experimental/built/fly-by/app.html`.

## The three fly-by options

Choose one under **Fly-by option**. Each option keeps its **own** path, light and shading
settings; the panel always shows the settings of the option that is active.

| Option | Camera | Light |
|---|---|---|
| **1. Straight line** (autopilot) | flies along a line at constant speed (speed, height, sideways offset, start/end z, look up/down) | **moves with the camera**: it has a fixed offset in the camera's own frame (offset x/y/z) |
| **2. Circular spiral** (autopilot) | circles the monument while its radius and height slide inward and back out (orbit speed, outer/inner radius, heights, duration, look-at height) | **stationary** in the world (world position x/y/z) |
| **3. Manual** | you fly it: **W/S** forward/back, **A/D** strafe, **Q/E** down/up, **arrow keys** or **mouse drag** to look, roll slider | your choice with the "Light follows the camera" checkbox |

Autopilots can be paused and restarted. When you switch to manual flight it starts from where the
autopilot camera was, looking the same way. Click the picture first so it receives the keys.

## Lighting and shading controls (per option)

* **Light:** colour, ambient / diffuse / specular intensity, linear and quadratic attenuation, and
  either the offset from the camera (attached light) or the world position (stationary light).
  A small white ball shows where the light is (can be hidden under **Scene**).
* **Shading:** **Flat**, **Gouraud** (lighting per vertex) or **Phong** (lighting per pixel);
  **Blinn-Phong** or original **Phong** highlights; a shininess scale.
* **Materials:** several, in the scene itself: matte clay, plastic, very glossy plastic, gold-tinted
  metal, and the ground. Objects also have different colours.
* **Projection:** perspective or parallel, field of view / half height, near, far.
* **Scene:** swing the hinged cubes, or set their hinge angle by hand.

Things worth trying: under a shiny light, switch **Gouraud** ↔ **Phong** on the ground and the
spheres (Gouraud loses highlights that fall between vertices); switch **Flat** ↔ **Phong** on a sphere
(facets appear); compare **Phong** vs **Blinn-Phong** while lowering the shininess; in option 2 drag
the world position of the light; in option 1 change the offset to move the light off the camera.

## How it builds on Assignment 2

`fly-by` imports `../model-view-projection/student.mjs` directly, so the Assignment 2 solution is
what is being used here:

* `buildViewLookAt` — the views for fly-bys 1 and 2,
* `buildViewEuler` — the view for manual flight (position + pitch / yaw / roll),
* `buildPerspective`, `buildParallel` — the two projections,
* `buildModelParts` — the hinged-cube model: every hinged pair in the scene (and the gold
  monument) is placed by it; the cubes stay attached along the hinge edge while they swing.

## Files

* `app.html` — page and styles
* `main.mjs` — controller: DOM, input, frame loop, light placement
* `state.mjs` — all settings, one set per fly-by option
* `ui.mjs` — control table → panel
* `camera.mjs` — V and P from the state, using the Assignment 2 functions
* `flight.mjs` — straight-line path, spiral path, manual flight
* `scene.mjs` — meshes, materials, layout
* `geometry.mjs` — cube, ground, sphere and cone meshes **with normals**
* `shaders.mjs` — GLSL ES 3.00 vertex and fragment shaders (flat / Gouraud / Phong, Blinn-Phong)
* `renderer.mjs` — all WebGL2 calls

## WebGL2 functions used

All of them are in `renderer.mjs` (each is explained in the comment at the top of that file) except the first.

| Function | Purpose |
|---|---|
| `canvas.getContext('webgl2')` (`main.mjs`) | create the WebGL2 context |
| `createShader`, `shaderSource`, `compileShader`, `createProgram`, `attachShader`, `linkProgram` (via the course helper `initShaders`) | build the shader program |
| `getAttribLocation`, `getUniformLocation` | find the shader's inputs |
| `enable(DEPTH_TEST)` | hidden-surface removal |
| `createVertexArray`, `bindVertexArray` | remember buffer layout per mesh |
| `createBuffer`, `bindBuffer`, `bufferData(STATIC_DRAW)` | copy mesh data to the GPU once |
| `enableVertexAttribArray`, `vertexAttribPointer` | describe the interleaved position / normal / face normal / colour layout |
| `viewport`, `clearColor`, `clear` | start each frame |
| `useProgram` | choose the shader program |
| `uniform1f`, `uniform1i`, `uniform3fv`, `uniformMatrix4fv` | send matrices, light and material to the shaders |
| `drawArrays(TRIANGLES)` | draw a mesh |

## How lighting is done

Lighting is computed in **eye space** (the camera at the origin), using the Phong reflection model:

    colour = ambient + attenuation * ( diffuse * max(N·L, 0) + specular * pow(spec, shininess) )

`spec` is `N·H` (Blinn-Phong) or `R·V` (Phong). Because the camera sits at the origin of eye space,
a light attached to the camera is just a fixed eye-space position (option 1), while a stationary light
has its world position multiplied by V every frame (option 2). Normals are transformed by the inverse
transpose of the modelview matrix. The same `shade()` function is compiled into both shaders; calling
it in the vertex shader gives Flat (with a `flat` varying and the triangle's face normal) or Gouraud,
calling it in the fragment shader gives Phong shading.

## Sources and attribution

**Provided with the course (not my work):**
* `common/MV.mjs` — the matrix/vector library (the textbook's MV.js, Angel & Shreiner, as adapted for the course).
* `common/initShadersJS.mjs` — shader compile/link helper (header credits Alex Clarke 2026, based on the textbook's initShader).
* The Assignment 2 framework in `experimental/built/model-view-projection/` (everything except my edits to
  `student.mjs`): `pipeline.mjs`, `views.mjs`, `renderer.mjs`, `main.mjs`, `ui.mjs`, `state.mjs`, `geometry.mjs`,
  `matrixUtil.mjs`, shaders, page and styles.
* The hinged-cubes example (`experimental/built/hinged-cubes/`): the hinge geometry and the formula for
  cube B's matrix, which `student.mjs` follows. The cube corner/face tables and the six-face colour palette in
  `fly-by/geometry.mjs` come from the framework's `colouredCube()`.
* Design patterns reused from that course code, and credited in the file headers: the table-driven control
  panel (`ui.mjs`), the animation loop and canvas resizing (`main.mjs`), upload-once / `drawArrays` rendering
  (`renderer.mjs`).

**Standard techniques (ideas, not code):** the Phong reflection model (B. T. Phong, 1975), Blinn's half-vector
variant (J. F. Blinn, 1977), Gouraud shading (H. Gouraud, 1971), the inverse-transpose normal matrix, and
perspective/orthographic projection as taught in Angel & Shreiner, *Interactive Computer Graphics*. No code
was copied from any other source; all GLSL and JavaScript in `fly-by/` was written for this assignment.

**Written with AI assistance:** the Assignment 2 additions to `student.mjs` and all of the code in `fly-by/` were
written with the help of Claude (Anthropic), working from the assignment text and the course files above.

**Statement of authorship — complete before submitting:**

> What I did myself: _______________________________________________
> What I changed or tested after receiving the AI-written code: ______________________
> I understand and can explain every part of this submission, and I have followed the course's rules on AI use.

(The three lines above are deliberately left blank. They need to describe what *you* actually did.)

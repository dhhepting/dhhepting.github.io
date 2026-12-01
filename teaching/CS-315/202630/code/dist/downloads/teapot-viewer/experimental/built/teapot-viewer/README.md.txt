# Utah teapot viewer

One program that replaces `teapot1` ... `teapot7` and `teapotInstance1/2`, with a model switcher:

| Model | Source | Up axis in file |
|---|---|---|
| Bezier patches | 32 Newell patches built from your `vertices.js` control points | Z |
| OBJ | `models/utah-teapot.obj` (Yuksel 2026, 18,284 polygons = 35,634 triangles) | Y |
| glTF | `models/utah-teapot.gltf` (same teapot, indexed triangles, embedded buffer) | Z |

Every model is rotated to Y-up (a rotation, not a reflection), centred, and scaled to a unit bounding sphere, so
one camera works for all of them.

## Run

ES modules and `fetch()` need a web server (not `file://`):

    npx vite                      # or: npm install && npm run dev
    python3 -m http.server 8000   # any static server works too

Optional URL parameters, e.g. `?model=obj&shading=check&layout=grid&tint=1&projection=perspective&rotate=0`:
`model` bezier|obj|gltf, `shading` wire|hidden|flat|gouraud|phong|toon1|toon2|normals|check,
`layout` single|pair|grid, `projection` ortho|perspective, `rotate` 0|1, `axis` x|y|z,
`method` evaluate|subdivide, `n` 1..32, `fix` 0|1, `overlay` 0|1, `tint` 0|1, `rx`/`ry`/`rz` start angles.

## Where each original demo went

| Original | Now |
|---|---|
| teapot1.js (de Casteljau subdivision) | Method: *Subdivide (de Casteljau)*, shading *Wireframe* |
| teapot2.js (Bernstein evaluation, wireframe) | Method: *Evaluate*, shading *Wireframe* |
| teapot3.js (Rotate X/Y/Z, toggle) | View buttons (plus drag to rotate, wheel to zoom) |
| teapot4.js (analytic normals, per-vertex lighting) | *Gouraud* |
| teapot5.js (per-face normals) | *Flat* |
| teapot6 / teapot7 (two-tone) | *Toon: blue/yellow*, *Toon: yellow/red* |
| teapotInstance1 (`vertexAttribDivisor`) | Instances: *2 teapots* |
| teapotInstance2 (`gl_InstanceID`) | Instances: *3 x 3 x 3 grid* + *Tint by gl_InstanceID* |

New: *Phong*, hidden-line wireframe, wireframe overlay, and two debug views (*normals*, and *normal side*:
green = normal faces the viewer, red = flipped).

## Problems found in the original code and what changed

Measured against the high-resolution OBJ (see `tests/check-models.mjs`):

1. **NaN normals at the bottom of the Bezier teapot.** The four bottom patches collapse to a point, so
   `cross(dP/du, dP/dv)` is exactly zero and `normalize()` returns NaN: 16 of the 512 normals in `teapot4.js`
   (numDivisions = 3), drawn as a black hole in the base. Fixed by taking the limit normal a hair inside the patch
   (exactly +-z at the poles). *Fix pole normals* switches back to the old behaviour so you can see it.
2. **Lid-top pole row.** The 0.002 offsets in the lid control points leave sliver triangles with reversed winding
   (32 at 16 x 16). Collapsed edges are now snapped onto the pole and the degenerate triangles dropped.
3. **One `gl.drawArrays(LINE_LOOP)` per triangle**: 6,400 draw calls per frame in teapot2, 1,600 in teapot3, and
   teapot2 redrew a static picture every frame. Wireframes are now one indexed draw call (quad edges, no
   diagonals), and frames are only drawn when something changed or the teapot is rotating.
4. **Lighting.** `teapot5.html` negates the eye-space position (`pos = -(modelViewMatrix * aPosition)`), which
   corrupts the light and eye vectors. All demos store the light with w = 0 (directional) but then use it as a
   position. The light is now a proper eye-space directional light (w = 0) or point light (w = 1), two-sided
   because the teapot is an open shell. Toon bands are computed per fragment, so edges are crisp instead of
   interpolated across triangles.
5. **Normalisation.** `teapot4.js` subtracts only half the mean from x and y (mean x stays 0.0499), leaves z alone,
   and mutates the shared global `vertices` array in place. The demos each compensate with hard-coded view
   volumes (`ortho(-2..2)`, `ortho(-4..4)`, `gl_Position.xyz *= 0.5`, `gl_Position.y -= 1.5`). Models are now
   normalised on a copy and the camera is derived from the scene extents.
6. **y/z swap is a reflection** (determinant -1). It happened to flip the cross-product normals and the winding
   to the correct side, which is luck that works only because the teapot is mirror-symmetric. Replaced by a
   rotation, and the Bezier outward normal is `dP/dv x dP/du` in the data's own frame (verified for all 32 patches).

Not changed, because it is in the data: the 0.1 gap between the lid (radius 1.3) and the rim (radius 1.4) exists in
both the Newell patches and the OBJ/glTF, and the OBJ trims the body where the handle and spout join.

## `patches.js` was not attached

`src/teapot-data.mjs` keeps your 306 control points unchanged. The 32 x 16 patch index table was rebuilt from the
public-domain Newell topology (the data three.js ships) and mapped onto your vertex order by exact coordinates.
All 32 patches lie on the OBJ surface (median distance < 0.021 units). If you prefer your own `patches.js`, replace
`PATCHES` in that file; nothing else depends on how it was produced.

## Layout

    index.html
    shaders/teapot.vert, teapot.frag     one program, shading model chosen by a uniform
    models/utah-teapot.obj, .gltf
    src/main.mjs         UI, camera, loop           src/renderer.mjs     WebGL2 only, no DOM
    src/bezier-teapot.mjs  patches -> mesh          src/obj-loader.mjs, gltf-loader.mjs
    src/mesh.mjs           normalise, audit, edges  src/math.mjs         small mat4 helpers
    src/teapot-data.mjs    control points + patches
    tests/check-models.mjs   `npm test` (Node only, no GPU)

`src/math.mjs` is a minimal stand-in for the MV.js calls the demos used (`mult`, `rotate`, `ortho`,
`normalMatrix`); only `main.mjs` and `renderer.mjs` use it, so `Common/MV.mjs` can replace it later.
Limits: the glTF loader ignores node transforms (this file has none) and only reads base64 or external buffers.

# Diffusion cube: sample solution

A WebGL2 cube whose six faces show an evolving particle-diffusion texture. The cube
spins and drifts, is lit by an adjustable point light (Blinn-Phong), and is bump mapped from
the same evolving texture. All parameters are set in the UI.

    npm install
    npm run dev       # development server
    npm run build     # production build in dist/

## How the pieces map to the three reference examples

| Requirement | Where | Technique |
|---|---|---|
| Particle diffusion (Chapter 8) | `src/diffusion.mjs`, `shaders/sim.frag` | State texture updated by a fragment shader, ping-ponging between two framebuffer-attached textures (render to texture). Each step blurs with a 3x3 weighted mean (diffusion), randomly hops texels (random walk), decays, and adds moving emitters. |
| Texture on cube faces (textureCube1/4) | `src/cube.mjs` | One `drawElements` call for 24 vertices / 36 indices; every face has (s,t) in 0..1 and samples the same texture. Cube motion is in `main.mjs` (spin per axis plus drift). |
| Bump mapping (bumpMap) | `shaders/cube.frag`, `cube.vert` | Per-vertex normal and tangent, bitangent = N x T. The height field is the live diffusion texture; central differences give the slope in s and t, and the normal is tilted by N' = normalize(N - k(dh/ds T + dh/dt B)). Lighting is then done in eye space. |

## Design notes

* The height field is read directly from the live texture each frame, so the bump map
  evolves with the diffusion, with no CPU readback.
* Texture format is RGBA16F when `EXT_color_buffer_float` is available, otherwise RGBA8.
* The texture wraps (`REPEAT`), so diffusion is seamless at the texture edges.
* Matrix helpers live in `src/mat.mjs`. They can be replaced by `Common/MV.mjs`
  (`perspective`, `translate`, `rotate`, `mult`) and shader compilation by
  `Common/initShadersJS.mjs` to match the course tree.
* Shaders are separate `.vert` / `.frag` files imported as strings with Vite's `?raw`.

## UI parameters

Diffusion: texture size, steps per frame, diffusion, random walk, decay, number / size / strength /
move rate of emitters, pause, clear. Cube: spin about X/Y/Z, drift. Light: azimuth, elevation,
distance, ambient, diffuse, specular, shininess. Surface: bump strength, lighting on/off,
bump on/off, colours for empty and dense texels.

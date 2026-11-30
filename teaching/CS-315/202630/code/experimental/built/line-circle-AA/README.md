# Bresenham Rasterization — aliased vs antialiased (WebGL2)

Two grids side by side, driven by one shared line or circle. The **left** canvas
draws it with hard Bresenham (no antialiasing); the **right** canvas antialiases
it with a method you pick. Change the subdivisions, shape, endpoints, or colour
and both update together, so the staircase and its smoothed version sit next to
each other for direct comparison.

Written with ES modules and modern JavaScript; WebGL2 does the drawing, the
rasterization is plain integer/grid math.

## Running it

ES modules won't load from a `file://` URL, so serve the folder over HTTP:

```bash
cd bresenham
npx serve
```

Open the printed URL (e.g. `http://localhost:3000`).

## Files

| File          | Role                                                                 |
| ------------- | -------------------------------------------------------------------- |
| `index.html`  | Two canvases + shared controls; loads the controller as a module.    |
| `raster.js`   | Pure algorithms — Bresenham (hard) plus Wu and supersampling (AA).   |
| `renderer.js` | `GridRenderer`, a DOM-free WebGL2 renderer; one instance per canvas. |
| `main.js`     | Controller: builds both renderers, holds shared state, wires the UI. |

The renderer never touches `document`/`window` — the controller hands each
instance its own WebGL2 context and tells it what to draw.

## Controls

- **Subdivisions** — grid size N (4–128), applied to both canvases.
- **Shape** — Line or Circle (Bresenham on both sides).
- **Cell colour** — fill colour for selected cells.
- **AA method (right)** — which technique the right canvas uses (below).
- **Supersamples** — k for the k×k supersampling method (2–6); disabled for the others.
- **Show ideal shape** — overlay the true line/circle (red) on both grids.
- **Clear** — remove the current shape.

Draw by clicking two cells on **either** grid (start/end for a line; centre then
radius for a circle), or drag the blue handles on either grid.

Origin is bottom-left; integer cell `(i, j)` has its centre at `(i+0.5, j+0.5)`,
and the ideal shape runs through those centres.

## The three antialiasing methods

All three take the same Bresenham-drawn shape and differ in how (or whether)
they shade partial cells.

**Area coverage (Wu).** Xiaolin Wu's algorithm. Bresenham's decision variable
already measures how far the ideal shape sits from the chosen cell, but only its
*sign* is used (stay vs. step). Wu keeps the fractional *magnitude* and splits
intensity between the two cells straddling the shape: the lower cell gets `1-f`,
the upper gets `f`. Cheap, and the two shares sum to exactly 1 per step.

**Supersampling (k×k).** Brute-force coverage: probe each cell with a k×k grid of
sub-samples and shade it by the fraction landing within a one-cell-wide band
around the ideal shape. This is the literal "percentage of the cell the stroke
touches." More accurate than Wu, at O(cells · k²) cost — noticeable at large N
with a big circle.

**MSAA (hardware).** The GPU multisamples the *edges of drawn geometry*. There's
nothing to multisample about axis-aligned filled cells, so this method instead
draws the true shape as a filled one-cell-wide stroke (a quad for the line, a
ring triangle-strip for the circle) into a context created with
`antialias: true`, and lets the hardware smooth its edges. This is why the right
context requests multisampling and the left never does.

### Two differences worth noticing

- **Coverage sums.** For a sloped line, Wu's per-column coverage sums to exactly
  1 (two-cell split), while supersampling sums to ~1/cos θ > 1. That's not a bug:
  supersampling measures the true coverage of a stroke with perpendicular width 1,
  whose vertical cross-section exceeds 1 on a slope. Wu trades that exactness for
  the clean split, which is why a Wu line looks very slightly thin near 45°.

- **Gamma.** The coverage methods (Wu, supersampling) composite their greys
  against white **in linear light** inside the cell fragment shader, then
  re-encode to sRGB, so partial cells don't come out too dark. Hardware MSAA
  blends in the framebuffer, which is *not* gamma-correct by default — a visible
  contrast if you compare a diagonal under MSAA against the same under Wu.

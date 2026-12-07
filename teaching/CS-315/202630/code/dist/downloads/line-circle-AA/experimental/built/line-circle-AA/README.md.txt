# Bresenham Rasterization — coverage AA vs context AA (WebGL2)

Two grids, one shared line or circle. The panes answer two different questions
about antialiasing a Bresenham rasterization:

- **Left** — Bresenham cells shaded by a coverage method you pick from a menu:
  *None* (hard on/off cells), *Wu* (analytic area coverage), or *Supersampling*
  (brute-force area coverage). This is antialiasing done **by the algorithm**,
  in the cells themselves.

- **Right** — the **same hard Bresenham cells**, rendered into a WebGL context
  whose `antialias` attribute you toggle on or off. This is antialiasing asked
  of **the hardware**, via the context.

Change subdivisions, shape, endpoints, or colour and both update together.

ES modules + modern JavaScript; WebGL2 draws, the rasterization is plain grid math.

## Running it

ES modules won't load from `file://`, so serve over HTTP:

```bash
cd bresenham
npx serve
```

Open the printed URL (e.g. `http://localhost:3000`).

## The point of the right pane

Toggling `antialias: true`/`false` on the right canvas makes **essentially no
visible difference** — and that's the lesson, not a bug.

Context antialiasing on the default framebuffer is MSAA, which smooths the
**edges of drawn geometry** by sampling coverage at several sub-positions per
pixel. The Bresenham cells are axis-aligned filled squares: they tile the pixel
grid exactly and have no sloped silhouette, so there are no partially-covered
geometry edges for MSAA to sample. The staircase is *geometrically* a stack of
squares, and MSAA faithfully leaves it alone.

So the two panes together show the real split:

- Smoothing a staircase means **changing what you draw** — shading partial cells
  by coverage (left, Wu/supersampling). That's a property of the algorithm.
- Flipping the context's MSAA flag (right) changes nothing here, because MSAA
  acts on vector edges, and a cell rasterization has none to act on.

The page prints `getContextAttributes().antialias` for both canvases. The left
is always `false`; the right follows the checkbox — and even when it reads
`true`, the cells look the same. (Switching the attribute recreates the right
context, since `getContext` ignores attributes once a context exists.)

## Files

| File          | Role                                                              |
| ------------- | ----------------------------------------------------------------- |
| `index.html`  | Two canvases + shared controls; loads the controller as a module. |
| `raster.js`   | Pure algorithms — Bresenham (hard), Wu, and supersampling.        |
| `renderer.js` | `GridRenderer`, a DOM-free WebGL2 renderer; one per canvas.       |
| `main.js`     | Controller: shared state, left method menu, right AA toggle.      |

The renderer never touches `document`/`window`; the controller hands each
instance its own context and tells it what to draw.

## Controls

- **Subdivisions** — grid size N (4–128), applied to both canvases.
- **Shape** — Line or Circle (Bresenham on both sides).
- **Cell colour** — fill colour for selected cells.
- **Left method** — None / Wu / Supersampling for the left canvas.
- **Supersamples** — k for the k×k supersampling method (2–6); enabled only for that method.
- **Right canvas · context antialias** — toggles the right context's `antialias` attribute.
- **Show ideal shape** — overlay the true line/circle (red) on both grids.
- **Clear** — remove the current shape.

Draw by clicking two cells on **either** grid (start/end for a line; centre then
radius for a circle), or drag the blue handles. Origin is bottom-left; integer
cell `(i, j)` has its centre at `(i+0.5, j+0.5)`.

## The two coverage methods (left menu)

**Wu (area coverage).** Xiaolin Wu's algorithm. Bresenham's decision variable
already measures how far the ideal shape sits from the chosen cell, but only its
*sign* is used (stay vs. step). Wu keeps the fractional *magnitude* and splits
intensity between the two straddling cells (`1-f` and `f`). Cheap; the two shares
sum to exactly 1 per step.

**Supersampling (k×k).** Probe each cell with a k×k grid of sub-samples; shade it
by the fraction landing within a one-cell-wide band around the ideal shape. The
literal "percentage of the cell the stroke touches." More accurate than Wu, at
O(cells · k²) cost — noticeable at large N with a big circle.

Both composite their greys against white **in linear light** inside the cell
fragment shader, then re-encode to sRGB, so partial cells don't come out too
dark; a coverage of 1 round-trips to exactly the fill colour (so *None* is
unaffected).

A detail worth noticing: for a sloped line, Wu's per-column coverage sums to
exactly 1, while supersampling sums to ~1/cos θ > 1 — supersampling measures the
true coverage of a unit-perpendicular-width stroke (denser on a slope), Wu trades
that for the clean two-cell split.

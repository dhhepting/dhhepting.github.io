// raster.js
// Pure rasterization algorithms. No DOM, no WebGL — just grid math.
// Hard algorithms return cells as [i, j]; the antialiased ones return
// [i, j, coverage] with coverage in (0, 1]. The grid origin is bottom-left,
// and integer cell coordinates denote cell centres at (i + 0.5, j + 0.5).

// ---------------------------------------------------------------------------
// Bresenham (hard, on/off cells)
// ---------------------------------------------------------------------------

/** Bresenham's line (integer, all octants). Returns [i, j] from start to end. */
export function bresenhamLine(x0, y0, x1, y1) {
  const cells = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;

  while (true) {
    cells.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx)  { err += dx; y += sy; }
  }
  return cells;
}

/** Bresenham / midpoint circle (8-way symmetry, deduplicated). Returns [i, j]. */
export function bresenhamCircle(cx, cy, r) {
  if (r < 1) return [[cx, cy]];

  const seen = new Set();
  const cells = [];
  const plot = (i, j) => {
    const key = `${i},${j}`;
    if (!seen.has(key)) { seen.add(key); cells.push([i, j]); }
  };
  const plot8 = (x, y) => {
    plot(cx + x, cy + y); plot(cx - x, cy + y);
    plot(cx + x, cy - y); plot(cx - x, cy - y);
    plot(cx + y, cy + x); plot(cx - y, cy + x);
    plot(cx + y, cy - x); plot(cx - y, cy - x);
  };

  let x = 0;
  let y = r;
  let d = 3 - 2 * r;
  while (x <= y) {
    plot8(x, y);
    if (d < 0) {
      d += 4 * x + 6;
    } else {
      d += 4 * (x - y) + 10;
      y -= 1;
    }
    x += 1;
  }
  return cells;
}

// ---------------------------------------------------------------------------
// AA method 1 — analytic coverage (Xiaolin Wu).
// Keeps the fractional magnitude Bresenham discards and splits intensity
// between the two cells straddling the ideal shape.
// ---------------------------------------------------------------------------

const fpart = (v) => v - Math.floor(v);
const rfpart = (v) => 1 - fpart(v);

/** Xiaolin Wu's antialiased line. Returns [i, j, coverage]. */
export function wuLine(x0, y0, x1, y1) {
  if (x0 === x1 && y0 === y1) return [[x0, y0, 1]];

  const out = [];
  const plot = (i, j, c) => { if (c > 0) out.push([i, j, c]); };

  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  if (steep) { [x0, y0] = [y0, x0]; [x1, y1] = [y1, x1]; }
  if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }

  const dx = x1 - x0;
  const dy = y1 - y0;
  const gradient = dx === 0 ? 1 : dy / dx;
  const emit = (px, py, c) => (steep ? plot(py, px, c) : plot(px, py, c));

  let xend = Math.round(x0);
  let yend = y0 + gradient * (xend - x0);
  let xgap = rfpart(x0 + 0.5);
  const xpxl1 = xend;
  const ypxl1 = Math.floor(yend);
  emit(xpxl1, ypxl1, rfpart(yend) * xgap);
  emit(xpxl1, ypxl1 + 1, fpart(yend) * xgap);
  let intery = yend + gradient;

  xend = Math.round(x1);
  yend = y1 + gradient * (xend - x1);
  xgap = fpart(x1 + 0.5);
  const xpxl2 = xend;
  const ypxl2 = Math.floor(yend);
  emit(xpxl2, ypxl2, rfpart(yend) * xgap);
  emit(xpxl2, ypxl2 + 1, fpart(yend) * xgap);

  for (let x = xpxl1 + 1; x <= xpxl2 - 1; x += 1) {
    const base = Math.floor(intery);
    emit(x, base, rfpart(intery));
    emit(x, base + 1, fpart(intery));
    intery += gradient;
  }
  return out;
}

/** Wu-style antialiased circle. Returns [i, j, coverage], deduped by max. */
export function wuCircle(cx, cy, r) {
  if (r < 1) return [[cx, cy, 1]];

  const cover = new Map();
  const add = (i, j, c) => {
    if (c <= 0) return;
    const key = `${i},${j}`;
    const prev = cover.get(key) ?? 0;
    if (c > prev) cover.set(key, c);
  };
  const plot8 = (x, y, c) => {
    add(cx + x, cy + y, c); add(cx - x, cy + y, c);
    add(cx + x, cy - y, c); add(cx - x, cy - y, c);
    add(cx + y, cy + x, c); add(cx - y, cy + x, c);
    add(cx + y, cy - x, c); add(cx - y, cy - x, c);
  };

  const stop = Math.round(r / Math.SQRT2);
  for (let x = 0; x <= stop; x += 1) {
    const yf = Math.sqrt(Math.max(0, r * r - x * x));
    const yi = Math.floor(yf);
    const frac = yf - yi;
    plot8(x, yi, 1 - frac);
    plot8(x, yi + 1, frac);
  }

  const cells = [];
  for (const [key, c] of cover) {
    const [i, j] = key.split(',').map(Number);
    cells.push([i, j, c]);
  }
  return cells;
}

// ---------------------------------------------------------------------------
// AA method 2 — supersampling (brute-force area coverage).
// Each cell is probed with a k x k grid of sub-samples; its coverage is the
// fraction of sub-samples lying within a one-cell-wide band around the ideal
// shape. This is the literal "percentage of the cell the stroke touches",
// at O(cells * k^2) cost.
// ---------------------------------------------------------------------------

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function supersampleBox(minI, maxI, minJ, maxJ, k, inside) {
  const cells = [];
  const n = k * k;
  for (let i = minI; i <= maxI; i += 1) {
    for (let j = minJ; j <= maxJ; j += 1) {
      let hit = 0;
      for (let a = 0; a < k; a += 1) {
        for (let b = 0; b < k; b += 1) {
          const sx = i + (a + 0.5) / k;   // sub-sample in grid space
          const sy = j + (b + 0.5) / k;
          if (inside(sx, sy)) hit += 1;
        }
      }
      if (hit > 0) cells.push([i, j, hit / n]);
    }
  }
  return cells;
}

/** Supersampled line: coverage by a one-cell-wide band. Returns [i, j, coverage]. */
export function supersampleLine(x0, y0, x1, y1, k = 4) {
  const ax = x0 + 0.5, ay = y0 + 0.5, bx = x1 + 0.5, by = y1 + 0.5;
  const minI = Math.min(x0, x1) - 1, maxI = Math.max(x0, x1) + 1;
  const minJ = Math.min(y0, y1) - 1, maxJ = Math.max(y0, y1) + 1;
  const inside = (sx, sy) => pointSegmentDistance(sx, sy, ax, ay, bx, by) <= 0.5;
  return supersampleBox(minI, maxI, minJ, maxJ, k, inside);
}

/** Supersampled circle: coverage by a one-cell-wide annulus. Returns [i, j, coverage]. */
export function supersampleCircle(cx, cy, r, k = 4) {
  const ox = cx + 0.5, oy = cy + 0.5;
  const minI = cx - r - 1, maxI = cx + r + 1;
  const minJ = cy - r - 1, maxJ = cy + r + 1;
  const inside = (sx, sy) => Math.abs(Math.hypot(sx - ox, sy - oy) - r) <= 0.5;
  return supersampleBox(minI, maxI, minJ, maxJ, k, inside);
}

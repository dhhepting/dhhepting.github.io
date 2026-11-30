/**
 * robot-arm-model.mjs
 *
 * Geometry and collision model for the robot arm.
 * Pure maths: no three.js, no DOM, so it can be unit-tested in Node.
 *
 * Same scale and joint layout as the original WebGL robotArm sample:
 *   angle 0 (body)       rotation about the vertical Y axis
 *   angle 1 (lower arm)  rotation about Z at the shoulder
 *   angle 2 (upper arm)  rotation about Z at the elbow
 * but the boxes are now cylinders, with a sphere covering each joint.
 *
 * Because the body angle only spins everything about the base's own axis,
 * collisions are decided in the 2D plane of the arm (x = horizontal reach,
 * y = height); the body angle never matters.
 */

export const DIM = Object.freeze({
  baseHeight: 2.0,
  baseRadius: 2.5,        // original base was 5 wide
  lowerLength: 5.0,       // joint centre to joint centre
  lowerRadius: 0.3,
  upperLength: 5.0,
  upperRadius: 0.25,
  shoulderRadius: 0.6,    // sphere covering the shoulder joint
  elbowRadius: 0.5,       // sphere covering the elbow joint
  tipRadius: 0.35,        // sphere capping the end of the upper arm
});

/** The shoulder ball sits on top of the base with a hair of daylight under it. */
export const SHOULDER_GAP = 0.02;
export const SHOULDER_HEIGHT = DIM.baseHeight + DIM.shoulderRadius + SHOULDER_GAP;

/** Every pair of parts must stay at least this far apart (scene units). */
export const MIN_CLEARANCE = 0.02;

const rad = (d) => (d * Math.PI) / 180;

/** Wrap an angle into [-180, 180). */
export const wrapDeg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

// ---------------------------------------------------------------------------
// Forward kinematics (in the plane of the arm)
// ---------------------------------------------------------------------------

/**
 * Joint centres for the lower-arm angle a1 and upper-arm angle a2 (degrees).
 * Rotating about +Z takes +Y towards -X, exactly as rotate(theta, vec3(0,0,1)) did.
 */
export function armPose(a1, a2) {
  const p1 = rad(a1);
  const p2 = rad(a1 + a2);
  const S = [0, SHOULDER_HEIGHT];
  const E = [S[0] - DIM.lowerLength * Math.sin(p1), S[1] + DIM.lowerLength * Math.cos(p1)];
  const T = [E[0] - DIM.upperLength * Math.sin(p2), E[1] + DIM.upperLength * Math.cos(p2)];
  return { S, E, T };
}

// ---------------------------------------------------------------------------
// Distance helpers
// ---------------------------------------------------------------------------

/** Distance from point P to the solid base cylinder (0 if inside). */
function distToBase([x, y]) {
  const dx = Math.max(Math.abs(x) - DIM.baseRadius, 0);
  const dy = Math.max(-y, y - DIM.baseHeight, 0);
  return Math.hypot(dx, dy);
}

/** Smallest distance from segment AB to the base. The distance to a convex
 *  solid is convex along a line, so a ternary search finds the exact minimum. */
function segmentToBase(A, B) {
  const f = (u) => distToBase([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u]);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (f(m1) < f(m2)) hi = m2;
    else lo = m1;
  }
  return f((lo + hi) / 2);
}

function pointToSegment(P, A, B) {
  const abx = B[0] - A[0];
  const aby = B[1] - A[1];
  const u = Math.min(1, Math.max(0, ((P[0] - A[0]) * abx + (P[1] - A[1]) * aby) / (abx * abx + aby * aby)));
  return Math.hypot(P[0] - (A[0] + abx * u), P[1] - (A[1] + aby * u));
}

// ---------------------------------------------------------------------------
// The elbow fold limit
//
// Both arm cylinders start at the elbow. Folded far enough they overlap, and
// the overlap only stays hidden if it fits inside the elbow ball. This returns
// the farthest distance from the elbow reached by anything lying within both
// arm radii, for two arm directions `alpha` apart (3D, so it is exact for
// round tubes; the tubes are treated as capsules, which is conservative).
// ---------------------------------------------------------------------------

function foldReach(alpha) {
  const rUp = DIM.upperRadius;
  const rLo = DIM.lowerRadius;
  const nA = [1, 0];                          // direction of the upper arm
  const nB = [Math.cos(alpha), Math.sin(alpha)]; // direction back towards the shoulder
  const NB = 720;
  const NP = 24;
  let reach = 0;
  for (let j = 0; j <= NP; j++) {
    const psi = (Math.PI / 2) * (j / NP);
    const cp = Math.cos(psi);
    for (let i = 0; i < NB; i++) {
      const beta = (2 * Math.PI * i) / NB;
      const ux = cp * Math.cos(beta);
      const uy = cp * Math.sin(beta);
      const ca = ux * nA[0] + uy * nA[1];
      const cb = ux * nB[0] + uy * nB[1];
      // along direction u, how far can we go while staying inside each tube?
      const ta = ca > 0 ? rUp / Math.sqrt(Math.max(1 - ca * ca, 1e-12)) : rUp;
      const tb = cb > 0 ? rLo / Math.sqrt(Math.max(1 - cb * cb, 1e-12)) : rLo;
      reach = Math.max(reach, Math.min(ta, tb));
    }
  }
  return reach;
}

/** Largest |upper arm angle| for which the folded arms still overlap only inside the elbow ball. */
export const ELBOW_LIMIT_DEG = (() => {
  let lo = 0;
  let hi = 179;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (DIM.elbowRadius - foldReach(Math.PI - rad(mid)) >= MIN_CLEARANCE) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 10) / 10;
})();

// ---------------------------------------------------------------------------
// Pose validation
// ---------------------------------------------------------------------------

/**
 * Returns null if the pose is collision free, otherwise what blocks it:
 * 'base', 'floor' or 'self'.
 */
export function checkPose(a1, a2) {
  if (Math.abs(a2) > ELBOW_LIMIT_DEG) return 'self'; // arms folded onto each other

  const { S, E, T } = armPose(a1, a2);
  const m = MIN_CLEARANCE;
  const { lowerRadius: r1, upperRadius: r2, shoulderRadius: rs, elbowRadius: re, tipRadius: rt } = DIM;

  // --- the base -----------------------------------------------------------
  if (segmentToBase(S, E) - r1 < m) return 'base';
  if (segmentToBase(E, T) - r2 < m) return 'base';
  if (distToBase(E) - re < m) return 'base';
  if (distToBase(T) - rt < m) return 'base';

  // --- the floor (the base stands on y = 0) -------------------------------
  if (Math.min(S[1], E[1]) - r1 < m) return 'floor';
  if (Math.min(E[1], T[1]) - r2 < m) return 'floor';
  if (E[1] - re < m) return 'floor';
  if (T[1] - rt < m) return 'floor';

  // --- the arm against itself (non-adjacent parts) ------------------------
  if (pointToSegment(S, E, T) - (rs + r2) < m) return 'self'; // upper arm vs shoulder ball
  if (pointToSegment(T, S, E) - (rt + r1) < m) return 'self'; // tip ball vs lower arm
  if (Math.hypot(T[0] - S[0], T[1] - S[1]) - (rt + rs) < m) return 'self'; // tip ball vs shoulder ball

  return null;
}

export const isPoseValid = (a1, a2) => checkPose(a1, a2) === null;

// ---------------------------------------------------------------------------
// Moving joints without ever entering a colliding pose
// ---------------------------------------------------------------------------

/**
 * Move joint j of `angles` ([body, lower, upper], degrees, updated in place)
 * towards `target`. The lower and upper arm advance in 1-degree steps and stop
 * at the last collision-free pose. `maxDelta` limits how far it may move in one call
 * (used when chasing an animation target).
 * Returns null, or what stopped it ('base' | 'floor' | 'self').
 */
export function moveJoint(angles, j, target, maxDelta = Infinity) {
  const clamped = Math.min(180, Math.max(-180, target));

  if (j === 0) { // the body spins freely: nothing to collide with
    if (maxDelta === Infinity) {
      angles[0] = clamped;
    } else {
      const d = wrapDeg(clamped - angles[0]);
      angles[0] = wrapDeg(angles[0] + Math.sign(d) * Math.min(Math.abs(d), maxDelta));
    }
    return null;
  }

  const trial = angles.slice();
  const dir = Math.sign(clamped - angles[j]);
  let cur = angles[j];
  let remaining = Math.min(Math.abs(clamped - cur), maxDelta);
  let blocked = null;
  while (remaining > 1e-9) {
    const step = Math.min(1, remaining);
    trial[j] = cur + dir * step;
    blocked = checkPose(trial[1], trial[2]);
    if (blocked) break;
    cur = trial[j];
    remaining -= step;
  }
  angles[j] = cur;
  return blocked;
}

/** The contiguous collision-free interval [min, max] around joint j's current angle, others held fixed. */
export function jointRange(angles, j) {
  if (j === 0) return [-180, 180];
  const trial = angles.slice();
  const scan = (dir, limit) => {
    let cur = angles[j];
    while (cur !== limit) {
      const next = dir > 0 ? Math.min(cur + 1, limit) : Math.max(cur - 1, limit);
      trial[j] = next;
      if (checkPose(trial[1], trial[2])) break;
      cur = next;
    }
    return cur;
  };
  return [scan(-1, -180), scan(+1, 180)];
}

// ---------------------------------------------------------------------------
// Animations: each maps time (seconds) to target angles [body, lower, upper].
// The controller makes the joints chase the target (at most MAX_RATE deg/s) through
// moveJoint(), so even a careless animation can never leave the collision-free region.
// ---------------------------------------------------------------------------

const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => u * u * (3 - 2 * u);

const PICK_PATH = [
  { to: [-80, 40, 60], secs: 1.6 }, // swing over the pick-up point
  { to: [-80, 68, 58], secs: 1.0 }, // reach down
  { to: [-80, 68, 58], secs: 0.5 }, // grip
  { to: [-80, 40, 60], secs: 1.0 }, // lift
  { to: [80, 40, 60], secs: 2.0 },  // carry across
  { to: [80, 68, 58], secs: 1.0 },  // reach down
  { to: [80, 68, 58], secs: 0.5 },  // release
  { to: [80, 40, 60], secs: 1.0 },  // lift
  { to: [0, 0, 0], secs: 1.8 },     // back home
];
const PICK_CYCLE = PICK_PATH.reduce((sum, leg) => sum + leg.secs, 0);

function pickAndPlace(t) {
  let tau = t % PICK_CYCLE;
  let from = [0, 0, 0];
  for (const leg of PICK_PATH) {
    if (tau <= leg.secs) {
      const u = smooth(tau / leg.secs);
      return from.map((a, i) => lerp(a, leg.to[i], u));
    }
    tau -= leg.secs;
    from = leg.to;
  }
  return from;
}

export const ANIMATIONS = {
  wave: (t) => [150 * Math.sin(0.45 * t), 55 * Math.sin(0.8 * t), 85 * Math.sin(1.15 * t + 0.8)],
  pick: pickAndPlace,
  spin: (t) => [wrapDeg(40 * t), 35, -70],
};

export const MAX_RATE = 360; // degrees per second a joint may move while chasing an animation target

// flight.mjs -- the three ways of flying the camera.  Pure maths: no DOM, no GL.
//
//   Fly-by 1  straight line   (autopilot)  the light travels with the camera
//   Fly-by 2  circular spiral (autopilot)  the light stays where it is
//   Fly-by 3  manual                       you are at the controls (keyboard + mouse)
//
// The autopilots return a lookAt description { eye, at } -- the camera is then built with
// buildViewLookAt() from Assignment 2.  Manual flight keeps a position and pitch/yaw/roll,
// which is exactly what buildViewEuler() from Assignment 2 takes.
//
// All of this is new code for Assignment 3 (see README.md, "Sources and attribution").

import { rotateX, rotateY, rotateZ } from '../model-view-projection/matrixUtil.mjs';
import { mult } from '../../../common/MV.mjs';

const rad = d => (d * Math.PI) / 180;
const deg = r => (r * 180) / Math.PI;
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- Fly-by 1: straight line --------------------------------------------------------
// The camera flies from z = zStart to z = zEnd at constant speed, at a fixed height and
// sideways offset, looking along its direction of travel, tilted by `pitch` degrees.
// When it reaches the end it starts again at the beginning.
export function straightLine(p, t) {
  const length = Math.abs(p.zEnd - p.zStart);
  const sign = p.zEnd >= p.zStart ? 1 : -1;
  const travelled = length > 0 ? (p.speed * t) % length : 0;
  const eye = [p.lateral, p.height, p.zStart + sign * travelled];
  const pitch = rad(p.pitch);
  const at = [eye[0], eye[1] + Math.sin(pitch), eye[2] + sign * Math.cos(pitch)];
  return { eye, at };
}

// ---- Fly-by 2: circular spiral --------------------------------------------------------
// The camera circles the vertical axis at `angularSpeed` degrees per second while its radius
// and height slide from start to end values over `duration` seconds, then back again (a
// triangle wave, so the path is continuous and never jumps).  It always looks at (0, targetY, 0).
export function spiral(p, t) {
  const phase = (t / p.duration) % 2;            // 0..2
  const u = phase <= 1 ? phase : 2 - phase;      // 0 -> 1 -> 0
  const radius = lerp(p.startRadius, p.endRadius, u);
  const height = lerp(p.startHeight, p.endHeight, u);
  const angle = rad(p.angularSpeed * t);
  return {
    eye: [radius * Math.sin(angle), height, radius * Math.cos(angle)],
    at: [0, p.targetY, 0],
  };
}

// ---- Fly-by 3: manual -----------------------------------------------------------------

// Orientation R = Ry(yaw) * Rx(pitch) * Rz(roll): the same one buildViewEuler() undoes.
// The camera looks down its own -z axis.
export function cameraBasis(yaw, pitch, roll) {
  const R = mult(rotateY(yaw), mult(rotateX(pitch), rotateZ(roll)));
  const column = i => [R[0][i], R[1][i], R[2][i]];
  const right = column(0), up = column(1), back = column(2);
  return { right, up, forward: [-back[0], -back[1], -back[2]] };
}

// Pose (yaw, pitch in degrees) of a camera at `eye` looking at `at`; used to hand over from an
// autopilot to manual flight without the view jumping.
export function poseFromLookAt(eye, at) {
  const f = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const len = Math.hypot(...f) || 1;
  return {
    position: [...eye],
    yaw: deg(Math.atan2(-f[0], -f[2])),
    pitch: deg(Math.asin(clamp(f[1] / len, -1, 1))),
    roll: 0,
  };
}

// Advance the manual camera by dt seconds.
//   manual = { position:[x,y,z], pitch, yaw, roll }  (degrees; modified in place)
//   input  = { forward, strafe, rise, yawRate, pitchRate }  each in [-1, 1]
//   params = { moveSpeed (units/s), turnSpeed (deg/s) }
export function stepManual(manual, input, params, dt) {
  manual.yaw += input.yawRate * params.turnSpeed * dt;
  manual.pitch = clamp(manual.pitch + input.pitchRate * params.turnSpeed * dt, -89, 89);

  const { forward } = cameraBasis(manual.yaw, manual.pitch, 0);
  const rightFlat = [Math.cos(rad(manual.yaw)), 0, -Math.sin(rad(manual.yaw))];   // strafe stays level
  const step = params.moveSpeed * dt;
  for (let i = 0; i < 3; i++) {
    manual.position[i] += step * (input.forward * forward[i] + input.strafe * rightFlat[i]);
  }
  manual.position[1] += step * input.rise;
  // Keep the camera above the ground and inside the world.
  manual.position[0] = clamp(manual.position[0], -80, 80);
  manual.position[1] = clamp(manual.position[1], 0.4, 60);
  manual.position[2] = clamp(manual.position[2], -80, 80);
  manual.yaw = ((manual.yaw + 180) % 360 + 360) % 360 - 180;
}

// Mouse look: dx, dy in pixels.  Dragging right turns right; dragging up looks up.
export function mouseLook(manual, dx, dy, sensitivity) {
  manual.yaw -= dx * sensitivity;
  manual.pitch = clamp(manual.pitch - dy * sensitivity, -89, 89);
}

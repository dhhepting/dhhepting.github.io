// camera.mjs -- turns the state into the view matrix V and projection matrix P.  DOM-free.
//
// This is where the Assignment 2 code is reused: the four functions imported below are the
// ones written in model-view-projection/student.mjs (buildViewLookAt, buildViewEuler,
// buildPerspective, buildParallel).  Fly-bys 1 and 2 use lookAt; manual flight uses
// position + pitch/yaw/roll.

import { mat4, vec3 } from '../../../common/MV.mjs';
import { buildViewLookAt, buildViewEuler, buildPerspective, buildParallel } from '../model-view-projection/student.mjs';
import { isMatrix4 } from '../model-view-projection/matrixUtil.mjs';
import { straightLine, spiral, poseFromLookAt } from './flight.mjs';

export class Camera {
  eye = [0, 5, 45];
  at = [0, 5, 44];
  #lastView = mat4();
  warning = '';

  // Where is the camera for this state?  Sets this.eye / this.at (autopilots) or reads state.manual.
  // Returns V.  If a view function gives a non-finite matrix (for example lookAt with `up`
  // parallel to the view direction) the last good matrix is kept, like Assignment 2's pipeline.
  viewMatrix(state) {
    this.warning = '';
    let view;
    try {
      if (state.mode === 3) {
        const m = state.manual;
        this.eye = [...m.position];
        view = buildViewEuler(vec3(...m.position), m.pitch, m.yaw, m.roll);
      } else {
        const t = state.time[state.mode];
        const { eye, at } = state.mode === 1 ? straightLine(state.modes[1].flight, t) : spiral(state.modes[2].flight, t);
        this.eye = eye;
        this.at = at;
        view = buildViewLookAt(vec3(...eye), vec3(...at), vec3(0, 1, 0));
      }
    } catch (error) {
      this.warning = `view matrix error: ${error}`;
      return this.#lastView;
    }
    if (!isMatrix4(view)) {
      this.warning = 'view matrix is not a finite 4x4 matrix (is student.mjs finished?)';
      return this.#lastView;
    }
    this.#lastView = view;
    return view;
  }

  // Hand over from an autopilot to manual flight: start where the autopilot camera is, facing the same way.
  startManualFromHere(manual) {
    Object.assign(manual, poseFromLookAt(this.eye, this.at));
  }

  projectionMatrix(state, aspect) {
    const p = state.projection;
    const P = p.type === 'perspective'
      ? buildPerspective(p.fovy, aspect, p.near, p.far)
      : buildParallel(p.size, aspect, p.near, p.far);
    return isMatrix4(P) ? P : mat4();
  }
}

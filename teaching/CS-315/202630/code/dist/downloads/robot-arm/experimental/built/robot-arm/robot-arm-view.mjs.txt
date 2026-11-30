/**
 * robot-arm-view.mjs
 *
 * The three.js side: builds the robot (cylinders for the base and arm segments,
 * spheres covering the joints), the lights and floor, and owns the camera and
 * orbit controls. It never touches the DOM beyond the canvas it is given;
 * robot-arm.mjs (the controller) drives it.
 *
 * Scene graph, mirroring the transform stack of the original robotArm.js:
 *
 *   body        rotation.y  = body angle        (original: rotate(theta[0], y))
 *    ├─ base                  cylinder
 *    └─ shoulder  rotation.z = lower arm angle  (original: translate up, rotate z)
 *        ├─ shoulder ball, lower arm cylinder
 *        └─ elbow  rotation.z = upper arm angle
 *            ├─ elbow ball, upper arm cylinder
 *            └─ tip ball
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DIM, SHOULDER_HEIGHT } from './robot-arm-model.mjs';

const rad = (d) => (d * Math.PI) / 180;

const COLOURS = Object.freeze({
  background: 0xf4f6f9,
  floor: 0xe9edf2,
  gridMajor: 0xa9b3c1,
  gridMinor: 0xcfd6df,
  base: 0x3f4756,
  lowerArm: 0xe8892b,
  upperArm: 0xf2ae3d,
  joint: 0x2a2e37,
});

/** Build the robot. Returns the root object plus a setter for the three joint angles (degrees). */
export function createRobot() {
  const material = (color, metalness = 0.25, roughness = 0.45) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness });

  const cylinder = (name, radius, height, color) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 64), material(color));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const ball = (name, radius) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), material(COLOURS.joint, 0.6, 0.35));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const body = new THREE.Group();
  body.name = 'body';

  // Base: a squat cylinder standing on the floor (cylinder geometry is centred on its middle).
  const base = cylinder('base', DIM.baseRadius, DIM.baseHeight, COLOURS.base);
  base.position.y = DIM.baseHeight / 2;

  // Shoulder: pivot at the centre of the shoulder ball, which rests just above the base.
  const shoulder = new THREE.Group();
  shoulder.name = 'shoulder';
  shoulder.position.y = SHOULDER_HEIGHT;
  const shoulderBall = ball('shoulder-ball', DIM.shoulderRadius);
  const lowerArm = cylinder('lower-arm', DIM.lowerRadius, DIM.lowerLength, COLOURS.lowerArm);
  lowerArm.position.y = DIM.lowerLength / 2;

  // Elbow: pivot at the far end of the lower arm.
  const elbow = new THREE.Group();
  elbow.name = 'elbow';
  elbow.position.y = DIM.lowerLength;
  const elbowBall = ball('elbow-ball', DIM.elbowRadius);
  const upperArm = cylinder('upper-arm', DIM.upperRadius, DIM.upperLength, COLOURS.upperArm);
  upperArm.position.y = DIM.upperLength / 2;
  const tipBall = ball('tip-ball', DIM.tipRadius);
  tipBall.position.y = DIM.upperLength;

  body.add(base, shoulder);
  shoulder.add(shoulderBall, lowerArm, elbow);
  elbow.add(elbowBall, upperArm, tipBall);

  return {
    root: body,
    body,
    shoulder,
    elbow,
    setAngles(bodyDeg, lowerDeg, upperDeg) {
      body.rotation.y = rad(bodyDeg);
      shoulder.rotation.z = rad(lowerDeg);
      elbow.rotation.z = rad(upperDeg);
    },
  };
}

/** Camera presets: [position], [orbit target]. */
export const VIEWS = Object.freeze({
  home: { position: [20, 15, 26], target: [0, 5.5, 0] },
  front: { position: [0, 6, 36], target: [0, 5.5, 0] },
  side: { position: [36, 6, 0], target: [0, 5.5, 0] },
  top: { position: [0, 42, 0.001], target: [0, 0, 0] },
});

export class RobotView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    // three.js' WebGLRenderer is WebGL2-only; this throws if no WebGL2 context can be made.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLOURS.background);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);

    // Camera controls: drag = orbit, wheel/pinch = zoom, right-drag/two-finger = pan.
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 80;
    this.controls.maxPolarAngle = Math.PI / 2; // never go below the floor
    this.controls.autoRotateSpeed = 1.5;

    this.#addLights();
    this.#addFloor();

    this.robot = createRobot();
    this.scene.add(this.robot.root);

    this.setView('home');
  }

  #addLights() {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa5b4, 1.3));

    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(9, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);
  }

  #addFloor() {
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(16, 96),
      new THREE.MeshStandardMaterial({ color: COLOURS.floor, roughness: 0.95, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    this.scene.add(floor);

    const grid = new THREE.PolarGridHelper(16, 16, 8, 96, COLOURS.gridMajor, COLOURS.gridMinor);
    grid.position.y = 0.01;
    this.scene.add(grid);
  }

  /** Whether the renderer really got a WebGL2 context. */
  get isWebGL2() {
    return this.renderer.getContext() instanceof WebGL2RenderingContext;
  }

  get revision() {
    return THREE.REVISION;
  }

  setAngles(bodyDeg, lowerDeg, upperDeg) {
    this.robot.setAngles(bodyDeg, lowerDeg, upperDeg);
  }

  setView(name) {
    const view = VIEWS[name];
    this.camera.position.set(...view.position);
    this.controls.target.set(...view.target);
    this.controls.update();
  }

  set autoRotate(on) {
    this.controls.autoRotate = on;
  }

  resize(width, height, pixelRatio = 1) {
    this.renderer.setPixelRatio(Math.min(pixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** @param {number} dt seconds since the last frame (drives auto-rotate and damping) */
  render(dt) {
    this.controls.update(dt);
    this.controls.target.y = Math.min(Math.max(this.controls.target.y, 0), 14); // keep panning near the robot
    this.renderer.render(this.scene, this.camera);
  }
}

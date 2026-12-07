import { Diffusion } from './diffusion.mjs';
import { Cube } from './cube.mjs';
import { multiply, translate, rotateX, rotateY, rotateZ, perspective, upper3x3 } from './mat.mjs';

// ---- parameters (defaults here; the controls in index.html overwrite them) -----------------
const params = {
    // particle diffusion
    size: 256, steps: 3, diffusion: 0.6, decay: 0.003, jitter: 0.3,
    sources: 10, sourceRadius: 0.02, sourceAmount: 0.25, sourceRate: 1,
    paused: false,
    // cube motion
    spinX: 20, spinY: 30, spinZ: 0, move: 0.4,
    // light + material
    lightAz: 35, lightEl: 30, lightDist: 3,
    ambient: 0.25, diffuse: 0.8, specular: 0.6, shininess: 40,
    // bump mapping and colour
    bump: 8, useLighting: true, useBump: true,
    colorLow: '#10203a', colorHigh: '#ffb347',
};

// ---- WebGL setup ---------------------------------------------------------------------------
const canvas = document.getElementById('gl-canvas');
const gl = canvas.getContext('webgl2');
if (!gl) {
    document.body.insertAdjacentHTML('afterbegin', '<p class="error">This browser does not support WebGL2.</p>');
    throw new Error('WebGL2 not available');
}

const sim = new Diffusion(gl, params.size);
const cube = new Cube(gl);

// ---- controls ------------------------------------------------------------------------------
function wireControls() {
    for (const el of document.querySelectorAll('[data-param]')) {
        const key = el.dataset.param;
        const out = el.parentElement.querySelector('output');
        const read = () => {
            if (el.type === 'checkbox') return el.checked;
            if (el.type === 'range' || el.tagName === 'SELECT') return Number(el.value);
            return el.value;                                    // colour pickers
        };
        // push the initial value of the control into params (so the HTML is the single source)
        if (key in params) {
            if (el.type === 'checkbox') el.checked = params[key];
            else el.value = params[key];
        }
        if (out) out.textContent = el.value;
        el.addEventListener('input', () => {
            params[key] = read();
            if (out) out.textContent = el.value;
            if (key === 'size') sim.resize(params.size);
        });
    }
    document.getElementById('reset').addEventListener('click', () => sim.reset());
    document.getElementById('pause').addEventListener('click', e => {
        params.paused = !params.paused;
        e.target.textContent = params.paused ? 'Resume diffusion' : 'Pause diffusion';
    });
}
wireControls();

// ---- main loop -----------------------------------------------------------------------------
const angle = { x: 20, y: 30, z: 0 };
let last = performance.now();
let clock = 0;

function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    clock += dt;

    // 1. advance the diffusion texture
    if (!params.paused) {
        for (let i = 0; i < params.steps; i++) sim.step(params, clock);
    }

    // 2. move the cube
    angle.x += params.spinX * dt;
    angle.y += params.spinY * dt;
    angle.z += params.spinZ * dt;
    const bob = [Math.sin(clock * 0.7) * params.move, Math.cos(clock * 0.9) * params.move * 0.5, Math.sin(clock * 0.5) * params.move];
    const model = multiply(translate(...bob), multiply(rotateX(angle.x), multiply(rotateY(angle.y), rotateZ(angle.z))));
    const view = translate(0, 0, -4);
    const modelView = multiply(view, model);
    const projection = perspective(45, canvas.width / canvas.height, 0.1, 20);

    // 3. light position, given by angles + distance in eye space
    const az = params.lightAz * Math.PI / 180, el = params.lightEl * Math.PI / 180;
    const lightPos = [
        params.lightDist * Math.cos(el) * Math.sin(az),
        params.lightDist * Math.sin(el),
        params.lightDist * Math.cos(el) * Math.cos(az),
    ];

    // 4. draw the cube using the current diffusion texture
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.06, 0.07, 0.09, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    cube.draw({
        fieldTexture: sim.texture,
        texelSize: 1 / sim.size,
        modelView, projection,
        normalMatrix: upper3x3(modelView),
        p: params, lightPos,
    });

    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.app = { params, sim, gl };       // handy for experimenting in the console

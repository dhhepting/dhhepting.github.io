// GPU particle diffusion: the state lives in a texture that is updated by a fragment shader,
// ping-ponging between two framebuffer-attached textures (the "render to texture" technique
// from the textbook's particle diffusion example).

import { createProgram, uniformLocations } from './gl-util.mjs';
import simVert from '../shaders/sim.vert?raw';
import simFrag from '../shaders/sim.frag?raw';

export class Diffusion {
    constructor(gl, size = 256) {
        this.gl = gl;
        this.program = createProgram(gl, simVert, simFrag, 'diffusion');
        this.uniforms = uniformLocations(gl, this.program);
        this.emptyVao = gl.createVertexArray();          // attribute-less draw (gl_VertexID)
        this.floatTargets = !!gl.getExtension('EXT_color_buffer_float');
        this.stepCount = 0;
        this.resize(size);
    }

    resize(size) {
        const gl = this.gl;
        this.dispose();
        this.size = size;
        this.targets = [this.#makeTarget(), this.#makeTarget()];
        this.read = 0;                                   // index of the target holding current state
        this.stepCount = 0;
        this.reset();
    }

    get texture() {
        return this.targets[this.read].texture;
    }

    reset() {
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        for (const t of this.targets) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // Advance the simulation by one step. `p` holds the UI parameters; `time` is in seconds.
    step(p, time) {
        const gl = this.gl, u = this.uniforms;
        const write = 1 - this.read;

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[write].fbo);
        gl.viewport(0, 0, this.size, this.size);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);

        gl.useProgram(this.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.targets[this.read].texture);
        gl.uniform1i(u.uState, 0);
        gl.uniform2f(u.uTexel, 1 / this.size, 1 / this.size);
        gl.uniform1f(u.uDiffusion, p.diffusion);
        gl.uniform1f(u.uDecay, p.decay);
        gl.uniform1f(u.uJitter, p.jitter);
        gl.uniform1i(u.uSources, p.sources);
        gl.uniform1f(u.uSourceRadius, p.sourceRadius);
        gl.uniform1f(u.uSourceAmount, p.sourceAmount);
        gl.uniform1f(u.uSeed, Math.floor(time * p.sourceRate) + 1);
        gl.uniform1f(u.uStep, (this.stepCount++ % 9973) + 1);

        gl.bindVertexArray(this.emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        this.read = write;
    }

    dispose() {
        const gl = this.gl;
        if (!this.targets) return;
        for (const t of this.targets) {
            gl.deleteTexture(t.texture);
            gl.deleteFramebuffer(t.fbo);
        }
        this.targets = null;
    }

    #makeTarget() {
        const gl = this.gl, n = this.size;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (this.floatTargets) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.HALF_FLOAT, null);
        } else {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (status !== gl.FRAMEBUFFER_COMPLETE) {
            throw new Error(`Diffusion framebuffer incomplete (0x${status.toString(16)})`);
        }
        return { texture, fbo };
    }
}

#version 300 es
// One step of particle diffusion, computed for every texel of the state texture.
// The red channel holds the particle density of that texel (0..1).
precision highp float;

uniform sampler2D uState;
uniform vec2  uTexel;         // 1 / texture size
uniform float uDiffusion;     // 0..1  blend toward the neighbourhood mean
uniform float uDecay;         // 0..1  fraction of particles lost each step
uniform float uJitter;        // 0..1  chance a texel's particles hop one texel at random
uniform int   uSources;       // number of emitters active this step
uniform float uSourceRadius;  // emitter radius in uv units
uniform float uSourceAmount;  // particles added at an emitter's centre
uniform float uSeed;          // changes slowly so emitters move around
uniform float uStep;          // changes every step so the random walk differs

in vec2 vUv;
out vec4 outState;

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float density(vec2 uv) {
    return texture(uState, uv).r;      // texture wraps (REPEAT), so the field is seamless
}

void main() {
    // Random walk: with probability uJitter the particles in this texel arrive from a
    // randomly chosen neighbouring texel (gather form of "each particle hops one cell").
    vec2 hop = vec2(0.0);
    if (hash12(vUv * 1024.0 + uStep) < uJitter) {
        hop = floor(vec2(hash12(vUv * 777.0 + uStep * 1.7),
                         hash12(vUv * 555.0 + uStep * 2.3)) * 3.0) - 1.0;
    }
    vec2 p = vUv + hop * uTexel;

    float c  = density(p);
    float n  = density(p + vec2(0.0,  uTexel.y));
    float s  = density(p + vec2(0.0, -uTexel.y));
    float e  = density(p + vec2( uTexel.x, 0.0));
    float w  = density(p + vec2(-uTexel.x, 0.0));
    float ne = density(p + vec2( uTexel.x,  uTexel.y));
    float nw = density(p + vec2(-uTexel.x,  uTexel.y));
    float se = density(p + vec2( uTexel.x, -uTexel.y));
    float sw = density(p + vec2(-uTexel.x, -uTexel.y));

    // 3x3 weighted mean (a discrete Laplacian smoother): diffusion
    float mean = (4.0 * c + 2.0 * (n + s + e + w) + (ne + nw + se + sw)) / 16.0;
    float v = mix(c, mean, uDiffusion);

    v *= 1.0 - uDecay;

    // Emitters: soft discs at pseudo-random positions
    for (int i = 0; i < 32; i++) {
        if (i >= uSources) break;
        vec2 centre = vec2(hash12(vec2(float(i), uSeed)),
                           hash12(vec2(float(i) + 17.0, uSeed * 1.37)));
        vec2 d = abs(vUv - centre);
        d = min(d, 1.0 - d);                         // wrap-around distance
        float r = length(d) / uSourceRadius;
        if (r < 1.0) v += uSourceAmount * (1.0 - r);
    }

    outState = vec4(clamp(v, 0.0, 1.0), 0.0, 0.0, 1.0);
}

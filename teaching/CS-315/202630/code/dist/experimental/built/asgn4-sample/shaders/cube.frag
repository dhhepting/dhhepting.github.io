#version 300 es
precision highp float;

uniform sampler2D uField;      // evolving particle-diffusion texture (density in .r)
uniform vec2  uTexel;

uniform vec3  uColorLow;       // colour of empty texels
uniform vec3  uColorHigh;      // colour of dense texels

uniform vec3  uLightPos;       // eye space
uniform float uAmbient;
uniform float uDiffuse;
uniform float uSpecular;
uniform float uShininess;

uniform float uBump;           // bump strength (0 = smooth)
uniform bool  uUseLighting;
uniform bool  uUseBump;

in vec3 vPosEye;
in vec3 vNormal;
in vec3 vTangent;
in vec2 vUv;
out vec4 fragColor;

float height(vec2 uv) {
    return texture(uField, uv).r;
}

void main() {
    float h = height(vUv);
    vec3 albedo = mix(uColorLow, uColorHigh, smoothstep(0.0, 1.0, h));

    if (!uUseLighting) {
        fragColor = vec4(albedo, 1.0);
        return;
    }

    // Tangent frame. The tangent points along +s, N x T points along +t (u x v = n on every face).
    vec3 N = normalize(vNormal);
    vec3 T = normalize(vTangent - dot(vTangent, N) * N);
    vec3 B = cross(N, T);

    // Bump mapping: the height field's slope in s and t (central differences) tilts the normal.
    if (uUseBump) {
        float dhds = height(vUv + vec2(uTexel.x, 0.0)) - height(vUv - vec2(uTexel.x, 0.0));
        float dhdt = height(vUv + vec2(0.0, uTexel.y)) - height(vUv - vec2(0.0, uTexel.y));
        N = normalize(N - uBump * (dhds * T + dhdt * B));
    }

    vec3 L = normalize(uLightPos - vPosEye);
    vec3 V = normalize(-vPosEye);
    vec3 H = normalize(L + V);

    float diff = max(dot(N, L), 0.0);
    float spec = diff > 0.0 ? pow(max(dot(N, H), 0.0), uShininess) : 0.0;

    vec3 colour = albedo * (uAmbient + uDiffuse * diff) + vec3(uSpecular * spec);
    fragColor = vec4(colour, 1.0);
}

#version 300 es
// Teapot viewer: fragment shader. One program, several shading models selected by uMode.

precision highp float;

const int MODE_CONSTANT = 0;   // wireframe lines / hidden-line fill
const int MODE_FLAT     = 1;   // face normal from screen-space derivatives (teapot5)
const int MODE_GOURAUD  = 2;   // colour interpolated from the vertex shader (teapot4)
const int MODE_PHONG    = 3;   // per-fragment lighting
const int MODE_TOON     = 4;   // two-tone, threshold on N.L (teapot6, teapot7)
const int MODE_NORMALS  = 5;   // debug: eye-space normal as colour
const int MODE_CHECK    = 6;   // debug: green = normal faces the viewer, red = faces away

uniform int uMode;
uniform vec4 uColor;           // MODE_CONSTANT

uniform vec4 uLight;
uniform vec4 uAmbientProduct;
uniform vec4 uSpecularProduct;
uniform float uShininess;

uniform vec3 uToonDark;
uniform vec3 uToonLit;
uniform float uToonThreshold;

in vec3 vPosEye;
in vec3 vNormalEye;
in vec3 vDiffuse;
in vec4 vFront;
in vec4 vBack;

out vec4 fColor;

vec4 shade(vec3 pos, vec3 N, vec3 kd)
{
    vec3 L = (uLight.w == 0.0) ? normalize(uLight.xyz) : normalize(uLight.xyz - pos);
    vec3 E = normalize(-pos);
    vec3 H = normalize(L + E);

    float Kd = max(dot(L, N), 0.0);
    float Ks = (dot(L, N) < 0.0) ? 0.0 : pow(max(dot(N, H), 0.0), uShininess);

    return vec4(uAmbientProduct.rgb + Kd * kd + Ks * uSpecularProduct.rgb, 1.0);
}

void main()
{
    if (uMode == MODE_CONSTANT) { fColor = uColor; return; }

    // Normal that always faces the viewer, derived from the screen-space slope of the position.
    vec3 faceN = normalize(cross(dFdx(vPosEye), dFdy(vPosEye)));
    // Interpolated vertex normal, turned to face the viewer on back faces (two-sided lighting).
    vec3 N = normalize(vNormalEye);
    if (!gl_FrontFacing) N = -N;

    if (uMode == MODE_FLAT) {
        fColor = shade(vPosEye, faceN, vDiffuse);
    } else if (uMode == MODE_GOURAUD) {
        fColor = gl_FrontFacing ? vFront : vBack;
    } else if (uMode == MODE_PHONG) {
        fColor = shade(vPosEye, N, vDiffuse);
    } else if (uMode == MODE_TOON) {
        vec3 L = (uLight.w == 0.0) ? normalize(uLight.xyz) : normalize(uLight.xyz - vPosEye);
        fColor = vec4(dot(L, N) < uToonThreshold ? uToonDark : uToonLit, 1.0);
    } else if (uMode == MODE_NORMALS) {
        vec3 n = normalize(vNormalEye);
        fColor = vec4(gl_FrontFacing ? 0.5 + 0.5 * n : vec3(0.25), 1.0);
    } else { // MODE_CHECK
        float s = dot(normalize(vNormalEye), faceN);
        float k = 0.45 + 0.55 * abs(s);
        fColor = vec4(s > 0.0 ? vec3(0.1, 0.8, 0.2) * k : vec3(0.9, 0.1, 0.1) * k, 1.0);
    }
}

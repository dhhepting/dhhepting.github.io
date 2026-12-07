// shaders.mjs -- GLSL ES 3.00 (WebGL2) shader sources, as JavaScript strings.
//
// The same lighting function `shade()` is compiled into BOTH shaders.  Where it is *called*
// is what makes the three shading models differ:
//
//   uInterp = 0  FLAT     vertex shader, using the triangle's face normal. The result is
//                          declared `flat`, so every fragment of the triangle receives the
//                          value from one vertex (the "provoking vertex"): one colour per triangle.
//   uInterp = 1  GOURAUD  vertex shader, using the smooth vertex normal. The colour is then
//                          interpolated across the triangle by the rasteriser.
//   uInterp = 2  PHONG    fragment shader. The *normal* and *position* are interpolated and
//                          the lighting is evaluated for every pixel.
//
// Lighting model (Phong reflection model, evaluated in EYE space):
//
//     colour = ambient  +  attenuation * ( diffuse * max(N.L, 0)  +  specular * pow(spec, shininess) )
//
// where spec is either  R.V  (original Phong)  or  N.H  (Blinn-Phong, H = halfway vector).
//
// Eye space is used because there the camera is at the origin, so the view vector is just
// -P, and a light that is attached to the camera simply has a fixed eye-space position.
//
// SOURCES: the Phong reflection model (B. T. Phong, 1975), Blinn's half-vector variant
// (J. F. Blinn, 1977), Gouraud shading (H. Gouraud, 1971) and the use of the inverse
// transpose of the modelview matrix for normals are standard textbook material (e.g.
// Angel & Shreiner, "Interactive Computer Graphics", lighting and shading chapters).
// This GLSL was written for this assignment; no shader code was copied from elsewhere.

// Uniforms and lighting function shared by both stages.
const LIGHTING = /* glsl */ `
uniform vec3  uLightPosEye;      // light position in EYE space
uniform vec3  uLightColor;       // light colour (r,g,b)
uniform float uAmbient;          // light intensity: ambient term
uniform float uDiffuse;          // light intensity: diffuse term
uniform float uSpecular;         // light intensity: specular term
uniform float uAttenLinear;      // attenuation 1 / (1 + k1*d + k2*d*d)
uniform float uAttenQuad;
uniform bool  uBlinn;            // true: Blinn-Phong (N.H), false: Phong (R.V)

uniform float uKa;               // material: ambient reflectance
uniform float uKd;               // material: diffuse reflectance
uniform float uKs;               // material: specular reflectance
uniform vec3  uSpecTint;         // material: specular colour (white = plastic, tinted = metal)
uniform float uShininess;        // material: specular exponent

// P = point in eye space, N = unit normal in eye space, base = surface colour.
vec3 shade(vec3 P, vec3 N, vec3 base) {
  vec3  toLight = uLightPosEye - P;
  float dist    = length(toLight);
  vec3  L       = toLight / dist;           // unit vector to the light
  vec3  V       = normalize(-P);            // unit vector to the eye (the eye is the origin)

  float NdotL = max(dot(N, L), 0.0);
  float spec  = 0.0;
  if (NdotL > 0.0) {                        // no highlight on the unlit side
    if (uBlinn) {
      vec3 H = normalize(L + V);
      spec = pow(max(dot(N, H), 0.0), uShininess);
    } else {
      vec3 R = reflect(-L, N);              // mirror direction of the incoming light
      spec = pow(max(dot(R, V), 0.0), uShininess);
    }
  }

  float atten = 1.0 / (1.0 + uAttenLinear * dist + uAttenQuad * dist * dist);

  vec3 ambient  = uAmbient  * uKa * uLightColor * base;
  vec3 diffuse  = uDiffuse  * uKd * uLightColor * base * NdotL;
  vec3 specular = uSpecular * uKs * uLightColor * uSpecTint * spec;
  return ambient + atten * (diffuse + specular);
}
`;

// Uniforms that appear in both stages must have the same precision in both.  `int` defaults to
// mediump in a fragment shader but highp in a vertex shader, so both are declared explicitly.
export const VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 aPosition;      // model-space position
in vec3 aNormal;        // smooth normal
in vec3 aFaceNormal;    // true triangle normal
in vec3 aColor;         // base colour

uniform mat4 uModelView;     // V * model (composed in JavaScript)
uniform mat4 uProjection;    // P
uniform int  uInterp;        // 0 flat, 1 Gouraud, 2 Phong
${LIGHTING}

out vec3 vPosEye;
out vec3 vNormalEye;
out vec3 vColor;
out vec3 vGouraud;
flat out vec3 vFlat;         // "flat": no interpolation, value of the provoking vertex

void main() {
  vec4 posEye = uModelView * vec4(aPosition, 1.0);

  // Normals are not transformed by the modelview matrix itself (a non-uniform scale would
  // tilt them); they use its inverse transpose.  GLSL ES 3.00 provides inverse()/transpose().
  mat3 normalMatrix = transpose(inverse(mat3(uModelView)));
  vec3 n  = normalize(normalMatrix * aNormal);
  vec3 fn = normalize(normalMatrix * aFaceNormal);

  vPosEye    = posEye.xyz;
  vNormalEye = n;
  vColor     = aColor;
  vGouraud   = (uInterp == 1) ? shade(posEye.xyz, n,  aColor) : vec3(0.0);
  vFlat      = (uInterp == 0) ? shade(posEye.xyz, fn, aColor) : vec3(0.0);

  gl_Position = uProjection * posEye;
}
`;

export const FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vPosEye;
in vec3 vNormalEye;
in vec3 vColor;
in vec3 vGouraud;
flat in vec3 vFlat;

uniform int  uInterp;
uniform bool uUnlit;         // true: draw uUnlitColor as is (the light's marker)
uniform vec3 uUnlitColor;
${LIGHTING}

out vec4 fColor;

void main() {
  vec3 c;
  if (uUnlit)            c = uUnlitColor;
  else if (uInterp == 0) c = vFlat;
  else if (uInterp == 1) c = vGouraud;
  else                   c = shade(vPosEye, normalize(vNormalEye), vColor);   // Phong shading
  fColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

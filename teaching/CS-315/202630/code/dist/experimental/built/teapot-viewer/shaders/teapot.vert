#version 300 es
// Teapot viewer: vertex shader.
//
// * Per-instance offset arrives as a vertex attribute with divisor 1   (teapotInstance1 technique).
// * gl_InstanceID picks the instance tint colour                        (teapotInstance2 technique).
// * Gouraud lighting is evaluated here, for BOTH faces (two-sided lighting), because the teapot is
//   an open shell: you can see the inside through the rim and the spout.
// * The light is given in eye space. w = 0 means a directional light (vector towards the light),
//   w = 1 a point light. (The original demos stored w = 0 but then used the value as a position.)

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aOffset;      // per instance

uniform mat4 uModelView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;

uniform vec4 uLight;
uniform vec4 uAmbientProduct;
uniform vec4 uDiffuseProduct;
uniform vec4 uSpecularProduct;
uniform float uShininess;

uniform ivec3 uGrid;                        // instance grid dimensions; id = (ix*ny + iy)*nz + iz
uniform bool uTint;

out vec3 vPosEye;
out vec3 vNormalEye;
out vec3 vDiffuse;
out vec4 vFront;
out vec4 vBack;

vec3 instanceTint()
{
    int id = gl_InstanceID;
    int ix = id / (uGrid.y * uGrid.z);
    int iy = (id / uGrid.z) % uGrid.y;
    int iz = id % uGrid.z;
    vec3 g = vec3(float(ix), float(iy), float(iz));
    vec3 d = vec3(float(max(uGrid.x - 1, 1)), float(max(uGrid.y - 1, 1)), float(max(uGrid.z - 1, 1)));
    return 0.25 + 0.75 * g / d;
}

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
    vec4 posEye4 = uModelView * vec4(aPosition + aOffset, 1.0);
    vec3 pos = posEye4.xyz;
    vec3 N = normalize(uNormalMatrix * aNormal);

    vDiffuse = uTint ? instanceTint() : uDiffuseProduct.rgb;
    vPosEye = pos;
    vNormalEye = N;
    vFront = shade(pos, N, vDiffuse);
    vBack = shade(pos, -N, vDiffuse);

    gl_Position = uProjection * posEye4;
}

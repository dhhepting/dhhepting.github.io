#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec3 aTangent;      // direction of increasing texture coordinate s on this face
in vec2 aUv;

uniform mat4 uModelView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;   // upper 3x3 of modelView (rigid transform: no inverse-transpose needed)

out vec3 vPosEye;
out vec3 vNormal;
out vec3 vTangent;
out vec2 vUv;

void main() {
    vec4 posEye = uModelView * vec4(aPosition, 1.0);
    vPosEye  = posEye.xyz;
    vNormal  = uNormalMatrix * aNormal;
    vTangent = uNormalMatrix * aTangent;
    vUv      = aUv;
    gl_Position = uProjection * posEye;
}

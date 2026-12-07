import"../../../modulepreload-polyfill-P2Xu9kJm.js";function e(e,t,n,r){let i=e.createShader(t);if(e.shaderSource(i,n),e.compileShader(i),!e.getShaderParameter(i,e.COMPILE_STATUS)){let t=e.getShaderInfoLog(i);throw e.deleteShader(i),Error(`${r} failed to compile:\n${t}`)}return i}function t(t,n,r,i=`program`){let a=t.createProgram();if(t.attachShader(a,e(t,t.VERTEX_SHADER,n,`${i} vertex shader`)),t.attachShader(a,e(t,t.FRAGMENT_SHADER,r,`${i} fragment shader`)),t.linkProgram(a),!t.getProgramParameter(a,t.LINK_STATUS))throw Error(`${i} failed to link:\n${t.getProgramInfoLog(a)}`);return a}function n(e,t){let n={},r=e.getProgramParameter(t,e.ACTIVE_UNIFORMS);for(let i=0;i<r;i++){let r=e.getActiveUniform(t,i).name;n[r]=e.getUniformLocation(t,r)}return n}var r=`#version 300 es
// Full-screen triangle generated from gl_VertexID: no vertex buffer needed.
out vec2 vUv;

void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);   // (0,0) (2,0) (0,2)
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`,i=`#version 300 es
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
`,a=class{constructor(e,a=256){this.gl=e,this.program=t(e,r,i,`diffusion`),this.uniforms=n(e,this.program),this.emptyVao=e.createVertexArray(),this.floatTargets=!!e.getExtension(`EXT_color_buffer_float`),this.stepCount=0,this.resize(a)}resize(e){this.gl,this.dispose(),this.size=e,this.targets=[this.#e(),this.#e()],this.read=0,this.stepCount=0,this.reset()}get texture(){return this.targets[this.read].texture}reset(){let e=this.gl;e.bindFramebuffer(e.FRAMEBUFFER,null);for(let t of this.targets)e.bindFramebuffer(e.FRAMEBUFFER,t.fbo),e.clearColor(0,0,0,1),e.clear(e.COLOR_BUFFER_BIT);e.bindFramebuffer(e.FRAMEBUFFER,null)}step(e,t){let n=this.gl,r=this.uniforms,i=1-this.read;n.bindFramebuffer(n.FRAMEBUFFER,this.targets[i].fbo),n.viewport(0,0,this.size,this.size),n.disable(n.DEPTH_TEST),n.disable(n.CULL_FACE),n.useProgram(this.program),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,this.targets[this.read].texture),n.uniform1i(r.uState,0),n.uniform2f(r.uTexel,1/this.size,1/this.size),n.uniform1f(r.uDiffusion,e.diffusion),n.uniform1f(r.uDecay,e.decay),n.uniform1f(r.uJitter,e.jitter),n.uniform1i(r.uSources,e.sources),n.uniform1f(r.uSourceRadius,e.sourceRadius),n.uniform1f(r.uSourceAmount,e.sourceAmount),n.uniform1f(r.uSeed,Math.floor(t*e.sourceRate)+1),n.uniform1f(r.uStep,this.stepCount++%9973+1),n.bindVertexArray(this.emptyVao),n.drawArrays(n.TRIANGLES,0,3),n.bindVertexArray(null),n.bindFramebuffer(n.FRAMEBUFFER,null),this.read=i}dispose(){let e=this.gl;if(this.targets){for(let t of this.targets)e.deleteTexture(t.texture),e.deleteFramebuffer(t.fbo);this.targets=null}}#e(){let e=this.gl,t=this.size,n=e.createTexture();e.bindTexture(e.TEXTURE_2D,n),this.floatTargets?e.texImage2D(e.TEXTURE_2D,0,e.RGBA16F,t,t,0,e.RGBA,e.HALF_FLOAT,null):e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,t,t,0,e.RGBA,e.UNSIGNED_BYTE,null),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.REPEAT);let r=e.createFramebuffer();e.bindFramebuffer(e.FRAMEBUFFER,r),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,n,0);let i=e.checkFramebufferStatus(e.FRAMEBUFFER);if(e.bindFramebuffer(e.FRAMEBUFFER,null),i!==e.FRAMEBUFFER_COMPLETE)throw Error(`Diffusion framebuffer incomplete (0x${i.toString(16)})`);return{texture:n,fbo:r}}};function o(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])}function s(e,t){let n=new Float32Array(16);for(let r=0;r<4;r++)for(let i=0;i<4;i++){let a=0;for(let n=0;n<4;n++)a+=e[n*4+i]*t[r*4+n];n[r*4+i]=a}return n}function c(e,t,n){let r=o();return r[12]=e,r[13]=t,r[14]=n,r}function l(e){let t=e*Math.PI/180,n=Math.cos(t),r=Math.sin(t),i=o();return i[5]=n,i[6]=r,i[9]=-r,i[10]=n,i}function u(e){let t=e*Math.PI/180,n=Math.cos(t),r=Math.sin(t),i=o();return i[0]=n,i[2]=-r,i[8]=r,i[10]=n,i}function d(e){let t=e*Math.PI/180,n=Math.cos(t),r=Math.sin(t),i=o();return i[0]=n,i[1]=r,i[4]=-r,i[5]=n,i}function f(e,t,n,r){let i=1/Math.tan(e*Math.PI/360),a=1/(n-r),o=new Float32Array(16);return o[0]=i/t,o[5]=i,o[10]=(r+n)*a,o[11]=-1,o[14]=2*r*n*a,o}function p(e){return new Float32Array([e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10]])}function m(e){let t=parseInt(e.slice(1),16);return[(t>>16&255)/255,(t>>8&255)/255,(t&255)/255]}var h=`#version 300 es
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
`,g=`#version 300 es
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
`,_=[[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[-1,0,0],[0,1,0]],[[1,0,0],[0,0,-1],[0,1,0]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[1,0,0],[0,0,-1]],[[0,-1,0],[1,0,0],[0,0,1]]];function v(){let e=[],t=[];return _.forEach(([n,r,i],a)=>{for(let[t,a]of[[-1,-1],[1,-1],[1,1],[-1,1]]){let o=[0,1,2].map(e=>.5*n[e]+.5*(t*r[e]+a*i[e]));e.push(...o,...n,...r,(t+1)/2,(a+1)/2)}let o=a*4;t.push(o,o+1,o+2,o,o+2,o+3)}),{verts:new Float32Array(e),indices:new Uint16Array(t)}}var y=class{constructor(e){this.gl=e,this.program=t(e,h,g,`cube`),this.uniforms=n(e,this.program);let{verts:r,indices:i}=v();this.indexCount=i.length,this.vao=e.createVertexArray(),e.bindVertexArray(this.vao);let a=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,a),e.bufferData(e.ARRAY_BUFFER,r,e.STATIC_DRAW);let o=(t,n,r)=>{let i=e.getAttribLocation(this.program,t);e.enableVertexAttribArray(i),e.vertexAttribPointer(i,n,e.FLOAT,!1,44,r*4)};o(`aPosition`,3,0),o(`aNormal`,3,3),o(`aTangent`,3,6),o(`aUv`,2,9);let s=e.createBuffer();e.bindBuffer(e.ELEMENT_ARRAY_BUFFER,s),e.bufferData(e.ELEMENT_ARRAY_BUFFER,i,e.STATIC_DRAW),e.bindVertexArray(null)}draw({fieldTexture:e,texelSize:t,modelView:n,projection:r,normalMatrix:i,p:a,lightPos:o}){let s=this.gl,c=this.uniforms;s.useProgram(this.program),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,e),s.uniform1i(c.uField,0),s.uniform2f(c.uTexel,t,t),s.uniformMatrix4fv(c.uModelView,!1,n),s.uniformMatrix4fv(c.uProjection,!1,r),s.uniformMatrix3fv(c.uNormalMatrix,!1,i),s.uniform3fv(c.uColorLow,m(a.colorLow)),s.uniform3fv(c.uColorHigh,m(a.colorHigh)),s.uniform3fv(c.uLightPos,o),s.uniform1f(c.uAmbient,a.ambient),s.uniform1f(c.uDiffuse,a.diffuse),s.uniform1f(c.uSpecular,a.specular),s.uniform1f(c.uShininess,a.shininess),s.uniform1f(c.uBump,a.bump),s.uniform1i(c.uUseLighting,+!!a.useLighting),s.uniform1i(c.uUseBump,+!!a.useBump),s.bindVertexArray(this.vao),s.drawElements(s.TRIANGLES,this.indexCount,s.UNSIGNED_SHORT,0),s.bindVertexArray(null)}},b={size:256,steps:3,diffusion:.6,decay:.003,jitter:.3,sources:10,sourceRadius:.02,sourceAmount:.25,sourceRate:1,paused:!1,spinX:20,spinY:30,spinZ:0,move:.4,lightAz:35,lightEl:30,lightDist:3,ambient:.25,diffuse:.8,specular:.6,shininess:40,bump:8,useLighting:!0,useBump:!0,colorLow:`#10203a`,colorHigh:`#ffb347`},x=document.getElementById(`gl-canvas`),S=x.getContext(`webgl2`);if(!S)throw document.body.insertAdjacentHTML(`afterbegin`,`<p class="error">This browser does not support WebGL2.</p>`),Error(`WebGL2 not available`);var C=new a(S,b.size),w=new y(S);function T(){for(let e of document.querySelectorAll(`[data-param]`)){let t=e.dataset.param,n=e.parentElement.querySelector(`output`),r=()=>e.type===`checkbox`?e.checked:e.type===`range`||e.tagName===`SELECT`?Number(e.value):e.value;t in b&&(e.type===`checkbox`?e.checked=b[t]:e.value=b[t]),n&&(n.textContent=e.value),e.addEventListener(`input`,()=>{b[t]=r(),n&&(n.textContent=e.value),t===`size`&&C.resize(b.size)})}document.getElementById(`reset`).addEventListener(`click`,()=>C.reset()),document.getElementById(`pause`).addEventListener(`click`,e=>{b.paused=!b.paused,e.target.textContent=b.paused?`Resume diffusion`:`Pause diffusion`})}T();var E={x:20,y:30,z:0},D=performance.now(),O=0;function k(e){let t=Math.min((e-D)/1e3,.1);if(D=e,O+=t,!b.paused)for(let e=0;e<b.steps;e++)C.step(b,O);E.x+=b.spinX*t,E.y+=b.spinY*t,E.z+=b.spinZ*t;let n=s(c(Math.sin(O*.7)*b.move,Math.cos(O*.9)*b.move*.5,Math.sin(O*.5)*b.move),s(l(E.x),s(u(E.y),d(E.z)))),r=s(c(0,0,-4),n),i=f(45,x.width/x.height,.1,20),a=b.lightAz*Math.PI/180,o=b.lightEl*Math.PI/180,m=[b.lightDist*Math.cos(o)*Math.sin(a),b.lightDist*Math.sin(o),b.lightDist*Math.cos(o)*Math.cos(a)];S.bindFramebuffer(S.FRAMEBUFFER,null),S.viewport(0,0,x.width,x.height),S.clearColor(.06,.07,.09,1),S.clear(S.COLOR_BUFFER_BIT|S.DEPTH_BUFFER_BIT),S.enable(S.DEPTH_TEST),S.enable(S.CULL_FACE),w.draw({fieldTexture:C.texture,texelSize:1/C.size,modelView:r,projection:i,normalMatrix:p(r),p:b,lightPos:m}),requestAnimationFrame(k)}requestAnimationFrame(k),window.app={params:b,sim:C,gl:S};
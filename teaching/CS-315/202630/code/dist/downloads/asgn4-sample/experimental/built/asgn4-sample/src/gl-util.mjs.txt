// Shader program helper (takes shader source strings, like Common/initShadersJS.mjs).

function compile(gl, type, source, label) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(`${label} failed to compile:\n${log}`);
    }
    return shader;
}

export function createProgram(gl, vertexSource, fragmentSource, label = 'program') {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource, `${label} vertex shader`));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource, `${label} fragment shader`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(`${label} failed to link:\n${gl.getProgramInfoLog(program)}`);
    }
    return program;
}

export function uniformLocations(gl, program) {
    const locs = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(program, i).name;
        locs[name] = gl.getUniformLocation(program, name);
    }
    return locs;
}

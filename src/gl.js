// Small WebGL2 helpers: programs, textures, framebuffers, fullscreen passes.

export const FULLSCREEN_VS = `#version 300 es
out vec2 vTex;
void main() {
	vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);   // big triangle
	vTex = p;
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export function compile(gl, type, src, label) {
	const sh = gl.createShader(type);
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(sh);
		throw new Error(`${label}: shader compile failed\n${log}`);
	}
	return sh;
}

export function program(gl, vsSrc, fsSrc, label) {
	const p = gl.createProgram();
	gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc, label + ' (vertex)'));
	gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc, label + ' (fragment)'));
	gl.linkProgram(p);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
		throw new Error(`${label}: link failed\n${gl.getProgramInfoLog(p)}`);
	}
	// uniform location cache + setters
	const locs = {};
	const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
	for (let i = 0; i < n; i++) {
		const info = gl.getActiveUniform(p, i);
		const name = info.name.replace(/\[0\]$/, '');
		locs[name] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
	}
	return { prog: p, locs, label };
}

// set uniforms by name; unknown names are ignored (the shader may have optimised them out)
export function setUniforms(gl, P, values) {
	for (const k in values) {
		const u = P.locs[k];
		if (!u) continue;
		const v = values[k];
		switch (u.type) {
			case gl.FLOAT: gl.uniform1f(u.loc, v); break;
			case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
			case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
			case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
			case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
			case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
			default: break;
		}
	}
}

// bind textures to sampler uniforms: { sIn0: tex, ... }
export function bindTextures(gl, P, texs) {
	let unit = 0;
	for (const k in texs) {
		const u = P.locs[k];
		if (!u) continue;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texs[k]);
		gl.uniform1i(u.loc, unit);
		unit++;
	}
}

export function texture(gl, w, h, { internal, format, type, filter, wrap } = {}) {
	const t = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texImage2D(gl.TEXTURE_2D, 0, internal ?? gl.RGBA8, w, h, 0, format ?? gl.RGBA, type ?? gl.UNSIGNED_BYTE, null);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter ?? gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter ?? gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ?? gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap ?? gl.CLAMP_TO_EDGE);
	t.w = w; t.h = h;
	return t;
}

// N x 1 RGBA32F data row (for texelFetch)
export function dataTexture(gl, n) {
	const t = texture(gl, n, 1, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST });
	t.data = new Float32Array(n * 4);
	return t;
}
export function uploadData(gl, t) {
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, t.data);
}
// N x 2 RGBA32F (bubble instances: row 0 xyz+scale, row 1 jiggle)
export function dataTexture2(gl, n) {
	const t = texture(gl, n, 2, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST });
	t.data = new Float32Array(n * 2 * 4);
	return t;
}

export function framebuffer(gl, colorTexs, depth = false) {
	const fb = gl.createFramebuffer();
	gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
	colorTexs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
	if (depth) {
		const rb = gl.createRenderbuffer();
		gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, colorTexs[0].w, colorTexs[0].h);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
	}
	gl.drawBuffers(colorTexs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
	fb.w = colorTexs[0].w; fb.h = colorTexs[0].h;
	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	return fb;
}

// multisampled colour + depth target, resolved into `tex` with blit()
export function msaaTarget(gl, tex, samples = 4) {
	const fb = gl.createFramebuffer();
	gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
	const max = gl.getParameter(gl.MAX_SAMPLES);
	const s = Math.min(samples, max);
	const crb = gl.createRenderbuffer();
	gl.bindRenderbuffer(gl.RENDERBUFFER, crb);
	gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.RGBA8, tex.w, tex.h);
	gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, crb);
	const drb = gl.createRenderbuffer();
	gl.bindRenderbuffer(gl.RENDERBUFFER, drb);
	gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.DEPTH_COMPONENT24, tex.w, tex.h);
	gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, drb);
	const resolve = framebuffer(gl, [tex]);
	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	return {
		fb, resolve, w: tex.w, h: tex.h,
		blit() {
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
			gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve);
			gl.blitFramebuffer(0, 0, tex.w, tex.h, 0, 0, tex.w, tex.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
			gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
		},
	};
}

// UV sphere, radius 1 (like TD's Sphere SOP): positions + triangle indices
export function sphereMesh(gl, rows, cols) {
	rows = Math.max(3, rows | 0); cols = Math.max(3, cols | 0);
	const pos = [], idx = [];
	for (let r = 0; r <= rows; r++) {
		const th = Math.PI * r / rows;
		for (let c = 0; c <= cols; c++) {
			const ph = 2 * Math.PI * c / cols;
			pos.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
		}
	}
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			const a = r * (cols + 1) + c, b = a + cols + 1;
			// counter-clockwise seen from outside
			idx.push(a, a + 1, b, b, a + 1, b + 1);
		}
	}
	const vao = gl.createVertexArray();
	gl.bindVertexArray(vao);
	const vb = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, vb);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
	const ib = gl.createBuffer();
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
	gl.bindVertexArray(null);
	return { vao, count: idx.length, rows, cols, dispose() { gl.deleteBuffer(vb); gl.deleteBuffer(ib); gl.deleteVertexArray(vao); } };
}

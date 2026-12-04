// Soap Bubbles — web version of the TouchDesigner project.
//
// Frame:
//   camera -> [video]  cover-fit + mirror into 1280x720
//          -> [bg_dark] darken / vignette            -> bgFit
//          -> [mouth_cap] mouth area kept in mouth-local space (Palm Mouth)
//          -> [glove]  SDF glove drawn over it        -> bgFit  (= TD video_glove / bg_fit)
//          -> [palm_mouth] the mouth pasted on the palms -> bgMouth
//   bubbles back pass (farthest bubble per pixel)     -> back   (see-through)
//   bubbles front pass over bgFit (4x MSAA)           -> scene
//   [pop_fx] over scene                               -> scene
//   [blast_fx] scene + explosions                     -> screen
import * as G from './gl.js';
import { Hands } from './hands.js';
import { Sim } from './sim.js';
import { gloveData } from './glove.js';
import { Audio } from './audio.js';
import { loadParams, buildGui } from './params.js';
import { PalmMouth } from './palmmouth.js';

const W = 1280, H = 720, ASPECT = W / H;
const BACK_W = 640, BACK_H = 360;
const CAP_W = 320, CAP_H = 352;
const MAX_BUBBLES = 64;

const canvas = document.getElementById('view');
const video = document.getElementById('cam');
const statusEl = document.getElementById('status');
const startBtn = document.getElementById('start');
const setStatus = (t) => { statusEl.textContent = t; statusEl.hidden = !t; };

canvas.width = W; canvas.height = H;
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false });
if (!gl) { setStatus('이 브라우저는 WebGL2를 지원하지 않아요.'); throw new Error('no webgl2'); }
gl.getExtension('EXT_color_buffer_float');

const P = loadParams();
const sim = new Sim();
const hands = new Hands(video);
const audio = new Audio();
const palmMouth = new PalmMouth();
window.app = { P, sim, hands, palmMouth };            // handy for debugging in the console

// ---------- shaders ----------
const VIDEO_FS = `#version 300 es
precision highp float;
in vec2 vTex;
uniform sampler2D sVideo;
uniform vec2 uFit;          // cover-fit scale per axis
out vec4 fragColor;
void main() {
	vec2 uv = vec2(1.0 - vTex.x, vTex.y);               // mirror (selfie view)
	uv = 0.5 + (uv - 0.5) * uFit;
	fragColor = vec4(texture(sVideo, uv).rgb, 1.0);
}`;
const COPY_FS = `#version 300 es
precision highp float;
in vec2 vTex;
uniform sampler2D sIn0;
out vec4 fragColor;
void main() { fragColor = texture(sIn0, vTex); }`;

// separable gaussian blur; alpha-weighted, so empty (alpha 0) texels don't darken it
const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vTex;
uniform sampler2D sIn0;
uniform vec2 uDir;          // texel step * sigma
out vec4 fragColor;
void main() {
	vec4 s = vec4(0.0); float wsum = 0.0;
	for (int i = -6; i <= 6; i++) {
		float x = float(i) / 3.0;
		float w = exp(-0.5 * x * x);
		s += texture(sIn0, vTex + uDir * x) * w;
		wsum += w;
	}
	fragColor = s / wsum;
}`;

async function loadText(url) {
	const r = await fetch(url, { cache: 'no-cache' });
	if (!r.ok) throw new Error('failed to load ' + url);
	return r.text();
}

let prog = {};
async function buildPrograms() {
	const [bgDark, glove, popFx, blastFx, bubV, bubF, mouthCap, palmMouthFs] = await Promise.all(
		['bg_dark.frag', 'glove.frag', 'pop_fx.frag', 'blast_fx.frag', 'bubble.vert', 'bubble.frag', 'mouth_cap.frag', 'palm_mouth.frag']
			.map((f) => loadText('shaders/' + f)));
	prog = {
		video: G.program(gl, G.FULLSCREEN_VS, VIDEO_FS, 'video'),
		copy: G.program(gl, G.FULLSCREEN_VS, COPY_FS, 'copy'),
		bgDark: G.program(gl, G.FULLSCREEN_VS, bgDark, 'bg_dark'),
		glove: G.program(gl, G.FULLSCREEN_VS, glove, 'glove'),
		pop: G.program(gl, G.FULLSCREEN_VS, popFx, 'pop_fx'),
		blast: G.program(gl, G.FULLSCREEN_VS, blastFx, 'blast_fx'),
		bubble: G.program(gl, bubV, bubF, 'bubble'),
		blur: G.program(gl, G.FULLSCREEN_VS, BLUR_FS, 'blur'),
		mouthCap: G.program(gl, G.FULLSCREEN_VS, mouthCap, 'mouth_cap'),
		palmMouth: G.program(gl, G.FULLSCREEN_VS, palmMouthFs, 'palm_mouth'),
	};
}

// ---------- targets ----------
const MIRROR = gl.MIRRORED_REPEAT;
const tex = {
	cam: G.texture(gl, 2, 2),
	video: G.texture(gl, W, H),
	bgFit: G.texture(gl, W, H, { wrap: MIRROR }),
	backColor: G.texture(gl, BACK_W, BACK_H, { wrap: MIRROR }),
	backId: G.texture(gl, BACK_W, BACK_H, { filter: gl.NEAREST }),
	scene: G.texture(gl, W, H, { wrap: MIRROR }),
	inst: G.dataTexture(gl, MAX_BUBBLES * 2),
	pops: G.dataTexture(gl, 64),
	blasts: G.dataTexture(gl, 32),
	glove: G.dataTexture(gl, 64),
	spectrum: G.texture(gl, 256, 1, { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }),
	// Palm Mouth
	cap: [G.texture(gl, CAP_W, CAP_H), G.texture(gl, CAP_W, CAP_H)],   // ping-pong (= TD feedback)
	capTmp: G.texture(gl, CAP_W, CAP_H),
	capLow: G.texture(gl, CAP_W, CAP_H),
	sceneSmall: G.texture(gl, 320, 180),
	sceneTmp: G.texture(gl, 320, 180),
	sceneLow: G.texture(gl, 320, 180),
	bgMouth: G.texture(gl, W, H, { wrap: MIRROR }),
};
// instance texture is 64 wide x 2 rows (row 0: xyz + size, row 1: jiggle)
gl.bindTexture(gl.TEXTURE_2D, tex.inst);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAX_BUBBLES, 2, 0, gl.RGBA, gl.FLOAT, null);
tex.inst.w = MAX_BUBBLES; tex.inst.h = 2; tex.inst.data = new Float32Array(MAX_BUBBLES * 2 * 4);

const fb = {
	video: G.framebuffer(gl, [tex.video]),
	bgFit: G.framebuffer(gl, [tex.bgFit]),
	back: G.framebuffer(gl, [tex.backColor, tex.backId], true),
	scene: G.msaaTarget(gl, tex.scene, 4),
	cap: [G.framebuffer(gl, [tex.cap[0]]), G.framebuffer(gl, [tex.cap[1]])],
	capTmp: G.framebuffer(gl, [tex.capTmp]),
	capLow: G.framebuffer(gl, [tex.capLow]),
	sceneSmall: G.framebuffer(gl, [tex.sceneSmall]),
	sceneTmp: G.framebuffer(gl, [tex.sceneTmp]),
	sceneLow: G.framebuffer(gl, [tex.sceneLow]),
	bgMouth: G.framebuffer(gl, [tex.bgMouth]),
};
let capIdx = 0;
for (const f of fb.cap) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
gl.bindFramebuffer(gl.FRAMEBUFFER, null);

function blur(src, tmpFb, tmpTex, dstFb, w, h, sigma) {
	fullscreen(prog.blur, { uDir: [sigma / w, 0] }, { sIn0: src }, tmpFb, w, h);
	fullscreen(prog.blur, { uDir: [0, sigma / h] }, { sIn0: tmpTex }, dstFb, w, h);
}

const emptyVao = gl.createVertexArray();
function fullscreen(P_, uniforms, textures, target, w = W, h = H) {
	gl.bindFramebuffer(gl.FRAMEBUFFER, target);
	gl.viewport(0, 0, w, h);
	gl.useProgram(P_.prog);
	G.setUniforms(gl, P_, { uRes: [1 / w, 1 / h, w, h], ...uniforms });
	G.bindTextures(gl, P_, textures);
	gl.bindVertexArray(emptyVao);
	gl.drawArrays(gl.TRIANGLES, 0, 3);
}

let sphere = null;
function ensureSphere() {
	const r = P.sphererows1 | 0, c = P.sphererows2 | 0;
	if (!sphere || sphere.rows !== r || sphere.cols !== c) {
		sphere?.dispose();
		sphere = G.sphereMesh(gl, r, c);
	}
}

// camera: TD default camera at z = 4, 45 deg horizontal field of view
function matrices() {
	const fx = 1 / Math.tan((45 * Math.PI / 180) / 2), fy = fx * ASPECT;
	const n = 0.1, f = 100;
	const proj = new Float32Array([fx, 0, 0, 0, 0, fy, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
	const view = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -4, 1]);
	return { proj, view };
}
const MATS = matrices();

// ---------- scene brightness for Auto Brightness (TD scene_lum_lag) ----------
const lumCanvas = Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
const lumCtx = lumCanvas.getContext('2d', { willReadFrequently: true });
let sceneLum = 0.5, lumFrame = 0;
function updateLum(dt) {
	if (video.readyState < 2 || (lumFrame++ % 10) !== 0) return;
	lumCtx.drawImage(video, 0, 0, 32, 18);
	const d = lumCtx.getImageData(0, 0, 32, 18).data;
	let s = 0;
	for (let i = 0; i < d.length; i += 4) s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
	const lum = s / (d.length / 4);
	sceneLum += (lum - sceneLum) * Math.min(1, dt * 10 / 0.5);
}

// ---------- mouse as a hand (Hands > Hand Source = Mouse) ----------
const mouse = { down: false, u: 0.5, v: 0.5 };
canvas.addEventListener('pointerdown', (e) => { mouse.down = true; moveMouse(e); });
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('pointermove', moveMouse);
function moveMouse(e) {
	const r = canvas.getBoundingClientRect();
	mouse.u = (e.clientX - r.left) / r.width;
	mouse.v = 1 - (e.clientY - r.top) / r.height;
}

function handInputs() {
	if (P.handsource === 'off') return [];
	if (P.handsource === 'mouse') return mouse.down ? [{ tip: [mouse.u, mouse.v], lm: null, fist: 0 }] : [];
	return hands.hands.map((h) => ({ tip: [h.lm[8][0], h.lm[8][1]], lm: h.lm, fist: h.fist }));
}

const SHAPES = ['sphere', 'egg', 'teardrop', 'roundcube', 'blob', 'saucer', 'heart'];

// ---------- frame ----------
let last = performance.now(), t0 = last;
function frame(nowMs) {
	const dt = Math.min((nowMs - last) / 1000, 0.1);
	last = nowMs;
	const t = (nowMs - t0) / 1000;

	const pmOn = P.palmmouth && P.handsource === 'mediapipe';
	hands.wantFace = pmOn;
	hands.update();
	audio.update(P, dt);
	updateLum(dt);
	const hin = handInputs();
	const out = sim.step(P, hin, dt);
	const n = out.n;

	// upload per-frame data
	const id = tex.inst.data; id.fill(0);
	for (let i = 0; i < n; i++) {
		id.set(out.inst.subarray(i * 4, i * 4 + 4), i * 4);
		id.set(out.inst.subarray((n + i) * 4, (n + i) * 4 + 4), (MAX_BUBBLES + i) * 4);
	}
	G.uploadData(gl, tex.inst);
	sim.popData(tex.pops.data); G.uploadData(gl, tex.pops);
	sim.blastData(tex.blasts.data, P); G.uploadData(gl, tex.blasts);
	gloveData(tex.glove.data, P.handsource === 'mediapipe' ? hands.hands : [], P);
	G.uploadData(gl, tex.glove);
	gl.bindTexture(gl.TEXTURE_2D, tex.spectrum);
	gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.FLOAT, audio.spectrum);

	// camera image
	if (video.readyState >= 2) {
		gl.bindTexture(gl.TEXTURE_2D, tex.cam);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	}
	const va = (video.videoWidth || 16) / (video.videoHeight || 9);
	const fit = va > ASPECT ? [ASPECT / va, 1] : [1, va / ASPECT];
	fullscreen(prog.video, { uFit: fit }, { sVideo: tex.cam }, fb.video);

	// background darkening, then the glove on top (premultiplied 'over')
	fullscreen(prog.bgDark, { uD: [sim.dark, P.darkvignette, ASPECT, 0] }, { sIn0: tex.video }, fb.bgFit);

	// Palm Mouth: keep the mouth area (taken from the darkened video, before the glove)
	let pm = null;
	if (pmOn) {
		pm = palmMouth.update(P, hands.face, hands.hands, t, dt);
		const next = 1 - capIdx;
		fullscreen(prog.mouthCap, { uPM: pm, uC: [ASPECT, 0, 0, 0] }, { sIn0: tex.bgFit, sIn1: tex.cap[capIdx] }, fb.cap[next], CAP_W, CAP_H);
		capIdx = next;
	}
	const expo = (P.gloveauto ? Math.min(Math.max(Math.pow(sceneLum / 0.5, 0.6), 0.25), 1.15) : 1) * P.glovebright;
	gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	fullscreen(prog.glove, {
		uParams: [ASPECT, 0.35, P.gloveblend, 0],
		uGloveColor: P.glovecolor,
		uExposure: [expo, 1, 1, 1],
		uGauntlet: [P.glovestyle === 'gauntlet' ? 1 : 0, sim.charge, P.gauntletglowamt, t],
		uGBase: P.gauntletbase, uGMetal: P.gauntletmetal, uGGlow: P.gauntletglow,
	}, { sIn0: tex.glove }, fb.bgFit);
	gl.disable(gl.BLEND);

	// Palm Mouth: paste the kept mouth onto the palms
	let bg = tex.bgFit;
	if (pm && (pm[23 * 4 + 2] > 0 || pm[25 * 4 + 2] > 0)) {
		blur(tex.cap[capIdx], fb.capTmp, tex.capTmp, fb.capLow, CAP_W, CAP_H, 7);
		fullscreen(prog.copy, {}, { sIn0: tex.bgFit }, fb.sceneSmall, 320, 180);
		blur(tex.sceneSmall, fb.sceneTmp, tex.sceneTmp, fb.sceneLow, 320, 180, 1.5);
		fullscreen(prog.palmMouth, {
			uPM: pm,
			uP1: [ASPECT, P.palmmouthfeather, P.palmmouthtone, P.palmmouthcrease],
			uP2: [P.palmmouthopacity, 1, P.palmmouthmask, P.palmmouthtongue],
		}, { sIn0: tex.bgFit, sIn1: tex.cap[capIdx], sIn2: tex.capLow, sIn3: tex.sceneLow }, fb.bgMouth);
		bg = tex.bgMouth;
	}

	// bubbles
	ensureSphere();
	const bub = prog.bubble;
	const common = {
		uProj: MATS.proj, uView: MATS.view, uCamPos: [0, 0, 4],
		uGeoOffset: [0, P.float * Math.sin(t * 0.7), 0],
		uWobble: [P.wobble, P.wobblespeed, 1.8, t],
		uFilm: [P.filmthickness, P.filmvariation, P.filmscale, P.filmflow],
		uLook: [P.refraction, P.chroma, P.iridescence, P.reflection],
		uLight: [P.lightdirx, P.lightdiry, P.lightdirz, P.highlight],
		uAudio: [audio.level, P.audiogain, P.audioreact, n],
		uShape: [Math.max(0, SHAPES.indexOf(P.shape)), P.shapeamount, 0, 0],
		uMerge: [P.merge ? 1 : 0, P.mergeglow, P.mergewidth, n],
		uJiggle: [P.jiggle, P.jigglefreq, P.jiggledamp, 0],
	};
	const drawBubbles = () => {
		gl.bindVertexArray(sphere.vao);
		gl.drawElementsInstanced(gl.TRIANGLES, sphere.count, gl.UNSIGNED_INT, 0, n);
	};
	gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
	gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);

	if (P.seethrough) {           // back pass: farthest bubble per pixel + its id
		gl.bindFramebuffer(gl.FRAMEBUFFER, fb.back);
		gl.viewport(0, 0, BACK_W, BACK_H);
		gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.useProgram(bub.prog);
		G.setUniforms(gl, bub, { ...common, uPass: [1, P.seethrough ? 1 : 0, 0, 0] });
		G.bindTextures(gl, bub, { sBackground: bg, sSpectrum: tex.spectrum, sInst: tex.inst, sBackScene: bg, sBackId: bg });
		drawBubbles();
	}

	// front pass over the background, multisampled
	gl.bindFramebuffer(gl.FRAMEBUFFER, fb.scene.fb);
	gl.viewport(0, 0, W, H);
	gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
	gl.useProgram(prog.copy.prog);
	G.bindTextures(gl, prog.copy, { sIn0: bg });
	gl.bindVertexArray(emptyVao);
	gl.drawArrays(gl.TRIANGLES, 0, 3);
	gl.clear(gl.DEPTH_BUFFER_BIT);
	gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
	gl.useProgram(bub.prog);
	G.setUniforms(gl, bub, { ...common, uPass: [0, P.seethrough ? 1 : 0, 0, 0] });
	G.bindTextures(gl, bub, { sBackground: bg, sSpectrum: tex.spectrum, sInst: tex.inst, sBackScene: tex.backColor, sBackId: tex.backId });
	drawBubbles();
	gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
	fb.scene.blit();

	// pop effects over the scene
	gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	fullscreen(prog.pop, { uFx: [ASPECT, P.popfx, 0, 0] }, { sIn0: tex.pops }, fb.scene.resolve);
	gl.disable(gl.BLEND);

	// explosions -> screen
	fullscreen(prog.blast, {
		uB: [ASPECT, P.blastshake, P.blastlight, P.blast ? 1 : 0],
		uT: [t, 1, 1, 1],
		uS: [P.blaststyle === 'anime' ? 1 : 0, P.blastimpact ? 1 : 0, P.blastglow, 1],
	}, { sIn0: tex.scene, sIn1: tex.blasts }, null);

	requestAnimationFrame(frame);
}

// ---------- start ----------
async function start() {
	startBtn.hidden = true;
	try {
		setStatus('셰이더 준비 중…');
		await buildPrograms();
		buildGui(P);
		requestAnimationFrame((t) => { last = t; t0 = t; frame(t); });
		if (P.handsource === 'mediapipe') {
			setStatus('카메라 켜는 중…');
			await hands.startCamera();
			setStatus('손 인식 모델 불러오는 중…');
			await hands.loadModel();
		}
		setStatus('');
	} catch (e) {
		console.error(e);
		setStatus('시작하지 못했어요: ' + (e.message || e));
		startBtn.hidden = false;
	}
}
startBtn.addEventListener('click', start);

// keyboard: H = settings panel, F = fullscreen, B = test explosion at the centre
window.addEventListener('keydown', (e) => {
	if (e.target.tagName === 'INPUT') return;
	if (e.key === 'h' || e.key === 'H') document.querySelector('.lil-gui.root')?.classList.toggle('hidden');
	if (e.key === 'f' || e.key === 'F') (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
	if (e.key === 'b' || e.key === 'B') { sim.lastBurst = -100; if (sim.hold === null) sim.test.crush = [0.5, 0.5]; else sim.test.burst = [0.5, 0.5]; }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
	navigator.serviceWorker.register('sw.js').catch(() => {});
}

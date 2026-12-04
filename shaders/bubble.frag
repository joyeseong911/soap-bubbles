#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 uCamPos;

vec3 _m289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 _m289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 _perm(vec4 x) { return _m289(((x * 34.0) + 10.0) * x); }
vec4 _tis(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float TDSimplexNoise(vec3 v) {
	const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
	const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
	vec3 i = floor(v + dot(v, C.yyy));
	vec3 x0 = v - i + dot(i, C.xxx);
	vec3 g = step(x0.yzx, x0.xyz);
	vec3 l = 1.0 - g;
	vec3 i1 = min(g.xyz, l.zxy);
	vec3 i2 = max(g.xyz, l.zxy);
	vec3 x1 = x0 - i1 + C.xxx;
	vec3 x2 = x0 - i2 + C.yyy;
	vec3 x3 = x0 - D.yyy;
	i = _m289(i);
	vec4 p = _perm(_perm(_perm(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
	float n_ = 0.142857142857;
	vec3 ns = n_ * D.wyz - D.xzx;
	vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
	vec4 x_ = floor(j * ns.z);
	vec4 y_ = floor(j - 7.0 * x_);
	vec4 x = x_ * ns.x + ns.yyyy;
	vec4 y = y_ * ns.x + ns.yyyy;
	vec4 h = 1.0 - abs(x) - abs(y);
	vec4 b0 = vec4(x.xy, y.xy);
	vec4 b1 = vec4(x.zw, y.zw);
	vec4 s0 = floor(b0) * 2.0 + 1.0;
	vec4 s1 = floor(b1) * 2.0 + 1.0;
	vec4 sh = -step(h, vec4(0.0));
	vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
	vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
	vec3 p0 = vec3(a0.xy, h.x);
	vec3 p1 = vec3(a0.zw, h.y);
	vec3 p2 = vec3(a1.xy, h.z);
	vec3 p3 = vec3(a1.zw, h.w);
	vec4 norm = _tis(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
	p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
	vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
	m = m * m;
	return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
// soap_bubble — pixel stage
// 1) refraction: the background behind the bubble, sampled in screen space
//    and pushed along the view-space normal (lens bend + RGB split)
// 2) thin-film interference: per-wavelength phase from the soap film
//    thickness, swirled by noise and thicker towards the bottom (gravity)
// 3) fresnel reflection tinted by the film + specular highlights

uniform sampler2D sBackground;
uniform vec4 uWobble;   // w = time (s)
uniform vec4 uFilm;     // x = thickness nm, y = variation nm, z = swirl scale, w = swirl speed
uniform vec4 uLook;     // x = refraction, y = chroma split, z = iridescence, w = reflection
uniform vec4 uLight;    // xyz = light direction, w = highlight
uniform vec4 uAudio;    // x = level, y = gain, z = reaction, w = count
uniform vec4 uMerge;    // x = merge on/off, y = junction glow, z = junction width, w = count
uniform sampler2D sSpectrum;
uniform sampler2D sInst;

in vec3 v_worldPos;
in vec3 v_worldNorm;
in vec3 v_viewNorm;
in vec3 v_objDir;
in vec4 v_clipPos;
in vec3 v_localPos;
flat in float v_seed;
flat in float v_band;
flat in float v_id;

float bubbleBand(float j)
{
	float u = mix(0.02, 0.75, (j + 0.5) / max(uAudio.w, 1.0));
	return clamp(texture(sSpectrum, vec2(u, 0.5)).r * uAudio.y, 0.0, 2.0);
}
float bubbleRadius(float j, float scale) { return scale * (1.0 + uAudio.z * bubbleBand(j) * 0.35); }

// Plateau border: the thin bright ring where two soap films meet.
// Returns x = sharp core, y = wider soft halo.
vec2 junction(vec3 L)
{
	vec2 g = vec2(0.0);
	vec4 self = texelFetch(sInst, ivec2(int(v_id), 0), 0);
	vec3 Ci = self.xyz;
	float Ri = bubbleRadius(v_id, self.w);
	int n = min(int(uMerge.w + 0.5), 64);
	float w = max(uMerge.z, 1e-4);
	for (int k = 0; k < n; k++) {
		if (k == int(v_id)) continue;
		vec4 o = texelFetch(sInst, ivec2(k, 0), 0);
		vec3 D = o.xyz - Ci;
		float d = length(D);
		float Rj = bubbleRadius(float(k), o.w);
		if (d >= Ri + Rj || d <= abs(Ri - Rj) || d < 1e-4) continue;
		vec3 nrm = D / d;
		float a = (d * d + Ri * Ri - Rj * Rj) / (2.0 * d);
		float rc = sqrt(max(Ri * Ri - a * a, 0.0));          // radius of the junction ring
		vec3 q = L - Ci;
		float along = dot(q, nrm);
		float radial = length(q - nrm * along);
		float dist = length(vec2(along - a, radial - rc));
		g.x += exp(-dist / w);
		g.y += exp(-dist / (w * 4.0));
	}
	return g;
}

uniform vec4 uPass;     // x = 0 front pass (render) / 1 back pass (render_back), y = see-through on/off
uniform sampler2D sBackScene;  // back pass result over the background
uniform sampler2D sBackId;     // back pass: which bubble (id + 1) is farthest at each pixel, 0 = none

layout(location = 0) out vec4 oFragColor;
layout(location = 1) out vec4 oFragId;

// What this bubble sees behind it at screen position uv.
// See-through on: if another bubble lies behind, show that bubble (already
// refracting the background) instead of the bare background.
vec3 behind(vec2 uv)
{
	if (uPass.x < 0.5 && uPass.y > 0.5) {
		float bid = texture(sBackId, uv).r * 255.0;
		if (bid > 0.5 && abs(bid - 1.0 - v_id) > 0.5)
			return texture(sBackScene, uv).rgb;
	}
	return texture(sBackground, uv).rgb;
}

// Interference colour of a thin soap film (n = 1.33) in air.
vec3 thinFilm(float thicknessNm, float cosI)
{
	const float n = 1.33;
	float sinT2 = (1.0 - cosI * cosI) / (n * n);
	float cosT = sqrt(max(1.0 - sinT2, 0.0));
	float opd = 2.0 * n * thicknessNm * cosT;               // optical path difference
	vec3 lambda = vec3(650.0, 532.0, 450.0);                 // R, G, B wavelengths (nm)
	vec3 phase = 6.2831853 * opd / lambda + 3.1415927;       // + half-wave shift on reflection
	return 0.5 + 0.5 * cos(phase);
}

void main()
{
	

	vec3 N = normalize(v_worldNorm);
	vec3 camPos = uCamPos;
	vec3 V = normalize(camPos - v_worldPos);
	float cosI = clamp(dot(N, V), 0.0, 1.0);
	float fres = 0.04 + 0.96 * pow(1.0 - cosI, 5.0);

	// --- refraction -------------------------------------------------------
	vec2 screenUV = v_clipPos.xy / v_clipPos.w * 0.5 + 0.5;
	vec2 bend = -normalize(v_viewNorm).xy * uLook.x * (1.0 - cosI * 0.5);
	vec2 split = bend * (uLook.y / max(uLook.x, 1e-4));
	vec3 refr;
	refr.r = behind(screenUV + bend - split).r;
	refr.g = behind(screenUV + bend).g;
	refr.b = behind(screenUV + bend + split).b;

	// --- soap film thickness ---------------------------------------------
	float t = uWobble.w * uFilm.w;
	vec3 d = v_objDir;
	vec3 so = vec3(v_seed * 23.0, 0.0, v_seed * 11.0);   // each bubble swirls differently
	float soundKick = uAudio.z * v_band;
	float swirl = TDSimplexNoise(d * uFilm.z + so + vec3(0.0, t, t * 0.6))
	            + 0.5 * TDSimplexNoise(d * uFilm.z * 2.3 + so - vec3(t * 0.8, 0.0, t));
	float gravity = -d.y * 0.35;                              // film drains: thicker at bottom
	float thickness = max(uFilm.x + v_seed * 120.0
	                + uFilm.y * (1.0 + soundKick * 1.5) * (swirl * 0.66 + gravity), 0.0);
	vec3 film = thinFilm(thickness, cosI);

	// --- reflection: mirrored background, tinted by the film --------------
	vec3 R = reflect(-V, N);
	vec3 env = texture(sBackground, R.xy * 0.5 + 0.5).rgb;
	float irid = uLook.z * (1.0 + soundKick);
	vec3 refl = mix(env, env * film * 2.0, clamp(irid, 0.0, 1.0)) + film * 0.25 * irid;

	// --- highlights -------------------------------------------------------
	vec3 L = normalize(uLight.xyz);
	vec3 H = normalize(L + V);
	float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.5
	           + pow(max(dot(N, normalize(vec3(-L.x, -L.y * 0.5, L.z) + V)), 0.0), 60.0) * 0.25;

	vec3 color = refr * (1.0 - fres * uLook.w);
	color += refl * fres * uLook.w * 1.6;
	color += refr * (film - 0.5) * 0.08 * uLook.z;           // faint film colour across the face
	color += vec3(spec) * uLight.w;

	// --- merged bubbles: glowing Plateau border on the shared wall ---------
	if (uMerge.x > 0.5) {
		vec2 g = min(junction(v_localPos), vec2(1.5));
		vec3 ringFilm = thinFilm(thickness * 0.6, 0.3);   // thicker liquid in the border
		color *= 1.0 - 0.25 * g.y * uMerge.y;              // lens-dark rim around the line
		color += (vec3(0.9) * g.x + ringFilm * g.y * 0.35) * uMerge.y;
	}

	vec4 outColor = vec4(color, 1.0);
	
	oFragColor = (outColor);

	// back pass keeps the FARTHEST bubble per pixel (depth flipped) and tags it with its id
	bool back = uPass.x > 0.5;
	gl_FragDepth = back ? 1.0 - gl_FragCoord.z : gl_FragCoord.z;
	oFragId = back ? vec4((v_id + 1.0) / 255.0, 0.0, 0.0, 1.0) : vec4(0.0);
}

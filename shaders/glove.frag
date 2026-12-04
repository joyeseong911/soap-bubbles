#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vTex;
#define vUV vec3(vTex, 0.0)
uniform vec4 uRes;
uniform sampler2D sIn0;
uniform sampler2D sIn1;
// glove_sdf — a seamless cartoon glove drawn as ONE signed distance field.
//
// Every finger segment is a tapered capsule, the palm is a bunch of fat
// capsules blended with a smooth minimum (smin), and fingers are smin'ed into
// the palm. Because it is one continuous surface there are no seams anywhere.
//
// Input 0 (glove_tex, 64 x 1, rgba32float), per hand (slot 0 = px 0..31, slot 1 = px 32..63):
//   0..20 joint xyz   21 = (rf, rp, present, 0)   22 = cuff end xyz, cuff radius
//   23 = screen bbox (minx, miny, maxx, maxy)
// The camera is orthographic and matches the video 1:1:
//   world x = (u*2-1) * aspect, world y = v*2-1, rays go along -z.
//
// Speed: joint data is read from the texture ONCE per pixel into the arrays
// below; pixels outside a hand's box skip that hand; a finger is only
// evaluated when the point is near that finger's bounding sphere.

uniform vec4 uParams;      // x = aspect, y = ambient, z = Blend (how strongly parts melt together), w = unused
uniform vec3 uGloveColor;
uniform vec4 uExposure;    // x = brightness factor (follows the room's light when Auto Brightness is on)
uniform vec4 uGauntlet;    // x = style (0 cartoon glove, 1 blast gauntlet), y = charge (fist held / blast), z = glow amount, w = time (s)
uniform vec3 uGBase;       // gauntlet fabric colour
uniform vec3 uGMetal;      // gauntlet armour colour
uniform vec3 uGGlow;       // gauntlet glow colour

out vec4 fragColor;

vec3 P[42];        // joints per hand
vec4 PRM[2];          // rf, rp, present, 0
vec4 CUFF[2];         // cuff end xyz, cuff radius
vec4 FB[10];        // finger bounding spheres (centre, radius)
bool USE[2];

vec4 tex(int i) { return texelFetch(sIn0, ivec2(i, 0), 0); }

void loadHand(int h) {
	int base = h * 32;
	for (int j = 0; j < 21; j++) P[(h) * 21 + (j)] = tex(base + j).xyz;
	PRM[h] = tex(base + 21);
	CUFF[h] = tex(base + 22);
	int starts[5] = int[5](1, 5, 9, 13, 17);
	for (int f = 0; f < 5; f++) {
		int s = starts[f];
		vec3 c = (P[(h) * 21 + (s)] + P[(h) * 21 + (s + 1)] + P[(h) * 21 + (s + 2)] + P[(h) * 21 + (s + 3)]) * 0.25;
		float r = 0.0;
		for (int q = 0; q < 4; q++) r = max(r, length(P[(h) * 21 + (s + q)] - c));
		FB[(h) * 5 + (f)] = vec4(c, r + PRM[h].x * 2.0);    // margin covers finger radius + extended tip
	}
}

// polynomial smooth minimum: blends two shapes over a band of width k
float smin(float a, float b, float k) {
	float h = max(k - abs(a - b), 0.0) / k;
	return min(a, b) - h * h * k * 0.25;
}

// capsule from a to b whose radius goes ra -> rb
float capsule(vec3 p, vec3 a, vec3 b, float ra, float rb) {
	vec3 pa = p - a, ba = b - a;
	float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
	return length(pa - ba * h) - mix(ra, rb, h);
}

float dot2(vec3 v) { return dot(v, v); }
// unsigned distance to triangle abc  (Inigo Quilez)
float triDist(vec3 p, vec3 a, vec3 b, vec3 c) {
	vec3 ba = b - a, pa = p - a, cb = c - b, pb = p - b, ac = a - c, pc = p - c;
	vec3 nor = cross(ba, ac);
	return sqrt(
		(sign(dot(cross(ba, nor), pa)) + sign(dot(cross(cb, nor), pb)) + sign(dot(cross(ac, nor), pc)) < 2.0)
		? min(min(dot2(ba * clamp(dot(ba, pa) / dot2(ba), 0.0, 1.0) - pa),
		          dot2(cb * clamp(dot(cb, pb) / dot2(cb), 0.0, 1.0) - pb)),
		          dot2(ac * clamp(dot(ac, pc) / dot2(ac), 0.0, 1.0) - pc))
		: dot(nor, pa) * dot(nor, pa) / max(dot2(nor), 1e-12));
}

// cone with flat ends from a (radius ra) to b (radius rb)  (Inigo Quilez)
float cappedCone(vec3 p, vec3 a, vec3 b, float ra, float rb) {
	float rba = rb - ra, baba = dot(b - a, b - a), papa = dot(p - a, p - a);
	float paba = dot(p - a, b - a) / baba;
	float x = sqrt(max(papa - paba * paba * baba, 0.0));
	float cax = max(0.0, x - ((paba < 0.5) ? ra : rb));
	float cay = abs(paba - 0.5) - 0.5;
	float k = rba * rba + baba;
	float f = clamp((rba * (x - ra) + paba * baba) / k, 0.0, 1.0);
	float cbx = x - ra - f * rba, cby = paba - f;
	float s = (cbx < 0.0 && cay < 0.0) ? -1.0 : 1.0;
	return s * sqrt(min(cax * cax + cay * cay * baba, cbx * cbx + cby * cby * baba));
}

// cuff start / end / radius (the gauntlet bracer is longer and fatter)
void cuffGeom(int h, out vec3 cs, out vec3 ce, out float cr) {
	vec3 w = P[(h) * 21 + (0)], m9 = P[(h) * 21 + (9)];
	cs = w + (m9 - w) * 0.08;
	float gs = uGauntlet.x > 0.5 ? 1.0 : 0.0;
	ce = cs + (CUFF[h].xyz - cs) * (1.0 + 0.45 * gs);
	cr = CUFF[h].w * (1.0 + 0.3 * gs);
}

// one finger: 3 segments from joint j0, tapering toward the tip
float finger(vec3 p, int h, int j0, float r) {
	float d1 = capsule(p, P[(h) * 21 + (j0)],     P[(h) * 21 + (j0 + 1)], r,        r * 0.95);
	float d2 = capsule(p, P[(h) * 21 + (j0 + 1)], P[(h) * 21 + (j0 + 2)], r * 0.95, r * 0.9);
	// the landmark sits on the fingertip pad, the real finger ends a bit further: extend the tip
	vec3 tip = P[(h) * 21 + (j0 + 3)] + normalize(P[(h) * 21 + (j0 + 3)] - P[(h) * 21 + (j0 + 2)]) * r * 0.55;
	float d3 = capsule(p, P[(h) * 21 + (j0 + 2)], tip, r * 0.9,  r * 0.86);
	return min(d1, min(d2, d3));
}

float hand(vec3 p, int h) {
	float rf = PRM[h].x, rp = PRM[h].y;
	float k = rp * 1.5 * uParams.z + 1e-4;        // palm parts melt together
	vec3 w = P[(h) * 21 + (0)], tc = P[(h) * 21 + (1)];
	vec3 i5 = P[(h) * 21 + (5)], m9 = P[(h) * 21 + (9)], r13 = P[(h) * 21 + (13)], p17 = P[(h) * 21 + (17)];

	// palm: a flat plate (two triangles: wrist -> index knuckle -> pinky knuckle -> wrist)
	// with rounded edges. Distance-to-triangles minus a thickness gives one smooth slab,
	// so the palm has no ridges or lumps whatever the thickness.
	vec3 side = p17 - i5;                       // across the palm, index -> pinky
	vec3 wI = w - side * 0.26;                  // wrist, thumb side
	vec3 wP = w + side * 0.26;                  // wrist, pinky side
	float th = rp * 0.72;                       // half thickness of the palm plate
	float g = min(triDist(p, wI, i5, p17), triDist(p, wI, p17, wP)) - th;
	// a soft pillow down the middle so the palm isn't a flat board
	g = smin(g, capsule(p, mix(w, m9, 0.12), mix(w, m9, 0.78), th * 1.2, th * 1.15), rp * 0.9);
	// knuckle row bulges a little so the fingers come out of a rounded edge
	float gk = uGauntlet.x > 0.5 ? 1.3 : 1.0;      // gauntlet: raised knuckle guard
	g = smin(g, capsule(p, i5, p17, th * 1.05 * gk, th * 0.95 * gk), rf * 0.6);
	// thumb root + thumb-index web: a thinner plate between wrist, thumb root,
	// thumb knuckle and index knuckle
	vec3 t2 = P[(h) * 21 + (2)];
	float web = min(triDist(p, wI, tc, i5), triDist(p, tc, t2, i5)) - rf * 0.95;
	g = smin(g, web, rf * 0.8);

	// fingers, each blended into the palm (small k so fingers don't web together);
	// skipped when the point is clearly farther than the current surface
	float kf = rf * 0.8 * uParams.z + 1e-4;       // fingers: only a small fillet, so neighbours stay apart
	int starts[5] = int[5](1, 5, 9, 13, 17);
	float scales[5] = float[5](1.12, 1.0, 1.03, 0.98, 0.88);
	for (int f = 0; f < 5; f++) {
		vec4 fb = FB[(h) * 5 + (f)];
		if (length(p - fb.xyz) - fb.w < g + kf)
			g = smin(g, finger(p, h, starts[f], rf * scales[f]), kf);
	}

	// cuff: a short, slightly flared sleeve with a flat (softly rounded) open end
	//       (gauntlet: a longer, fatter armoured bracer with raised rings)
	vec3 cs, ce; float cr;
	cuffGeom(h, cs, ce, cr);
	float e = rp * 0.18;                                  // edge rounding
	float cuff = cappedCone(p, cs, ce, cr * 0.82 - e, cr - e) - e;
	vec3 ax = ce - cs;
	if (uGauntlet.x > 0.5) {
		float ta = clamp(dot(p - cs, ax) / max(dot(ax, ax), 1e-8), 0.0, 1.0);
		float ring = smoothstep(0.55, 0.85, abs(fract(ta * 3.0 + 0.5) - 0.5) * 2.0);
		cuff -= rp * 0.07 * ring * step(0.12, ta);         // three raised armour rings
	}
	g = smin(g, cuff, rp * 0.6);
	// hollow out the sleeve opening so seen end-on it reads as a glove opening
	vec3 hs = ce - ax * 0.55, he = ce + ax * 0.2;
	float hole = cappedCone(p, hs, he, cr * 0.62, cr * 0.72);
	g = max(g, -hole);
	return g;
}

// distance to the sleeve-opening carve (used to shade the inside darker)
float holeDist(vec3 p) {
	float d = 1e5;
	for (int h = 0; h < 2; h++) {
		if (!USE[h]) continue;
		vec3 cs, ce; float cr;
		cuffGeom(h, cs, ce, cr);
		vec3 ax = ce - cs;
		d = min(d, cappedCone(p, ce - ax * 0.55, ce + ax * 0.2, cr * 0.62, cr * 0.72));
	}
	return d;
}

float scene(vec3 p) {
	float d = 1e5;
	if (USE[0]) d = min(d, hand(p, 0));
	if (USE[1]) d = min(d, hand(p, 1));
	return d;
}

vec3 calcNormal(vec3 p) {
	const float e = 0.0015;
	const vec2 k = vec2(1.0, -1.0);
	return normalize(k.xyy * scene(p + k.xyy * e) + k.yyx * scene(p + k.yyx * e) +
	                 k.yxy * scene(p + k.yxy * e) + k.xxx * scene(p + k.xxx * e));
}

bool inBox(vec2 xy, int h) {
	vec4 prm = tex(h * 32 + 21);
	if (prm.z < 0.5) return false;
	vec4 bb = tex(h * 32 + 23);
	return xy.x > bb.x && xy.y > bb.y && xy.x < bb.z && xy.y < bb.w;
}

// Blast Gauntlet surface zones at p (on the surface): returns metal amount 0..1,
// glowAmt = how much this point is a glowing slot (palm core, bracer seam, knuckle vents)
float gauntletMat(vec3 p, out float glowAmt) {
	glowAmt = 0.0;
	int h = 0;
	if (USE[0] && USE[1]) h = hand(p, 0) < hand(p, 1) ? 0 : 1;
	else if (USE[1]) h = 1;
	float rf = PRM[h].x, rp = PRM[h].y, th = rp * 0.72;
	vec3 w = P[(h) * 21 + (0)], i5 = P[(h) * 21 + (5)], m9 = P[(h) * 21 + (9)], p17 = P[(h) * 21 + (17)];
	// bracer: metal rings with dark grooves, a glowing seam near the wrist
	vec3 cs, ce; float cr;
	cuffGeom(h, cs, ce, cr);
	vec3 ax = ce - cs;
	float ta = dot(p - cs, ax) / max(dot(ax, ax), 1e-8);
	float dC = cappedCone(p, cs, ce, cr * 0.82, cr);
	float metal = 0.0;
	if (dC < rp * 0.3 && ta > 0.05) {
		float ring = smoothstep(0.45, 0.6, abs(fract(ta * 3.0 + 0.5) - 0.5) * 2.0);
		metal = 1.0;
		glowAmt = (1.0 - smoothstep(0.015, 0.035, abs(ta - 0.17))) * 1.0;   // glowing seam
		metal *= mix(0.65, 1.0, ring);
		return metal;
	}
	// knuckle guard: a metal band along the knuckle row
	float dK = capsule(p, i5, p17, th * 1.35, th * 1.25);
	if (dK < 0.0) return 1.0;
	// fingertip caps
	int starts[5] = int[5](1, 5, 9, 13, 17);
	for (int f = 0; f < 5; f++) {
		int s = starts[f];
		vec3 a = P[(h) * 21 + (s + 2)], b = P[(h) * 21 + (s + 3)] + normalize(P[(h) * 21 + (s + 3)] - P[(h) * 21 + (s + 2)]) * rf * 0.55;
		if (capsule(p, mix(a, b, 0.35), b, rf * 1.2, rf * 1.2) < 0.0) return 1.0;
	}
	// palm core: glowing ring + centre in the middle of the palm plate
	vec3 pc = (w + i5 + p17) / 3.0 * 0.85 + m9 * 0.15;
	float r = length(p.xy - pc.xy);
	if (length(p - pc) < rp * 1.6) {
		float ringG = 1.0 - smoothstep(rp * 0.05, rp * 0.1, abs(r - rp * 0.5));
		float core = 1.0 - smoothstep(rp * 0.2, rp * 0.28, r);
		float plate = 1.0 - smoothstep(rp * 0.62, rp * 0.68, r);
		glowAmt = max(ringG, core * 0.8);
		return plate * 0.9;
	}
	return 0.0;
}

void main() {
	vec2 xy = vec2((vUV.s * 2.0 - 1.0) * uParams.x, vUV.t * 2.0 - 1.0);
	USE[0] = inBox(xy, 0);
	USE[1] = inBox(xy, 1);
	if (!USE[0] && !USE[1]) { fragColor = (vec4(0.0)); return; }
	float zTop = -1e5;
	for (int h = 0; h < 2; h++) {
		if (!USE[h]) continue;
		loadHand(h);
		for (int j = 0; j < 21; j++) zTop = max(zTop, P[(h) * 21 + (j)].z);
		zTop = max(zTop, CUFF[h].z) + PRM[h].y * 2.0;
	}

	float px = 2.0 / uRes.w;          // one pixel in world units
	float z = zTop, minD = 1e5, zAtMin = z;
	bool hit = false;
	for (int i = 0; i < 48; i++) {
		float d = scene(vec3(xy, z));
		if (d < minD) { minD = d; zAtMin = z; }
		if (d < px * 0.3) { hit = true; break; }
		z -= max(d, px * 0.5);
		if (z < zTop - 2.0) break;
	}
	// soft edge: pixels that just miss the surface still get partial coverage
	float alpha = hit ? 1.0 : 1.0 - smoothstep(0.0, px * 1.2, minD);
	if (alpha <= 0.0) { fragColor = (vec4(0.0)); return; }

	vec3 p = vec3(xy, hit ? z : zAtMin);
	vec3 n = calcNormal(p);
	vec3 L = normalize(vec3(-0.45, 0.6, 0.75));
	vec3 V = vec3(0.0, 0.0, 1.0);
	float diff = max(dot(n, L), 0.0);
	float wrap = dot(n, L) * 0.5 + 0.5;                  // soft wrap light, cartoon-ish
	float spec = pow(max(dot(n, normalize(L + V)), 0.0), 40.0);
	float rim = pow(1.0 - max(n.z, 0.0), 3.0);
	// cheap ambient occlusion from the distance field: darkens creases between fingers
	float ao = 0.0, sc = 1.0;
	for (int i = 1; i <= 3; i++) {
		float h = 0.015 * float(i);
		ao += (h - scene(p + n * h)) * sc;
		sc *= 0.6;
	}
	ao = clamp(1.0 - ao * 9.0, 0.35, 1.0);

	float light = uParams.y + (1.0 - uParams.y) * (0.55 * wrap + 0.45 * diff);
	float inSleeve = mix(0.4, 1.0, smoothstep(0.0, 0.012, abs(holeDist(p))));
	vec3 col, emit = vec3(0.0);
	if (uGauntlet.x < 0.5) {
		col = uGloveColor * light * ao;
		col *= inSleeve;
		col += vec3(0.25) * spec + vec3(0.12) * rim;
	} else {
		float glowAmt, mt = gauntletMat(p, glowAmt);
		// fabric: matte, rubbery-cloth — no gloss, just a faint grain and a soft edge
		float grain = fract(sin(dot(floor(p.xy * 900.0), vec2(12.9898, 78.233))) * 43758.5453);
		vec3 fab = uGBase * light * ao * (0.94 + 0.12 * grain) + uGBase * rim * 0.25;
		// armour: satin (bead-blasted) metal — broad dull highlight, no mirror shine
		vec3 env = mix(vec3(0.45, 0.44, 0.43), vec3(0.9), n.y * 0.5 + 0.5);
		float spm = pow(max(dot(n, normalize(L + V)), 0.0), 10.0);
		vec3 met = uGMetal * (0.4 + 0.7 * diff) * ao * mix(vec3(1.0), env, 0.3) + uGMetal * spm * 0.25 + uGMetal * rim * 0.2;
		col = mix(fab, met, mt) * inSleeve;
		// glow: idle ember, charges up while the fist is held, flares on a blast
		float chg = uGauntlet.y;
		float pulse = 0.85 + 0.15 * sin(uGauntlet.w * (6.0 + 10.0 * chg));
		emit = uGGlow * glowAmt * uGauntlet.z * (0.35 + 1.4 * chg) * pulse;
		col = mix(col, col * 0.4, min(glowAmt, 1.0));   // glowing parts are dark slots when idle
	}
	col *= uExposure.x;          // match the camera image: dim room -> dim glove
	col += emit;                 // light does not follow the room's brightness
	fragColor = (vec4(col * alpha, alpha));
}

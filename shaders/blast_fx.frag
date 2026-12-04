#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vTex;
#define vUV vec3(vTex, 0.0)
uniform vec4 uRes;
uniform sampler2D sIn0;
uniform sampler2D sIn1;
// blast_fx — bubble explosions, drawn onto the finished image (input 0).
//
// Per explosion (input 1 = blast_tex, 32 x 1 rgba32float, one pixel each:
//   r = screen u, g = screen v, b = blast radius (fraction of screen height),
//   a = age in seconds, < 0 = empty slot):
//   1. core flash      white-hot burst in the first ~0.1 s
//   2. fireball        turbulent ball that swells, cools white -> yellow -> orange -> red
//   3. shockwave       thin bright ring racing outward in the first 0.35 s
//   4. sparks          embers streaking out, slowing and falling
//   5. smoke           dark turbulent cloud left behind, rising and fading
//   6. light           warm light the blast throws on everything around it
// Plus screen shake and a short global flash, summed over all live blasts.

uniform vec4 uB;      // x = aspect (w/h), y = shake amount, z = light amount, w = on (0/1)
uniform vec4 uT;      // x = time in seconds
uniform vec4 uS;      // x = style (0 realistic, 1 anime), y = impact frames on, z = glow (bloom) amount

out vec4 fragColor;

const int MAXB = 32;
const float LIFE = 2.5;
const float ALIFE = 1.4;   // anime style is snappier

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = h2(i), b = h2(i + vec2(1, 0)), c = h2(i + vec2(0, 1)), d = h2(i + vec2(1, 1));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
	float s = 0.0, a = 0.5;
	for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
	return s;
}
// temperature 0..1 -> fire colour (dark red .. orange .. yellow .. white)
vec3 fireRamp(float t) {
	vec3 c = mix(vec3(0.30, 0.03, 0.0), vec3(1.0, 0.28, 0.03), smoothstep(0.0, 0.35, t));
	c = mix(c, vec3(1.0, 0.66, 0.16), smoothstep(0.35, 0.7, t));
	return mix(c, vec3(1.0, 0.93, 0.75), smoothstep(0.82, 1.0, t));
}
float segDist(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a, ba = b - a;
	float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
	return length(pa - ba * h);
}

// ===================== ANIME STYLE (uS.x = 1) =====================
// Japanese TV-anime (Studio-Bones-like) explosion: no ink outlines, everything
// is LIGHT.  Hard-edged cel bands of glowing fire with bloom around them.
//   1. cross flare   4-point lens star (long H/V rays) at the moment of detonation
//   2. fireball      lobed cauliflower mass in hard bands: white-yellow core / yellow /
//                    orange edge, faint concentric shock layers inside, stepped at 24 fps
//   3. flame licks   hard-edged tongues shooting out radially
//   4. light rays    soft god-rays and a warm wash over the whole scene
//   5. shock ring    refracts (bends) the image behind it, plus chromatic split
//   6. debris        dark tumbling chunks, rim-lit orange
//   7. embers        glowing dots with halos that drift and twinkle (some flare)
//   8. smoke         dark two-tone cel smoke, rim-lit while the fire lives
//   9. impact frames backlit silhouette, then an orange duotone (chain start only)
float cov(float sd, float px) { return smoothstep(px, -px, sd); }
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float smin(float a, float b, float k) {
	float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
	return mix(b, a, h) - k * h * (1.0 - h);
}
// cauliflower cluster: a core ball plus 8 round lobes pushed outward (signed distance)
float lobes(vec2 q, float fr, float seed, float spread, float scale) {
	float sd = length(q) - fr * 0.55 * scale;
	for (int j = 0; j < 8; j++) {
		float fj = float(j);
		float an = (fj + 0.7 * h1(seed + fj * 1.7)) / 8.0 * 6.2831853;
		vec2 pc = vec2(cos(an), sin(an)) * fr * mix(0.38, 0.62, h1(seed + fj * 4.1)) * spread;
		float lr = fr * mix(0.30, 0.48, h1(seed + fj * 7.3)) * scale;
		sd = smin(sd, length(q - pc) - lr, fr * 0.08);
	}
	return sd;
}

// 4-point star flare (with short diagonals), size = ray length
float crossFlare(vec2 d, float size) {
	vec2 a = abs(d);
	float th = size * 0.018;
	float core = exp(-dot(d, d) / (size * size * 0.004));
	float hv = exp(-a.y / th) * exp(-a.x / size) + exp(-a.x / th) * exp(-a.y / size);
	vec2 r = abs(rot2(0.785398) * d);
	float dg = exp(-r.y / th) * exp(-r.x / (size * 0.4)) + exp(-r.x / th) * exp(-r.y / (size * 0.4));
	return core * 2.0 + hv + dg * 0.45;
}

// scene sample with shock-ring refraction and a chromatic split during shake
vec3 animeSample(vec2 uv, float asp, float shakeAmt) {
	vec2 P = vec2(uv.x * asp, uv.y);
	vec2 o = vec2(0.0);
	for (int k = 0; k < MAXB; k++) {
		vec4 pp = texelFetch(sIn1, ivec2(k, 0), 0);
		if (pp.a < 0.0 || pp.a > 0.35) continue;
		vec2 d = P - vec2(pp.r * asp, pp.g);
		float R = max(pp.b, 0.005), dist = length(d), f = pp.a / 0.35;
		float sr = R * (0.8 + 3.5 * f);
		float bump = exp(-pow((dist - sr) / (R * 0.18), 2.0)) * (1.0 - f);
		o += d / max(dist, 1e-4) * bump * R * 0.09;
	}
	float ol = length(o);
	if (ol > 0.015) o *= 0.015 / ol;
	vec2 ca = vec2(min(shakeAmt * 0.12 + length(o) * 0.08, 0.004), 0.0);
	vec2 u = uv - vec2(o.x / asp, o.y);
	return vec3(texture(sIn0, u + ca).r,
	            texture(sIn0, u).g,
	            texture(sIn0, u - ca).b);
}

vec3 animeBlasts(vec3 col, vec2 P, float tq) {
	float px = uRes.y * 1.2;
	float L = uB.z;
	const vec3 HOT = vec3(1.0, 0.97, 0.80), YEL = vec3(1.0, 0.80, 0.22),
	           ORA = vec3(1.0, 0.46, 0.06), DEEP = vec3(0.90, 0.24, 0.03);

	// pass 1: warm light on the scene, youngest / oldest blast
	float light = 0.0, minAge = 99.0, maxAge = -1.0, yR = 0.0;
	vec2 yC = vec2(0.0);
	for (int k = 0; k < MAXB; k++) {
		vec4 pp = texelFetch(sIn1, ivec2(k, 0), 0);
		if (pp.a < 0.0 || pp.a > ALIFE) continue;
		vec2 C = vec2(pp.r * uB.x, pp.g);
		float R = max(pp.b, 0.005);
		vec2 d = P - C;
		light += exp(-pp.a * 2.8) * (R * R) / (dot(d, d) + R * R * 0.5);
		if (pp.a < minAge) { minAge = pp.a; yC = C; yR = R; }
		maxAge = max(maxAge, pp.a);
	}
	light = light / (1.0 + light);
	col += col * vec3(1.0, 0.55, 0.22) * light * 1.1 * L + vec3(1.0, 0.45, 0.1) * light * 0.06 * L;

	// thin radial speed streaks from the newest blast
	if (minAge < 0.3) {
		vec2 d = P - yC;
		float dist = length(d);
		float N = 160.0;
		float a = (atan(d.y, d.x) / 6.2831853 + 0.5) * N;
		float i = floor(a), f = fract(a);
		float h = h1(i * 3.3 + floor(tq * 24.0) * 7.1);
		float w = h > 0.78 ? (h - 0.78) * 0.8 : 0.0;
		float pxA = px / max(dist, 1e-4) * N / 6.2831853;
		float line = smoothstep(w * 0.5 + pxA, w * 0.5 - pxA, abs(f - 0.5));
		float inner = yR * (1.6 + 2.0 * h1(i + 0.5));
		line *= smoothstep(inner, inner + yR, dist);
		col += vec3(1.0, 0.78, 0.45) * line * 0.12 * (1.0 - minAge / 0.3) * L;
	}

	// pass 2: blasts
	vec3 glow = vec3(0.0);
	for (int k = 0; k < MAXB; k++) {
		vec4 pp = texelFetch(sIn1, ivec2(k, 0), 0);
		float age = pp.a;
		if (age < 0.0 || age > ALIFE) continue;
		vec2 C = vec2(pp.r * uB.x, pp.g);
		float R = max(pp.b, 0.005);
		vec2 d = P - C;
		float dist = length(d);
		float seed = floor(pp.r * 997.0 + pp.g * 571.0);
		float ag = floor(age * 24.0) / 24.0;              // shapes step at 24 fps like the TV anime

		// 7. embers (smooth motion, far reaching)
		for (int j = 0; j < 12; j++) {
			float fj = float(j);
			float life = mix(0.5, 1.1, h1(seed + fj * 2.1));
			if (age > life) continue;
			float an = h1(seed + fj * 4.3) * 6.2831;
			float sp = mix(1.2, 3.6, h1(seed + fj * 6.7)) * R;
			vec2 pos = C + vec2(cos(an), sin(an)) * sp * (1.0 - exp(-age * 3.0))
			         + vec2(sin(age * 3.0 + fj) * R * 0.15, R * 0.35 * age);
			float lf = 1.0 - age / life;
			float tw = 0.6 + 0.4 * sin(age * 25.0 + fj * 5.0);
			vec2 e = P - pos;
			float rr = R * 0.022 + 0.0008;
			float b = (rr * rr) / (dot(e, e) + rr * rr) * lf * tw;
			if (j % 4 == 0) b += crossFlare(e, R * 0.35 * lf) * 0.35 * lf * tw;
			glow += ORA * b * 0.9 + YEL * b * b * 1.5;
		}

		if (dist > R * 5.0) continue;
		float grow = 1.0 - exp(-(ag + 0.03) * 12.0);
		float fr = R * (0.45 + 0.8 * grow);
		float fade = 1.0 - smoothstep(0.25, 0.8, ag);      // fire burns out
		vec2 q = d - vec2(0.0, R * 0.3 * ag * ag);         // rises as it cools

		// 8. smoke: soft volumetric puff — ragged noisy density, lit from the
		//    upper left (density gradient), edges feather out, then it dissolves
		//    from the thin parts inward
		float sa = smoothstep(0.12, 0.4, ag) * (1.0 - smoothstep(0.75, 1.25, ag));
		if (sa > 0.0 && dist < R * 3.5) {
			vec2 sq = q - vec2(0.0, R * 0.3 * ag);
			float sr = fr * (0.95 + 0.6 * ag);
			vec2 np = sq / R * 2.0 + vec2(-seed * 0.31, -ag * 0.9);
			float n1 = fbm(np);
			float dens = smoothstep(1.0, 0.15, length(sq) / sr + (n1 - 0.5) * 0.9);
			vec2 lo = vec2(-0.13, 0.16) * R;                // one step toward the light
			float n2 = fbm(np + lo / R * 2.0);
			float dl = smoothstep(1.0, 0.15, length(sq + lo) / sr + (n2 - 0.5) * 0.9);
			float shade = clamp(0.55 + (dens - dl) * 3.0, 0.0, 1.0);
			// anime touch: shading in 3 cel tones with slightly soft steps
			float sh = smoothstep(0.3, 0.38, shade) * 0.5 + smoothstep(0.68, 0.76, shade) * 0.5;
			float dis = smoothstep(0.4, 1.2, ag) * 0.75;    // erode thin parts first
			float a = smoothstep(dis, dis + 0.18, dens);    // firmer body, still feathered
			vec3 sc = mix(vec3(0.16, 0.13, 0.17), vec3(0.36, 0.31, 0.33), smoothstep(0.0, 0.5, sh));
			sc = mix(sc, vec3(0.60, 0.54, 0.52), smoothstep(0.5, 1.0, sh));
			shade = sh;
			sc += ORA * 0.5 * fade * (1.0 - shade);          // underside lit by the fire
			col = mix(col, sc, a * sa * 0.82);
		}

		// 6. debris: dark tumbling chunks
		for (int j = 0; j < 7; j++) {
			float fj = float(j);
			float life = mix(0.6, 1.2, h1(seed + fj * 1.9));
			if (age > life) continue;
			float an = (fj + h1(seed + fj * 3.7)) / 7.0 * 6.2831;
			float sp = mix(1.6, 3.2, h1(seed + fj * 8.3)) * R;
			vec2 pos = C + vec2(cos(an), sin(an)) * sp * (1.0 - exp(-age * 4.0)) + vec2(0.0, -0.45 * age * age);
			float sz = R * mix(0.045, 0.1, h1(seed + fj * 5.9));
			vec2 lp = rot2(age * mix(-9.0, 9.0, h1(seed + fj))) * (P - pos);
			float sd = max(abs(lp.x) - sz, abs(lp.y) - sz * 0.55);
			sd = max(sd, dot(lp, vec2(0.7, 0.7)) - sz * 0.5);  // chip a corner
			float c = cov(sd, px) * (1.0 - smoothstep(life * 0.7, life, age));
			col = mix(col, vec3(0.09, 0.05, 0.04), c);
			col += ORA * cov(abs(sd + px) - px, px) * c * 0.8 * fade;   // rim light
		}

		// 2. fireball: lobed mass with a ragged, feathered edge (no hard line),
		//    glowing bands centred up-left, burning out into the smoke
		if (fade > 0.0) {
			float ang = atan(q.y, q.x);
			float edge = fr * 0.95 * fade;
			float spread = 0.8 + 0.4 * grow;
			float ff = fr * fade;                           // whole mass collapses as one
			float rough = fbm(q / R * 4.5 + vec2(seed, ag * 3.0)) - 0.5;
			float sd = lobes(q, ff, seed, spread, 1.0) + rough * ff * 0.45;
			float dep = -sd / ff;
			float soft = max(px, ff * 0.045);                // feathered edge width
			float sf = soft / ff;
			float bn = (fbm(q / R * 3.0 + vec2(seed * 0.3, ag * 2.0)) - 0.5) * 0.35;
			float s = length(q + vec2(0.14, -0.18) * ff) / ff + bn;
			vec3 fc = DEEP;
			fc = mix(fc, ORA, cov(0.08 - dep, sf));
			fc = mix(fc, YEL, cov(s - (0.62 - 0.22 * smoothstep(0.2, 0.9, ag)), sf));
			fc = mix(fc, HOT, cov(s - 0.36 * (1.0 - smoothstep(0.05, 0.6, ag)), sf));
			col = mix(col, fc, cov(sd, soft));
			// bloom around the mass (hides any remaining edge)
			glow += ORA * exp(-max(sd, 0.0) / (R * 0.35)) * 0.7 * fade;
			// first frames: a white-hot ball bursting out
			glow += HOT * cov(dist - R * 0.6 * (1.0 + age * 6.0), R * 0.15) * exp(-age * 20.0) * 1.2;

			// 3. flame licks shooting out
			if (ag < 0.55) {
				float NL = 18.0;
				float la = (ang / 6.2831853 + 0.5) * NL;
				float li = mod(floor(la), NL), lfr = fract(la);
				float hl = h1(li * 2.9 + seed);
				float len = edge * (1.15 + 0.9 * hl) * (0.6 + 0.4 * grow) * (1.0 - ag / 0.55);
				float rr = length(q);
				float tip = clamp((rr - edge * 0.8) / max(len - edge * 0.8, 1e-4), 0.0, 1.0);
				float wdt = 0.32 * (1.0 - tip) * step(0.35, hl);
				float pxA = px / max(rr, 1e-4) * NL / 6.2831853;
				float lk = smoothstep(wdt + pxA, wdt - pxA, abs(lfr - 0.5)) * step(edge * 0.8, rr) * step(rr, len);
				col = mix(col, mix(ORA, YEL, 1.0 - tip), lk);
				glow += ORA * lk * 0.3;
			}
		}

		// 4. god rays
		if (age < 0.7) {
			float ang = atan(d.y, d.x);
			float ry = vnoise(vec2(cos(ang), sin(ang)) * 7.0 + seed * 0.13);
			ry = smoothstep(0.55, 0.95, ry);
			glow += vec3(1.0, 0.6, 0.2) * ry * R / (dist + R) * exp(-age * 4.0) * 0.6;
		}

		// 1. detonation cross flare
		if (age < 0.3) {
			float lf = 1.0 - age / 0.3;
			glow += HOT * crossFlare(d, R * (1.2 + 2.5 * lf)) * lf * lf * 0.8;
		}
	}
	// bloom on top, screen-like so it can not burn to flat white
	col = vec3(1.0) - (vec3(1.0) - clamp(col, 0.0, 1.0)) * exp(-glow * L * uS.z);

	// 9. impact frames when a chain starts
	if (uS.y > 0.5 && maxAge >= 0.0 && maxAge < 0.09) {
		float l = dot(col, vec3(0.299, 0.587, 0.114));
		if (maxAge < 0.045)
			col = mix(vec3(0.14, 0.02, 0.02), vec3(1.0, 0.95, 0.78), smoothstep(0.42, 0.5, l)); // backlit silhouette
		else
			col = mix(vec3(0.30, 0.05, 0.0), vec3(1.0, 0.72, 0.2), l);                          // orange duotone
	}
	return col;
}

void main() {
	vec2 uv = vUV.st;
	float asp = uB.x;

	// --- screen shake + global flash from every live blast
	float shake = 0.0, flash = 0.0;
	if (uB.w > 0.5) {
		for (int k = 0; k < MAXB; k++) {
			vec4 pp = texelFetch(sIn1, ivec2(k, 0), 0);
			if (pp.a < 0.0 || pp.a > LIFE) continue;
			float big = min(pp.b * 5.0, 1.0);
			shake += exp(-pp.a * 6.0) * big;
			flash += exp(-pp.a * 11.0) * big;
		}
	}
	bool anime = uS.x > 0.5;
	// anime: shake steps at 24 fps (TV anime frame rate) and hits harder
	float t = anime ? floor(uT.x * 24.0) / 24.0 : uT.x;
	vec2 off = vec2(sin(t * 83.0) + 0.5 * sin(t * 131.0), cos(t * 71.0) + 0.5 * sin(t * 113.0))
	         * 0.007 * uB.y * min(shake, 2.0) * (anime ? 1.6 : 1.0);
	vec3 col = (anime && uB.w > 0.5 && (shake > 0.0 || flash > 0.0))
	         ? animeSample(uv + off, asp, length(off))
	         : texture(sIn0, uv + off).rgb;
	if (uB.w < 0.5 || (shake == 0.0 && flash == 0.0)) {
		// nothing live: pass through (cheap path)
		fragColor = (vec4(col, 1.0));
		return;
	}
	vec2 P = vec2((uv.x + off.x) * asp, uv.y + off.y);
	if (anime) {
		fragColor = (vec4(animeBlasts(col, P, t), 1.0));
		return;
	}

	vec3 fire = vec3(0.0), light = vec3(0.0);
	float smokeA = 0.0;
	for (int k = 0; k < MAXB; k++) {
		vec4 pp = texelFetch(sIn1, ivec2(k, 0), 0);
		float age = pp.a;
		if (age < 0.0 || age > LIFE) continue;
		vec2 C = vec2(pp.r * asp, pp.g);
		float R = max(pp.b, 0.005);
		vec2 d = P - C;
		float dist = length(d);
		float seed = floor(pp.r * 997.0 + pp.g * 571.0);

		// 6. warm light thrown on the surroundings, fading fast
		light += vec3(1.0, 0.55, 0.22) * exp(-age * 3.5) * (R * R) / (dist * dist + R * R * 0.5);

		if (dist > R * 4.5) continue;

		// 2. fireball: swells fast then slows, drifts up as it cools
		float grow = 1.0 - exp(-age * 9.0);
		float fr = R * (0.35 + 0.85 * grow);
		vec2 q = d - vec2(0.0, R * 0.45 * age * age);
		float n = fbm(q / R * 2.2 + vec2(seed * 0.37, -age * 1.6));
		float rr = length(q) / (fr * (0.7 + 0.6 * n));
		float dens = smoothstep(1.0, 0.5, rr);
		float temp = clamp(1.1 - age * 0.95 - rr * 0.55 + (n - 0.5) * 0.6, 0.0, 1.0);
		float fireLife = smoothstep(1.5, 0.5, age);
		fire += fireRamp(temp) * dens * fireLife * (1.1 + 1.2 * exp(-age * 5.0));

		// 1. white-hot core flash
		fire += vec3(1.0, 0.95, 0.82) * exp(-age * 16.0) * smoothstep(R * 0.9, 0.0, dist) * 2.5;

		// 3. shockwave ring
		if (age < 0.35) {
			float f = age / 0.35;
			float sr = R * (0.6 + 3.4 * f);
			float w = R * 0.07 * (1.0 - f) + 0.0015;
			float ring = exp(-pow((dist - sr) / w, 2.0));
			fire += vec3(1.0, 0.8, 0.55) * ring * (1.0 - f) * 0.5;
		}

		// 4. sparks: short streaks along their velocity
		for (int j = 0; j < 12; j++) {
			float fj = float(j);
			float life = mix(0.45, 1.0, h1(seed + fj * 1.3));
			if (age > life) continue;
			float a = h1(seed + fj * 3.1) * 6.2831;
			float sp = mix(1.6, 3.8, h1(seed + fj * 7.7)) * R;
			vec2 dir = vec2(cos(a), sin(a));
			vec2 pos = C + dir * sp * (1.0 - exp(-age * 4.0)) + vec2(0.0, -0.3 * age * age);
			vec2 vel = dir * sp * 4.0 * exp(-age * 4.0) + vec2(0.0, -0.6 * age);
			float sd = segDist(P, pos - vel * 0.03, pos);
			float wdt = max(R * 0.035, 0.0012);
			float br = 1.0 - age / life;
			fire += vec3(1.0, 0.72, 0.32) * exp(-(sd * sd) / (wdt * wdt)) * br * 1.6;
		}

		// 5. smoke: turbulent dark cloud that takes over as the fire dies
		float sn = fbm(q / R * 1.6 + vec2(-seed, age * 0.8));
		float sm = smoothstep(1.15, 0.35, length(q) / (fr * 1.15 * (0.65 + 0.7 * sn)));
		smokeA = max(smokeA, sm * smoothstep(0.2, 0.75, age) * smoothstep(LIFE, 1.3, age) * 0.6);
	}

	// many blasts at once must not just add up to a white screen: compress the
	// summed light / flash / fire so a chain stays readable
	float L = uB.z;
	light = light / (1.0 + light * 0.9);
	vec3 fireC = vec3(1.0) - exp(-fire * 1.1);
	col = mix(col, vec3(0.07, 0.06, 0.055), smokeA);              // smoke covers the scene
	col += col * light * 0.75 * L + light * 0.04 * L;               // scene lit by the blasts
	col = col * (1.0 - fireC * 0.6) + fireC * (1.0 - smokeA * 0.5); // fire over (not plus) the scene
	col += vec3(1.0, 0.86, 0.7) * (flash / (1.0 + flash)) * 0.12 * L;  // whole-screen flash
	fragColor = (vec4(col, 1.0));
}

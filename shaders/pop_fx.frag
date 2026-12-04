#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vTex;
#define vUV vec3(vTex, 0.0)
uniform vec4 uRes;
uniform sampler2D sIn0;
// pop_fx — what you see when a bubble pops (drawn over the finished image).
//
//  1. film shards: the soap film snaps back from the bubble's rim as a few
//     iridescent arcs that fly outward and fade within ~0.25 s
//  2. droplets: a ring of tiny water drops sprays out, slows down, falls a
//     little and fades over ~0.7 s
//
// Input 0 (pop_tex, 64 x 1 rgba32float), one pixel per recent pop:
//   r = screen u, g = screen v, b = bubble radius (fraction of screen height),
//   a = age in seconds (< 0 = empty slot)
// Output is premultiplied, so it is simply composited 'over' the image.

uniform vec4 uFx;     // x = aspect (w/h), y = effect amount (Pop Effect)

out vec4 fragColor;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

// thin-film rainbow, like the bubble shader's interference colours
vec3 film(float t) {
	return 0.55 + 0.45 * cos(6.2831 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
	vec2 P = vec2(vUV.s * uFx.x, vUV.t);           // screen in "height" units
	vec4 acc = vec4(0.0);
	float amt = uFx.y;
	if (amt <= 0.0) { fragColor = (acc); return; }

	for (int k = 0; k < 64; k++) {
		vec4 pp = texelFetch(sIn0, ivec2(k, 0), 0);
		float age = pp.a;
		if (age < 0.0 || age > 0.9) continue;
		vec2 C = vec2(pp.r * uFx.x, pp.g);
		float R = pp.b;
		vec2 dv = P - C;
		float dist = length(dv);
		if (dist > R * 4.0) continue;                // far from this pop: skip
		float seed = floor(pp.r * 997.0 + pp.g * 571.0);

		// --- 1. film shards: broken iridescent arcs expanding from the rim
		if (age < 0.28) {
			float f = age / 0.28;
			float ringR = R * (1.0 + 0.9 * f);
			float width = R * mix(0.06, 0.015, f);
			float ang = atan(dv.y, dv.x);
			float seg = floor((ang + 3.14159) / 6.28318 * 9.0);
			float keep = step(0.35, hash(seg + seed));            // some arcs missing -> "torn"
			float ring = exp(-pow((dist - ringR) / width, 2.0)) * keep;
			float a = ring * (1.0 - f) * 0.85 * amt;
			vec3 c = mix(film(ang * 0.25 + f + hash(seed)), vec3(1.0), 0.35);
			acc.rgb += c * a * (1.0 - acc.a);
			acc.a += a * (1.0 - acc.a);
			// quick soft flash where the film was
			float flash = (1.0 - smoothstep(0.0, R, dist)) * (1.0 - smoothstep(0.0, 0.12, age)) * 0.25 * amt;
			acc.rgb += vec3(1.0) * flash * (1.0 - acc.a);
			acc.a += flash * (1.0 - acc.a);
		}

		// --- 2. droplets: spray out, slow down, fall, fade
		float life = 0.75;
		if (age < life) {
			float f = age / life;
			for (int j = 0; j < 14; j++) {
				float h1 = hash(seed + float(j) * 13.7);
				float h2 = hash(seed + float(j) * 7.3 + 1.0);
				float a0 = 6.28318 * (float(j) + h1 * 0.8) / 14.0;
				vec2 dir = vec2(cos(a0), sin(a0));
				float spd = R * mix(0.7, 1.6, h2);                  // how far it flies (height units)
				float travel = spd * (1.0 - exp(-age * 5.0));       // fast at first, then slows down
				vec2 pos = C + dir * (R * 0.95 + travel) + vec2(0.0, -0.35 * age * age);
				float rad = R * mix(0.04, 0.085, h1) * (1.0 - 0.5 * f);
				float d = length(P - pos) / rad;
				if (d < 1.4) {
					float a = (1.0 - smoothstep(0.75, 1.15, d)) * (1.0 - f) * 0.9 * amt;
					// tiny glassy drop: dark rim, bright highlight up-left
					vec2 q = (P - pos) / rad;
					float hl = exp(-dot(q - vec2(-0.3, 0.35), q - vec2(-0.3, 0.35)) * 9.0);
					vec3 c = mix(vec3(0.75, 0.85, 0.95), vec3(1.0), hl) * mix(0.75, 1.0, 1.0 - d);
					acc.rgb += c * a * (1.0 - acc.a);
					acc.a += a * (1.0 - acc.a);
				}
			}
		}
	}
	fragColor = (acc);
}

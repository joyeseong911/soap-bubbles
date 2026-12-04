#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uGeoOffset;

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
// soap_bubble — vertex stage
// Per bubble (instance): base shape -> sound pulse -> noise wobble.
// The normal is rebuilt from the final surface (finite differences),
// so refraction and film colours follow every deformation.

uniform vec4 uWobble;   // x = amount, y = speed, z = frequency, w = time (s)
uniform vec4 uAudio;    // x = level (RMS), y = gain, z = reaction, w = bubble count
uniform vec4 uShape;    // x = shape index, y = shape amount
uniform sampler2D sSpectrum;   // 1 row: log-frequency spectrum, one band per bubble
uniform vec4 uMerge;    // x = merge on/off, y = junction glow, z = junction width, w = count
uniform sampler2D sInst;       // row 0: centre xyz + scale, row 1: jiggle (hit dir xy, strength, time since hit)
uniform vec4 uJiggle;   // x = amount, y = frequency (Hz), z = damping

out vec3 v_worldPos;
out vec3 v_worldNorm;
out vec3 v_viewNorm;
out vec3 v_objDir;
out vec4 v_clipPos;
out vec3 v_localPos;
flat out float v_seed;
flat out float v_band;
flat out float v_id;

float hash11(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }

// Sound-swollen radius of bubble j — the same formula every bubble uses,
// so two touching bubbles agree on where their shared wall is.
float bubbleBand(float j)
{
	float u = mix(0.02, 0.75, (j + 0.5) / max(uAudio.w, 1.0));
	return clamp(texture(sSpectrum, vec2(u, 0.5)).r * uAudio.y, 0.0, 2.0);
}
float bubbleRadius(float j, float scale) { return scale * (1.0 + uAudio.z * bubbleBand(j) * 0.35); }

// Double-bubble wall: where bubble i overlaps bubble j, the part of i that would
// sit inside j is pressed flat onto the radical plane of the two spheres.
// Both bubbles project onto the same plane, so they share one flat film.
// Overlapping neighbours, found once per vertex: xyz = plane normal, w = plane offset.
const int MAXW = 6;
vec4 gWall[MAXW];
int gWalls = 0;

void findWalls(float id, vec3 Ci, float Ri)
{
	int n = min(int(uMerge.w + 0.5), 64);
	for (int k = 0; k < n && gWalls < MAXW; k++) {
		if (k == int(id)) continue;
		vec4 o = texelFetch(sInst, ivec2(k, 0), 0);
		vec3 D = o.xyz - Ci;
		float d = length(D);
		if (d >= Ri + o.w * 1.8) continue;                              // cheap reject
		float Rj = bubbleRadius(float(k), o.w);
		if (d >= Ri + Rj || d <= abs(Ri - Rj) || d < 1e-4) continue;   // apart, or one inside the other
		gWall[gWalls++] = vec4(D / d, (d * d + Ri * Ri - Rj * Rj) / (2.0 * d));
	}
}

vec3 mergeWalls(vec3 L, vec3 Ci)
{
	for (int k = 0; k < gWalls; k++) {
		float h = dot(L - Ci, gWall[k].xyz) - gWall[k].w;
		if (h > 0.0) L -= gWall[k].xyz * h;
	}
	return L;
}

// Heart surface (classic implicit heart, y = up, z = depth):
// (x^2 + 9/4 z^2 + y^2 - 1)^3 - x^2 y^3 - 9/80 z^2 y^3 = 0   (< 0 inside)
float heartF(vec3 q)
{
	float a = q.x * q.x + 2.25 * q.z * q.z + q.y * q.y - 1.0;
	float y3 = q.y * q.y * q.y;
	return a * a * a - q.x * q.x * y3 - 0.1125 * q.z * q.z * y3;
}
// Distance from the centre to the heart surface along dir (bisection).
float heartRadius(vec3 dir)
{
	float lo = 0.0, hi = 1.8;
	for (int k = 0; k < 14; k++) {
		float mid = 0.5 * (lo + hi);
		if (heartF(dir * mid) < 0.0) lo = mid; else hi = mid;
	}
	return 0.5 * (lo + hi);
}

// Point on the base shape (before wobble) for a unit direction.
vec3 baseShape(vec3 dir, float seed)
{
	int idx = int(uShape.x + 0.5);
	vec3 p = dir;
	if (idx == 1) {                       // egg: taller, narrower top
		p.y *= 1.3;
		p.xz *= 1.0 - 0.18 * dir.y;
	} else if (idx == 2) {                // teardrop: tip pointing up
		p.y *= 1.25;
		p.xz *= mix(1.0, 0.18, smoothstep(-0.2, 1.0, dir.y));
	} else if (idx == 3) {                // rounded cube (superellipsoid)
		vec3 a = pow(abs(dir), vec3(6.0));
		p = dir / pow(a.x + a.y + a.z, 1.0 / 6.0) * 0.85;
	} else if (idx == 4) {                // blob: big slow lobes, unique per bubble
		float t = uWobble.w * 0.15;
		p = dir * (1.0 + 0.38 * TDSimplexNoise(dir * 1.2 + vec3(seed * 17.0, t, seed * 5.0)));
	} else if (idx == 5) {                // saucer: flattened lens
		p.y *= 0.5;
		p.xz *= 1.15;
	} else if (idx == 6) {                // heart
		p = dir * heartRadius(dir) * 0.85 - vec3(0.0, 0.05, 0.0);
	}
	return mix(dir, p, uShape.y);
}

// per-instance values the surface needs for merging / jiggle
vec3 gCi; float gScale; float gRi; float gId;
vec3 gJn; float gJa; float gJt;

// Squash-and-stretch after a hit: flatten along the hit direction gJn,
// bulge sideways, and spring back with a damped wobble.
vec3 jiggle(vec3 p, vec3 dir)
{
	if (abs(gJa) < 1e-4) return p;
	float along = dot(p, gJn);
	p += gJn * along * (-gJa) + (p - gJn * along) * (gJa * 0.5);
	p += dir * gJa * 0.12 * sin(along * 9.0 - gJt * 28.0);     // small surface ripple
	return p;
}

vec3 surface(vec3 dir, float radius, float seed, float wobbleAmt)
{
	float t = uWobble.w * uWobble.y + seed * 31.0;
	float n = TDSimplexNoise(dir * uWobble.z + vec3(seed * 7.0, t * 0.7, t));
	vec3 s = baseShape(dir, seed);
	vec3 p = jiggle(s * radius, dir) + dir * (wobbleAmt * n);
	if (gWalls > 0) {
		vec3 L = mergeWalls(gCi + p * gScale, gCi);
		p = (L - gCi) / gScale;
	}
	return p;
}

void main()
{
	float id = float(gl_InstanceID);
	float seed = hash11(id);

	// this bubble's frequency band (low bands on low ids)
	float band = bubbleBand(id);
	float react = uAudio.z;

	vec4 self = texelFetch(sInst, ivec2(int(id), 0), 0);
	gCi = self.xyz; gScale = max(self.w, 1e-4); gId = id;
	gRi = bubbleRadius(id, self.w);
	if (uMerge.x > 0.5) findWalls(id, gCi, gRi);

	// jiggle state from bounce_sim (row 1 of sInst): hit dir xy, strength, seconds since hit
	vec4 j = texelFetch(sInst, ivec2(int(id), 1), 0);
	gJn = normalize(vec3(j.xy, 0.0) + vec3(1e-5, 0.0, 0.0));
	gJt = j.w;
	gJa = uJiggle.x * j.z * exp(-j.w * uJiggle.z) * cos(6.2831853 * uJiggle.y * j.w);

	vec3 pos = aPos;
	float radius = length(pos) * (1.0 + react * band * 0.35);
	vec3 dir = pos / max(length(pos), 1e-5);
	float wobbleAmt = uWobble.x + react * (uAudio.x * 0.02 + band * 0.025);

	// tangent frame for finite-difference normal
	vec3 up = abs(dir.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
	vec3 t1 = normalize(cross(dir, up));
	vec3 t2 = cross(dir, t1);
	const float e = 0.01;
	vec3 p0 = surface(dir, radius, seed, wobbleAmt);
	vec3 p1 = surface(normalize(dir + t1 * e), radius, seed, wobbleAmt);
	vec3 p2 = surface(normalize(dir + t2 * e), radius, seed, wobbleAmt);
	vec3 nrm = normalize(cross(p1 - p0, p2 - p0));   // t1 x t2 = dir: already outward

	vec4 worldSpacePos = vec4(gCi + p0 * gScale + uGeoOffset, 1.0);
	gl_Position = uProj * uView * worldSpacePos;

	vec3 worldN = normalize(nrm);
	v_worldPos = worldSpacePos.xyz;
	v_worldNorm = worldN;
	v_viewNorm = normalize(mat3(uView) * worldN);
	v_objDir = dir;
	v_clipPos = gl_Position;
	v_localPos = gCi + p0 * gScale;
	v_seed = seed;
	v_band = band;
	v_id = id;


}

#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vTex;
#define vUV vec3(vTex, 0.0)
uniform vec4 uRes;
uniform sampler2D sIn0;
uniform sampler2D sIn1;
uniform sampler2D sIn2;
uniform sampler2D sIn3;
// Palm mouth: the viewer's own mouth, cut out around the lips and pasted onto
// each palm with the palm's position, rotation and foreshortening.
// inputs: 0 scene (video + glove)
//         1 mouth_cap      mouth area in mouth-local space (kept when the face leaves the frame)
//         2 mouth_cap_low  blurred mouth_cap (its low frequencies)
//         3 scene_low      blurred scene (palm low frequencies), via the TOPs parameter
uniform vec4 uPM[26];
uniform vec4 uP1;   // aspect, feather, tone, crease
uniform vec4 uP2;   // opacity, on, mask grow, tongue reach
out vec4 fragColor;

// mouth-local (a, b) -> mouth_cap uv (must match mouth_cap_pixel)
vec2 capUV(vec2 l) { return vec2((l.x + 2.2) / 4.4, (3.0 - l.y) / 4.8); }

float lipSD(vec2 p) {          // signed distance to the outer lip polygon (mouth-local)
    float d = 1e9; float s = 1.0;
    for (int i = 0, j = 19; i < 20; j = i, i++) {
        vec2 a = uPM[i].xy, b = uPM[j].xy;
        vec2 e = b - a, w = p - a;
        vec2 h = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
        d = min(d, dot(h, h));
        bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
        if (all(c) || all(not(c))) s = -s;
    }
    return s * sqrt(d);
}

vec3 capLow(vec2 l) {          // un-premultiplied blurred mouth area
    vec4 c = texture(sIn2, capUV(l));
    return c.rgb / max(c.a, 1e-3);
}
vec3 chroma(vec3 c) { return c / max(c.r + c.g + c.b, 0.03); }

void main() {
    vec2 uv = vUV.st;
    vec4 base = texture(sIn0, uv);
    vec3 col = base.rgb;
    float asp = uP1.x;
    vec2 q = vec2(uv.x * asp, uv.y);
    if (uP2.y > 0.5 && uPM[21].w > 0.5) {
        for (int h = 0; h < 2; h++) {
            vec4 A = uPM[22 + h * 2], Bv = uPM[23 + h * 2];
            float alpha = Bv.z * uP2.x;
            if (alpha <= 0.001) continue;
            mat2 M = mat2(A.zw, Bv.xy);               // columns U, V
            if (abs(determinant(M)) < 1e-7) continue;
            vec2 l = inverse(M) * (q - A.xy);         // mouth-local coords on this palm
            if (l.x < -2.2 || l.x > 2.2 || l.y < -1.8 || l.y > 3.0) continue;

            // ---- mask: lip outline, grown, stretched toward the chin for the tongue
            vec2 lm = l;
            if (lm.y > 0.0) lm.y /= 1.0 + 1.6 * uP2.w;
            float sd = lipSD(lm) - uP2.z;
            float feather = 0.05 + uP1.y * 0.6;
            float m = 1.0 - smoothstep(-feather, feather, sd);
            vec4 cap = texture(sIn1, capUV(l));
            m *= smoothstep(0.5, 1.0, cap.a);          // only real camera pixels
            if (m <= 0.0) continue;
            vec3 mouth = cap.rgb;

            // ---- tone: face skin ring vs palm ring
            vec3 ringF = vec3(0.0), ringP = vec3(0.0);
            for (int k = 0; k < 8; k++) {
                float an = float(k) * 0.785398 + 0.39;
                vec2 r = vec2(cos(an) * 1.35, sin(an) * 0.9);
                ringF += capLow(r);
                vec2 pq = A.xy + M * (r * 0.8);
                ringP += texture(sIn3, vec2(pq.x / asp, pq.y)).rgb;
            }
            ringF /= 8.0; ringP /= 8.0;
            vec3 gain = clamp((ringP + 0.02) / (ringF + 0.02), 0.35, 2.5);
            vec3 toned = mix(mouth, mouth * gain, uP1.z);

            // ---- seamless skin: palm low frequencies + mouth detail, on skin-coloured pixels
            vec3 faceLow = capLow(l);
            vec3 palmLow = texture(sIn3, uv).rgb;
            vec3 seam = max(palmLow + (mouth - faceLow), 0.0);
            float lum = dot(mouth, vec3(0.333));
            float skin = 1.0 - smoothstep(0.015, 0.06, distance(chroma(mouth), chroma(ringF)));
            skin *= smoothstep(0.08, 0.2, lum);                       // not the dark inside
            float outside = smoothstep(-0.12, 0.12, lipSD(l));          // outside the real lips
            float w = uP1.z * max(skin, outside * 0.6) * (0.5 + 0.5 * outside);
            vec3 mc = mix(toned, seam, clamp(w, 0.0, 1.0));

            // ---- crease: soft shadow right around the lips, so they sit in the palm
            float crease = exp(-pow((lipSD(l) - 0.06) / 0.09, 2.0)) * uP1.w * 0.35;
            mc *= 1.0 - crease;

            col = mix(col, mc, m * alpha);
        }
    }
    fragColor = (vec4(col, base.a));
}

#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vTex;
#define vUV vec3(vTex, 0.0)
uniform vec4 uRes;
uniform sampler2D sIn0;
uniform sampler2D sIn1;
// mouth_cap: the viewer's mouth area resampled into mouth-local space
// (a across, b toward the chin), so the palms can use it even when the face
// later leaves the frame. alpha = this texel holds real camera pixels.
uniform vec4 uPM[26];
uniform vec4 uC;     // aspect
out vec4 fragColor;
void main() {
    vec2 l = vec2(mix(-2.2, 2.2, vUV.s), mix(3.0, -1.8, vUV.t));
    vec4 prev = texture(sIn1, vUV.st);
    vec4 o = prev;
    if (uPM[21].z > 0.5) {
        vec2 fq = uPM[20].xy + l.x * uPM[20].zw + l.y * uPM[21].xy;
        vec2 uv = vec2(fq.x / uC.x, fq.y);
        if (all(greaterThanEqual(uv, vec2(0.002))) && all(lessThanEqual(uv, vec2(0.998))))
            o = vec4(texture(sIn0, uv).rgb, 1.0);
    }
    fragColor = (o);
}

#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vTex;
#define vUV vec3(vTex, 0.0)
uniform vec4 uRes;
uniform sampler2D sIn0;
// bg_dark — darkens the camera background so the explosions stand out.
// uD.x = darkness 0..1 (dark_level, already faded in/out), uD.y = vignette 0..1,
// uD.z = aspect (w/h). Edges go darker than the middle with vignette, and the
// image loses a little colour as it darkens, for a moodier night look.

uniform vec4 uD;

out vec4 fragColor;

void main() {
	vec4 c = texture(sIn0, vUV.st);
	float dark = uD.x;
	if (dark > 0.0) {
		vec2 p = (vUV.st - 0.5) * vec2(uD.z, 1.0);
		float vig = smoothstep(0.15, 1.0, length(p) / (0.5 * sqrt(uD.z * uD.z + 1.0)));
		float k = dark * mix(1.0, mix(0.65, 1.2, vig), uD.y);
		float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
		c.rgb = mix(c.rgb, vec3(lum) * vec3(0.9, 0.95, 1.05), dark * 0.35);
		c.rgb *= 1.0 - clamp(k, 0.0, 0.97);
	}
	fragColor = (c);
}

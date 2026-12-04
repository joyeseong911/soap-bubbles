"""Convert the TouchDesigner GLSL shaders (exported to td_ref/*.txt) into
WebGL2 (GLSL ES 3.00) shaders in ../shaders/.

Run again after editing a shader in TouchDesigner and re-exporting it:
    python3 tools/convert_shaders.py ../td_ref

What it changes:
  * TD built-ins -> plain uniforms (sTD2DInputs[n] -> sIn<n>, uTDOutputInfo.res -> uRes,
    TDOutputSwizzle -> nothing, vUV -> vec3(vTex, 0))
  * arrays of arrays (not allowed in GLSL ES) -> flat arrays
  * the bubble material's TD vertex helpers -> our own camera / instance uniforms,
    interface blocks -> plain varyings
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'td_ref'))
DST = os.path.join(HERE, '..', 'shaders')

HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n'

# 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT) standing in for TDSimplexNoise
SIMPLEX = r'''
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
'''


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def write(name, text):
    os.makedirs(DST, exist_ok=True)
    with open(os.path.join(DST, name), 'w', encoding='utf-8') as f:
        f.write(text)
    print('wrote', name)


def common(t, n_inputs):
    t = t.replace('TDOutputSwizzle(', '(')
    t = re.sub(r'sTD2DInputs\[(\d)\]', r'sIn\1', t)
    t = t.replace('uTDOutputInfo.res', 'uRes')
    decl = ''.join('uniform sampler2D sIn%d;\n' % i for i in range(n_inputs))
    return HEAD + 'in vec2 vTex;\n#define vUV vec3(vTex, 0.0)\nuniform vec4 uRes;\n' + decl + t


def fullscreen_fx(src, dst, n_inputs):
    write(dst, common(read(src), n_inputs))


def glove():
    t = read('glove__glove_sdf_pixel.txt')
    # arrays of arrays -> flat
    t = t.replace('vec3 P[2][21];', 'vec3 P[42];').replace('vec4 FB[2][5];', 'vec4 FB[10];')
    t = re.sub(r'\bP\[([^\[\]]+)\]\[([^\[\]]+)\]', r'P[(\1) * 21 + (\2)]', t)
    t = re.sub(r'\bFB\[([^\[\]]+)\]\[([^\[\]]+)\]', r'FB[(\1) * 5 + (\2)]', t)
    write('glove.frag', common(t, 2))


def bubble():
    v = read('bubble_mat_vertex.txt')
    v = re.sub(r'out Vert \{.*?\} oVert;', '''out vec3 v_worldPos;
out vec3 v_worldNorm;
out vec3 v_viewNorm;
out vec3 v_objDir;
out vec4 v_clipPos;
out vec3 v_localPos;
flat out float v_seed;
flat out float v_band;
flat out float v_id;''', v, flags=re.S)
    v = v.replace('oVert.', 'v_')
    v = v.replace('float(TDInstanceID())', 'float(gl_InstanceID)')
    v = v.replace('TDPos()', 'aPos')
    v = v.replace('TDDeform(p0)', 'vec4(gCi + p0 * gScale + uGeoOffset, 1.0)')
    v = v.replace('TDWorldToProj(worldSpacePos)', 'uProj * uView * worldSpacePos')
    v = v.replace('TDDeformNorm(nrm)', 'nrm')
    v = v.replace('mat3(uTDMats[0].cam)', 'mat3(uView)')
    v = re.sub(r'#ifndef TD_PICKING_ACTIVE.*?#endif // TD_PICKING_ACTIVE', '', v, flags=re.S)
    v = HEAD + 'in vec3 aPos;\nuniform mat4 uProj;\nuniform mat4 uView;\nuniform vec3 uGeoOffset;\n' + SIMPLEX + v
    write('bubble.vert', v)

    p = read('bubble_mat_pixel.txt')
    p = re.sub(r'in Vert \{.*?\} iVert;', '''in vec3 v_worldPos;
in vec3 v_worldNorm;
in vec3 v_viewNorm;
in vec3 v_objDir;
in vec4 v_clipPos;
in vec3 v_localPos;
flat in float v_seed;
flat in float v_band;
flat in float v_id;''', p, flags=re.S)
    p = p.replace('iVert.', 'v_')
    p = p.replace('TDCheckDiscard();', '')
    p = p.replace('TDAlphaTest(outColor.a);', '')
    p = p.replace('uTDMats[0].camInverse[3].xyz', 'uCamPos')
    p = p.replace('TDOutputSwizzle(', '(')
    # the id buffer is RGBA8 on the web: store (id + 1) / 255 and scale back when reading
    p = p.replace('vec4(v_id + 1.0, 0.0, 0.0, 1.0)', 'vec4((v_id + 1.0) / 255.0, 0.0, 0.0, 1.0)')
    p = p.replace('float bid = texture(sBackId, uv).r;', 'float bid = texture(sBackId, uv).r * 255.0;')
    p = HEAD + 'uniform vec3 uCamPos;\n' + SIMPLEX + p
    write('bubble.frag', p)


if __name__ == '__main__':
    fullscreen_fx('bg_dark_pixel.txt', 'bg_dark.frag', 1)
    fullscreen_fx('pop_fx_pixel.txt', 'pop_fx.frag', 1)
    fullscreen_fx('blast_fx_pixel.txt', 'blast_fx.frag', 2)
    fullscreen_fx('mouth_cap_pixel.txt', 'mouth_cap.frag', 2)
    fullscreen_fx('palm_mouth_pixel.txt', 'palm_mouth.frag', 4)
    glove()
    bubble()

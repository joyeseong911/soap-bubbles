// Joint data for the SDF glove shader — port of glove_callbacks.cook_sdf.
// 64 x 1 RGBA row; per hand (slot 0 = pixels 0..31, slot 1 = 32..63):
//   0..20 joint xyz (ortho world: x = (u*2-1)*aspect, y = v*2-1)
//   21    rf, rp, present, 0     22  cuff end xyz, cuff radius     23  screen bbox
const ASPECT = 16 / 9;
const size = {};

export function gloveData(arr, hands, P) {
	arr.fill(0);
	if (!P.glove) return;
	hands.slice(0, 2).forEach((h, idx) => {
		const k = idx + 1;
		const w = h.lm.map(([u, v, z]) => [(u * 2 - 1) * ASPECT, v * 2 - 1, -z * 2 * ASPECT]);
		const L = (a, c) => Math.hypot(w[a][0] - w[c][0], w[a][1] - w[c][1], w[a][2] - w[c][2]);
		const raw = Math.max(L(0, 9), L(0, 5) * 1.05, L(0, 17) * 1.2, L(5, 17) * 1.45) || 0.1;
		const prev = size[k] ?? raw;
		const hs = prev + (raw - prev) * 0.35;
		size[k] = hs;
		const rf = 0.13 * hs * P.glovethick, rp = 0.21 * hs * P.glovethick;
		const b = idx * 32 * 4;
		for (let j = 0; j < 21; j++) { arr[b + j * 4] = w[j][0]; arr[b + j * 4 + 1] = w[j][1]; arr[b + j * 4 + 2] = w[j][2]; }
		arr.set([rf, rp, 1, 0], b + 21 * 4);
		const cuff = [0, 1, 2].map((a) => w[0][a] - (w[9][a] - w[0][a]) * 0.32);
		arr.set([...cuff, rp * 1.5], b + 22 * 4);
		const pad = rp * 2.2;
		const xs = [...w.map((p) => p[0]), cuff[0]], ys = [...w.map((p) => p[1]), cuff[1]];
		arr.set([Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad], b + 23 * 4);
	});
	for (const k of Object.keys(size)) if (+k > hands.length) delete size[k];
}

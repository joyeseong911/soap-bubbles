// Palm Mouth data (port of TD palm_mouth_data_callbacks): the viewer's mouth from
// the face landmarks, mapped onto each palm.
// Everything is in "q space": (u * aspect, v), v up, so affine frames keep their shape.
// uPM (26 x vec4), read by mouth_cap.frag and palm_mouth.frag:
//   0..19  outer lip contour in mouth-local coords (a, b); corners at a = +-1, b toward the chin
//   20     face mouth frame: centre.xy, half-width axis MX.xy
//   21     MY.xy, face live now 0/1, a mouth is held 0/1
//   22/23  hand 1: palm centre.xy, U.xy  /  V.xy, alpha, palm-facing
//   24/25  hand 2

const ASPECT = 16 / 9;
const OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const len = (a) => Math.hypot(a[0], a[1]);
const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const clamp01 = (x) => Math.min(Math.max(x, 0), 1);

export class PalmMouth {
	constructor() {
		this.data = new Float32Array(26 * 4);
		this.face = null;        // smoothed { c, MX, MY, lips }
		this.hands = [null, null];
		this.alpha = [0, 0];
		this.streak = 0;
		this.seen = -1e9;        // time (s) the face was last trusted
	}

	_face(pts) {
		if (!pts || pts.length < 468) return null;
		const q = (i) => [pts[i][0] * ASPECT, pts[i][1]];
		const L = q(61), R = q(291);
		const mid = mul(add(q(13), q(14)), 0.5);
		const c = add(mul(add(L, R), 0.25), mul(mid, 0.5));
		const MX = mul(sub(R, L), 0.5);
		if (len(MX) < 1e-4) return null;
		let MY = [-MX[1], MX[0]];
		if (dot(MY, sub(q(17), c)) < 0) MY = mul(MY, -1);
		const det = MX[0] * MY[1] - MX[1] * MY[0];
		const lips = OUTER.map((i) => {
			const d = sub(q(i), c);
			return [(d[0] * MY[1] - d[1] * MY[0]) / det, (MX[0] * d[1] - MX[1] * d[0]) / det];
		});
		return { c, MX, MY, lips };
	}

	// facePts: 478 x [u, v] or null; hands: [{ lm, fist, right }]; t: seconds
	update(P, facePts, hands, t, dt) {
		const out = this.data;
		out.fill(0);
		// TD smoothing was per frame at 30 fps: convert to this frame's dt
		const per = (k) => 1 - Math.pow(1 - Math.min(k, 1), dt * 30);
		const ks = 1 - P.palmmouthsmooth;

		const f = this._face(facePts);
		if (f) {
			const prev = this.face;
			if (prev) {
				const k = per(ks), kl = per(Math.min(1, ks + 0.3));
				f.c = lerp(prev.c, f.c, k);
				f.MX = lerp(prev.MX, f.MX, k);
				f.MY = lerp(prev.MY, f.MY, k);
				f.lips = f.lips.map((p, i) => lerp(prev.lips[i], p, kl));
			}
			this.face = f;
			// only trust a face after a few steady frames (stickers / posters can flash up as faces)
			if (++this.streak >= 6) this.seen = t;
		} else {
			this.streak = 0;
		}
		const live = !!f && this.streak >= 6;
		const held = live || t - this.seen < Math.max(P.palmmouthhold, 0) + 0.1;
		const face = held ? this.face : null;
		let detFace = 1;
		if (face) {
			face.lips.forEach((p, i) => { out[i * 4] = p[0]; out[i * 4 + 1] = p[1]; });
			out.set([face.c[0], face.c[1], face.MX[0], face.MX[1]], 20 * 4);
			out.set([face.MY[0], face.MY[1], live ? 1 : 0, 1], 21 * 4);
			detFace = face.MX[0] * face.MY[1] - face.MX[1] * face.MY[0];
		}

		for (let slot = 0; slot < 2; slot++) {
			const h = hands[slot];
			let target = 0;
			if (h && h.lm && face) {
				const p = h.lm;
				const q = p.map((v) => [v[0] * ASPECT, v[1]]);
				const w3 = p.map((v) => [v[0] * ASPECT, v[1], -v[2] * ASPECT]);
				const L3 = (a, b) => Math.hypot(w3[a][0] - w3[b][0], w3[a][1] - w3[b][1], w3[a][2] - w3[b][2]);
				// palm-facing test: winding of wrist / index / pinky, flipped for left vs right hand
				const a5 = sub(q[5], q[0]), a17 = sub(q[17], q[0]);
				const cz = a5[0] * a17[1] - a5[1] * a17[0];
				const facing = cz / Math.max(len(a5) * len(a17), 1e-6);
				const palm = facing * (h.right ? 1 : -1);
				const vis = P.palmmouthside === 'palm' ? palm : P.palmmouthside === 'back' ? -palm : Math.abs(palm);
				target = clamp01((vis - 0.12) / 0.25) * (1 - clamp01(h.fist));

				const up = sub(q[9], q[0]);
				let pc = mul(add(add(add(q[0], q[5]), add(mul(q[9], 2), q[13])), q[17]), 1 / 6);
				pc = add(pc, mul(up, P.palmmouthoffset * 0.5));
				const ratio = L3(5, 17) / Math.max(L3(0, 9), 1e-5);
				const s = 0.5 * 0.62 * P.palmmouthsize;
				let U = mul(sub(q[5], q[17]), s);
				const V = mul(up, -s * ratio * 0.9);
				const detH = U[0] * V[1] - U[1] * V[0];
				if ((detH > 0 && detFace < 0) || (detH < 0 && detFace > 0)) U = mul(U, -1);
				const prev = this.hands[slot];
				if (prev) {
					const k = per(Math.min(1, ks + 0.35));
					pc = lerp(prev.pc, pc, k);
					U = lerp(prev.U, U, k);
					this.hands[slot] = { pc, U, V: lerp(prev.V, V, k), palm };
				} else {
					this.hands[slot] = { pc, U, V, palm };
				}
			}
			let a = this.alpha[slot];
			a += (target - a) * per(target > a ? 0.35 : 0.25);
			if (a < 0.003) a = 0;
			this.alpha[slot] = a;
			const hs = this.hands[slot];
			if (hs && a > 0 && face) {
				out.set([hs.pc[0], hs.pc[1], hs.U[0], hs.U[1]], (22 + slot * 2) * 4);
				out.set([hs.V[0], hs.V[1], a, hs.palm], (23 + slot * 2) * 4);
			}
		}
		return out;
	}
}

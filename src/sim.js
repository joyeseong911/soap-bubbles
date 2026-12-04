// Bubble simulation — a straight port of the TouchDesigner bounce_sim script
// (plus inst_xform / inst_noise layout, pop_data, blast_data, dark_level).
//
// World space = TD's: perspective camera at z = 4 looking down -z, 45 deg horizontal
// field of view, 16:9. Hands come in as screen u, v (0..1, origin bottom-left).

const CAM_Z = 4.0;
const TAN_H = Math.tan((45 * Math.PI / 180) * 0.5);
const ASPECT_HW = 720 / 1280;          // render height / width
const SCREEN_ASPECT = 16 / 9;

// --- small helpers -----------------------------------------------------------
function mulberry(seed) {
	let a = seed >>> 0;
	return () => {
		a |= 0; a = (a + 0x6D2B79F5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
class Rng {
	constructor(seed) { this.r = mulberry(seed); }
	uniform(a = 0, b = 1) { return a + (b - a) * this.r(); }
	normal(mu = 0, sd = 1) {
		const u = Math.max(this.r(), 1e-12), v = this.r();
		return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
	}
}

// 2D simplex noise (Gustavson), range about -1..1 — stands in for TD's noise CHOP
const GRAD = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const PERM = (() => {
	const r = mulberry(7), p = [...Array(256).keys()];
	for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
	return Uint8Array.from([...p, ...p]);
})();
function noise2(x, y) {
	const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
	const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
	const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
	const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
	const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
	const ii = i & 255, jj = j & 255;
	const c = (gx, gy, g) => { let tt = 0.5 - gx * gx - gy * gy; if (tt < 0) return 0; tt *= tt; return tt * tt * (GRAD[g][0] * gx + GRAD[g][1] * gy); };
	return 70 * (c(x0, y0, PERM[ii + PERM[jj]] & 7) + c(x1, y1, PERM[ii + i1 + PERM[jj + j1]] & 7) + c(x2, y2, PERM[ii + 1 + PERM[jj + 1]] & 7));
}
function rot2(x, y, deg) {
	const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
	return [x * c - y * s, x * s + y * c];
}
const frac = (x) => x - Math.floor(x);

export class Sim {
	constructor() {
		this.st = null;
		this.time = 0;
		this.pops = [];        // (u, v, radius, t0, seed)
		this.blasts = [];      // (u, v, radius, t0)
		this.dark = 0;
		this.charge = 0;
		this.handVel = {};
		this.fistState = {};
		this.pointState = {};
		this.hold = null; this.holdPos = null; this.lastBurst = -100;
		this.out = null;       // per-frame output arrays
		this.test = { crush: null, burst: null };
	}

	// inst_xform: start layout and (breathing) size per bubble
	layout(P, n, t) {
		const tx = new Float64Array(n), ty = new Float64Array(n), tz = new Float64Array(n), s = new Float64Array(n);
		const nt = t * P.drift;
		for (let i = 0; i < n; i++) {
			const x = i / 2.5;
			const nx = noise2(x, nt), ny = noise2(x + 101.3, nt), nz = noise2(x + 211.7, nt), ns = noise2(x + 307.1, nt);
			tx[i] = ((i + 0.5) / P.count * 2 - 1) * P.spreadx / 2 + nx * 0.5;
			ty[i] = (frac(i * 0.618034 + 0.3) * 2 - 1) * P.spready / 2 + ny * 0.4;
			tz[i] = (frac(i * 0.381966 + 0.7) * 2 - 1) * P.spreadz / 2 - 0.3 + nz * 0.3;
			s[i] = P.size * Math.max(0.15, 1 + (frac(i * 0.7548776 + 0.2) * 2 - 1) * P.sizevariation + ns * 0.2);
		}
		return { tx, ty, tz, s };
	}

	reset(L, n) {
		const rng = new Rng(Math.floor(this.time * 60) + 11);
		const st = {
			n, rng,
			pos: [], dir: [], push: [], mul: new Float64Array(n),
			jig: [], grow: new Float64Array(n).fill(1), damp: new Float64Array(n),
			dead: new Float64Array(n), fuse: new Float64Array(n).fill(Infinity),
		};
		for (let i = 0; i < n; i++) {
			const a = rng.uniform(0, 2 * Math.PI);
			st.pos.push([L.tx[i], L.ty[i], L.tz[i]]);
			st.dir.push([Math.cos(a), Math.sin(a), rng.uniform(-0.25, 0.25)]);
			st.push.push([0, 0, 0]);
			st.mul[i] = rng.uniform(0.7, 1.3);
			st.jig.push([1, 0, 0, 100]);
		}
		this.st = st;
		this.hold = null; this.holdPos = null;
	}

	kick(i, nx, ny, strength) {
		const j = this.st.jig[i];
		const l = Math.hypot(nx, ny) || 1;
		if (j[3] < 0.12) { j[2] = Math.max(j[2], strength); return; }
		this.st.jig[i] = [nx / l, ny / l, Math.min(strength, 1), 0];
	}

	// index finger straight, at least two of the others curled (3D, from the 21 landmarks)
	pointing(k, lm) {
		const was = this.pointState[k] ?? false;
		const Pt = (j) => [lm[j][0] * SCREEN_ASPECT, lm[j][1], lm[j][2] * SCREEN_ASPECT];
		const w = Pt(0);
		const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
		const ratio = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, pip]) => d(Pt(tip), w) / (d(Pt(pip), w) || 1e-6));
		const ext = was ? 1.0 : 1.12, curl = was ? 1.1 : 1.0;
		const now = ratio[0] > ext && ratio.slice(1).filter((r) => r < curl).length >= 2 && ratio[1] < curl + 0.05;
		this.pointState[k] = now;
		return now;
	}

	// hands this frame -> [(u, v, vu, vv, pointing)]  (index fingertip position)
	handList(P, input, dt) {
		const out = [], seen = new Set();
		input.forEach((h, idx) => {
			const k = idx + 1;
			const [u, v] = h.tip;
			const prev = this.handVel[k] ?? [u, v, 0, 0];
			const vu = dt > 0 ? (u - prev[0]) / dt : 0, vv = dt > 0 ? (v - prev[1]) / dt : 0;
			const svu = prev[2] * 0.6 + vu * 0.4, svv = prev[3] * 0.6 + vv * 0.4;
			this.handVel[k] = [u, v, svu, svv];
			const pt = h.lm ? this.pointing(k, h.lm) : false;
			out.push([u, v, svu, svv, pt]);
			seen.add(k);
		});
		for (const k of Object.keys(this.handVel)) if (!seen.has(+k)) delete this.handVel[k];
		return out;
	}

	// fist close / open events: palm point (u, v) or null
	fists(P, input) {
		if (!P.fistburst || P.handsource !== 'mediapipe') { this.fistState = {}; return [null, null]; }
		const thr = P.fistthreshold;
		let closed = null, opened = null;
		for (let k = 1; k <= 2; k++) {
			const h = input[k - 1];
			const was = this.fistState[k] ?? null;
			const palm = h && h.lm ? [(h.lm[0][0] + h.lm[9][0]) * 0.5, (h.lm[0][1] + h.lm[9][1]) * 0.5] : null;
			const score = h ? h.fist : 0;
			const now = palm === null ? false : (was === null ? score > thr : score > thr * 0.5);
			if (now && was === null) closed = palm;
			else if (!now && was !== null) opened = palm ?? was;
			this.fistState[k] = now ? (palm ?? was) : null;
		}
		return [closed, opened];
	}

	step(P, handsIn, dtReal) {
		const dt = Math.min(Math.max(dtReal, 0), 4 / 60);
		this.time += dt;
		const now = this.time;
		const n = Math.max(1, P.count | 0);
		const L = this.layout(P, n, now);
		const s = L.s;
		const jigOut = [];

		let pos, grow, dead, fuse, st;
		if (!P.motion) {
			this.st = null;
			pos = [...Array(n).keys()].map((i) => [L.tx[i], L.ty[i], L.tz[i]]);
			grow = new Float64Array(n).fill(1); dead = new Float64Array(n); fuse = new Float64Array(n).fill(Infinity);
			for (let i = 0; i < n; i++) jigOut.push([1, 0, 0, 100]);
		} else {
			if (!this.st || this.st.n !== n) this.reset(L, n);
			st = this.st;
			({ pos, grow, dead, fuse } = st);
			const { dir: d, push, mul, rng, jig, damp } = st;
			const speed = P.speed, wander = P.wander, jitter = P.bounceangle, jamt = P.jiggle;
			const hrad = P.handradius, hpush = P.handpush, hfade = Math.exp(-P.handdamp * dt);
			const hands = P.handsource === 'off' ? [] : this.handList(P, handsIn, dt);
			const popon = P.pop && hands.length > 0;
			const poppers = hands.filter((h) => h[4] || !P.poppoint);
			const pushers = hands.filter((h) => !(h[4] && P.poppoint && P.pop));
			const popreach = P.popreach, popdelay = P.popdelay;
			this.pops = this.pops.filter((p) => now - p[3] < 1.5);
			const life = 2.6 / Math.max(P.blastspeed, 0.05);
			this.blasts = this.blasts.filter((p) => now - p[3] < life);
			const growt = Math.max(P.burstgrow, 0.01);

			let [closed, opened] = this.fists(P, handsIn);
			closed = closed ?? this.test.crush; opened = opened ?? this.test.burst;
			this.test.crush = this.test.burst = null;
			if (closed && !this.hold && now - this.lastBurst >= P.burstcooldown) {
				for (let i = 0; i < n; i++) {
					if (dead[i] <= 0) {
						const fw = Math.max(CAM_Z - pos[i][2], 0.5) * TAN_H;
						const su = 0.5 + pos[i][0] / (2 * fw), sv = 0.5 + pos[i][1] / (2 * fw * ASPECT_HW);
						if (P.blast) {
							const dist = Math.hypot((su - closed[0]) * SCREEN_ASPECT, sv - closed[1]);
							fuse[i] = now + 0.12 + dist * P.blastchain + rng.uniform(0, 0.06);
							this.kick(i, rng.uniform(-1, 1), rng.uniform(-1, 1), 0.7);
							continue;
						}
						const srad = s[i] * grow[i] / (2 * fw * ASPECT_HW);
						this.pops.push([su, sv, srad, now + rng.uniform(0, 0.12), rng.uniform(0, 100)]);
					}
					dead[i] = 1e9;
				}
				this.hold = now; this.holdPos = closed;
			}
			if (this.hold !== null && !opened && now - this.hold > 6) opened = this.holdPos;
			const burst = this.hold !== null ? opened : null;
			if (burst) {
				this.hold = null;
				fuse.fill(Infinity);
				this.lastBurst = now;
				for (let i = 0; i < n; i++) {
					const fw = Math.max(CAM_Z - pos[i][2], 0.5) * TAN_H;
					pos[i][0] = (burst[0] * 2 - 1) * fw;
					pos[i][1] = (burst[1] * 2 - 1) * fw * ASPECT_HW;
					const a = rng.uniform(0, 2 * Math.PI), c = Math.cos(a), sn = Math.sin(a);
					const kk = P.burstspeed * rng.uniform(0.55, 1.35);
					d[i][0] = c; d[i][1] = sn;
					push[i][0] = c * kk; push[i][1] = sn * kk;
					damp[i] = P.burstdamp; grow[i] = 0; dead[i] = 0;
					jig[i] = [c, sn, 0.8, 0];
				}
			}
			for (let i = 0; i < n; i++) grow[i] = Math.min(grow[i] + dt / growt, 1);

			const zmin = -P.spreadz * 0.5 - 0.3, zmax = P.spreadz * 0.5 - 0.3;
			const floaty = P.float;
			for (let i = 0; i < n; i++) jig[i][3] += dt;
			for (let i = 0; i < n; i++) {
				const fullw = Math.max(CAM_Z - pos[i][2], 0.5) * TAN_H, fullh = fullw * ASPECT_HW;
				if (fuse[i] <= now) {
					fuse[i] = Infinity;
					this.blasts.push([0.5 + pos[i][0] / (2 * fullw), 0.5 + pos[i][1] / (2 * fullh), s[i] * grow[i] / (2 * fullh), now]);
					dead[i] = 1e9;
					continue;
				}
				if (dead[i] > 0) {
					dead[i] -= dt;
					if (dead[i] <= 0) {
						dead[i] = 0;
						const rr = s[i] * 1.15;
						pos[i][0] = rng.uniform(-1, 1) * Math.max(fullw - rr, 0.05);
						pos[i][1] = rng.uniform(-1, 1) * Math.max(fullh - rr - floaty, 0.05);
						push[i] = [0, 0, 0]; damp[i] = 0; grow[i] = 0;
					}
					continue;
				}
				if (popon && grow[i] > 0.6) {
					let popped = false;
					for (const [u, v] of poppers) {
						const hx = (u * 2 - 1) * fullw, hy = (v * 2 - 1) * fullh;
						if (Math.hypot(pos[i][0] - hx, pos[i][1] - hy) < s[i] * grow[i] * popreach) { popped = true; break; }
					}
					if (popped) {
						dead[i] = popdelay;
						this.pops.push([0.5 + pos[i][0] / (2 * fullw), 0.5 + pos[i][1] / (2 * fullh), s[i] * grow[i] / (2 * fullh), now, rng.uniform(0, 100)]);
						continue;
					}
				}
				if (wander > 0 && dt > 0) {
					[d[i][0], d[i][1]] = rot2(d[i][0], d[i][1], rng.normal() * wander * 60 * dt);
					d[i][2] += rng.normal(0, 0.3) * wander * dt;
				}
				const l = Math.hypot(d[i][0], d[i][1], d[i][2]) || 1;
				d[i][0] /= l; d[i][1] /= l; d[i][2] /= l;
				const r = s[i] * 1.15;

				if (grow[i] >= 1) {
					for (const [u, v, vu, vv] of pushers) {
						const hx = (u * 2 - 1) * fullw, hy = (v * 2 - 1) * fullh;
						if (Math.hypot(pos[i][0] - hx, pos[i][1] - hy) < s[i] + hrad * fullw) {
							let wvx = vu * 2 * fullw, wvy = vv * 2 * fullh;
							let hs = Math.hypot(wvx, wvy);
							if (hs > 4) { wvx *= 4 / hs; wvy *= 4 / hs; hs = 4; }
							if (hs > 0.2) {
								push[i][0] += (wvx * hpush - push[i][0]) * 0.5;
								push[i][1] += (wvy * hpush - push[i][1]) * 0.5;
								damp[i] = 0;
								d[i][0] = wvx / hs; d[i][1] = wvy / hs;
								this.kick(i, wvx, wvy, Math.min(hs * 0.25, 1));
							}
						}
					}
				}
				for (let a = 0; a < 3; a++) pos[i][a] += (d[i][a] * speed * mul[i] + push[i][a]) * dt;
				const f = damp[i] <= 0 ? hfade : Math.exp(-damp[i] * dt);
				for (let a = 0; a < 3; a++) push[i][a] *= f;

				const hw = fullw - r, hh = fullh - r - floaty;
				let hit = null;
				if (pos[i][0] > hw && d[i][0] + push[i][0] > 0) { d[i][0] = -Math.abs(d[i][0]); push[i][0] = -Math.abs(push[i][0]) * 0.6; pos[i][0] = hw; hit = [1, 0]; }
				else if (pos[i][0] < -hw && d[i][0] + push[i][0] < 0) { d[i][0] = Math.abs(d[i][0]); push[i][0] = Math.abs(push[i][0]) * 0.6; pos[i][0] = -hw; hit = [1, 0]; }
				if (pos[i][1] > hh && d[i][1] + push[i][1] > 0) { d[i][1] = -Math.abs(d[i][1]); push[i][1] = -Math.abs(push[i][1]) * 0.6; pos[i][1] = hh; hit = [0, 1]; }
				else if (pos[i][1] < -hh && d[i][1] + push[i][1] < 0) { d[i][1] = Math.abs(d[i][1]); push[i][1] = Math.abs(push[i][1]) * 0.6; pos[i][1] = -hh; hit = [0, 1]; }
				if (pos[i][2] > zmax && d[i][2] > 0) { d[i][2] *= -1; pos[i][2] = zmax; }
				else if (pos[i][2] < zmin && d[i][2] < 0) { d[i][2] *= -1; pos[i][2] = zmin; }
				if (hit) {
					const impact = speed * mul[i] + Math.hypot(push[i][0], push[i][1]);
					if (jamt > 0) this.kick(i, hit[0], hit[1], 0.5 + 0.5 * Math.min(impact, 1));
					if (jitter > 0) {
						let [nx, ny] = rot2(d[i][0], d[i][1], rng.uniform(-jitter, jitter));
						if ((pos[i][0] >= hw && nx > 0) || (pos[i][0] <= -hw && nx < 0)) nx = -nx;
						if ((pos[i][1] >= hh && ny > 0) || (pos[i][1] <= -hh && ny < 0)) ny = -ny;
						d[i][0] = nx; d[i][1] = ny;
					}
				}
			}
			for (let i = 0; i < n; i++) jigOut.push(jig[i]);
		}

		// final instance data: position, size (grow ease-out, swell before a blast), jiggle
		const inst = new Float32Array(n * 8);
		for (let i = 0; i < n; i++) {
			let sz = s[i] * (1 - Math.pow(1 - grow[i], 3));
			if (isFinite(fuse[i])) {
				const left = fuse[i] - now;
				sz *= 1 + 0.35 * Math.pow(Math.min(Math.max(1 - left / 0.3, 0), 1), 2);
			}
			const hidden = dead[i] > 0;
			inst[i * 4 + 0] = hidden ? 1000 : pos[i][0];
			inst[i * 4 + 1] = pos[i][1];
			inst[i * 4 + 2] = pos[i][2];
			inst[i * 4 + 3] = hidden ? 0 : sz;
			const j = jigOut[i];
			const o = (n + i) * 4;
			inst[o] = j[0]; inst[o + 1] = j[1]; inst[o + 2] = j[2]; inst[o + 3] = j[3];
		}
		this.updateDark(P, handsIn.length > 0, dt);
		this.out = { n, inst };
		return this.out;
	}

	// dark_level: background darkening + gauntlet charge
	updateDark(P, handPresent, dt) {
		let target = 0;
		if (P.darken && (!P.darkhand || handPresent)) target = P.darkamount;
		const tau = P.darkfade * (target > this.dark ? 0.35 : 0.6);
		this.dark += (target - this.dark) * (1 - Math.exp(-dt / Math.max(tau, 0.01)));
		let ct = 0;
		if (this.hold !== null) ct = 1;
		if (this.st && this.st.fuse.some((f) => isFinite(f))) ct = 1;
		for (const b of this.blasts.slice(-8)) if (this.time - b[3] < 0.25) ct = 1.6;
		this.charge += (ct - this.charge) * (1 - Math.exp(-dt / (ct > this.charge ? 0.06 : 0.4)));
	}

	// pop_data: 64 x 1 rows (u, v, radius, age)
	popData(arr) {
		arr.fill(0);
		const pops = this.pops.slice(-64);
		for (let k = 0; k < 64; k++) {
			const p = pops[k];
			if (!p) { arr[k * 4 + 3] = -1; continue; }
			arr[k * 4] = p[0]; arr[k * 4 + 1] = p[1]; arr[k * 4 + 2] = p[2]; arr[k * 4 + 3] = this.time - p[3];
		}
	}

	// blast_data: 32 x 1 rows (u, v, radius * Blast Size, age * Blast Speed)
	blastData(arr, P) {
		arr.fill(0);
		const b = this.blasts.slice(-32);
		for (let k = 0; k < 32; k++) {
			const p = b[k];
			if (!p) { arr[k * 4 + 3] = -1; continue; }
			arr[k * 4] = p[0]; arr[k * 4 + 1] = p[1]; arr[k * 4 + 2] = p[2] * P.blastsize; arr[k * 4 + 3] = (this.time - p[3]) * P.blastspeed;
		}
	}
}

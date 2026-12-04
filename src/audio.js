// Sound page: microphone level + a log-frequency spectrum row (one band per bubble).
// Only starts the microphone once Input Gain is above 0 (so the browser doesn't ask otherwise).
export class Audio {
	constructor() {
		this.ctx = null; this.an = null; this.starting = false; this.failed = false;
		this.level = 0;
		this.spectrum = new Float32Array(256);
		this.bins = null;
	}

	async start() {
		if (this.ctx || this.starting || this.failed) return;
		this.starting = true;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
			this.ctx = new AudioContext();
			const src = this.ctx.createMediaStreamSource(stream);
			this.an = this.ctx.createAnalyser();
			this.an.fftSize = 2048;
			this.an.smoothingTimeConstant = 0.6;
			src.connect(this.an);
			this.bins = new Float32Array(this.an.frequencyBinCount);
			this.wave = new Float32Array(this.an.fftSize);
		} catch (e) {
			console.warn('microphone unavailable', e);
			this.failed = true;
		}
		this.starting = false;
	}

	update(P, dt) {
		if (P.audiogain <= 0) { this.level *= 0.9; this.spectrum.fill(0); return; }
		if (!this.an) { this.start(); return; }
		this.an.getFloatTimeDomainData(this.wave);
		let sum = 0;
		for (const x of this.wave) sum += x * x;
		const rms = Math.sqrt(sum / this.wave.length);
		const k = P.audiosmooth > 0 ? 1 - Math.exp(-dt / P.audiosmooth) : 1;
		this.level += (rms * P.audiogain - this.level) * k;
		// log-spaced bands, 20 Hz .. 16 kHz, dB -> 0..1
		this.an.getFloatFrequencyData(this.bins);
		const ny = this.ctx.sampleRate / 2, nb = this.bins.length;
		for (let i = 0; i < 256; i++) {
			const f = 20 * Math.pow(16000 / 20, i / 255);
			const b = Math.min(nb - 1, Math.round(f / ny * nb));
			const v = Math.min(Math.max((this.bins[b] + 90) / 70, 0), 1);
			this.spectrum[i] += (v - this.spectrum[i]) * Math.min(k * 2, 1);
		}
	}
}

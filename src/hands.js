// Camera + MediaPipe hand tracking (GestureRecognizer: 21 landmarks + "Closed_Fist" score).
//
// Everything is converted into the app's screen space, which is the camera image
// mirrored (selfie view) and cover-fitted into 16:9:
//   u, v in 0..1, (0,0) = bottom-left   (same as the TouchDesigner hand_in channels)
import { GestureRecognizer, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

export const NAMES = ['wrist', 'thumb_cmc', 'thumb_mcp', 'thumb_ip', 'thumb_tip',
	'index_finger_mcp', 'index_finger_pip', 'index_finger_dip', 'index_finger_tip',
	'middle_finger_mcp', 'middle_finger_pip', 'middle_finger_dip', 'middle_finger_tip',
	'ring_finger_mcp', 'ring_finger_pip', 'ring_finger_dip', 'ring_finger_tip',
	'pinky_mcp', 'pinky_pip', 'pinky_dip', 'pinky_tip'];

export const OUT_ASPECT = 16 / 9;

export class Hands {
	constructor(video) {
		this.video = video;
		this.recognizer = null;
		this.lastVideoTime = -1;
		// latest result: up to 2 hands, each { lm: [[u, v, z] x 21], fist: 0..1 }
		this.hands = [];
		this.ready = false;
	}

	async startCamera() {
		const stream = await navigator.mediaDevices.getUserMedia({
			video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
			audio: false,
		});
		this.video.srcObject = stream;
		await this.video.play();
	}

	async loadModel() {
		const files = await FilesetResolver.forVisionTasks(WASM);
		const opts = (delegate) => ({
			baseOptions: { modelAssetPath: MODEL, delegate },
			runningMode: 'VIDEO',
			numHands: 2,
		});
		try {
			this.recognizer = await GestureRecognizer.createFromOptions(files, opts('GPU'));
		} catch (e) {
			console.warn('GPU delegate failed, using CPU', e);
			this.recognizer = await GestureRecognizer.createFromOptions(files, opts('CPU'));
		}
		this.ready = true;
	}

	// video frame -> app screen (mirror + cover fit into 16:9)
	toScreen(x, y) {
		const a = (this.video.videoWidth || 16) / (this.video.videoHeight || 9);
		let u = 1 - x, v = 1 - y;
		if (a > OUT_ASPECT) u = 0.5 + (u - 0.5) * a / OUT_ASPECT;
		else v = 0.5 + (v - 0.5) * OUT_ASPECT / a;
		return [u, v];
	}

	update() {
		if (!this.ready || this.video.readyState < 2) return;
		const t = this.video.currentTime;
		if (t === this.lastVideoTime) return;            // no new camera frame yet
		this.lastVideoTime = t;
		const res = this.recognizer.recognizeForVideo(this.video, performance.now());
		const hands = [];
		const n = Math.min(res.landmarks?.length ?? 0, 2);
		for (let k = 0; k < n; k++) {
			const lm = res.landmarks[k].map((p) => {
				const [u, v] = this.toScreen(p.x, p.y);
				return [u, v, p.z];
			});
			let fist = 0;
			for (const c of res.gestures?.[k] ?? []) {
				if (c.categoryName === 'Closed_Fist') fist = c.score;
			}
			hands.push({ lm, fist });
		}
		this.hands = hands;
	}
}

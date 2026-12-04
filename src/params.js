// Parameters: defaults from the schema, the viewer's own tweaks kept in localStorage,
// and a lil-gui panel laid out like the TouchDesigner pages.
import GUI from 'https://cdn.jsdelivr.net/npm/lil-gui@0.19.2/+esm';
import { SCHEMA } from './params_schema.js';

const KEY = 'soap-bubbles.params.v1';
const PAGE_NAMES = { Look: '모양 (Look)', Motion: '움직임 (Motion)', Hands: '손 (Hands)', Blast: '폭발 (Blast)', Glove: '장갑 (Glove)', Sound: '소리 (Sound)', 'Palm Mouth': '손바닥 입 (Palm Mouth)' };

export function defaults() {
	const P = {};
	for (const e of SCHEMA) if (e.name) P[e.name] = Array.isArray(e.value) ? [...e.value] : e.value;
	return P;
}

export function loadParams() {
	const P = defaults();
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
		for (const k in saved) if (k in P) P[k] = saved[k];
	} catch (e) { /* storage blocked: defaults only */ }
	return P;
}

export function saveParams(P) {
	try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* ignore */ }
}

export function buildGui(P, onChange) {
	const gui = new GUI({ title: '설정  (H: 숨기기)', width: 320 });
	gui.close();
	const folders = {};
	let section = null;
	for (const e of SCHEMA) {
		let f = folders[e.page];
		if (!f) { f = folders[e.page] = gui.addFolder(PAGE_NAMES[e.page] || e.page); f.close(); section = null; }
		if (e.header) { section = f.addFolder(e.header); section.close(); continue; }
		const parent = section || f;
		let c;
		if (e.type === 'bool') c = parent.add(P, e.name);
		else if (e.type === 'menu') c = parent.add(P, e.name, e.options);
		else if (e.type === 'color') c = parent.addColor(P, e.name);
		else c = parent.add(P, e.name, e.min, e.max, e.type === 'int' ? 1 : undefined);
		c.name(e.label);
		c.onChange(() => { saveParams(P); onChange?.(e.name); });
	}
	const tools = gui.addFolder('저장 / 초기화');
	const actions = {
		reset() {
			Object.assign(P, defaults());
			saveParams(P);
			gui.controllersRecursive().forEach((c) => c.updateDisplay());
			onChange?.('*');
		},
		export() {
			const blob = new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' });
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = 'soap-bubbles-settings.json';
			a.click();
		},
		import() {
			const inp = document.createElement('input');
			inp.type = 'file'; inp.accept = 'application/json';
			inp.onchange = async () => {
				const data = JSON.parse(await inp.files[0].text());
				for (const k in data) if (k in P) P[k] = data[k];
				saveParams(P);
				gui.controllersRecursive().forEach((c) => c.updateDisplay());
				onChange?.('*');
			};
			inp.click();
		},
	};
	tools.add(actions, 'reset').name('기본값으로 되돌리기');
	tools.add(actions, 'export').name('설정 파일로 내보내기');
	tools.add(actions, 'import').name('설정 파일 불러오기');
	tools.close();
	return gui;
}

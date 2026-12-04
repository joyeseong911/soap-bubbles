# Soap Bubbles (web)

Web version of the TouchDesigner soap-bubble project (`비눗방울.toe`).
Plain HTML + ES modules + WebGL2, no build step.

## Run locally
```bash
python3 -m http.server 5173
```
Open http://localhost:5173 and press 시작하기 (the camera needs https or localhost).

Keys: **H** settings panel · **F** fullscreen · **B** test explosion at the centre.

## Files
| path | what |
|---|---|
| `index.html` | page, start button |
| `src/main.js` | render pipeline (video → darken → glove → bubbles → pops → blasts) |
| `src/sim.js` | port of TD `bounce_sim` (motion, push, finger pop, fist blast/rebirth, darkening) |
| `src/hands.js` | camera + MediaPipe GestureRecognizer (+ FaceLandmarker when Palm Mouth is on) |
| `src/glove.js` | glove joint data (port of `glove_callbacks.cook_sdf`) |
| `src/palmmouth.js` | Palm Mouth: mouth + palm frames (port of `palm_mouth_data_callbacks`) |
| `src/params_schema.js` | all parameters + defaults (= the tuned TD values) |
| `src/params.js` | settings panel; each viewer's tweaks are kept in their browser |
| `shaders/*.frag, *.vert` | converted from the TD shaders by `tools/convert_shaders.py` |
| `sw.js`, `manifest.webmanifest` | installable app (PWA); network-first so updates arrive on next visit |

## Updating from TouchDesigner
1. Change a shader in TD, then export the DATs to `../td_ref/` (same file names).
2. `python3 tools/convert_shaders.py ../td_ref`
3. Redeploy the folder. Everyone gets the new version on their next visit.

Default values: edit `src/params_schema.js` (`value`). Viewers who changed a setting
keep their own value until they press 기본값으로 되돌리기.

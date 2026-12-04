// Parameter schema, generated from the TouchDesigner custom pars (value = the tuned TD value).
// type: float | int | bool | menu | color.  Pages match the TD pages.
export const SCHEMA = [
 {
  "page": "Look",
  "header": "Bubble"
 },
 {
  "page": "Look",
  "name": "size",
  "label": "Size",
  "type": "float",
  "value": 0.056,
  "min": 0.01,
  "max": 1.5
 },
 {
  "page": "Look",
  "name": "sizevariation",
  "label": "Size Variation",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Look",
  "name": "sphererows1",
  "label": "Sphere Rows",
  "type": "int",
  "value": 20,
  "min": 3.0,
  "max": 64.0,
  "step": 1
 },
 {
  "page": "Look",
  "name": "sphererows2",
  "label": "Sphere Cols",
  "type": "int",
  "value": 20,
  "min": 3,
  "max": 64,
  "step": 1
 },
 {
  "page": "Look",
  "name": "shape",
  "label": "Shape",
  "type": "menu",
  "value": "sphere",
  "options": {
   "Sphere": "sphere",
   "Egg": "egg",
   "Teardrop": "teardrop",
   "Rounded Cube": "roundcube",
   "Blob": "blob",
   "Saucer": "saucer",
   "Heart": "heart"
  }
 },
 {
  "page": "Look",
  "name": "shapeamount",
  "label": "Shape Amount",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Look",
  "header": "Film & Light"
 },
 {
  "page": "Look",
  "name": "refraction",
  "label": "Refraction",
  "type": "float",
  "value": 0.021,
  "min": 0.0,
  "max": 0.5
 },
 {
  "page": "Look",
  "name": "chroma",
  "label": "Chromatic Split",
  "type": "float",
  "value": 0.0005,
  "min": 0.0,
  "max": 0.08
 },
 {
  "page": "Look",
  "name": "filmthickness",
  "label": "Film Thickness (nm)",
  "type": "float",
  "value": 100.0,
  "min": 100.0,
  "max": 1000.0
 },
 {
  "page": "Look",
  "name": "filmvariation",
  "label": "Film Variation (nm)",
  "type": "float",
  "value": 18.0,
  "min": 0.0,
  "max": 600.0
 },
 {
  "page": "Look",
  "name": "filmscale",
  "label": "Swirl Scale",
  "type": "float",
  "value": 0.55,
  "min": 0.2,
  "max": 5.0
 },
 {
  "page": "Look",
  "name": "filmflow",
  "label": "Swirl Speed",
  "type": "float",
  "value": 0.124,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Look",
  "name": "iridescence",
  "label": "Iridescence",
  "type": "float",
  "value": 1.94,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Look",
  "name": "reflection",
  "label": "Reflection",
  "type": "float",
  "value": 0.59,
  "min": 0.0,
  "max": 1.5
 },
 {
  "page": "Look",
  "name": "highlight",
  "label": "Highlight",
  "type": "float",
  "value": 3.0,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Look",
  "name": "lightdirx",
  "label": "Light Dir X",
  "type": "float",
  "value": -0.5,
  "min": -1.0,
  "max": 1.0
 },
 {
  "page": "Look",
  "name": "lightdiry",
  "label": "Light Dir Y",
  "type": "float",
  "value": 0.7,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Look",
  "name": "lightdirz",
  "label": "Light Dir Z",
  "type": "float",
  "value": 0.6,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Look",
  "name": "wobble",
  "label": "Wobble",
  "type": "float",
  "value": 0.0145,
  "min": 0.0,
  "max": 0.15
 },
 {
  "page": "Look",
  "name": "wobblespeed",
  "label": "Wobble Speed",
  "type": "float",
  "value": 0.66,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Look",
  "header": "Merge"
 },
 {
  "page": "Look",
  "name": "merge",
  "label": "Bubble Merge (Overlap Wall)",
  "type": "bool",
  "value": true
 },
 {
  "page": "Look",
  "name": "mergeglow",
  "label": "Junction Glow",
  "type": "float",
  "value": 2.96,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Look",
  "name": "mergewidth",
  "label": "Junction Width",
  "type": "float",
  "value": 0.002,
  "min": 0.002,
  "max": 0.05
 },
 {
  "page": "Look",
  "name": "seethrough",
  "label": "See-through (refract back bubbles)",
  "type": "bool",
  "value": true
 },
 {
  "page": "Look",
  "header": "Background"
 },
 {
  "page": "Motion",
  "header": "Layout"
 },
 {
  "page": "Motion",
  "name": "count",
  "label": "Count",
  "type": "int",
  "value": 60,
  "min": 1.0,
  "max": 60.0,
  "step": 1
 },
 {
  "page": "Motion",
  "name": "spreadx",
  "label": "Spread X",
  "type": "float",
  "value": 2.28,
  "min": 0.0,
  "max": 6.0
 },
 {
  "page": "Motion",
  "name": "spready",
  "label": "Spread Y",
  "type": "float",
  "value": 1.59,
  "min": 0.0,
  "max": 4.0
 },
 {
  "page": "Motion",
  "name": "spreadz",
  "label": "Spread Z",
  "type": "float",
  "value": 4.0,
  "min": 0.0,
  "max": 4.0
 },
 {
  "page": "Motion",
  "name": "drift",
  "label": "Drift Speed",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Motion",
  "name": "float",
  "label": "Float Drift",
  "type": "float",
  "value": 0.072,
  "min": 0.0,
  "max": 0.5
 },
 {
  "page": "Motion",
  "header": "Movement"
 },
 {
  "page": "Motion",
  "name": "motion",
  "label": "Free Motion",
  "type": "bool",
  "value": true
 },
 {
  "page": "Motion",
  "name": "speed",
  "label": "Speed",
  "type": "float",
  "value": 0.11,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Motion",
  "name": "bounceangle",
  "label": "Bounce Randomness (deg)",
  "type": "float",
  "value": 90.0,
  "min": 0.0,
  "max": 90.0
 },
 {
  "page": "Motion",
  "name": "wander",
  "label": "Wander",
  "type": "float",
  "value": 0.89,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Motion",
  "header": "Wall Jiggle"
 },
 {
  "page": "Motion",
  "name": "jiggle",
  "label": "Bounce Jiggle",
  "type": "float",
  "value": 0.398,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Motion",
  "name": "jigglefreq",
  "label": "Jiggle Frequency (Hz)",
  "type": "float",
  "value": 3.82,
  "min": 0.5,
  "max": 10.0
 },
 {
  "page": "Motion",
  "name": "jiggledamp",
  "label": "Jiggle Damping",
  "type": "float",
  "value": 4.0,
  "min": 0.5,
  "max": 15.0
 },
 {
  "page": "Hands",
  "header": "Push (open hand)"
 },
 {
  "page": "Hands",
  "name": "handsource",
  "label": "Hand Source",
  "type": "menu",
  "value": "mediapipe",
  "options": {
   "Off": "off",
   "Mouse (left drag, test)": "mouse",
   "MediaPipe": "mediapipe"
  }
 },
 {
  "page": "Hands",
  "name": "handradius",
  "label": "Hand Radius",
  "type": "float",
  "value": 0.116,
  "min": 0.0,
  "max": 0.6
 },
 {
  "page": "Hands",
  "name": "handpush",
  "label": "Push Strength",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 4.0
 },
 {
  "page": "Hands",
  "name": "handdamp",
  "label": "Push Fade",
  "type": "float",
  "value": 1.84,
  "min": 0.1,
  "max": 6.0
 },
 {
  "page": "Hands",
  "header": "Finger Pop (pointing)"
 },
 {
  "page": "Hands",
  "name": "pop",
  "label": "Finger Pop",
  "type": "bool",
  "value": true
 },
 {
  "page": "Hands",
  "name": "poppoint",
  "label": "Pointing Only",
  "type": "bool",
  "value": true
 },
 {
  "page": "Hands",
  "name": "popreach",
  "label": "Pop Reach",
  "type": "float",
  "value": 0.85,
  "min": 0.2,
  "max": 1.5
 },
 {
  "page": "Hands",
  "name": "popdelay",
  "label": "Respawn (s)",
  "type": "float",
  "value": 1.2,
  "min": 0.1,
  "max": 5.0
 },
 {
  "page": "Hands",
  "name": "popfx",
  "label": "Pop Effect",
  "type": "float",
  "value": 2.0,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Hands",
  "header": "Fist: close = pop all, open = rebirth"
 },
 {
  "page": "Hands",
  "name": "fistburst",
  "label": "Fist Burst",
  "type": "bool",
  "value": true
 },
 {
  "page": "Hands",
  "name": "fistthreshold",
  "label": "Fist Threshold",
  "type": "float",
  "value": 0.295,
  "min": 0.1,
  "max": 1.0
 },
 {
  "page": "Hands",
  "name": "burstspeed",
  "label": "Burst Speed",
  "type": "float",
  "value": 0.82,
  "min": 0.0,
  "max": 8.0
 },
 {
  "page": "Hands",
  "name": "burstdamp",
  "label": "Burst Slowdown",
  "type": "float",
  "value": 1.8,
  "min": 0.2,
  "max": 6.0
 },
 {
  "page": "Hands",
  "name": "burstgrow",
  "label": "Rebirth Time (s)",
  "type": "float",
  "value": 0.6,
  "min": 0.05,
  "max": 2.0
 },
 {
  "page": "Hands",
  "name": "burstcooldown",
  "label": "Cooldown (s)",
  "type": "float",
  "value": 0.04,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Blast",
  "header": "Explosion (fist close)"
 },
 {
  "page": "Blast",
  "name": "blast",
  "label": "Explosion",
  "type": "bool",
  "value": true
 },
 {
  "page": "Blast",
  "name": "blaststyle",
  "label": "Style",
  "type": "menu",
  "value": "anime",
  "options": {
   "Realistic": "real",
   "Anime": "anime"
  }
 },
 {
  "page": "Blast",
  "name": "blastimpact",
  "label": "Impact Frames",
  "type": "bool",
  "value": true
 },
 {
  "page": "Blast",
  "name": "blastsize",
  "label": "Blast Size",
  "type": "float",
  "value": 5.0,
  "min": 0.1,
  "max": 5.0
 },
 {
  "page": "Blast",
  "name": "blastspeed",
  "label": "Blast Speed",
  "type": "float",
  "value": 1.0,
  "min": 0.05,
  "max": 4.0
 },
 {
  "page": "Blast",
  "name": "blastchain",
  "label": "Chain Delay (s)",
  "type": "float",
  "value": 1.04,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Blast",
  "name": "blastshake",
  "label": "Screen Shake",
  "type": "float",
  "value": 1.3,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Blast",
  "name": "blastlight",
  "label": "Blast Light",
  "type": "float",
  "value": 2.37,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Blast",
  "name": "blastglow",
  "label": "Glow",
  "type": "float",
  "value": 1.61,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Blast",
  "header": "Background Darkening"
 },
 {
  "page": "Blast",
  "name": "darken",
  "label": "Darken Background",
  "type": "bool",
  "value": false
 },
 {
  "page": "Blast",
  "name": "darkamount",
  "label": "Darkness",
  "type": "float",
  "value": 0.65,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Blast",
  "name": "darkvignette",
  "label": "Vignette",
  "type": "float",
  "value": 0.6,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Blast",
  "name": "darkhand",
  "label": "Only With Hand",
  "type": "bool",
  "value": true
 },
 {
  "page": "Blast",
  "name": "darkfade",
  "label": "Fade Time (s)",
  "type": "float",
  "value": 2.35,
  "min": 0.05,
  "max": 5.0
 },
 {
  "page": "Glove",
  "name": "glove",
  "label": "Glove",
  "type": "bool",
  "value": true
 },
 {
  "page": "Glove",
  "name": "glovestyle",
  "label": "Style",
  "type": "menu",
  "value": "cartoon",
  "options": {
   "Cartoon Glove": "cartoon",
   "Blast Gauntlet": "gauntlet"
  }
 },
 {
  "page": "Glove",
  "name": "glovecolor",
  "label": "Glove Color",
  "type": "color",
  "value": [
   0.97,
   0.95,
   0.92
  ]
 },
 {
  "page": "Glove",
  "name": "glovethick",
  "label": "Thickness",
  "type": "float",
  "value": 1.04,
  "min": 0.3,
  "max": 2.5
 },
 {
  "page": "Glove",
  "name": "gloveblend",
  "label": "Blend",
  "type": "float",
  "value": 0.271,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Glove",
  "name": "gloveauto",
  "label": "Auto Brightness",
  "type": "bool",
  "value": true
 },
 {
  "page": "Glove",
  "name": "glovebright",
  "label": "Brightness",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Glove",
  "header": "Blast Gauntlet"
 },
 {
  "page": "Glove",
  "name": "gauntletbase",
  "label": "Base Color",
  "type": "color",
  "value": [
   0.13,
   0.13,
   0.15
  ]
 },
 {
  "page": "Glove",
  "name": "gauntletmetal",
  "label": "Metal Color",
  "type": "color",
  "value": [
   0.6,
   0.62,
   0.66
  ]
 },
 {
  "page": "Glove",
  "name": "gauntletglow",
  "label": "Glow Color",
  "type": "color",
  "value": [
   1.0,
   0.55,
   0.12
  ]
 },
 {
  "page": "Glove",
  "name": "gauntletglowamt",
  "label": "Glow Amount",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 2.0
 },
 {
  "page": "Sound",
  "name": "audiosource",
  "label": "Audio Source",
  "type": "menu",
  "value": "mic",
  "options": {
   "Audio File": "file",
   "Microphone": "mic"
  }
 },
 {
  "page": "Sound",
  "name": "audiogain",
  "label": "Input Gain",
  "type": "float",
  "value": 0.0,
  "min": 0.0,
  "max": 20.0
 },
 {
  "page": "Sound",
  "name": "audioreact",
  "label": "Reaction",
  "type": "float",
  "value": 1.54,
  "min": 0.0,
  "max": 3.0
 },
 {
  "page": "Sound",
  "name": "audiosmooth",
  "label": "Smoothing (s)",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Palm Mouth",
  "header": "Palm Mouth"
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouth",
  "label": "Palm Mouth",
  "type": "bool",
  "value": true
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthside",
  "label": "Show On",
  "type": "menu",
  "value": "palm",
  "options": [
   "palm",
   "back",
   "both"
  ]
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthsize",
  "label": "Mouth Size",
  "type": "float",
  "value": 1.87,
  "min": 0.3,
  "max": 2.0
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthoffset",
  "label": "Position (wrist - fingers)",
  "type": "float",
  "value": -0.188,
  "min": -0.6,
  "max": 0.6
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthmask",
  "label": "Mask Size",
  "type": "float",
  "value": 0.35,
  "min": 0.0,
  "max": 1.2
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthtongue",
  "label": "Tongue Reach",
  "type": "float",
  "value": 0.483,
  "min": 0.0,
  "max": 1.5
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthhold",
  "label": "Hold Mouth (sec, face lost)",
  "type": "float",
  "value": 0.0,
  "min": 0.0,
  "max": 30.0
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthfeather",
  "label": "Edge Softness",
  "type": "float",
  "value": 0.169,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthtone",
  "label": "Skin Tone Match",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthcrease",
  "label": "Crease Shadow",
  "type": "float",
  "value": 0.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthopacity",
  "label": "Opacity",
  "type": "float",
  "value": 1.0,
  "min": 0.0,
  "max": 1.0
 },
 {
  "page": "Palm Mouth",
  "name": "palmmouthsmooth",
  "label": "Smoothing",
  "type": "float",
  "value": 0.873,
  "min": 0.0,
  "max": 0.9
 }
];

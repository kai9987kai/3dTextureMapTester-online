// Snapshots share decoded images and mesh geometry. Only changed slots are copied.
const $ = (id) => document.getElementById(id),
  all = (s) => Array.from(document.querySelectorAll(s));
const icon = (id) => '<svg class="icon" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const frame = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const MAPS = {
  map: ['Base colour', 'textureInput'],
  normalMap: ['Normal', 'normalInput'],
  roughnessMap: ['Roughness', 'roughnessInput'],
  displacementMap: ['Displacement', 'displacementInput'],
  metalnessMap: ['Metalness', 'metalnessInput'],
  aoMap: ['Ambient occlusion', 'aoInput'],
  bumpMap: ['Bump', 'bumpInput'],
  alphaMap: ['Opacity', 'opacityInput'],
  specularMap: ['Specular', 'specularInput'],
  emissiveMap: ['Emissive', 'emissiveInput'],
};
const SHAPES = {
  sphere: 'Sphere',
  cube: 'Cube',
  cylinder: 'Cylinder',
  torus: 'Torus',
  plane: 'Plane',
  cone: 'Cone',
  knot: 'Knot',
  custom: 'Custom',
};
const SHAPE_ICONS = ['circle', 'box', 'cylinder', 'torus', 'square', 'cone', 'orbit', 'file-box'];
const VIEWS = { shaded: 'Shaded', clay: 'Clay', uv: 'UV checker', normals: 'Surface normals' };
const ENV = {
  studio: ['Studio', '#36383e', 1.3, 0.37, 0.82, 0xffffff, 0xf2f5ff],
  dark: ['Dark Lab', '#10131c', 1.85, 0.14, 0.4, 0xc3d2ff, 0x6c8dff],
  warm: ['Warm Product', '#493b34', 1.38, 0.65, 1.12, 0xffd7b0, 0xffb985],
  cool: ['Cool Clay', '#34435b', 1.3, 0.66, 1.22, 0xcbdfff, 0x97caff],
};
const DEFAULTS = {
  title: 'Untitled',
  objectType: 'sphere',
  materialModel: 'standard',
  baseColor: '#ffffff',
  wireframe: false,
  autoRotate: false,
  tumble: false,
  showGrid: true,
  showAxes: false,
  showFloor: false,
  showShadow: true,
  showGizmo: true,
  spinSpeed: 1,
  textureRepeat: 1,
  repeatY: 1,
  linked: true,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  flipNormal: false,
  projection: 'original',
  opacity: 1,
  roughness: 0.5,
  metalness: 0,
  bumpScale: 0.18,
  normalScale: 1,
  displacementScale: 0.15,
  emissiveIntensity: 1,
  aoMapIntensity: 1,
  lightColor: '#ffffff',
  backgroundColor: ENV.studio[1],
  lightIntensity: 2.1,
  ambientIntensity: 0.36,
  environmentPreset: 'studio',
  azimuth: -42,
  elevation: 46,
  reflections: 1,
  preset: -1,
};
const RANGES = {
  roughness: [0, 1, 0.01],
  metalness: [0, 1, 0.01],
  opacity: [0, 1, 0.01],
  textureRepeat: [0.05, 32, 0.05],
  repeatY: [0.05, 32, 0.05],
  offsetX: [-4, 4, 0.01],
  offsetY: [-4, 4, 0.01],
  rotation: [-180, 180, 1],
  bumpScale: [0, 2, 0.01],
  normalScale: [0, 3, 0.01],
  displacementScale: [-1, 1, 0.001],
  emissiveIntensity: [0, 4, 0.01],
  aoMapIntensity: [0, 2, 0.01],
  lightIntensity: [0, 8, 0.05],
  ambientIntensity: [0, 3, 0.05],
  azimuth: [-180, 180, 1],
  elevation: [-90, 90, 1],
  reflections: [0, 3, 0.01],
  spinSpeed: [-4, 4, 0.05],
};
const ENUMS = {
  objectType: Object.keys(SHAPES),
  materialModel: ['phong', 'standard'],
  environmentPreset: Object.keys(ENV),
  projection: ['original', 'box', 'planar', 'cylinder'],
};
const KEY = 'texture-map-tester-v3-settings',
  LEGACY = 'texture-map-tester-pro-state';
function validateSettings(values) {
  const out = { ...DEFAULTS };
  for (const k in out) {
    const v = values?.[k];
    if (typeof v !== typeof out[k]) continue;
    if (RANGES[k]) {
      if (Number.isFinite(v)) out[k] = clamp(v, ...RANGES[k].slice(0, 2));
    } else if (ENUMS[k]) {
      if (ENUMS[k].includes(v)) out[k] = v;
    } else if (k === 'preset') {
      if (Number.isInteger(v) && SAMPLES[v]) out[k] = v;
    } else if (k === 'title') out[k] = v.trim().slice(0, 65) || 'Untitled';
    else if (typeof v === 'boolean' || /^#[0-9a-f]{6}$/i.test(v)) out[k] = v;
  }
  return out;
}
const settingsOnly = (s) => Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, s[k]]));
const blank = () => ({ ...DEFAULTS, maps: {}, asset: null });
function sampleState(index, old) {
  const { name, roughness, metalness, normalScale, displacementScale } = SAMPLES[index];
  const maps = {};
  for (const [key, image] of Object.entries(makeSample(index))) {
    maps[key] = { name: name + ' ' + MAPS[key][0] + '.png', image, enabled: true, sample: index };
  }
  return {
    ...old,
    preset: index,
    title: name,
    maps,
    baseColor: '#ffffff',
    opacity: 1,
    roughness,
    metalness,
    normalScale,
    displacementScale,
    materialModel: 'standard',
    textureRepeat: old.objectType === 'sphere' ? 2 : 1,
    repeatY: 1,
    linked: true,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    flipNormal: false,
  };
}
function saveSettings() {
  const values = settingsOnly(state);
  if (values.objectType === 'custom') values.objectType = 'sphere';
  values.projection = 'original';
  const slots = {};
  for (const [key, m] of Object.entries(state.maps)) {
    if (Number.isInteger(m.sample)) slots[key] = { sample: m.sample, enabled: m.enabled };
  }
  const needsFile = Object.keys(slots).length !== Object.keys(state.maps).length || !!state.asset;
  try {
    localStorage.setItem(KEY, JSON.stringify({ values, slots, needsFile }));
    $('local').innerHTML =
      icon('save') + (needsFile ? 'Save ZIP to keep imported files' : 'Settings saved locally');
  } catch {
    $('local').textContent = 'Session only · Save a project ZIP';
  }
}
function loadSettings() {
  let saved, legacy;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    legacy = JSON.parse(localStorage.getItem(LEGACY) || 'null');
  } catch {}
  if (saved?.values) {
    const values = validateSettings(saved.values);
    if (values.objectType === 'custom') values.objectType = 'sphere';
    const maps = {},
      built = {};
    for (const key of Object.keys(MAPS)) {
      const slot = saved.slots?.[key],
        n = slot?.sample;
      if (Number.isInteger(n) && SAMPLES[n]) {
        built[n] ??= sampleState(n, blank()).maps;
        if (built[n][key]) maps[key] = { ...built[n][key], enabled: slot.enabled !== false };
      }
    }
    if (saved.needsFile)
      status('Settings restored. Reopen a project ZIP to restore imported files.', false, 6500);
    return { ...values, maps, asset: null };
  }
  if (legacy) {
    const v = validateSettings(legacy);
    return {
      ...v,
      tumble: true,
      objectType: v.objectType === 'custom' ? 'cube' : v.objectType,
      repeatY: v.textureRepeat,
      maps: {},
      asset: null,
    };
  }
  return sampleState(0, blank());
}
let state,
  view = 'shaded',
  pinned = null,
  compare = false,
  split = 0.5;
let undoStack = [],
  redoStack = [],
  gesture = null,
  toastTimer;
function status(message, error = false, ms = 3300) {
  const el = $('status');
  el.hidden = false;
  el.textContent = message;
  el.classList.toggle('error', error);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), error ? Math.max(ms, 5200) : ms);
}
function trimHistory() {
  const seen = new Set();
  let bytes = 0;
  const account = (s) => {
    if (!s) return;
    for (const { image } of Object.values(s.maps))
      if (!seen.has(image)) {
        seen.add(image);
        bytes += image.width * image.height * 4;
      }
    if (s.asset && !seen.has(s.asset)) {
      seen.add(s.asset);
      bytes += s.asset.file.size * 4;
    }
  };
  account(state);
  account(pinned);
  for (let i = undoStack.length - 1; i >= 0; i--) {
    account(undoStack[i]);
    if ((bytes > 200 * 1024 * 1024 && i < undoStack.length - 1) || undoStack.length - i > 40) {
      undoStack.splice(0, i + 1);
      break;
    }
  }
}
function setState(next, { record = true, live = false } = {}) {
  const prev = state;
  if (record && prev) {
    undoStack.push(prev);
    redoStack.length = 0;
  }
  state = next;
  if (!VIEWS[view] && !state.maps[view]) view = 'shaded';
  if (record) trimHistory();
  syncUI(prev, live);
  syncScene(prev);
  if (!live) saveSettings();
}
function update(patch, opts) {
  setState({ ...state, ...patch }, opts);
}
function changeSlot(key, slot) {
  const maps = { ...state.maps };
  if (slot) maps[key] = slot;
  else delete maps[key];
  update({ maps, preset: -1 });
}
function historyStep(forward) {
  const from = forward ? redoStack : undoStack,
    to = forward ? undoStack : redoStack;
  if (!from.length) return;
  gesture = null;
  to.push(state);
  setState(from.pop(), { record: false });
}
function setField(key, value, live = false) {
  let patch = { [key]: value };
  if (key === 'environmentPreset') {
    const [, backgroundColor, , , ambientIntensity] = ENV[value];
    Object.assign(patch, { backgroundColor, ambientIntensity });
  }
  if (state.linked && ['textureRepeat', 'repeatY'].includes(key)) {
    const peer = key === 'textureRepeat' ? 'repeatY' : 'textureRepeat';
    patch[peer] = clamp(Number(((state[peer] * value) / state[key]).toFixed(4)), 0.05, 32);
  }
  if (key === 'objectType' && state.preset >= 0 && state.linked) {
    const wasSphere = state.objectType === 'sphere',
      isSphere = value === 'sphere';
    if (wasSphere !== isSphere)
      patch.textureRepeat = clamp(state.textureRepeat * (isSphere ? 2 : 0.5), 0.05, 32);
  }
  if (key === 'objectType' || key === 'materialModel') view = 'shaded';
  update(patch, { record: !live || gesture !== key, live });
  gesture = live ? key : null;
}

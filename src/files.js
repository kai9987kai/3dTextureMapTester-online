// Import into a temporary snapshot. Keep the current document intact on error.
const MAX_ZIP = 300 * 1024 * 1024,
  MAX_PIXELS = 67108864;
let busy = false;
function fileStem(s) {
  return (
    (s || 'Material')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
      .trim()
      .slice(0, 75) || 'Material'
  );
}
async function task(message, fn) {
  if (busy) {
    status('Please wait for the current file operation.');
    return;
  }
  busy = true;
  status(message, false, 120000);
  try {
    await frame();
    await fn();
  } catch (e) {
    status(e.message || 'File operation failed.', true);
  } finally {
    busy = false;
  }
}
function download(blob, name) {
  if (!blob) throw Error('Download could not be encoded.');
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.download = name;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function png(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error('PNG encoding failed. Try a smaller size.'))),
      'image/png'
    )
  );
}
function asCanvas(image, w = image.width, h = image.height) {
  if (image instanceof HTMLCanvasElement && w === image.width && h === image.height) return image;
  const c = canvas2D(w, h),
    g = c.getContext('2d');
  g.drawImage(image, 0, 0, w, h);
  return c;
}
async function screenshot(size = 0, transparent = false) {
  if (!renderer || contextLost) throw Error('A WebGL context is required for viewport export.');
  const pixelRatio = renderer.getPixelRatio(),
    bg = scene.background;
  const factor = size ? size / Math.max(viewportW, viewportH) : pixelRatio;
  const w = Math.round(viewportW * factor),
    h = Math.round(viewportH * factor);
  const visible = [grid, axes, floor, shadow].map((o) => o.visible);
  let result;
  try {
    if (transparent) {
      scene.background = null;
      renderer.setClearColor(0, 0);
      [grid, axes, floor, shadow].forEach((o) => (o.visible = false));
    }
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    draw(w, h);
    result = png(renderer.domElement);
  } finally {
    scene.background = bg;
    [grid, axes, floor, shadow].forEach((o, i) => (o.visible = visible[i]));
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(viewportW, viewportH, false);
    requestDraw();
  }
  download(await result, fileStem(state.title) + '-' + w + 'x' + h + '.png');
  status('PNG exported · ' + w + ' × ' + h);
}
function infer(name) {
  const n = name
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[. -]+/g, '_');
  if (/(?:^|_)orm(?:_|$)|occlusionroughnessmetallic/.test(n)) return 'orm';
  if (/normal|(?:^|_)(n|nrm|nor|norm|nor_dx|nor_gl)(?:_|$)/.test(n)) return 'normalMap';
  if (/displace|disp/.test(n)) return 'displacementMap';
  if (/bump|height/.test(n)) return 'bumpMap';
  if (/alpha|opacity|transparent|mask/.test(n)) return 'alphaMap';
  if (/rough/.test(n)) return 'roughnessMap';
  if (/metal/.test(n)) return 'metalnessMap';
  if (/specular|spec|gloss/.test(n)) return 'specularMap';
  if (/occlusion|(?:^|_)ao(?:_|$)/.test(n)) return 'aoMap';
  if (/emiss|(?:^|_)emit(?:_|$)/.test(n)) return 'emissiveMap';
  return 'map';
}
async function decode(file) {
  const url = URL.createObjectURL(file),
    img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw Error('Could not read ' + file.name + '. Use a browser-supported image.');
  } finally {
    URL.revokeObjectURL(url);
  }
  if (
    !img.width ||
    !img.height ||
    img.width * img.height > MAX_PIXELS ||
    Math.max(img.width, img.height) > 16384
  )
    throw Error('Image size unsupported. Use up to 64 megapixels and 16,384 pixels per side.');
  return img;
}
async function readModel(file) {
  if (file.type === 'text/plain' && !/\.(obj|glb)$/i.test(file.name))
    file = new File([file], file.name + '.obj', { type: 'text/plain' });
  const root = await parseModel(file);
  const materials = new Set();
  root.traverse((o) => {
    if (o.isMesh) {
      materials.add(o.material);
      o.material = null;
    }
  });
  materials.forEach((m) => m?.dispose());
  return { root, file };
}
const ORM = ['aoMap', 'roughnessMap', 'metalnessMap'];
function unpackORM(image, name) {
  const w = image.width,
    h = image.height,
    src = asCanvas(image).getContext('2d').getImageData(0, 0, w, h).data;
  const slots = {};
  ORM.forEach((k, i) => {
    const c = canvas2D(w, h),
      g = c.getContext('2d'),
      p = g.createImageData(w, h);
    for (let j = 0; j < src.length; j += 4) {
      p.data[j] = p.data[j + 1] = p.data[j + 2] = src[j + i];
      p.data[j + 3] = 255;
    }
    g.putImageData(p, 0, 0);
    slots[k] = { name: name + ' · ' + 'RGB'[i], image: c, enabled: true };
  });
  return slots;
}
async function packORM() {
  const slots = ORM.map((k) => (state.maps[k]?.enabled ? state.maps[k].image : null));
  const ref = slots.find(Boolean);
  const w = ref?.width || 1024,
    h = ref?.height || 1024;
  const channelDefaults = [1, state.roughness, state.metalness];
  const c = canvas2D(w, h),
    g = c.getContext('2d'),
    p = g.createImageData(w, h);
  for (let i = 0; i < 3; i++) {
    const src = slots[i]
      ? asCanvas(slots[i], w, h).getContext('2d').getImageData(0, 0, w, h).data
      : null;
    const value = Math.round(channelDefaults[i] * 255);
    for (let j = 0; j < p.data.length; j += 4) {
      p.data[j + i] = src ? src[j + i] : value;
      p.data[j + 3] = 255;
    }
  }
  g.putImageData(p, 0, 0);
  download(await png(c), fileStem(state.title) + '_ORM.png');
  status('ORM exported · ' + w + ' × ' + h);
}
function activateSlots(maps, base) {
  const patch = { maps: { ...base.maps, ...maps }, preset: -1 };
  if (maps.normalMap) patch.flipNormal = /(?:dx|directx)(?:[_. -]|$)/i.test(maps.normalMap.name);
  if (maps.bumpMap && patch.maps.normalMap?.enabled && !maps.normalMap)
    patch.maps.normalMap = { ...patch.maps.normalMap, enabled: false };
  if (maps.specularMap && !maps.metalnessMap && !maps.roughnessMap) patch.materialModel = 'phong';
  if (maps.metalnessMap || maps.roughnessMap) patch.materialModel = 'standard';
  if (maps.metalnessMap) patch.metalness = 1;
  if (maps.roughnessMap) patch.roughness = 1;
  return { ...base, ...patch };
}
async function importFiles(files, forced) {
  if (!files.length) return;
  const zips = files.filter((f) => /\.zip$/i.test(f.name));
  if (zips.length) {
    if (files.length !== 1) throw Error('Open a single project ZIP separately.');
    return loadProject(zips[0]);
  }
  const batch = {},
    before = state;
  let asset = null,
    collisions = 0;
  for (const file of files) {
    if (!forced && (/\.(obj|glb)$/i.test(file.name) || file.type === 'text/plain')) {
      if (asset) throw Error('Import one mesh at a time.');
      asset = await readModel(file);
      continue;
    }
    const image = await decode(file),
      key = forced || infer(file.name);
    const incoming =
      key === 'orm' ? unpackORM(image, file.name) : { [key]: { image, enabled: true, name: file.name } };
    for (const k in incoming) if (batch[k]) collisions++;
    Object.assign(batch, incoming);
  }
  const count = Object.keys(batch).length;
  if (before !== state)
    throw Error('The material changed during import. Please import the files again.');
  let next = { ...state };
  if (count) {
    // A generic drop starts a user set. Dropping on a slot edits just that slot.
    if (!forced && Object.values(next.maps).some((m) => m.sample !== undefined)) {
      next.maps = Object.fromEntries(
        Object.entries(next.maps).filter(([, m]) => m.sample === undefined)
      );
      Object.assign(next, {
        metalness: 0,
        roughness: 0.5,
        textureRepeat: 1,
        repeatY: 1,
        baseColor: '#ffffff',
        displacementScale: 0.15,
      });
    }
    if (!forced && !Object.keys(next.maps).length)
      next.title = (batch.map?.name || Object.values(batch)[0].name)
        .replace(/\.[^.]+$/, '')
        .slice(0, 65);
    next = activateSlots(batch, next);
  }
  if (asset) {
    Object.assign(next, { objectType: 'custom', asset, projection: 'original' });
    if (state.objectType === 'sphere' && state.preset >= 0 && !count && state.linked)
      next.textureRepeat = Math.max(0.05, state.textureRepeat * 0.5);
  }
  view = 'shaded';
  setState(next);
  const text = [asset?.file.name, count ? count + ' map' + (count === 1 ? '' : 's') : null]
    .filter(Boolean)
    .join(' + ');
  status(
    'Loaded ' + text + (collisions ? ' · Same-slot files detected. Last file used.' : ''),
    !!collisions
  );
}
function importBatch(files, key) {
  if (files.length) task('Opening local files…', () => importFiles(files, key));
}
async function saveProject() {
  const snapshot = state,
    files = {},
    meta = {
      format: 'TextureMapTester',
      version: 3,
      settings: settingsOnly(snapshot),
      camera: cameraState(),
      maps: {},
    };
  if (snapshot.asset) {
    const file = snapshot.asset.file;
    meta.mesh = { path: 'mesh/model.' + (/\.glb$/i.test(file.name) ? 'glb' : 'obj'), name: file.name };
    files[meta.mesh.path] = new Uint8Array(await file.arrayBuffer());
  }
  for (const [k, m] of Object.entries(snapshot.maps)) {
    const path = 'maps/' + k + '.png';
    files[path] = new Uint8Array(await (await png(asCanvas(m.image))).arrayBuffer());
    meta.maps[k] = { path, name: m.name, enabled: m.enabled, sample: m.sample };
  }
  files['project.json'] = strToU8(JSON.stringify(meta, null, 2));
  const bytes = zipSync(files, { level: 0 });
  if (bytes.length > MAX_ZIP)
    throw Error('This project exceeds 300 MB. Save smaller maps before exporting.');
  download(new Blob([bytes], { type: 'application/zip' }), fileStem(snapshot.title) + '.zip');
  status('Project saved with ' + Object.keys(meta.maps).length + ' maps.');
}
async function loadProject(file) {
  if (file.size > MAX_ZIP) throw Error('Project ZIP is larger than 300 MB.');
  const before = state;
  let total = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (!/^(project\.json|maps\/[a-zA-Z]+\.png|mesh\/model\.(glb|obj))$/.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_ZIP || (f.name === 'project.json' && f.originalSize > 100000))
        throw Error('Project exceeds size limit.');
      return true;
    },
  });
  const invalid = () => {
    throw Error('Invalid project. Choose a ZIP saved by Texture Map Tester Pro 3.');
  };
  if (!entries['project.json']) invalid();
  const doc = JSON.parse(strFromU8(entries['project.json']));
  if (doc.format !== 'TextureMapTester' || doc.version !== 3 || !doc.settings || !doc.maps) invalid();
  const next = { ...validateSettings(doc.settings), maps: {}, asset: null };
  for (const [key, d] of Object.entries(doc.maps)) {
    if (!has(MAPS, key) || d?.path !== 'maps/' + key + '.png' || !entries[d.path]) invalid();
    const name = String(d.name || key).slice(0, 255);
    const image = await decode(new File([entries[d.path]], name, { type: 'image/png' }));
    next.maps[key] = { image, name, enabled: d.enabled !== false };
    if (Number.isInteger(d.sample) && SAMPLES[d.sample]) next.maps[key].sample = d.sample;
  }
  if (doc.mesh) {
    const { path, name } = doc.mesh;
    if (
      !/^mesh\/model\.(obj|glb)$/.test(path) ||
      !entries[path] ||
      typeof name !== 'string' ||
      !name.toLowerCase().endsWith(path.slice(-4))
    )
      invalid();
    next.asset = await readModel(new File([entries[path]], name));
  }
  if (next.objectType === 'custom' && !next.asset) invalid();
  if (state !== before) throw Error('The material changed while loading. Please reopen the project.');
  view = 'shaded';
  compare = false;
  pinned = null;
  setState(next);
  restoreCamera(doc.camera);
  status('Opened ' + next.title);
}

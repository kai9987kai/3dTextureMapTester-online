const labels = {},
  selectors = {},
  fieldKinds = {};
const pressed = (el, on) => el.setAttribute('aria-pressed', String(!!on));
const bind = (id, fn) => $(id).addEventListener('click', fn);
function field(parent, key, label, kind = 'range', choices) {
  labels[key] = label;
  fieldKinds[key] = kind;
  const row = document.createElement('div');
  row.className = 'field ' + kind;
  row.id = 'row-' + key;
  let markup = '<label for="' + key + '">' + label + '</label>';
  if (kind === 'select') {
    selectors[key] = choices;
    markup +=
      '<span class="selectWrap"><select id="' +
      key +
      '">' +
      Object.entries(choices)
        .map(([v, text]) => '<option value="' + v + '">' + text + '</option>')
        .join('') +
      '</select></span>';
  } else if (kind === 'color') {
    markup +=
      '<div class="colorField"><i></i><span id="' +
      key +
      'Value"></span><input type="color" id="' +
      key +
      '"></div>';
  } else if (kind === 'switch') {
    markup += '<button id="' + key + '" class="switch" aria-label="' + label + '"></button>';
  } else {
    const [min, max, step] = RANGES[key];
    const attrs = ' min="' + min + '" max="' + max + '" step="' + step + '"';
    markup +=
      '<input type="range" id="' +
      key +
      '"' +
      attrs +
      '><input type="number" id="' +
      key +
      'Value" aria-label="' +
      label +
      ' value"' +
      attrs +
      '>';
  }
  row.innerHTML = markup;
  $(parent).append(row);
  const input = $(key);
  if (kind === 'range' || kind === 'color') {
    input.addEventListener('input', () =>
      setField(key, kind === 'color' ? input.value : Number(input.value), true)
    );
    input.addEventListener('change', () => {
      gesture = null;
      saveSettings();
    });
    input.addEventListener('dblclick', () => setField(key, DEFAULTS[key]));
    if (kind === 'range') numberField($(key + 'Value'), key);
  } else if (kind === 'switch') bind(key, () => setField(key, !state[key]));
  else input.addEventListener('change', () => setField(key, input.value));
}
function numberField(input, k) {
  input.addEventListener('change', () => {
    if (input.value === '' || !Number.isFinite(input.valueAsNumber)) {
      input.value = state[k];
      return;
    }
    const [lo, hi, step] = RANGES[k];
    const n = clamp(Number((Math.round(input.valueAsNumber / step) * step).toFixed(4)), lo, hi);
    setField(k, n);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  input.addEventListener('focus', () => input.select());
}
function pairField(label, keys, linked) {
  const row = document.createElement('div');
  row.className = 'field xyrow';
  row.innerHTML =
    '<label>' +
    label +
    '</label><div class="xy">' +
    keys
      .map((k, i) => {
        const [min, max, step] = RANGES[k];
        return (
          '<label>' +
          (i ? 'V' : 'U') +
          '<input id="' +
          k +
          '" type="number" min="' +
          min +
          '" max="' +
          max +
          '" step="' +
          step +
          '" aria-label="' +
          label +
          (i ? ' V' : ' U') +
          '"></label>'
        );
      })
      .join('') +
    (linked
      ? '<button id="linked" title="Lock repeat ratio" aria-label="Lock repeat ratio"></button>'
      : '<div class="space"></div>') +
    '</div>';
  $('mapping').append(row);
  keys.forEach((k) => numberField($(k), k));
}
function buildPanel() {
  field('surface', 'materialModel', 'Shader', 'select', {
    standard: 'Standard (PBR)',
    phong: 'Phong / Specular',
  });
  field('surface', 'baseColor', 'Base colour', 'color');
  field('surface', 'roughness', 'Roughness');
  field('surface', 'metalness', 'Metalness');
  field('surface', 'opacity', 'Opacity');
  field('mapping', 'projection', 'UV source', 'select', {
    original: 'Original UVs',
    box: 'Box projection',
    planar: 'Planar',
    cylinder: 'Cylindrical',
  });
  pairField('Repeat', ['textureRepeat', 'repeatY'], true);
  pairField('Offset', ['offsetX', 'offsetY'], false);
  field('mapping', 'rotation', 'Rotation (°)');
  bind('linked', () => setField('linked', !state.linked));
  field('strength', 'normalScale', 'Normal');
  field('strength', 'displacementScale', 'Displace');
  field('strength', 'bumpScale', 'Bump');
  field('strength', 'flipNormal', 'Flip normal Y', 'switch');
  field('strength', 'aoMapIntensity', 'Occlusion');
  field('strength', 'emissiveIntensity', 'Emissive');
  field(
    'environment',
    'environmentPreset',
    'Preset',
    'select',
    Object.fromEntries(Object.entries(ENV).map(([k, v]) => [k, v[0]]))
  );
  field('environment', 'backgroundColor', 'Backdrop', 'color');
  field('environment', 'reflections', 'Reflections');
  field('lighting', 'lightColor', 'Light colour', 'color');
  field('lighting', 'lightIntensity', 'Key light');
  field('lighting', 'ambientIntensity', 'Ambient');
  field('lighting', 'azimuth', 'Azimuth (°)');
  field('lighting', 'elevation', 'Elevation (°)');
  field('guides', 'objectType', 'Mesh', 'select', SHAPES);
  field('guides', 'showFloor', 'Checker floor', 'switch');
  field('guides', 'showShadow', 'Shadows', 'switch');
  field('guides', 'showGrid', 'Floor grid', 'switch');
  field('guides', 'showAxes', 'World axes', 'switch');
  field('guides', 'showGizmo', 'Orientation gizmo', 'switch');
  field('guides', 'autoRotate', 'Auto rotate', 'switch');
  field('guides', 'spinSpeed', 'Speed');
  field('guides', 'tumble', 'Rotate on two axes', 'switch');
  const el = $('objectType');
  el.addEventListener(
    'change',
    (e) => {
      if (el.value === 'custom' && !state.asset) {
        e.stopImmediatePropagation();
        el.value = state.objectType;
        $('objInput').click();
      }
    },
    true
  );
  $('showFloor').parentElement.id = 'checkerBtn';
  $('row-bumpScale').title = 'Normal maps take priority. Disable Normal to preview Bump.';
  $('row-roughness').title = 'In Phong mode lower roughness increases shininess.';
  $('row-displacementScale').title = 'Displacement moves vertices along the surface normal.';
}
function syncPanel() {
  for (const [key, kind] of Object.entries(fieldKinds)) {
    const el = $(key),
      v = state[key];
    if (kind === 'switch') {
      pressed(el, v);
      continue;
    }
    el.value = v;
    if (kind === 'range') {
      const [min, max, step] = RANGES[key];
      el.style.setProperty('--p', ((v - min) / (max - min)) * 100 + '%');
      $(key + 'Value').value = v.toFixed(step === 1 ? 0 : step === 0.001 ? 3 : 2);
    } else if (kind === 'color') {
      $(key + 'Value').textContent = v.toUpperCase();
      el.parentElement.firstElementChild.style.background = v;
    }
  }
  for (const key of ['textureRepeat', 'repeatY', 'offsetX', 'offsetY'])
    $(key).value = Number(state[key].toFixed(3));
  pressed($('linked'), state.linked);
  $('linked').innerHTML = icon(state.linked ? 'link-2' : 'link-2-off');
  $('row-projection').hidden = state.objectType !== 'custom';
  $('row-spinSpeed').hidden = $('row-tumble').hidden = !state.autoRotate;
  $('row-aoMapIntensity').hidden = !state.maps.aoMap;
  $('row-emissiveIntensity').hidden = !state.maps.emissiveMap;
  const phong = state.materialModel === 'phong';
  $('row-metalness').classList.toggle('disabled', phong);
  $('row-metalness').title = phong ? 'Available with the Standard shader' : '';
  $('metalness').disabled = $('metalnessValue').disabled = phong;
  $('row-bumpScale').classList.toggle(
    'disabled',
    !!state.maps.normalMap?.enabled && state.normalScale > 0
  );
  $('row-reflections').hidden = phong;
}
function tab(name) {
  for (const p of ['scene', 'material']) {
    pressed($(p + 'Tab'), p === name);
    $(p + 'Panel').hidden = p !== name;
    if (p === name) $(p + 'Panel').parentElement.scrollTop = 0;
  }
}
function page(name) {
  document.body.classList.remove('focus');
  document.body.dataset.page = name;
  all('#mobile button').forEach((el) => pressed(el, el.dataset.page === name));
  if (['scene', 'material'].includes(name)) tab(name);
  syncFocus();
}
function syncFocus() {
  const on = document.body.classList.contains('focus');
  $('togglePanelBtn').innerHTML = icon(on ? 'minimize' : 'maximize');
  pressed($('togglePanelBtn'), on);
}
function syncUI(prev, live) {
  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
  $('projectName').textContent = state.title;
  $('shapeName').textContent = SHAPES[state.objectType];
  $('viewName').textContent = VIEWS[view] || MAPS[view]?.[0] || 'Shaded';
  syncPanel();
  for (const [id, k] of [
    ['wireframeBtn', 'wireframe'],
    ['gridBtn', 'showGrid'],
    ['axesBtn', 'showAxes'],
    ['autoRotateBtn', 'autoRotate'],
  ])
    pressed($(id), state[k]);
  $('autoRotateBtn').innerHTML = icon(state.autoRotate ? 'pause' : 'play');
  if (!live || prev?.normalScale !== state.normalScale) syncSlots();
  all('.sample').forEach((el, i) => pressed(el, i === state.preset));
  $('split').hidden = !compare;
  $('refName').textContent = pinned?.title || 'Clay';
  pressed($('compareBtn'), compare);
  pressed($('pinBtn'), pinned);
  $('pinBtn').title = pinned ? 'Clear reference · ' + pinned.title : 'Pin current material as reference';
  $('pinBtn').setAttribute('aria-label', $('pinBtn').title);
  $('pinBtn').innerHTML = icon(pinned ? 'pin-off' : 'pin');
  if (!renderer)
    for (const id of ['viewBtn', 'compareBtn', 'pinBtn', 'screenshotBtn']) $(id).disabled = true;
}
function syncViews() {
  syncUI(state, false);
  syncScene(state);
}
function buildSlots() {
  for (const [key, [label, inputId]] of Object.entries(MAPS)) {
    const input = document.createElement('input');
    input.id = inputId;
    input.type = 'file';
    input.accept = 'image/*';
    input.dataset.map = key;
    $('mapList').append(input);
    input.onchange = () => {
      importBatch([...input.files], key);
      input.value = '';
    };
    const row = document.createElement('div');
    row.className = 'slot';
    row.dataset.property = key;
    row.innerHTML =
      '<button class="map-main"><span class="preview" id="preview-' +
      key +
      '">' +
      icon('plus') +
      '</span><span class="meta"><span class="truncate">' +
      label +
      '</span><small id="hint-' +
      key +
      '"></small></span></button><button class="eye"></button><button class="more" aria-haspopup="true" aria-label="' +
      label +
      ' options" title="' +
      label +
      ' options">' +
      icon('ellipsis') +
      '</button>';
    $('mapCards').append(row);
    row.querySelector('.map-main').onclick = () => (state.maps[key] ? inspect(key) : input.click());
    row.querySelector('.eye').onclick = () => {
      const slot = state.maps[key];
      if (slot) {
        const maps = { ...state.maps, [key]: { ...slot, enabled: !slot.enabled } };
        if (key === 'bumpMap' && !slot.enabled && maps.normalMap)
          maps.normalMap = { ...maps.normalMap, enabled: false };
        update({ maps });
      }
    };
    row.querySelector('.more').onclick = (e) =>
      menu(e.currentTarget, [
        ['scan-search', 'Inspect & derive', () => inspect(key)],
        ['replace', 'Replace image', () => input.click()],
        [
          'eye',
          'Solo on mesh',
          () => {
            view = key;
            syncViews();
            page('preview');
          },
        ],
        [
          'download',
          'Download PNG',
          () =>
            task('Encoding PNG…', async () => {
              download(
                await png(asCanvas(state.maps[key].image)),
                fileStem(state.title) + '_' + key + '.png'
              );
              status('Map exported');
            }),
        ],
        null,
        [
          'trash-2',
          'Clear map',
          () => {
            changeSlot(key, null);
            status(label + ' cleared');
          },
        ],
      ]);
  }
}
function slotHint(key, m) {
  if (!m.enabled) return 'Disabled';
  if (state.materialModel === 'standard' && key === 'specularMap') return 'Phong only';
  if (state.materialModel === 'phong' && ['roughnessMap', 'metalnessMap'].includes(key))
    return 'PBR only';
  if (key === 'bumpMap' && state.maps.normalMap?.enabled && state.normalScale > 0)
    return 'Normal takes priority';
  return m.image.width + ' × ' + m.image.height;
}
function syncSlots() {
  $('count').textContent = Object.keys(state.maps).length;
  $('clearMaps').disabled = !Object.keys(state.maps).length;
  all('.slot').forEach((row) => {
    const k = row.dataset.property,
      m = state.maps[k],
      label = MAPS[k][0],
      preview = $('preview-' + k);
    row.classList.toggle('loaded', !!m);
    row.classList.toggle('off', !!m && !m.enabled);
    row.querySelector('.eye').hidden = row.querySelector('.more').hidden = $('hint-' + k).hidden = !m;
    const btn = row.querySelector('.map-main');
    btn.title = m ? 'Inspect ' + m.name : 'Load ' + label.toLowerCase() + ' map';
    btn.setAttribute('aria-label', (m ? 'Inspect ' : 'Load ') + label + ' map');
    if (!m) {
      preview.innerHTML = icon('plus');
      preview._image = null;
      return;
    }
    if (preview._image !== m.image) {
      const thumb = canvas2D(88);
      thumb.getContext('2d').drawImage(m.image, 0, 0, 88, 88);
      preview.replaceChildren(thumb);
      preview._image = m.image;
    }
    const eye = row.querySelector('.eye');
    eye.title = (m.enabled ? 'Disable ' : 'Enable ') + label;
    eye.setAttribute('aria-label', eye.title);
    eye.innerHTML = icon(m.enabled ? 'eye' : 'eye-off');
    $('hint-' + k).textContent = slotHint(k, m);
  });
}
function inspect(key) {
  const m = state.maps[key];
  openMapInspector({
    key,
    label: MAPS[key][0],
    name: m.name,
    image: m.image,
    commit(k, image, name) {
      view = 'shaded';
      setState(activateSlots({ [k]: { image, name, enabled: true } }, state));
      status('Applied to ' + MAPS[k][0]);
    },
  });
}
function buildSamples() {
  SAMPLES.forEach((s, i) => {
    const el = document.createElement('button');
    el.className = 'sample';
    el.title = 'Load ' + s.name + ' material';
    el.innerHTML =
      '<div><span class="selected">' + icon('check') + '</span></div><span>' + s.name + '</span>';
    const preview = makeSample(i, 192).map;
    el.firstElementChild.prepend(preview);
    $('samples').append(el);
    el.onclick = () =>
      task('Generating ' + s.name + '…', async () => {
        view = 'shaded';
        setState(sampleState(i, state));
        status(s.name + ' applied · Undo to restore previous maps', false, 1800);
      });
  });
}
let anchor = null;
function closeMenu(focus = false) {
  $('menu').hidden = true;
  if (anchor) anchor.setAttribute('aria-expanded', 'false');
  if (focus) anchor?.focus({ preventScroll: true });
  anchor = null;
}
function menu(btn, rows) {
  const el = $('menu');
  if (anchor === btn && !el.hidden) {
    closeMenu();
    return;
  }
  closeMenu();
  anchor = btn;
  btn.setAttribute('aria-expanded', 'true');
  el.replaceChildren();
  for (const item of rows) {
    if (!item) {
      el.append(document.createElement('hr'));
      continue;
    }
    const [symbol, label, fn, selected, disabled] = item;
    const b = document.createElement('button');
    b.innerHTML = icon(symbol);
    const t = document.createElement('span');
    t.className = 'truncate';
    t.textContent = label;
    b.append(t);
    if (selected) {
      b.className = 'active';
      b.insertAdjacentHTML('beforeend', '<div class="grow"></div>' + icon('check'));
    }
    b.disabled = !!disabled;
    b.onclick = () => {
      closeMenu(true);
      fn();
    };
    el.append(b);
  }
  el.hidden = false;
  el.style.maxHeight = innerHeight - 18 + 'px';
  const rect = btn.getBoundingClientRect();
  el.style.left = clamp(rect.left, 8, innerWidth - el.offsetWidth - 8) + 'px';
  el.style.top =
    clamp(
      rect.bottom + el.offsetHeight + 12 > innerHeight
        ? rect.top - el.offsetHeight - 5
        : rect.bottom + 5,
      8,
      innerHeight - el.offsetHeight - 8
    ) + 'px';
  el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}
function modal(title, content) {
  $('modalTitle').textContent = title;
  $('modalContent').innerHTML = content;
  $('modal').showModal();
}
const done = () => $('modal').close();
function rename() {
  modal(
    'Rename project',
    '<input type="text" id="newName" maxlength="65" aria-label="Project name"><div class="buttons"><button class="primary" id="nameOk">Rename</button></div>'
  );
  $('newName').value = state.title;
  $('newName').select();
  bind('nameOk', () => {
    const title = $('newName').value.trim();
    if (title) {
      update({ title });
      done();
    }
  });
  $('newName').onkeydown = (e) => {
    if (e.key === 'Enter') $('nameOk').click();
  };
}
function fresh(reset) {
  const next = reset ? sampleState(0, blank()) : blank();
  view = 'shaded';
  pinned = null;
  compare = false;
  splitAt(0.5);
  setState(next);
  fit(true);
  status(reset ? 'Defaults restored · Undo to recover edits' : 'New blank material');
}
function help() {
  modal(
    'Texture Map Tester Pro · 3.0',
    '<p><strong>Start with a preset</strong> or drop a mesh and a set of maps into the viewer. A general image import removes bundled sample maps. Drop on one slot to replace just that map. Names such as _normal, _roughness, _metallic, _ao, _disp and _ORM select slots automatically.</p>' +
      '<p><strong>Inspect a map</strong> by clicking its thumbnail. View RGB or alpha, check tiling, derive a normal map, or apply a channel to a new slot. Scalar maps use linear values. Normal takes priority over bump. Use Phong for specular, Standard for metalness and roughness.</p>' +
      '<p><strong>Model import</strong> supports OBJ and embedded, uncompressed static GLB geometry. Materials and animation are ignored. Use a UV projection if your mesh lacks coordinates. Displacement needs a dense mesh.</p>' +
      '<p><strong>Compare</strong> starts with a clay reference. Pin a material, edit it or choose another preset, then drag the divider. Unpin to return to clay.</p>' +
      '<p><strong>Save a project ZIP</strong> to keep files, maps and the camera. Automatic local settings exclude imported file data. The comparison, history and current shading preview are session-only.</p>' +
      '<p><strong>Keyboard</strong> &nbsp; Space rotates, W wireframe, G grid, A axes, F frame, R reset camera, C compare, P PNG, H focus mode, Esc exit, Ctrl Z undo and Ctrl Shift Z redo.</p>'
  );
}
function exportDialog() {
  modal(
    'Export image',
    '<div class="field"><label for="resolution">Long edge</label><span class="selectWrap"><select id="resolution"><option value="0">Viewport resolution</option><option>1024</option><option selected>2048</option><option>4096</option></select></span></div><label><input id="transparent" type="checkbox"> Transparent background, hide floor and guides</label><p class="note">The PNG uses the current camera and shading mode. Turn off Compare to export a single material.</p><div class="buttons"><button id="savePNG" class="primary">Export PNG</button></div>'
  );
  bind('savePNG', () => {
    const size = Number($('resolution').value),
      transparent = $('transparent').checked;
    done();
    task('Rendering…', () => screenshot(size, transparent));
  });
}
function packDialog() {
  modal(
    'Pack ORM maps',
    '<p>Combine ambient occlusion (red), roughness (green) and metalness (blue) in one PNG.</p><p class="note">The first enabled map in that order sets the resolution. The other maps are resized to match. Existing channels are used directly. Missing channels use white for occlusion or the current roughness and metalness settings.</p><p class="note">Drop a file ending in _ORM.png onto the viewer to unpack it.</p><div class="buttons"><button id="doPack" class="primary">Download ORM</button></div>'
  );
  bind('doPack', () => {
    done();
    task('Packing maps…', packORM);
  });
}
function exportGLB() {
  if (state.materialModel !== 'standard') {
    status('Choose Standard (PBR) in Material to export GLB.', true);
    return;
  }
  modal(
    'Export textured GLB',
    '<p>Save the current mesh with a Standard material, embedded maps and the current UV transform. The model uses the preview scale and its resting orientation.</p>' +
      '<p class="note">Bump and displacement are omitted. Convert height to normal in the map inspector for surface detail. Lighting, guides and camera stay in the viewer.</p>' +
      '<div class="buttons"><button class="primary" id="glbOut">Export GLB</button></div>'
  );
  bind('glbOut', () => {
    done();
    task('Building textured mesh…', async () => {
      const name = fileStem(state.title);
      const result = await exportPortableGLB(root, state);
      download(new Blob([result.bytes], { type: 'model/gltf-binary' }), name + '.glb');
      status('GLB exported. ' + result.notes.join(' '), false, 6000);
    });
  });
}
function saveZIP() {
  task('Packaging project…', saveProject);
}
function projectMenu(el) {
  menu(el, [
    ['file-pen-line', 'Rename project', rename],
    ['file-plus-2', 'New blank material', () => fresh(false)],
    ['folder-open', 'Open files…', () => $('files').click()],
    ['save', 'Save project ZIP', saveZIP],
    null,
    ['circle-help', 'Help & shortcuts', help],
  ]);
}
function splitAt(value) {
  split = clamp(value, 0.05, 0.95);
  $('splitLine').style.left = 100 * split + '%';
  $('dragCompare').setAttribute('aria-valuenow', Math.round(100 * split));
  requestDraw();
}
function actions() {
  bind('undo', () => historyStep(false));
  bind('redo', () => historyStep(true));
  bind('projectBtn', (e) => projectMenu(e.currentTarget));
  bind('closeModal', done);
  bind('helpBtn', help);
  bind('importBtn', () => $('files').click());
  bind('exportBtn', (e) =>
    menu(e.currentTarget, [
      ['camera', 'Export PNG…', exportDialog, false, !renderer],
      ['box', 'Textured GLB…', exportGLB, false, !renderer],
      ['file-archive', 'Save project ZIP', saveZIP],
      ['layers-2', 'Pack ORM maps…', packDialog],
      null,
      ['file-pen-line', 'Rename project', rename],
      ['file-plus-2', 'New blank material', () => fresh(false)],
      ['circle-help', 'Help & shortcuts', help],
    ])
  );
  bind('packBtn', packDialog);
  bind('dropZone', () => $('files').click());
  bind('shapeBtn', (e) =>
    menu(e.currentTarget, [
      ...Object.entries(SHAPES)
        .filter(([key]) => key !== 'custom' || state.asset)
        .map(([k, v], i) => [
          SHAPE_ICONS[i],
          k === 'custom' ? state.asset.file.name : v,
          () => setField('objectType', k),
          state.objectType === k,
        ]),
      null,
      ['upload', 'Load OBJ or GLB…', () => $('objInput').click()],
    ])
  );
  bind('viewBtn', (e) =>
    menu(e.currentTarget, [
      ...Object.entries(VIEWS).map(([k, v], i) => [
        ['blend', 'circle', 'grid-2x2', 'orbit'][i],
        v,
        () => {
          view = k;
          syncViews();
        },
        view === k,
      ]),
      null,
      ...Object.keys(state.maps).map((k) => [
        'image',
        MAPS[k][0],
        () => {
          view = k;
          syncViews();
        },
        view === k,
      ]),
    ])
  );
  bind('compareBtn', () => {
    compare = !compare;
    syncViews();
  });
  bind('pinBtn', () => {
    pinned = pinned ? null : state;
    if (pinned) status('Reference pinned. Edit the material, then choose Compare.');
    else status('Reference cleared. Compare now uses clay.');
    syncViews();
  });
  const handle = $('dragCompare');
  handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (e) => {
    if (handle.hasPointerCapture(e.pointerId)) {
      const r = $('viewport').getBoundingClientRect();
      splitAt((e.clientX - r.left) / r.width);
    }
  };
  handle.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      splitAt(split + (e.key === 'ArrowLeft' ? -0.02 : 0.02));
    }
  };
  for (const [id, k] of [
    ['wireframeBtn', 'wireframe'],
    ['gridBtn', 'showGrid'],
    ['axesBtn', 'showAxes'],
    ['autoRotateBtn', 'autoRotate'],
  ])
    bind(id, () => setField(k, !state[k]));
  bind('fitBtn', () => fit(false));
  bind('resetCameraBtn', () => fit(true));
  bind('screenshotBtn', () => task('Rendering…', () => screenshot()));
  bind('togglePanelBtn', () => {
    document.body.classList.toggle('focus');
    syncFocus();
  });
  bind('resetAllBtn', () => fresh(true));
  bind('clearMaps', () => {
    update({ maps: {}, preset: -1 });
    status('All maps cleared · Undo to recover');
  });
  bind('materialTab', () => page('material'));
  bind('sceneTab', () => page('scene'));
  all('#mobile button').forEach((b) => (b.onclick = () => page(b.dataset.page)));
  all('.ax').forEach(
    (b) =>
      (b.onclick = () => {
        const i = Number(b.dataset.axis),
          v = vector().setComponent(i, 1);
        if (camera.position.clone().sub(controls.target).normalize().dot(v) > 0.998) v.negate();
        cameraView(v);
      })
  );
  bind('fold', () => {
    $('fold').setAttribute('aria-expanded', $('fold').getAttribute('aria-expanded') === 'false');
  });
  for (const id of ['files', 'objInput'])
    $(id).onchange = (e) => {
      importBatch([...e.target.files]);
      e.target.value = '';
    };
  window.addEventListener('pointerdown', (e) => {
    if (!anchor?.contains(e.target) && !$('menu').contains(e.target)) closeMenu();
  });
  window.addEventListener('resize', () => closeMenu());
  window.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if (anchor) {
      if (key === 'escape') {
        closeMenu(true);
        e.preventDefault();
      } else if (key === 'tab') closeMenu();
      else if (['arrowup', 'arrowdown'].includes(key)) {
        const items = all('#menu button:not(:disabled)');
        e.preventDefault();
        items[
          (items.indexOf(document.activeElement) + (key === 'arrowup' ? -1 : 1) + items.length) %
            items.length
        ].focus();
      }
      return;
    }
    if (e.target.matches('input, select, textarea, [contenteditable]')) return;
    if (key === 'escape' && document.body.classList.contains('focus')) {
      $('togglePanelBtn').click();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (['s', 'o', 'z', 'y'].includes(key)) {
        e.preventDefault();
        if (key === 's') saveZIP();
        else if (key === 'o') $('files').click();
        else historyStep(key === 'y' || e.shiftKey);
      }
      return;
    }
    if (e.altKey || e.repeat || (key === ' ' && e.target.closest('button,summary'))) return;
    const k = {
      ' ': 'autoRotateBtn',
      w: 'wireframeBtn',
      g: 'gridBtn',
      a: 'axesBtn',
      f: 'fitBtn',
      r: 'resetCameraBtn',
      c: 'compareBtn',
      p: 'screenshotBtn',
      h: 'togglePanelBtn',
      '?': 'helpBtn',
    }[key];
    if (k) {
      e.preventDefault();
      $(k).click();
    }
  });
  let timer;
  const dropOff = () => {
    $('dropping').hidden = true;
    all('.slot.over').forEach((x) => x.classList.remove('over'));
  };
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (document.querySelector('dialog[open]') || !e.dataTransfer.types.includes('Files')) return;
    const slot = e.target.closest('.slot');
    dropOff();
    if (slot) slot.classList.add('over');
    else $('dropping').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(dropOff, 350);
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dropOff();
    if (document.querySelector('dialog[open]')) return;
    const files = [...e.dataTransfer.files],
      key = e.target.closest('.slot')?.dataset.property;
    importBatch(
      files,
      key && files.length === 1 && !/\.(obj|glb|zip)$/i.test(files[0].name) ? key : null
    );
  });
  window.addEventListener('paste', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const items = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (items.length) importBatch(items);
  });
}
function start() {
  all('[data-i]').forEach((n) => {
    if (n.tagName === 'I') n.outerHTML = icon(n.dataset.i);
    else n.innerHTML = icon(n.dataset.i);
  });
  all('button[title]').forEach((n) => {
    if (!n.textContent.trim()) n.setAttribute('aria-label', n.title);
  });
  $('togglePanelBtn').title = 'Focus mode (H or Esc)';
  $('togglePanelBtn').setAttribute('aria-label', $('togglePanelBtn').title);
  buildPanel();
  buildSlots();
  buildSamples();
  actions();
  page('preview');
  splitAt(0.5);
  initScene();
  setState(loadSettings(), { record: false });
  document.documentElement.dataset.ready = 'true';
}
start();

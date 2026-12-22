// The renderer sleeps after damping settles, unless turntable mode is active.
let renderer,
  scene,
  camera,
  controls,
  root,
  spin,
  grid,
  axes,
  floor,
  shadow,
  keyLight,
  rim,
  fill,
  ambient;
let front,
  back,
  sky,
  uvGuide,
  pending = 0,
  prevTime = 0,
  viewportW = 1,
  viewportH = 1,
  activeAsset,
  activeShape,
  contextLost = false;
const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const radians = THREE.MathUtils.degToRad;
const freshLayer = () => ({ tex: {}, material: null, signature: null });
const canvas2D = (w, h = w) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
function textureOf(image, color = false) {
  const tex = new THREE.Texture(image);
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}
function pattern(guide) {
  const c = canvas2D(512),
    g = c.getContext('2d');
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      g.fillStyle = guide ? ((x + y) % 2 ? '#28384d' : '#869cb7') : (x + y) % 2 ? '#bdc1c8' : '#e3e5ea';
      g.fillRect(64 * x, 64 * y, 64, 64);
      if (guide) {
        g.fillStyle = (x + y) % 2 ? '#ffd052' : '#182332';
        g.font = 'bold 23px sans-serif';
        g.fillText(String.fromCharCode(65 + y) + (x + 1), 64 * x + 15, 64 * y + 42);
        g.fillRect(64 * x + 5, 64 * y + 5, 17, 3);
        g.fillRect(64 * x + 5, 64 * y + 5, 3, 16);
      }
    }
  return textureOf(c, true);
}
function studioEnvironment() {
  // Real, prefiltered rectangular reflections, generated entirely on device.
  const studio = new THREE.Scene(),
    cards = [];
  studio.background = new THREE.Color(0.105, 0.115, 0.13);
  function card(x, y, z, w, h, power, tint) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(tint).multiplyScalar(power),
      side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    plane.position.set(x, y, z);
    plane.lookAt(0, 0, 0);
    studio.add(plane);
    cards.push(plane);
  }
  card(-4, 6, 3, 5, 3, 4.6, '#fff5e6');
  card(1, 4, -6, 8, 2, 4.3, '#e6f1ff');
  card(6, 2, 1, 1.5, 6, 2.7, '#f2f6ff');
  card(-5, 0.5, -4, 1.5, 5, 3, '#dae7ff');
  card(1, 7, 0, 5, 4, 2, '#ffffff');
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(studio, 0.018, 0.1, 40);
  generator.dispose();
  cards.forEach((p) => {
    p.geometry.dispose();
    p.material.dispose();
  });
  return environment;
}
function backdrop(hex) {
  const c = sky.image,
    g = c.getContext('2d');
  const grad = g.createRadialGradient(260, 208, 10, 256, 215, 355);
  for (const [stop, n] of [
    [0, 1.25],
    [0.65, 0.95],
    [1, 0.66],
  ]) {
    grad.addColorStop(stop, new THREE.Color(hex).multiplyScalar(n * n).getStyle());
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  sky.needsUpdate = true;
}
function floorGrid() {
  const g = new THREE.PlaneGeometry(48, 48),
    m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      extensions: { derivatives: true },
      vertexShader:
        'varying vec2 pt; void main(){pt=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 pt;
    void main(){
      vec2 p=pt*2.4;
      vec2 px=max(fwidth(p),vec2(0.0001));
      vec2 d=abs(fract(p-0.5)-0.5)/px;
      float a=1.-smoothstep(0.,.85,min(d.x,d.y));
      a*=(1.-smoothstep(1.1,6.8,length(pt)))*(1.-smoothstep(.15,.7,max(px.x,px.y)));
      gl_FragColor=vec4(.76,.79,.88,.24*a);
    }`,
    });
  const o = new THREE.Mesh(g, m);
  o.rotation.x = -Math.PI / 2;
  o.position.y = -1.262;
  return o;
}
function initScene() {
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch {
    renderer = null;
    $('noGL').hidden = false;
    $('mode').classList.add('fail');
    $('rendererName').textContent = '2D mode';
    $('gizmo').hidden = true;
    return;
  }
  $('rendererName').textContent = renderer.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL';
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute(
    'aria-label',
    'Orbit preview. Drag to rotate, scroll to zoom or right-drag to pan.'
  );
  $('container').appendChild(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, 1, 0.02, 160);
  camera.position.set(2, 1.6, 5);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 0.28;
  controls.maxDistance = 65;
  controls.addEventListener('change', requestDraw);
  canvas.addEventListener('dblclick', () => fit(true));
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    status('Graphics context lost. Waiting to restore…', true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    scene.environment = studioEnvironment().texture;
    requestDraw();
    status('Graphics restored');
  });
  spin = new THREE.Group();
  scene.add(spin);
  sky = textureOf(canvas2D(512), true);
  scene.background = sky;
  scene.environment = studioEnvironment().texture;
  ambient = new THREE.AmbientLight();
  keyLight = new THREE.DirectionalLight();
  fill = new THREE.DirectionalLight();
  rim = new THREE.DirectionalLight();
  keyLight.castShadow = true;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.mapSize.set(1024, 1024);
  fill.position.set(4, 1, 1.5);
  rim.position.set(0, 4, -5);
  scene.add(keyLight, rim, fill, ambient);
  grid = floorGrid();
  axes = new THREE.AxesHelper(2.2);
  const checker = pattern(false);
  checker.repeat.set(8, 8);
  floor = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.MeshStandardMaterial({ map: checker, roughness: 0.92 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.27;
  floor.receiveShadow = true;
  const disc = canvas2D(256),
    ctx = disc.getContext('2d'),
    grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,.89)');
  grad.addColorStop(0.32, 'rgba(0,0,0,.57)');
  grad.addColorStop(0.72, 'rgba(0,0,0,.14)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.35, 2.85),
    new THREE.MeshBasicMaterial({ map: textureOf(disc), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.1, -1.25, 0.04);
  shadow.renderOrder = 2;
  scene.add(grid, axes, floor, shadow);
  uvGuide = pattern(true);
  front = freshLayer();
  back = freshLayer();
  new ResizeObserver(resizeStage).observe($('container'));
  resizeStage();
}
function resizeStage() {
  const w = $('container').clientWidth,
    h = $('container').clientHeight;
  if (!renderer || !w || !h) return;
  const last = fitDistance();
  viewportW = w;
  viewportH = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (root)
    camera.position
      .sub(controls.target)
      .multiplyScalar(fitDistance() / last)
      .add(controls.target);
  controls.update();
  requestDraw();
}
function makePrimitive(type) {
  let g;
  switch (type) {
    case 'sphere':
      g = new THREE.SphereGeometry(1.2, 160, 96);
      break;
    case 'cylinder':
      g = new THREE.CylinderGeometry(0.98, 0.98, 2.36, 112, 64);
      break;
    case 'cone':
      g = new THREE.ConeGeometry(1.18, 2.4, 112, 64);
      break;
    case 'torus':
      g = new THREE.TorusGeometry(0.86, 0.36, 64, 144);
      break;
    case 'knot':
      g = new THREE.TorusKnotGeometry(0.74, 0.255, 256, 48);
      break;
    case 'plane':
      g = new THREE.PlaneGeometry(2.4, 2.4, 192, 192);
      break;
    default:
      g = new THREE.BoxGeometry(2.12, 2.12, 2.12, 56, 56, 56);
  }
  g.setAttribute('uv1', g.getAttribute('uv'));
  const mesh = new THREE.Mesh(g, null);
  mesh.userData = { triangles: (g.index?.count || g.attributes.position.count) / 3, uvStatus: 'ok' };
  return mesh;
}
function swapModel() {
  if (root) {
    spin.remove(root);
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material = null;
      }
    });
  }
  activeShape = state.objectType;
  activeAsset = activeShape === 'custom' ? state.asset : null;
  root = activeAsset ? activeAsset.root : makePrimitive(activeShape);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
      o.frustumCulled = false;
    }
  });
  spin.add(root);
  fit(true);
}
function fitDistance() {
  const radius =
    {
      sphere: 1.23,
      cube: 1.63,
      cylinder: 1.44,
      cone: 1.44,
      torus: 1.25,
      knot: 1.4,
      plane: 1.39,
      custom: 1.72,
    }[activeShape] || 1.38;
  const visibleH = Math.max(0.42, Math.min(0.716, 1 - 178 / viewportH));
  const angle = Math.atan(Math.tan(radians(17)) * Math.min(visibleH, (viewportW / viewportH) * 0.82));
  return radius / Math.sin(angle);
}
function cameraView(dir) {
  controls.target.set(0, 0, 0);
  camera.position.copy(dir.normalize().multiplyScalar(fitDistance()));
  controls.update();
  requestDraw();
}
function fit(reset = false) {
  if (!renderer) return;
  let dir = camera.position.clone().sub(controls.target);
  if (reset) {
    spin.rotation.set(0, 0, 0);
    dir =
      activeShape === 'plane'
        ? vector(0, 0.02, 1)
        : activeShape === 'torus'
          ? vector(0.4, 0.24, 1)
          : vector(0.48, 0.38, 1);
  }
  cameraView(dir);
}
function clearLayer(layer) {
  Object.values(layer.tex).forEach((t) => t.dispose());
  layer.tex = {};
  layer.material?.dispose();
  layer.material = null;
  layer.signature = null;
}
function syncLayer(layer, s, mode) {
  const standard = s.materialModel === 'standard';
  const entries = Object.entries(s.maps).filter(([k, m]) => {
    if (mode !== 'shaded') return mode === k;
    return (
      m.enabled &&
      !(standard && k === 'specularMap') &&
      !(!standard && ['metalnessMap', 'roughnessMap'].includes(k)) &&
      !(k === 'bumpMap' && s.maps.normalMap?.enabled && s.normalScale > 0) &&
      !(k === 'normalMap' && s.normalScale === 0)
    );
  });
  const keys = entries.map(([k]) => k).sort();
  for (const k of Object.keys(layer.tex)) {
    if (!keys.includes(k) || layer.tex[k].image !== s.maps[k].image) {
      layer.tex[k].dispose();
      delete layer.tex[k];
    }
  }
  const transform = (tex) => {
    tex.center.set(0.5, 0.5);
    tex.rotation = radians(s.rotation);
    tex.repeat.set(s.textureRepeat, s.repeatY);
    tex.offset.set(s.offsetX, s.offsetY);
  };
  for (const [k, m] of entries) {
    if (!layer.tex[k])
      layer.tex[k] = textureOf(m.image, mode !== 'shaded' || k === 'map' || k === 'emissiveMap');
    const tex = layer.tex[k];
    const color = mode !== 'shaded' || k === 'map' || k === 'emissiveMap';
    const cs = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (tex.colorSpace !== cs) {
      tex.colorSpace = cs;
      tex.needsUpdate = true;
    }
    transform(tex);
  }
  const signature = [mode, standard, ...keys, s.opacity < 1, s.wireframe].join('|');
  if (signature !== layer.signature) {
    layer.material?.dispose();
    layer.signature = signature;
    let mat;
    if (mode === 'shaded')
      mat = standard ? new THREE.MeshStandardMaterial() : new THREE.MeshPhongMaterial();
    else if (mode === 'clay') mat = new THREE.MeshStandardMaterial({ color: 0xbabcc2, roughness: 0.55 });
    else if (mode === 'normals') mat = new THREE.MeshNormalMaterial();
    else mat = new THREE.MeshBasicMaterial();
    mat.side = THREE.DoubleSide;
    mat.wireframe = s.wireframe;
    layer.material = mat;
  }
  const material = layer.material;
  if (mode === 'shaded') {
    Object.assign(material, layer.tex);
    material.color.set(s.baseColor);
    material.transparent = s.opacity < 1 || !!layer.tex.alphaMap;
    material.opacity = s.opacity;
    material.depthWrite = !material.transparent;
    material.emissive.set(layer.tex.emissiveMap ? 0xffffff : 0);
    material.emissiveIntensity = s.emissiveIntensity;
    material.aoMapIntensity = s.aoMapIntensity;
    material.bumpScale = s.bumpScale;
    material.normalScale.set(s.normalScale, s.normalScale * (s.flipNormal ? -1 : 1));
    material.displacementScale = s.displacementScale;
    if (standard) {
      material.roughness = s.roughness;
      material.metalness = s.metalness;
      material.envMapIntensity = state.reflections;
    } else {
      material.shininess = 4 + 116 * (1 - s.roughness);
      material.specular.set(0xffffff);
    }
  } else if (mode === 'uv') {
    transform(uvGuide);
    material.map = uvGuide;
  } else if (layer.tex[mode]) material.map = layer.tex[mode];
}
function applyMaterial(mat) {
  root.traverse((o) => {
    if (o.isMesh) o.material = mat;
  });
}
function syncScene(prev) {
  if (!renderer) return;
  if (
    activeShape !== state.objectType ||
    activeAsset !== (state.objectType === 'custom' ? state.asset : null)
  )
    swapModel();
  if (activeAsset) projectUV(root, state.projection);
  const desc = root.userData;
  $('triangles').textContent = desc.triangles.toLocaleString('en-GB') + ' tris';
  const uvIssue = activeAsset && state.projection === 'original' && desc.uvStatus !== 'ok';
  $('uv').textContent = uvIssue
    ? 'Check UVs'
    : activeAsset && state.projection !== 'original'
      ? 'Projected UVs'
      : 'UVs ready';
  $('warning').hidden = !uvIssue;
  if (uvIssue)
    $('warning').textContent =
      (desc.uvStatus === 'missing' ? 'No' : 'Partial') + ' UVs. Choose a projection in Texture mapping.';
  if (prev?.backgroundColor !== state.backgroundColor) backdrop(state.backgroundColor);
  const [, , rimPower, fillPower, , rimColor, fillColor] = ENV[state.environmentPreset];
  keyLight.intensity = state.lightIntensity;
  keyLight.color.set(state.lightColor);
  keyLight.position.setFromSphericalCoords(
    7,
    radians(90 - state.elevation),
    radians(state.azimuth + 24)
  );
  keyLight.castShadow = state.showFloor && state.showShadow;
  ambient.intensity = state.ambientIntensity;
  rim.intensity = rimPower;
  rim.color.set(rimColor);
  fill.intensity = fillPower;
  fill.color.set(fillColor);
  grid.visible = state.showGrid;
  axes.visible = state.showAxes;
  floor.visible = state.showFloor;
  shadow.visible = state.showShadow && !state.showFloor;
  shadow.material.opacity = state.opacity;
  $('gizmo').hidden = !state.showGizmo;
  syncLayer(front, state, view);
  if (compare) syncLayer(back, pinned || state, pinned ? 'shaded' : 'clay');
  else if (back.material) clearLayer(back);
  applyMaterial(front.material);
  requestDraw();
}
function updateGizmo() {
  if (!state.showGizmo) return;
  const rot = camera.quaternion.clone().invert();
  const colors = ['#fa7779', '#81d69d', '#78aaf7'];
  let lines = '';
  all('.ax').forEach((btn, i) => {
    const axis = vector().setComponent(i, 1).applyQuaternion(rot).multiplyScalar(31);
    const x = 42 + axis.x,
      y = 42 - axis.y;
    btn.style.cssText =
      'left:' + x + 'px;top:' + y + 'px;background:' + colors[i] + ';z-index:' + (axis.z > 0 ? 2 : 1);
    lines +=
      '<path d="M42 42 L' +
      x +
      ' ' +
      y +
      '" stroke="' +
      colors[i] +
      '" stroke-width="1.6"/><path d="M42 42 L' +
      (84 - x) +
      ' ' +
      (84 - y) +
      '" stroke="' +
      colors[i] +
      '" opacity=".36" stroke-width="1.2"/><circle cx="' +
      (84 - x) +
      '" cy="' +
      (84 - y) +
      '" r="3.5" fill="' +
      colors[i] +
      '" opacity=".5"/>';
  });
  $('stems').innerHTML = lines;
}
function draw(w = viewportW, h = viewportH) {
  if (!renderer || !root || contextLost) return;
  if (compare) {
    const cut = Math.round(split * w);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, cut, h);
    applyMaterial(back.material);
    renderer.render(scene, camera);
    renderer.setScissor(cut, 0, w - cut, h);
    applyMaterial(front.material);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
  } else renderer.render(scene, camera);
}
function requestDraw() {
  if (renderer && !pending && !contextLost)
    pending = requestAnimationFrame((t) => {
      pending = 0;
      if (!state || !root || document.hidden) return;
      if (state.autoRotate && state.spinSpeed !== 0) {
        const delta = Math.min(0.06, (t - prevTime) / 1000) * 0.43 * state.spinSpeed;
        spin.rotation.y += delta;
        if (state.tumble) spin.rotation.x += delta * 0.3;
        requestDraw();
      }
      prevTime = t;
      controls.update();
      draw();
      updateGizmo();
    });
}
function cameraState() {
  return renderer
    ? {
        position: camera.position.toArray(),
        target: controls.target.toArray(),
        angle: spin.rotation.y,
        tilt: spin.rotation.x,
      }
    : null;
}
function restoreCamera(v) {
  const good = (p) =>
    Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(n) && Math.abs(n) < 160);
  if (!renderer || !good(v?.position) || !good(v.target)) return;
  if (vector(...v.position).distanceTo(vector(...v.target)) < 0.01) return;
  camera.position.fromArray(v.position);
  controls.target.fromArray(v.target);
  spin.rotation.x = Number.isFinite(v.tilt) ? v.tilt : 0;
  spin.rotation.y = Number.isFinite(v.angle) ? v.angle : 0;
  controls.update();
  requestDraw();
}
document.addEventListener('visibilitychange', requestDraw);

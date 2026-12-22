'use strict';

/*
 * Run with Node 20+ using "node --test tests/models.cjs".
 * The only package used is the same Three.js version bundled in the app.
 * The fixtures are built in memory. No browser, GPU or network is needed.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let THREE;
const requests = [];
const savedFetch = globalThis.fetch;

before(async () => {
  THREE = await import('three');
  const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  Object.assign(globalThis, { THREE, OBJLoader, GLTFLoader, self: globalThis });
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    throw new Error('Network access is disabled in the model tests.');
  };
  require('../src/models.js');
});
after(() => {
  globalThis.fetch = savedFetch;
  assert.deepEqual(requests, [], 'The importer must not fetch external resources');
});

const obj = (text) => new File([text], 'quad.obj');
const vertices = [
  'v 3 5 7',
  'v 4 5 7',
  'v 4 6 7',
  'v 3 6 7',
  'vt 0 0',
  'vt 1 0',
  'vt 1 1',
  'vt 0 1',
  '',
].join('\n');

// Indexed quad with a translation on its parent and scale on its mesh.
// The deliberately external texture must never be resolved.
function glb(edit = () => {}) {
  const bin = Buffer.alloc(92);
  [0, 0, 0, 0, 1, 0, 2, 1, 0, 2, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0].forEach((v, i) =>
    bin.writeFloatLE(v, 4 * i)
  );
  [0, 1, 2, 0, 2, 3].forEach((v, i) => bin.writeUInt16LE(v, 80 + 2 * i));
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { translation: [21, 35, 10], children: [1] },
      { mesh: 0, scale: [1, 2, 1] },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [2, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteLength: 48 },
      { buffer: 0, byteOffset: 48, byteLength: 32 },
      { buffer: 0, byteOffset: 80, byteLength: 12 },
    ],
    buffers: [{ byteLength: bin.length }],
    meshes: [{ primitives: [{ material: 0, attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2 }] }],
    images: [{ uri: 'https://example.invalid/image.png' }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }],
  };
  edit(doc, bin);
  const json = Buffer.from(JSON.stringify(doc));
  const padding = Buffer.alloc(-json.length & 3, 0x20);
  const size = json.length + padding.length;
  const header = Buffer.alloc(20);
  [0x46546c67, 2, 28 + size + bin.length, size, 0x4e4f534a].forEach((v, i) =>
    header.writeUInt32LE(v, 4 * i)
  );
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return new File([header, json, padding, binHeader, bin], 'quad.glb');
}

const valid = [
  [
    'OBJ negative indices, quad and inline comment',
    obj(vertices + 'f -4/-4 -3/-3 -2/-2 -1/-1 # face\n'),
    'ok',
    2,
  ],
  ['OBJ without UVs', obj(vertices + 'f 1 2 3 4\n'), 'missing', 2],
  ['OBJ partial UVs', obj(vertices + 'f 1/1 2/2 3/3\nf 1 3 4\n'), 'partial', 2],
  [
    'OBJ multiple groups and stray line',
    obj(vertices + 'f 1/1 2/2 3/3\no second\nf 1 3 4\nl 3 4\n'),
    'partial',
    2,
  ],
  ['GLB indexed mesh, nested transforms and ignored image', glb(), 'ok', 2],
  [
    'GLB without UVs',
    glb((d) => {
      delete d.meshes[0].primitives[0].attributes.TEXCOORD_0;
    }),
    'missing',
    2,
  ],
  [
    'GLB shared geometry in two transformed nodes',
    glb((d) => {
      d.nodes[0].children.push(2);
      d.nodes.push({ translation: [1, 0, 0], mesh: 0 });
    }),
    'ok',
    4,
  ],
];

for (const [name, file, status, triangles] of valid) {
  test(name, async () => {
    const root = await parseModel(file);
    assert.ok(root.isGroup);
    assert.equal(root.userData.uvStatus, status);
    assert.equal(root.userData.uvMode, 'original');
    assert.equal(root.userData.triangles, triangles);

    const bounds = new THREE.Box3().setFromObject(root, true);
    assert.ok(bounds.getCenter(new THREE.Vector3()).length() < 1e-5, 'Centred at pivot');
    const size = bounds.getSize(new THREE.Vector3()).toArray();
    assert.ok(Math.abs(Math.max(...size) - 2.4) < 1e-5, 'Longest axis normalized to 2.4');

    const meshes = [];
    root.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });
    assert.ok(meshes.length > 0);
    assert.ok(meshes.every((m) => m.material === meshes[0].material));
    assert.equal(meshes[0].material.map, null);
    const sources = meshes.map((m) => m.geometry);
    const originalUV = sources.map((g) => g.attributes.uv?.array.slice());
    if (status === 'missing') assert.equal(sources[0].attributes.uv, undefined);
    if (file.name.endsWith('.glb') && status === 'ok') {
      assert.ok(sources[0].index);
      assert.equal(sources[0].attributes.uv.getY(0), 0, 'GLB V axis flipped');
      assert.equal(sources[0].attributes.uv.getY(2), 1);
    }
    for (const angle of [0, 0.725, 2.65]) {
      root.rotation.y = angle;
      for (const mode of ['box', 'cylinder', 'planar']) {
        assert.equal(projectUV(root, mode), root);
        assert.equal(root.userData.uvMode, mode);
        assert.equal(root.userData.uvStatus, status, 'Projection preserves source coverage');
        for (const mesh of meshes) {
          const { position, normal, uv, uv1 } = mesh.geometry.attributes;
          assert.equal(normal.count, position.count);
          assert.equal(uv.count, position.count);
          assert.equal(uv1.count, uv.count);
          assert.ok(uv.array.every(Number.isFinite));
          assert.ok(uv1.array.every(Number.isFinite));
          assert.ok(new Set(uv.array).size > 1, 'Projection produces varying coordinates');
        }
      }
      projectUV(root, 'original');
      for (const [i, mesh] of meshes.entries()) {
        assert.equal(mesh.geometry, sources[i], 'Original geometry restored by identity');
        assert.deepEqual(mesh.geometry.attributes.uv?.array, originalUV[i], 'Original UVs unchanged');
      }
    }
    assert.throws(() => projectUV(root, 'invalid'), /Unknown UV projection/);
    assert.equal(root.userData.uvMode, 'original');
    new Set(sources).forEach((g) => g.dispose());
    meshes[0].material.dispose();
  });
}

const invalid = [
  ['OBJ without faces', obj(''), /no mesh faces/i],
  ['OBJ entirely degenerate', obj(vertices + 'f 1 1 2'), /zero area/i],
  ['OBJ bad position index', obj(vertices + 'f 1 2 42'), /invalid mesh/i],
  ['OBJ bad UV index', obj(vertices + 'f 1/1 2/3 4/8'), /invalid mesh/i],
  ['GLB truncated header', new File(['glTF'], 'broken.glb'), /invalid GLB/i],
  [
    'GLB external buffer',
    glb((d) => {
      d.buffers[0].uri = 'https://example.invalid/';
    }),
    /embedded/i,
  ],
  [
    'GLB cyclic graph',
    glb((d) => {
      d.nodes[1].children = [0];
    }),
    /scene graph/i,
  ],
  [
    'GLB oversized accessor',
    glb((d) => {
      d.accessors[0].count = 1e9;
    }),
    /invalid GLB/i,
  ],
  [
    'GLB negative byte offset',
    glb((d) => {
      d.bufferViews[1].byteOffset = -1;
    }),
    /invalid GLB/i,
  ],
  [
    'GLB out-of-range index',
    glb((_, bin) => {
      bin.writeUInt16LE(9, 80);
    }),
    /invalid mesh/i,
  ],
  [
    'GLB invalid UV data',
    glb((_, bin) => {
      bin.writeFloatLE(NaN, 48);
    }),
    /invalid mesh/i,
  ],
  [
    'GLB compressed primitive',
    glb((d) => {
      d.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: {} };
    }),
    /Draco/i,
  ],
];
for (const [name, file, expected] of invalid) {
  test('Reject ' + name, async () => {
    await assert.rejects(parseModel(file), expected);
  });
}

/* Local geometry import and reversible UV projection for Three.js r162.
 * The loader never joins the live scene. Callers own the returned group's
 * geometries and the single temporary material shared by all of its meshes.
 */
(() => {
  'use strict';
  const originals = new WeakMap();
  const check = (ok, why) => {
    if (!ok) throw new Error(why);
  };
  const uint = (n) => Number.isSafeInteger(n) && n >= 0;
  const vector = () => new THREE.Vector3();

  function readOBJ(text) {
    // Keep the OBJLoader's face triangulation and relative indexing. Strip
    // non-surface primitives so a line record cannot turn a mesh into lines.
    const source = text
      .replace(/\r\n?/g, '\n')
      .replace(/\\\n/g, ' ')
      .replace(/#[^\n]*/g, '')
      .replace(/^[ \t]*(?:l|p|mtllib|usemtl|usemap)[ \t][^\n]*/gm, '');
    check(/^[ \t]*f[ \t]/m.test(source), 'This OBJ contains no mesh faces.');
    return new OBJLoader().parse(source);
  }

  async function readGLB(bytes) {
    const bad = 'Invalid GLB. Choose an uncompressed binary glTF 2.0 mesh.';
    const view = new DataView(bytes);
    const u32 = (i) => view.getUint32(i, true);
    check(
      bytes.byteLength >= 28 &&
        u32(0) === 0x46546c67 &&
        u32(4) === 2 &&
        u32(8) === bytes.byteLength &&
        u32(16) === 0x4e4f534a,
      bad
    );
    const jsonSize = u32(12);
    const start = 28 + jsonSize;
    check(
      start <= bytes.byteLength &&
        jsonSize % 4 === 0 &&
        u32(start - 4) === 0x004e4942 &&
        start + u32(start - 8) <= bytes.byteLength,
      bad
    );
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonSize)));
    check(
      doc.asset?.version === '2.0' &&
        doc.scenes?.length &&
        doc.meshes?.length &&
        doc.nodes?.length &&
        doc.accessors?.length &&
        doc.bufferViews?.length,
      bad
    );
    check(
      doc.buffers?.length === 1 && doc.buffers[0].uri === undefined,
      'Choose a GLB with all geometry embedded in one binary buffer.'
    );
    const byteLength = doc.buffers[0].byteLength;
    check(uint(byteLength) && byteLength <= u32(start - 8), bad);
    const unsupported = 'Use a static GLB without Draco, Meshopt, skinning or GPU instancing.';

    // A geometry-only descriptor skips materials, images, lights, cameras,
    // animations and arbitrary extension data. Supply every buffer view from
    // the local BIN chunk. Block URL resolution as a second line of defence.
    const bufferViews = doc.bufferViews.map(
      ({ buffer, byteLength: length, byteOffset = 0, byteStride, extensions }) => {
        check(!extensions?.EXT_meshopt_compression, unsupported);
        check(
          buffer === 0 && uint(length) && uint(byteOffset) && byteOffset + length <= byteLength,
          bad
        );
        check(
          byteStride === undefined ||
            (uint(byteStride) && byteStride >= 4 && byteStride <= 252 && byteStride % 4 === 0),
          bad
        );
        return { buffer, byteLength: length, byteOffset, byteStride };
      }
    );
    const scene = doc.scenes[doc.scene ?? 0];
    check(Array.isArray(scene?.nodes) && scene.nodes.length, bad);
    const visited = new Set();
    function visit(index, level) {
      const node = doc.nodes[index];
      check(
        uint(index) && node && !visited.has(index) && level <= 512,
        'Invalid or excessively deep GLB scene graph.'
      );
      visited.add(index);
      check(node.skin === undefined && !node.extensions?.EXT_mesh_gpu_instancing, unsupported);
      check(node.mesh === undefined || (uint(node.mesh) && doc.meshes[node.mesh]), bad);
      for (const [key, count] of [
        ['matrix', 16],
        ['translation', 3],
        ['rotation', 4],
        ['scale', 3],
      ]) {
        const values = node[key];
        if (values !== undefined)
          check(Array.isArray(values) && values.length === count && values.every(Number.isFinite), bad);
      }
      if (node.children !== undefined) {
        check(Array.isArray(node.children), bad);
        for (const id of node.children) visit(id, level + 1);
      }
    }
    scene.nodes.forEach((id) => visit(id, 0));
    const nodes = doc.nodes.map(({ name, mesh, children, matrix, translation, rotation, scale }, i) =>
      visited.has(i) ? { name, mesh, children, matrix, translation, rotation, scale } : {}
    );
    const accessors = doc.accessors.map(
      ({ bufferView, byteOffset, count, componentType, type, normalized, min, max, sparse }) => ({
        bufferView,
        byteOffset,
        count,
        componentType,
        type,
        normalized,
        min,
        max,
        sparse,
      })
    );
    function attribute(i, type) {
      const a = accessors[i];
      check(
        uint(i) &&
          a &&
          a.type === type &&
          uint(a.count) &&
          a.count > 0 &&
          [5120, 5121, 5122, 5123, 5125, 5126].includes(a.componentType) &&
          uint(a.byteOffset ?? 0),
        bad
      );
      check(
        uint(a.bufferView) && bufferViews[a.bufferView],
        'GLB mesh needs embedded vertex and index data.'
      );
      if (type === 'SCALAR') check([5121, 5123, 5125].includes(a.componentType) && !a.normalized, bad);
      const b = bufferViews[a.bufferView];
      const width =
        (a.componentType >= 5125 ? 4 : a.componentType >= 5122 ? 2 : 1) *
        (type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : 3);
      check((a.byteOffset ?? 0) + (a.count - 1) * (b.byteStride || width) + width <= b.byteLength, bad);
      if (a.sparse) check(uint(a.sparse.count) && a.sparse.count <= a.count, bad);
      return i;
    }
    const meshes = doc.meshes.map(({ name, primitives }) => ({
      name,
      primitives: primitives.map(({ attributes, indices, mode = 4, extensions }) => {
        check(!extensions?.KHR_draco_mesh_compression, unsupported);
        check(uint(mode) && mode <= 6 && attributes, bad);
        const keep = { POSITION: attribute(attributes.POSITION, 'VEC3') };
        for (const k of ['NORMAL', 'TEXCOORD_0', 'TEXCOORD_1']) {
          if (attributes[k] !== undefined)
            keep[k] = attribute(attributes[k], k === 'NORMAL' ? 'VEC3' : 'VEC2');
        }
        if (indices !== undefined) attribute(indices, 'SCALAR');
        return { attributes: keep, indices, mode };
      }),
    }));
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(() => {
      throw new Error('External GLB resources are disabled.');
    });
    const loader = new GLTFLoader(manager);
    loader.register(() => ({
      name: 'LocalGeometry',
      loadBufferView(index) {
        const v = bufferViews[index];
        check(uint(index) && v, bad);
        const offset = start + v.byteOffset;
        return Promise.resolve(bytes.slice(offset, offset + v.byteLength));
      },
    }));
    const decoded = await loader.parseAsync(
      {
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: scene.nodes }],
        nodes,
        meshes,
        accessors,
        bufferViews,
        buffers: [{ byteLength }],
      },
      ''
    );
    return decoded.scene;
  }

  function validateGeometry(g, glb) {
    const { position: pos, normal } = g.attributes;
    const vertexCount = pos?.count;
    const count = g.index ? g.index.count : vertexCount;
    const invalid = 'Invalid mesh. Check position, normal, UV and face indices.';
    check(pos && pos.itemSize === 3 && count >= 3 && count % 3 === 0, invalid);
    if (g.index) {
      for (let i = 0; i < count; i++) {
        const n = g.index.getX(i);
        check(uint(n) && n < vertexCount, invalid);
      }
    }
    for (const attr of [pos, normal]) {
      if (!attr) continue;
      check(attr.count === vertexCount && attr.itemSize === 3, invalid);
      for (let i = 0; i < vertexCount; i++) {
        check(
          Number.isFinite(attr.getX(i)) &&
            Number.isFinite(attr.getY(i)) &&
            Number.isFinite(attr.getZ(i)),
          invalid
        );
      }
    }
    if (!normal) g.computeVertexNormals();
    for (const key of ['uv', 'uv1']) {
      const attr = g.getAttribute(key);
      if (!attr) continue;
      check(attr.count === vertexCount && attr.itemSize === 2, invalid);
      const fixed = glb && new Float32Array(vertexCount * 2);
      for (let i = 0; i < vertexCount; i++) {
        const u = attr.getX(i),
          v = attr.getY(i);
        check(Number.isFinite(u) && Number.isFinite(v), invalid);
        // glTF textures have a top-left origin. The workbench uses flipY=true.
        if (glb) {
          fixed[2 * i] = u;
          fixed[2 * i + 1] = 1 - v;
        }
      }
      if (glb) g.setAttribute(key, new THREE.BufferAttribute(fixed, 2));
    }
    const uv = g.getAttribute('uv');
    if (uv && !g.getAttribute('uv1')) g.setAttribute('uv1', uv);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    // OBJLoader inserts (0, 0) on faces with missing UVs. Count only
    // triangles with nonzero UV area. Shared indexed meshes stay indexed.
    const index = (i) => (g.index ? g.index.getX(i) : i);
    // Repeated indices are legal in a strip. Only reject the entire asset
    // when no mesh contains even one non-collinear triangle.
    const p = vector(),
      q = vector(),
      r = vector();
    let hasArea = false;
    for (let i = 0; !hasArea && i < count; i += 3) {
      p.fromBufferAttribute(pos, index(i));
      q.fromBufferAttribute(pos, index(i + 1)).sub(p);
      r.fromBufferAttribute(pos, index(i + 2)).sub(p);
      hasArea = q.cross(r).lengthSq() > 0;
    }
    let mapped = 0;
    if (uv) {
      for (let i = 0; i < count; i += 3) {
        const a = index(i),
          b = index(i + 1),
          c = index(i + 2);
        const u = uv.getX(a),
          v = uv.getY(a);
        if ((uv.getX(b) - u) * (uv.getY(c) - v) !== (uv.getX(c) - u) * (uv.getY(b) - v)) mapped++;
      }
    }
    return { mapped, triangles: count / 3, hasArea };
  }

  async function parseModel(file) {
    const glb = /\.glb$/i.test(file?.name);
    check(
      file && (glb || /\.obj$/i.test(file.name) || file.type === 'text/plain'),
      'Choose a .obj or .glb model.'
    );
    const source = glb ? await readGLB(await file.arrayBuffer()) : readOBJ(await file.text());
    const materials = new Set(),
      geometries = new Map(),
      meshes = [],
      ignore = [];
    source.traverse((o) => {
      if (o.material) for (const m of [].concat(o.material)) materials.add(m);
      if (o.isMesh) meshes.push(o);
      else if (o.geometry) ignore.push(o);
    });
    materials.forEach((m) => m.dispose());
    for (const o of ignore) {
      o.geometry.dispose();
      // Retain transforms of any mesh children of a line or point node.
      o.isLine = o.isPoints = false;
      o.geometry = o.material = undefined;
    }
    try {
      check(meshes.length, 'No triangular mesh found in this model.');
      let triangles = 0,
        mapped = 0;
      for (const mesh of meshes) {
        const g = mesh.geometry;
        if (!geometries.has(g)) geometries.set(g, validateGeometry(g, glb));
        const stats = geometries.get(g);
        triangles += stats.triangles;
        mapped += stats.mapped;
      }
      check(
        [...geometries.values()].some((g) => g.hasArea),
        'All mesh triangles have zero area.'
      );
      const bounds = new THREE.Box3().setFromObject(source, true);
      const size = bounds.getSize(vector());
      const max = Math.max(size.x, size.y, size.z);
      check(
        Number.isFinite(max) && max > 0 && Number.isFinite(2.4 / max),
        'The mesh has no usable dimensions.'
      );
      // Offsetting the child, then scaling its parent, keeps an off-centre
      // asset centred even as the workbench rotates the outer group.
      const root = new THREE.Group(),
        pivot = new THREE.Group();
      const scale = 2.4 / max;
      pivot.scale.setScalar(scale);
      pivot.position.copy(bounds.getCenter(vector())).multiplyScalar(-scale);
      pivot.add(source);
      root.add(pivot);
      const temp = new THREE.MeshStandardMaterial();
      for (const mesh of meshes) {
        mesh.material = temp;
        originals.set(mesh, mesh.geometry);
      }
      Object.assign(root.userData, {
        triangles,
        uvMode: 'original',
        uvStatus: mapped === triangles ? 'ok' : mapped ? 'partial' : 'missing',
      });
      root.updateMatrixWorld(true);
      return root;
    } catch (error) {
      new Set(meshes.map((mesh) => mesh.geometry)).forEach((g) => g.dispose());
      throw error;
    }
  }

  // Project in normalized object space. Ignore user orbit, spin and pan.
  // Box projection chooses one face per triangle to avoid interpolating
  // across projection axes. Cylinder projection unwraps the atan2 seam.
  function projectUV(root, mode) {
    check(['original', 'box', 'planar', 'cylinder'].includes(mode), 'Unknown UV projection.');
    if (root.userData.uvMode === mode) return root;
    root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert();
    const bounds = new THREE.Box3();
    const jobs = [];
    root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const source = originals.get(mesh) || mesh.geometry;
      originals.set(mesh, source);
      const transform = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      if (!source.boundingBox) source.computeBoundingBox();
      bounds.union(source.boundingBox.clone().applyMatrix4(transform));
      jobs.push({ mesh, source, transform });
    });
    const size = bounds.getSize(vector());
    const flat = size.z <= Math.min(size.x, size.y) ? 'z' : size.y <= size.x ? 'y' : 'x';
    const corners = [vector(), vector(), vector()],
      edge = vector(),
      normal = vector();
    const tempU = [0, 0, 0];
    for (const job of jobs) {
      const { source, transform } = job;
      if (mode === 'original') {
        job.geometry = source;
        continue;
      }
      const g = source.index ? source.toNonIndexed() : source.clone();
      const p = g.attributes.position;
      const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
      for (let i = 0; i < p.count; i += 3) {
        for (let k = 0; k < 3; k++) corners[k].fromBufferAttribute(p, i + k).applyMatrix4(transform);
        const [a, b, c] = corners;
        normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
        const x = Math.abs(normal.x),
          y = Math.abs(normal.y),
          z = Math.abs(normal.z);
        let axis = mode === 'planar' ? flat : x > Math.max(y, z) ? 'x' : y > z ? 'y' : 'z';
        if (mode === 'cylinder') axis = y > 0.85 ? 'y' : 'cylinder';
        const sign = mode === 'planar' || normal[axis] >= 0 ? 1 : -1;
        if (axis === 'cylinder') {
          for (let k = 0; k < 3; k++)
            tempU[k] = Math.atan2(corners[k].x, corners[k].z) / (2 * Math.PI) + 0.5;
          if (Math.max(...tempU) - Math.min(...tempU) > 0.5) {
            for (let k = 0; k < 3; k++) if (tempU[k] < 0.5) tempU[k]++;
          }
        }
        for (let k = 0; k < 3; k++) {
          const pt = corners[k];
          const u = axis === 'x' ? -pt.z : pt.x;
          const v = axis === 'y' ? -pt.z : pt.y;
          if (axis === 'cylinder') uv.setXY(i + k, tempU[k], (pt.y - bounds.min.y) / (size.y || 1));
          else uv.setXY(i + k, 0.5 + (sign * u) / 2.4, 0.5 + v / 2.4);
        }
      }
      g.setAttribute('uv', uv);
      g.setAttribute('uv1', uv);
      job.geometry = g;
    }
    const previous = new Set(jobs.map((job) => job.mesh.geometry));
    for (const { mesh, geometry } of jobs) mesh.geometry = geometry;
    // dispose() frees GPU buffers only. Source attributes remain available
    // for exact restoration, including the original index and second UV set.
    previous.forEach((g) => g.dispose());
    root.userData.uvMode = mode;
    return root;
  }

  Object.assign(globalThis, { parseModel, projectUV });
})();

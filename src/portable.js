/* Geometry and PBR only. Work on private copies so exporting never moves the
 * live model, changes a map, or captures the comparison and diagnostic views. */
(() => {
  'use strict';
  async function exportPortableGLB(root, s) {
    if (!root) throw Error('Load a mesh before exporting.');
    if (s.materialModel !== 'standard') throw Error('Choose Standard / PBR to export GLB.');
    const notes = [],
      textures = [],
      geometries = new Map();
    const get = (k) => (s.maps[k]?.enabled ? s.maps[k].image : null);
    const mat = new THREE.MeshStandardMaterial({
      name: s.title,
      color: s.baseColor,
      roughness: s.roughness,
      metalness: s.metalness,
      side: THREE.DoubleSide,
      opacity: s.opacity,
      transparent: s.opacity < 1 || !!get('alphaMap'),
    });

    // glTF uses top-left image coordinates. Leave the image pixels upright and
    // invert V after applying the exact UV matrix used by the viewport.
    const matrix = new THREE.Matrix3().setUvTransform(
      s.offsetX,
      s.offsetY,
      s.textureRepeat,
      s.repeatY,
      THREE.MathUtils.degToRad(s.rotation),
      0.5,
      0.5
    );
    function geometry(src) {
      if (geometries.has(src)) return geometries.get(src);
      const out = new THREE.BufferGeometry();
      geometries.set(src, out);
      const { position, normal, uv } = src.attributes;
      const n = position.count;
      const p = new THREE.BufferAttribute(new Float32Array(3 * n), 3);
      const normals = new THREE.BufferAttribute(new Float32Array(3 * n), 3);
      const coords = new THREE.BufferAttribute(new Float32Array(2 * n), 2);
      const texel = new THREE.Vector2(),
        direction = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        p.setXYZ(i, position.getX(i), position.getY(i), position.getZ(i));
        if (normal) {
          direction.fromBufferAttribute(normal, i).normalize();
          if (!direction.lengthSq()) direction.set(0, 1, 0);
          normals.setXYZ(i, direction.x, direction.y, direction.z);
        }
        if (uv) texel.fromBufferAttribute(uv, i);
        else texel.set(0, 0);
        texel.applyMatrix3(matrix);
        coords.setXY(i, texel.x, 1 - texel.y);
      }
      out.setAttribute('position', p);
      out.setAttribute('uv', coords);
      if (src.index) out.setIndex(src.index.clone());
      if (normal) out.setAttribute('normal', normals);
      else out.computeVertexNormals();
      // Export an explicit tangent frame on meshes with a normal map. It must
      // be computed after baking the UV transform and glTF V convention.
      if (s.normalScale > 0 && get('normalMap')) {
        if (!out.index) {
          const tmp = new Uint32Array(n);
          for (let i = 0; i < n; i++) tmp[i] = i;
          out.setIndex(new THREE.BufferAttribute(tmp, 1));
        }
        out.computeTangents();
        if (!src.index) out.setIndex(null);
        const tangent = out.attributes.tangent,
          axis = new THREE.Vector3();
        for (let i = 0; i < n; i++) {
          // Some primitives have unused pole vertices or degenerate UVs.
          axis.fromBufferAttribute(tangent, i);
          if (!(axis.lengthSq() > 0.5)) {
            direction.fromBufferAttribute(out.attributes.normal, i);
            if (Math.abs(direction.y) < 0.9) axis.set(0, 1, 0);
            else axis.set(1, 0, 0);
            axis.cross(direction).normalize();
            tangent.setXYZW(i, axis.x, axis.y, axis.z, 1);
          }
        }
      }
      return out;
    }
    function copy(node) {
      const dest = node.isMesh ? new THREE.Mesh(geometry(node.geometry), mat) : new THREE.Group();
      dest.name = node.name;
      dest.position.copy(node.position);
      dest.quaternion.copy(node.quaternion);
      dest.scale.copy(node.scale);
      for (const child of node.children) if (child.visible) dest.add(copy(child));
      return dest;
    }

    function texture(image, color = false) {
      const t = new THREE.Texture(image);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.flipY = false;
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      textures.push(t);
      return t;
    }
    // Combine only the channels sampled by MeshStandardMaterial. Use white
    // for missing channels to keep the corresponding scalar multiplier intact.
    function combine(images, blend) {
      const present = images.filter(Boolean);
      const w = Math.max(...present.map((i) => i.width)),
        h = Math.max(...present.map((i) => i.height));
      if (w * h > 67108864) throw Error('Combined texture exceeds 64 MP. Resize the source maps.');
      if (present.some((i) => i.width !== w || i.height !== h))
        notes.push('Combined maps resampled to ' + w + ' × ' + h + '.');
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const out = ctx.createImageData(w, h);
      out.data.fill(255);
      for (const [index, image] of images.entries()) {
        if (!image) continue;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(image, 0, 0, w, h);
        const src = ctx.getImageData(0, 0, w, h).data;
        blend(out.data, src, index);
      }
      ctx.putImageData(out, 0, 0);
      return c;
    }
    try {
      const model = copy(root);
      if (!geometries.size) throw Error('No visible geometry to export.');
      if (root.userData.uvStatus && root.userData.uvStatus !== 'ok' && s.projection === 'original')
        notes.push('Missing UVs. Try a projection before exporting.');
      if (get('displacementMap') && s.displacementScale) notes.push('Displacement omitted.');
      const normal = s.normalScale > 0 && get('normalMap');
      if (!normal && get('bumpMap') && s.bumpScale)
        notes.push('Bump omitted. Convert it to a normal map first.');
      const base = get('map'),
        alpha = get('alphaMap');
      if (alpha) {
        mat.map = texture(
          combine([base, alpha], (out, src, k) => {
            if (!k) out.set(src);
            else for (let j = 0; j < out.length; j += 4) out[j + 3] = (out[j + 3] * src[j + 1]) / 255;
          }),
          true
        );
      } else if (base) mat.map = texture(base, true);
      if (normal) {
        mat.normalMap = texture(
          !s.flipNormal
            ? normal
            : combine([normal], (out, src) => {
                out.set(src);
                for (let j = 1; j < out.length; j += 4) out[j] = 255 - src[j];
              })
        );
        mat.normalScale.setScalar(s.normalScale);
      }
      const ao = get('aoMap'),
        rough = get('roughnessMap'),
        metal = get('metalnessMap');
      if (ao || rough || metal) {
        const packed = texture(
          combine([ao, rough, metal], (out, src, k) => {
            const strength = k === 0 && s.aoMapIntensity > 1 ? s.aoMapIntensity : 1;
            for (let j = k; j < out.length; j += 4) out[j] = 255 + (src[j] - 255) * strength;
          })
        );
        if (rough || metal) mat.metalnessMap = mat.roughnessMap = packed;
        if (ao) {
          mat.aoMap = packed;
          mat.aoMapIntensity = Math.min(1, s.aoMapIntensity);
          if (s.aoMapIntensity > 1) notes.push('AO strength baked into the red channel.');
        }
      }
      if (get('emissiveMap')) {
        mat.emissiveMap = texture(get('emissiveMap'), true);
        mat.emissive.setScalar(Math.min(1, s.emissiveIntensity));
        mat.emissiveIntensity = Math.max(1, s.emissiveIntensity);
      }
      const exporter = new GLTFExporter();
      // r162 uses a "channel" field here. glTF uses texCoord (default 0).
      exporter.register(() => ({
        name: 'PortableUV',
        writeMaterial(_, def) {
          const mr = def.pbrMetallicRoughness.metallicRoughnessTexture;
          if (mr) {
            delete mr.channel;
            mr.texCoord = 0;
          }
        },
      }));
      const bytes = await exporter.parseAsync(model, { binary: true, onlyVisible: true });
      return { bytes, notes };
    } finally {
      geometries.forEach((g) => g.dispose());
      textures.forEach((t) => t.dispose());
      mat.dispose();
    }
  }
  globalThis.exportPortableGLB = exportPortableGLB;
})();

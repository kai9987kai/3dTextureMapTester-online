// All material maps are generated locally, including the tangent-space normals.
// The scalar roughness and metalness values multiply their respective maps.
const SAMPLES = [
  { name: 'Kiln Clay', roughness: 0.9, metalness: 0, normalScale: 1.0, displacementScale: 0.035 },
  { name: 'Lagoon', roughness: 0.82, metalness: 0, normalScale: 1.0, displacementScale: 0.035 },
  { name: 'Calacatta', roughness: 0.85, metalness: 0, normalScale: 0.72, displacementScale: 0.01 },
  { name: 'White Oak', roughness: 0.95, metalness: 0, normalScale: 0.85, displacementScale: 0.018 },
  { name: 'Verdigris', roughness: 0.95, metalness: 1, normalScale: 0.9, displacementScale: 0.03 },
  { name: 'Herringbone', roughness: 1.0, metalness: 0, normalScale: 0.8, displacementScale: 0.014 },
];

function makeSample(index, size = 1024) {
  if (!Number.isInteger(index) || !SAMPLES[index]) throw new RangeError('Unknown material');
  if (!Number.isInteger(size) || size < 1 || size > 4096) throw new RangeError('Invalid texture size');
  const count = size * size,
    height = new Float32Array(count);
  const output = {},
    images = {};
  function channel(name) {
    const canvas = (output[name] = document.createElement('canvas'));
    canvas.width = canvas.height = size;
    const pixels = (images[name] = canvas.getContext('2d').createImageData(size, size));
    return pixels.data;
  }
  const rgb = channel('map'),
    normal = channel('normalMap'),
    rough = channel('roughnessMap'),
    displacement = channel('displacementMap'),
    metal = index === 4 ? channel('metalnessMap') : null;
  const { min, max, abs, floor, sin, sqrt, PI } = Math,
    tau = 2 * PI;
  const clamp = (t) => max(0, min(1, t)),
    ease = (t) => t * t * (3 - 2 * t),
    smooth = (t) => ease(clamp(t));
  const mix = (a, b, t) => a + (b - a) * t,
    mod = (a, n) => a - n * floor(a / n);

  // The lattice wraps at each octave's own period. Warps and derivatives wrap too.
  let seed = (index + 1) * 5461;
  const lattice = new Float32Array(65536);
  for (let i = 0; i < lattice.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    lattice[i] = seed / 2147483648;
  }
  const random = (i, j) => lattice[(i * 1469 + j * 12347) & 65535];
  function noise(u, v, n, m = n) {
    const x = u * n,
      y = v * m,
      i = floor(x),
      j = floor(y),
      a = ease(x - i),
      b = ease(y - j);
    const left = mod(i, n),
      right = (left + 1) % n,
      up = mod(j, m),
      down = (up + 1) % m;
    return mix(
      mix(random(left, up), random(right, up), a),
      mix(random(left, down), random(right, down), a),
      b
    );
  }
  function layer(p, r, g, b, h, f, m = 0) {
    const k = 4 * p;
    rgb[k] = r;
    rgb[k + 1] = g;
    rgb[k + 2] = b;
    height[p] = clamp(h);
    displacement[k] = displacement[k + 1] = displacement[k + 2] = height[p] * 255;
    rough[k] = rough[k + 1] = rough[k + 2] = f * 255;
    if (metal) {
      metal[k] = metal[k + 1] = metal[k + 2] = m * 255;
      metal[k + 3] = 255;
    }
    rgb[k + 3] = rough[k + 3] = displacement[k + 3] = 255;
  }
  function glaze(p, u, v, cloud, grain, grit) {
    const a = noise(u, v, 31),
      b = noise(v, u, 27),
      c = noise(u, v, 79);
    const x = u * 9 + 0.013 * a + 0.004 * c + 0.0018 * grain;
    const y = v * (index === 0 ? 9 : 10) + 0.012 * b + 0.004 * noise(v, u, 90) + 0.0017 * grain;
    let i = floor(x),
      j = floor(y),
      dx = x - i - 0.5,
      dy = y - j - 0.5,
      edge;
    if (index === 0) {
      // A rounded square with gently bowed sides.
      const k = max(0, 0.062 - abs(abs(dx) - abs(dy)));
      edge = 0.5 - max(abs(dx), abs(dy)) - (k * k) / 0.248;
    } else {
      // A hexagonal tile is the Voronoi cell of a triangular lattice point.
      j = floor(y + 0.5);
      i = floor(x - 0.5 * (j & 1) + 0.5);
      dx = x - i - 0.5 * (j & 1);
      dy = (y - j) * 0.8660254;
      const nx = dx + (dx < 0 ? 0.5 : -0.5),
        ny = dy + (dy < 0 ? 0.8660254 : -0.8660254);
      if (nx * nx + ny * ny < dx * dx + dy * dy) {
        j += dy < 0 ? -1 : 1;
        i = floor(x - 0.5 * (j & 1) + 0.5);
        dx = nx;
        dy = ny;
      }
      edge = 0.5 - max(abs(dx), 0.5 * abs(dx) + 0.8660254 * abs(dy));
    }
    i = mod(i, 9);
    j = mod(j, index === 0 ? 9 : 10);
    const tone = random(i + 23, j + 75),
      tint = random(i + 77, j + 125);
    const clay = smooth((edge - 0.009) * 108),
      dome = smooth((edge - 0.011) * 12);
    const lip = smooth((edge - 0.031) * 23) * smooth((0.15 - edge) * 12);
    const pit = smooth((noise(u, v, 173) + grit * 0.24 - 0.82) * 7);
    const pool = cloud * 0.49 + a * 0.2 + b * 0.15 + c * 0.16;
    const shade = (0.66 + 0.34 * dome - 0.06 * lip) * (1 + 0.13 * tone + 0.16 * pool - 0.36 * pit);
    const dust = grain * 4 + grit * 5,
      grout = 43 + 18 * c + 12 * grain + 13 * grit;
    let r, g, blue;
    if (index === 0) {
      r = 203 + 18 * tint + 4 * grain;
      g = 77 + 18 * tint + 12 * tone + 14 * pool + 3 * grain;
      blue = 38 + 7 * tint + 6 * tone + 7 * pool;
    } else {
      r = 18 + 10 * tint + 7 * pool;
      g = 94 + 24 * tint + 9 * tone + 28 * pool;
      blue = 151 + 6 * tint + 6 * tone + 16 * pool;
    }
    const h =
      0.1 +
      0.4 * dome +
      0.12 * smooth((edge - 0.015) * 4) +
      0.034 * tint +
      0.033 * a +
      0.025 * b +
      0.009 * c +
      (0.006 + 0.017 * (1 - clay)) * grain +
      0.002 * grit -
      0.019 * pit;
    layer(
      p,
      mix(grout, r * shade + dust, clay),
      mix(grout * 0.83, g * shade + dust, clay),
      mix(grout * 0.79, blue * shade + dust, clay),
      h,
      mix(0.88, 0.25 + 0.045 * tone + 0.033 * c + 0.027 * grain + 0.19 * pit, clay)
    );
  }
  function marble(p, u, v, cloud, grain, grit) {
    const fleck = noise(u, v, 57),
      fine = noise(u, v, 124);
    const warp =
      0.095 * cloud +
      0.036 * noise(u, v, 8) +
      0.017 * noise(u, v, 19) +
      0.006 * fleck +
      0.002 * fine +
      0.001 * grain;
    const trunk =
      0.76 * sin(tau * (u + v + warp)) + 0.48 * noise(u + warp, v - warp, 3) + 0.22 * noise(u, v, 6);
    const d = abs(trunk),
      e = abs(trunk + 0.54 * noise(v + warp, u, 4));
    const grey = 1 / (1 + 42 * d * d),
      vein = 1 / (1 + 920 * e * e);
    const gold = smooth((0.092 - d) * 13) * smooth((0.36 + noise(u, v, 6) + fleck * 0.38) * 1.4);
    const hairline = 1 / (1 + 2900 * (trunk + 0.09 * fleck) ** 2);
    const tone =
      239 +
      cloud * 14 +
      fleck * 5 +
      grain * 3 +
      grit * 2 -
      grey * (56 + 24 * fleck) -
      vein * (61 + 50 * cloud) -
      hairline * 46;
    layer(
      p,
      mix(tone, 191 + 24 * grain, gold),
      mix(tone - 5, 132 + 21 * grain, gold),
      mix(tone - 12, 68 + 17 * grain, gold),
      0.52 - 0.04 * grey - 0.05 * vein + 0.003 * grain + 0.001 * grit,
      0.22 + 0.08 * grey + 0.05 * grain + 0.15 * gold
    );
  }
  function oak(p, u, v, cloud, grain, grit) {
    // Distorted growth rings with ray flecks and pores.
    const bend = 0.026 * noise(u, v, 3, 5) + 0.009 * noise(u, v, 5, 14) + 0.0026 * cloud;
    const ray = noise(u, v, 42, 91);
    const y = v + bend + 0.001 * ray,
      annual = sin(tau * (y * 27 + 0.38 * noise(u, y, 3, 24)));
    const grainLine = noise(u, y, 11, 272),
      pore = smooth((noise(u, y, 80, 380) + 0.27 * grain - 0.56) * 3);
    const latewood = smooth((annual - 0.42) * 1.5),
      line = sin(tau * (y * 133 + 0.25 * grainLine));
    const shade =
      cloud * 14 - 25 * latewood + 8 * line + 17 * grainLine - 36 * pore + 6 * grain + 5 * grit;
    layer(
      p,
      196 + shade * 0.8,
      141 + shade,
      84 + shade * 0.92,
      0.5 -
        0.037 * latewood +
        0.024 * line +
        0.019 * grainLine -
        0.065 * pore +
        0.007 * grain +
        0.002 * grit,
      0.54 + 0.08 * grainLine + 0.21 * pore + 0.055 * grain
    );
  }
  function copper(p, u, v, cloud, grain, grit) {
    const grainLine = noise(u, v, 6, 480),
      a = noise(u, v, 10),
      b = noise(u, v, 24),
      c = noise(u, v, 66);
    const k = cloud * 0.71 + 0.32 * a + 0.23 * b + 0.14 * c + 0.14 * grain + 0.08 * grit;
    const oxide = smooth((k + 0.06) * 6),
      rim = smooth((k + 0.16) * 8) * (1 - oxide);
    const patina = 28 * c + grain * 22 + grit * 14 + 17 * b + 26 * cloud;
    const shine = 0.9 + 0.11 * grainLine + 0.072 * grain + 0.045 * grit + 0.15 * b - 0.36 * rim;
    layer(
      p,
      mix(201 * shine, 46 + patina * 0.7, oxide),
      mix(107 * shine, 126 + patina, oxide),
      mix(61 * shine, 112 + patina, oxide),
      0.5 + 0.104 * oxide + 0.037 * rim + 0.022 * c + 0.012 * grain + 0.006 * grit + 0.004 * grainLine,
      mix(0.34 + 0.09 * grainLine, 0.82, oxide) + 0.08 * grain,
      1 - 0.97 * oxide
    );
  }
  function twill(p, u, v, cloud, grain, grit) {
    const x = u * 96 + 0.055 * noise(u, v, 34),
      y = v * 96 + 0.06 * noise(v, u, 36);
    const i = floor(x),
      j = floor(y),
      a = x - i,
      b = y - j,
      slant = i & 8 ? 1 : -1;
    const stripe = mod(j + slant * i, 4);
    const vertical = stripe < 2,
      t = vertical ? a : b;
    const thread = sin(PI * t),
      twist = sin(tau * (t * 3 + (vertical ? y : x) * 0.6875));
    const shade =
      (0.55 + thread * 0.44) * (0.98 + 0.09 * grain + 0.05 * twist + 0.06 * grit + 0.07 * cloud);
    const warm = vertical ? 0.08 + 0.05 * random(mod(i, 96), 1) : 0.84 + 0.085 * random(mod(j, 96), 1);
    layer(
      p,
      (58 + 146 * warm) * shade,
      (94 + 105 * warm) * shade,
      (80 + 92 * warm) * shade,
      0.31 + 0.24 * thread + 0.025 * twist + 0.008 * grain + 0.004 * grit,
      0.94 - 0.07 * thread + 0.025 * grain
    );
  }
  const build = [glaze, glaze, marble, oak, copper, twill][index];
  for (let y = 0, p = 0; y < size; y++)
    for (let x = 0; x < size; x++, p++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size;
      const cloud = noise(u, v, 4) * 0.68 + noise(u, v, 12) * 0.32;
      build(p, u, v, cloud, noise(u, v, 221), random(x, y));
    }
  // Central differences are in UV units. Canvas y increases downwards, so
  // the OpenGL tangent-space green channel has the opposite sign from red.
  const slope = size * [0.008, 0.008, 0.003, 0.003, 0.004, 0.002][index];
  for (let y = 0, p = 0; y < size; y++)
    for (let x = 0; x < size; x++, p++) {
      const dx =
        (height[p + (x === 0 ? size : 0) - 1] - height[p + (x === size - 1 ? -size : 0) + 1]) * slope;
      const dy =
        (height[p + (y === size - 1 ? -count : 0) + size] - height[p + (y === 0 ? count : 0) - size]) *
        slope;
      const s = 127.5 / sqrt(dx * dx + dy * dy + 1),
        k = p * 4;
      normal[k] = 127.5 + dx * s;
      normal[k + 1] = 127.5 + dy * s;
      normal[k + 2] = 127.5 + s;
      normal[k + 3] = 255;
    }
  for (const name of Object.keys(output)) output[name].getContext('2d').putImageData(images[name], 0, 0);
  return output;
}

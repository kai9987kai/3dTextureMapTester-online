/* Map inspection and conversion. All input and output stays in the browser. */
(() => {
  'use strict';
  const slots = {
    map: 'Base colour',
    normalMap: 'Normal',
    roughnessMap: 'Roughness',
    metalnessMap: 'Metalness',
    displacementMap: 'Displacement',
    bumpMap: 'Bump',
    alphaMap: 'Opacity',
    specularMap: 'Specular',
    aoMap: 'Ambient occlusion',
    emissiveMap: 'Emissive',
  };

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // A small overlap above and below each strip avoids discontinuities between strips.
  // For a tangent-space normal, texture V runs upwards and canvas Y runs downwards.
  function converter(
    source,
    width,
    height,
    { channel, operation, strength, flip },
    scaleX = 1,
    scaleY = 1
  ) {
    const result = canvas(width, height);
    const dst = result.getContext('2d', { willReadFrequently: true });
    const normal = operation === 'normal';
    const direct = channel === 'original' && operation === 'extract';
    const lines = Math.max(1, Math.floor(524288 / width));
    const strip = direct ? null : canvas(width, Math.min(lines, height) + 2);
    const input = strip?.getContext('2d', { willReadFrequently: true });
    const component = ['r', 'g', 'b', 'a'].indexOf(channel);

    function render(y) {
      const h = Math.min(lines, height - y);
      if (direct) {
        dst.drawImage(source, 0, y, width, h, 0, y, width, h);
        return;
      }
      input.clearRect(0, 0, width, h + 2);
      input.drawImage(source, 0, y, width, h, 0, 1, width, h);
      if (normal) {
        input.drawImage(source, 0, (y + height - 1) % height, width, 1, 0, 0, width, 1);
        input.drawImage(source, 0, (y + h) % height, width, 1, 0, h + 1, width, 1);
      }
      const pixels = input.getImageData(0, 0, width, h + 2).data;
      const out = dst.createImageData(width, h);
      const bytes = out.data;
      const sample = (i) =>
        component === -1
          ? 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
          : pixels[i + component];

      if (normal) {
        const heights = new Float32Array(width * (h + 2));
        for (let i = 0; i < heights.length; i++) heights[i] = sample(i * 4);
        const sx = (-strength * scaleX) / 510;
        const sy = (strength * scaleY * (flip ? -1 : 1)) / 510;
        for (let row = 0, j = 0; row < h; row++) {
          for (let x = 0; x < width; x++, j += 4) {
            const i = (row + 1) * width + x;
            const left = i + (x === 0 ? width - 1 : -1);
            const right = i + (x === width - 1 ? 1 - width : 1);
            const dx = (heights[right] - heights[left]) * sx;
            const dy = (heights[i + width] - heights[i - width]) * sy;
            const k = 127.5 / Math.hypot(dx, dy, 1);
            bytes[j] = 127.5 + dx * k;
            bytes[j + 1] = 127.5 + dy * k;
            bytes[j + 2] = 127.5 + k;
            bytes[j + 3] = 255;
          }
        }
      } else if (channel === 'original') {
        for (let j = 0, i = 4 * width; j < bytes.length; j += 4, i += 4) {
          bytes[j] = 255 - pixels[i];
          bytes[j + 1] = 255 - pixels[i + 1];
          bytes[j + 2] = 255 - pixels[i + 2];
          bytes[j + 3] = pixels[i + 3];
        }
      } else {
        for (let j = 0, i = 4 * width; j < bytes.length; j += 4, i += 4) {
          const v = sample(i);
          bytes[j] = bytes[j + 1] = bytes[j + 2] = operation === 'invert' ? 255 - v : v;
          bytes[j + 3] = 255;
        }
      }
      dst.putImageData(out, 0, y);
    }
    return { result, lines, render };
  }

  async function downloadPNG(result, filename) {
    const blob = await new Promise((resolve) => result.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG export failed. Try a smaller image.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  window.openMapInspector = function openMapInspector({ key, label, name, image, commit, close }) {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const shrink = Math.min(1, 1024 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * shrink));
    const h = Math.max(1, Math.round(height * shrink));
    const source = canvas(w, h);
    const sourceCtx = source.getContext('2d', { willReadFrequently: true });
    sourceCtx.imageSmoothingQuality = 'high';
    sourceCtx.drawImage(image, 0, 0, w, h);

    const modal = document.createElement('dialog');
    modal.className = 'inspector-modal';
    modal.setAttribute('aria-labelledby', 'inspector-title');
    modal.innerHTML = `
      <div class="inspector-head">
        <div class="inspector-heading">
          <h2 id="inspector-title">Map inspector</h2>
          <div class="inspector-subtitle"></div>
        </div>
        <button type="button" class="inspector-save-source" title="Download original map as PNG">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
          <span>Original PNG</span>
        </button>
        <button type="button" class="inspector-close" title="Close inspector" aria-label="Close inspector" autofocus>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>
        </button>
      </div>
      <div class="inspector-layout">
        <div class="inspector-view">
          <div class="inspector-viewbar">
            <div class="inspector-group inspector-tiles" role="group" aria-label="Preview repetitions">
              <button type="button" data-tile="1" aria-pressed="true">Single</button>
              <button type="button" data-tile="2" aria-pressed="false">2 × 2</button>
              <button type="button" data-tile="3" aria-pressed="false">3 × 3</button>
            </div>
            <button type="button" aria-pressed="false" class="inspector-guides" hidden>Show seams</button>
          </div>
          <div class="inspector-stage">
            <div class="inspector-image">
              <canvas aria-label="Map preview"></canvas>
              <div class="inspector-overlay" hidden></div>
            </div>
          </div>
          <div class="inspector-sampling">
            <span class="inspector-swatch" hidden></span><span class="inspector-probe"></span>
          </div>
        </div>
        <div class="inspector-tools">
          <div>
            <span class="inspector-caption">Input channel</span>
            <div class="inspector-group inspector-channels" role="group" aria-label="Input channel">
              <button type="button" data-channel="original" aria-pressed="true">RGB</button>
              <button type="button" data-channel="r" aria-label="Red" aria-pressed="false">R</button>
              <button type="button" data-channel="g" aria-label="Green" aria-pressed="false">G</button>
              <button type="button" data-channel="b" aria-label="Blue" aria-pressed="false">B</button>
              <button type="button" data-channel="a" aria-label="Alpha" aria-pressed="false">A</button>
              <button type="button" data-channel="luma" aria-pressed="false">Luma</button>
            </div>
          </div>
          <div>
            <label for="inspector-operation" class="inspector-caption">Operation</label>
            <select id="inspector-operation">
              <option value="extract">View / extract</option>
              <option value="invert">Invert</option>
              <option value="normal">Height to normal</option>
            </select>
            <div class="inspector-normal" hidden>
              <label class="inspector-caption" for="inspector-strength">Strength <output for="inspector-strength">4.0</output></label>
              <input type="range" min="0" max="32" step="0.1" value="4" id="inspector-strength">
              <label class="inspector-flip"><input type="checkbox"> Invert Y (green)</label>
            </div>
            <p class="inspector-explanation"></p>
          </div>
          <div class="inspector-actions">
            <label class="inspector-caption" for="inspector-target">Assign to</label>
            <select id="inspector-target"></select>
            <div class="inspector-buttons">
              <button type="button" class="inspector-save">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
                Save PNG
              </button>
              <button type="button" class="inspector-apply">Apply map</button>
            </div>
            <div class="inspector-status" role="status"></div>
          </div>
        </div>
      </div>`;
    const $ = (selector) => modal.querySelector(selector);
    const subtitle = $('.inspector-subtitle');
    subtitle.title = subtitle.textContent = [label || slots[key], name, width + ' × ' + height]
      .filter(Boolean)
      .join('  ·  ');
    const selectedTarget = $('#inspector-target');
    for (const [value, text] of Object.entries(slots)) selectedTarget.add(new Option(text, value));
    selectedTarget.value = Object.hasOwn(slots, key) ? key : 'map';

    const stage = $('.inspector-stage');
    const frame = $('.inspector-image');
    const screen = $('canvas');
    const ctx = screen.getContext('2d');
    screen.width = w;
    screen.height = h;
    const overlay = $('.inspector-overlay');
    const guides = $('.inspector-guides');
    const operation = $('#inspector-operation');
    const strength = $('#inspector-strength');
    const flip = $('.inspector-flip input');
    const applyBtn = $('.inspector-apply');
    const note = $('.inspector-status');
    const filename =
      (name || key || 'texture')
        .replace(/\.[^.]+$/, '')
        .replace(/[<>:"/\\|?*]/g, '_')
        .slice(0, 150) || 'texture';
    let channel = 'original',
      repeat = 1,
      pending = 0,
      active = false,
      current,
      priorTarget = selectedTarget.value;

    function fit() {
      const ratio = Math.min(stage.clientWidth / w, stage.clientHeight / h);
      frame.style.width = Math.max(1, Math.floor(w * ratio)) + 'px';
      frame.style.height = Math.max(1, Math.floor(h * ratio)) + 'px';
    }
    function config() {
      return { operation: operation.value, channel, strength: +strength.value, flip: flip.checked };
    }
    function resetProbe() {
      $('.inspector-swatch').hidden = true;
      $('.inspector-probe').textContent =
        shrink < 1
          ? 'Preview ' + w + ' × ' + h + ' · Full-size export'
          : 'Point at the preview to sample RGBA';
    }
    function paint() {
      // Keep every tile equally wide, including for sub-3-pixel maps.
      const factor = Math.min(1, 1024 / (repeat * Math.max(w, h)));
      const tileWidth = Math.max(1, Math.round(w * factor));
      const tileHeight = Math.max(1, Math.round(h * factor));
      if (screen.width !== repeat * tileWidth) screen.width = repeat * tileWidth;
      if (screen.height !== repeat * tileHeight) screen.height = repeat * tileHeight;
      ctx.clearRect(0, 0, screen.width, screen.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      for (let j = 0; j < repeat; j++) {
        for (let i = 0; i < repeat; i++) {
          ctx.drawImage(current, i * tileWidth, j * tileHeight, tileWidth, tileHeight);
        }
      }
      guides.hidden = repeat === 1;
      overlay.hidden = guides.hidden || guides.getAttribute('aria-pressed') !== 'true';
      overlay.style.backgroundSize = 100 / repeat + '% ' + 100 / repeat + '%';
      resetProbe();
    }
    function refresh() {
      pending = 0;
      const recipe = config();
      if (recipe.operation === 'extract' && channel === 'original') current = source;
      else {
        const { result, lines, render } = converter(source, w, h, recipe, w / width, h / height);
        for (let y = 0; y < h; y += lines) render(y);
        current = result;
      }
      paint();
    }
    function change() {
      const normal = operation.value === 'normal';
      $('.inspector-normal').hidden = !normal;
      $('.inspector-normal output').textContent = Number(strength.value).toFixed(1);
      strength.style.setProperty('--p', (strength.value / strength.max) * 100 + '%');
      $('.inspector-explanation').textContent = normal
        ? (channel === 'original' ? 'RGB uses luma as height. ' : '') +
          'Gradients wrap at tile edges. ' +
          (flip.checked ? 'DirectX (−Y).' : 'OpenGL (+Y).')
        : operation.value === 'invert'
          ? channel === 'original'
            ? 'Inverts RGB and keeps alpha.'
            : 'Turns dark values light and light values dark.'
          : channel === 'original'
            ? 'Select a channel to isolate it or repeat the preview to check for seams.'
            : 'The selected channel becomes an opaque greyscale map.';
      applyBtn.disabled =
        active ||
        (selectedTarget.value === key && channel === 'original' && operation.value === 'extract');
      if (!active) note.textContent = '';
      if (!pending) pending = requestAnimationFrame(refresh);
    }

    $('.inspector-channels').addEventListener('click', (e) => {
      const button = e.target.closest('[data-channel]');
      if (!button) return;
      channel = button.dataset.channel;
      for (const b of modal.querySelectorAll('[data-channel]'))
        b.setAttribute('aria-pressed', String(b === button));
      change();
    });
    $('.inspector-tiles').addEventListener('click', (e) => {
      const button = e.target.closest('[data-tile]');
      if (!button) return;
      repeat = Number(button.dataset.tile);
      for (const b of modal.querySelectorAll('[data-tile]'))
        b.setAttribute('aria-pressed', String(b === button));
      if (current) paint();
    });
    guides.onclick = () => {
      const state = guides.getAttribute('aria-pressed') !== 'true';
      guides.setAttribute('aria-pressed', String(state));
      guides.textContent = state ? 'Hide seams' : 'Show seams';
      paint();
    };
    screen.addEventListener('pointermove', (e) => {
      if (!current) return;
      const box = screen.getBoundingClientRect();
      const x = Math.min(w - 1, Math.floor(((((e.clientX - box.left) * repeat) / box.width) % 1) * w));
      const y = Math.min(h - 1, Math.floor(((((e.clientY - box.top) * repeat) / box.height) % 1) * h));
      if (x < 0 || y < 0) return;
      const [r, g, b, a] = current.getContext('2d').getImageData(x, y, 1, 1).data;
      $('.inspector-swatch').hidden = false;
      $('.inspector-swatch').style.background = 'rgba(' + [r, g, b, a / 255].join(',') + ')';
      $('.inspector-probe').textContent =
        (shrink < 1 ? 'Preview · ' : '') + 'R ' + r + '  G ' + g + '  B ' + b + '  A ' + a;
    });
    screen.addEventListener('pointerleave', resetProbe);
    operation.onchange = () => {
      if (operation.value === 'normal') {
        priorTarget = selectedTarget.value;
        selectedTarget.value = 'normalMap';
      } else if (!$('.inspector-normal').hidden) selectedTarget.value = priorTarget;
      change();
    };
    selectedTarget.onchange = change;
    strength.oninput = change;
    flip.onchange = change;

    async function finish(action) {
      if (active) return;
      active = true;
      const recipe = action === 'source' ? { operation: 'extract', channel: 'original' } : config();
      const target = selectedTarget.value;
      const controls = modal.querySelectorAll('select, input, button:not(.inspector-close)');
      for (const control of controls) control.disabled = true;
      note.textContent = 'Preparing full resolution…';
      const suffix = [
        recipe.channel === 'original' ? '' : recipe.channel,
        recipe.operation === 'extract' ? '' : recipe.operation,
        recipe.operation === 'normal' && recipe.flip ? 'dx' : '',
      ].filter(Boolean);
      const outputName = [filename, ...suffix].join('-') + '.png';
      let failure;
      try {
        const { result, lines, render } = converter(image, width, height, recipe);
        for (let y = 0; y < height; y += lines) {
          if (!modal.open) return;
          render(y);
          if (height > lines && y + lines < height) {
            note.textContent = 'Preparing ' + Math.round(((y + lines) / height) * 100) + '%…';
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
        if (!modal.open) return;
        if (action === 'apply') {
          await commit(target, result, outputName);
          modal.close();
        } else await downloadPNG(result, outputName);
      } catch (error) {
        failure = error.message || 'Could not prepare the map.';
      } finally {
        active = false;
        for (const control of controls) control.disabled = false;
        if (modal.open) {
          change();
          note.textContent = failure || 'PNG download started.';
        }
      }
    }
    $('.inspector-save-source').onclick = () => finish('source');
    $('.inspector-save').onclick = () => finish('download');
    applyBtn.onclick = () => finish('apply');
    $('.inspector-close').onclick = () => modal.close();
    const observer = new ResizeObserver(fit);
    modal.addEventListener(
      'close',
      () => {
        observer.disconnect();
        cancelAnimationFrame(pending);
        modal.remove();
        if (typeof close === 'function') close();
      },
      { once: true }
    );
    document.body.appendChild(modal);
    modal.showModal();
    observer.observe(stage);
    fit();
    change();
  };
})();

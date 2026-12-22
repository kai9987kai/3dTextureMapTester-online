const fs = require('node:fs'),
  esbuild = require('esbuild');
const read = (f) => fs.readFileSync(f, 'utf8');
const vendor = esbuild.buildSync({
  stdin: {
    contents: `
  import * as THREE from 'three';
  import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
  import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
  import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
  import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
  import { zipSync,unzipSync,strToU8,strFromU8 } from 'fflate';
  window.textureEngine={THREE,OrbitControls,OBJLoader,GLTFLoader,GLTFExporter,zipSync,unzipSync,strToU8,strFromU8};
`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  write: false,
  legalComments: 'inline',
  target: 'es2020',
}).outputFiles[0].text;
const notices = ['three', 'fflate', 'lucide-static']
  .map((name) => name + '\n' + read('node_modules/' + name + '/LICENSE'))
  .join('\n\n')
  .replace(/--/g, '—');
const icons = read('src/icons.txt')
  .trim()
  .split(/\s+/)
  .map((id) => {
    const paths = read('node_modules/lucide-static/icons/' + id + '.svg')
      .split(/<svg[^>]*>/)[1]
      .split('</svg>')[0];
    return '<symbol id="i-' + id + '" viewBox="0 0 24 24">' + paths + '</symbol>';
  })
  .join('');

const app = ['samples', 'models', 'portable', 'inspector', 'state', 'stage', 'files', 'app']
  .map((f) => read('src/' + f + '.js'))
  .join('\n;\n');
const script =
  vendor +
  '\n;(()=>{\n"use strict";\nconst {THREE,OrbitControls,OBJLoader,GLTFLoader,GLTFExporter,zipSync,unzipSync,strToU8,strFromU8}=window.textureEngine;\n' +
  app +
  '\n})();';
new Function(script);
let html = read('src/layout.html')
  .replace(
    '<!--styles-->',
    () => '<style>\n' + read('src/style.css') + '\n' + read('src/inspector.css') + '</style>'
  )
  .replace('<!--icons-->', () => icons)
  .replace(
    '<!--scripts-->',
    () =>
      '<!--\n' +
      notices +
      '\n-->\n<script>\n' +
      script.replace(/<\/script/gi, '<\\/script') +
      '\n</script>'
  );
// Preserve direct links and serve the identical standalone build at the site root.
const outputs = ['TextureMapTesterPro.html', 'main.html', 'index.html'];
for (const file of outputs) fs.writeFileSync(file, html);
console.log('Built ' + outputs.join(', ') + ' (' + Buffer.byteLength(html) + ' bytes each)');

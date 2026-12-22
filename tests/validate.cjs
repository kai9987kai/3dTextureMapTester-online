const fs = require('node:fs');
const validator = require('gltf-validator');
const name = process.argv[2] || 'examples/KilnClay.glb';
validator.validateBytes(new Uint8Array(fs.readFileSync(name)), { uri: name }).then((result) => {
  delete result.validatedAt;
  console.log(JSON.stringify(result, null, 2));
  if (result.issues.numErrors || result.issues.numWarnings) process.exitCode = 1;
});

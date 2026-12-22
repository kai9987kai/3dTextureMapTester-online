# Verification record

The compiled HTML was loaded from disk in offline Chromium 133.0.6943.0 using software WebGL on Linux. Tests ran with Python 3.12, Playwright 1.62.0 and Node.js 24.24.0. A fresh npm install using the lockfile and local package cache reproduced the standalone HTML byte for byte.

| Evidence | What the checks covered |
| --- | --- |
| offline-acceptance.txt | 74 integrated checks. These include seven primitives, preview modes, map edits, history, saved settings, OBJ, GLB, validation errors, PNG and ORM export, project recovery, six viewport sizes and fallback behaviour. |
| model-tests.txt | 19 geometry ingestion tests. Seven valid fixtures exercised restoration and 12 invalid or unsupported fixtures were rejected. |
| glb-tests.txt | 21 assertions after creating and reloading an in-memory GLB. Includes transformed UVs, tangent length and handedness, channel values, alpha, material factors, omitted maps and unchanged source data. |
| inspector-tests.txt | Map PNG downloads, application at source dimensions, 56 independent wrapped-gradient probes, separate channels, tiled views, a 320-pixel layout and Escape. |
| orbit.txt | Captures of static, orbited, panned and zoomed views. |
| gltf-validator.json | The GLB example passed glTF Validator with zero errors and zero warnings. It contains one mesh with 30,400 triangles and three embedded 1,024 × 1,024 PNGs. |

The tests are repeatable checks on selected workflows. They do not certify pixel parity with the previous renderer, all browser engines, hardware performance or universal compatibility with third-party importers. The GLB check applies to the included sample file.

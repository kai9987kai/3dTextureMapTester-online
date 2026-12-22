# Texture Map Tester Pro 3

Preview a set of texture maps on a 3D model, find UV problems and compare two materials under the same light. The workbench runs locally in a browser, with Three.js, the controls and six material presets bundled into one HTML file.

**[Download the standalone app](https://github.com/kai9987kai/3dTextureMapTester-online/raw/refs/heads/main/TextureMapTesterPro.html)** · [Website version](https://kai9987kai.co.uk/texturemaptester.html) · [Example project](examples/KilnClay.zip) · [Textured GLB](examples/KilnClay.glb)

![A sphere comparing the orange square tiles of Kiln Clay on the left with the deep blue hexagons of Lagoon on the right](docs/material-comparison.png)

*Kiln Clay and Lagoon on the same sphere, exported from Compare mode.*

## Quick start

1. Download **TextureMapTesterPro.html** and open the saved file in a browser with WebGL enabled. No server or installation is required. The separate website version may differ from this repository.
2. Select the **pin** beside **Compare** to keep Kiln Clay as the reference. Choose **Lagoon**, switch on **Compare** and drag the divider. Unpin to compare with plain clay.
3. Drop a mesh and its maps onto the viewport, or drop one image onto a named slot. Choose **Shaded → UV checker** to see whether the texture stretches.
4. Select **Export → Save project ZIP** before closing the tab. Reopen it with **Import** or drop it onto the viewer.

For a ready-made example, download [KilnClay.zip](https://github.com/kai9987kai/3dTextureMapTester-online/raw/refs/heads/main/examples/KilnClay.zip) and drop the unopened ZIP into the app. This smaller project archive is separate from GitHub’s source download.

## Materials and meshes

| Tool | What you can do |
| --- | --- |
| Preview mesh | Switch between sphere, cube, cylinder, torus, plane, cone and knot. Import a polygonal OBJ or an uncompressed static GLB. |
| Surface | Choose Standard (PBR) or Phong. Adjust base colour, roughness, metalness and opacity. |
| Map inspector | Click a thumbnail to sample pixels, isolate RGBA channels, invert values, preview repeats or generate a normal map from height. |
| Texture mapping | Adjust U and V repeats, offsets and rotation. Try box, planar or cylindrical projection on custom meshes and restore the original UVs at any time. |
| Lighting | Set the key light colour, direction and intensity. Adjust ambient light, reflections, the backdrop, shadows and floor guides. |
| Presets | Start with Kiln Clay, Lagoon, Calacatta, White Oak, Verdigris or Herringbone. Each set is generated locally. |

### How maps are assigned

A general image import clears the bundled sample maps. To keep the rest of the current material, drop a file onto a specific slot. If several files match the same slot, the last one wins and the app reports a collision. Use **Undo** to restore the previous set.

| Slot | Example filename | Interpretation |
| --- | --- | --- |
| Base colour | `stone_albedo.png` | Unrecognised names land here. The image uses sRGB. |
| Normal | `stone_normalDX.png` | DirectX names activate **Flip normal Y**. Disable the normal map to inspect bump. |
| Roughness | `stone_roughness.png` | Standard uses the green channel multiplied by the roughness setting. |
| Metalness | `stone_metallic.png` | Standard uses the blue channel multiplied by the metalness setting. |
| Ambient occlusion | `stone_ao.png` | Occlusion uses the red channel. |
| Displacement | `stone_disp.png` | Moves vertices along their normals. Use a mesh with enough subdivisions. |
| Bump | `stone_height.png` | Affects shading. Height files default to this slot. |
| Opacity | `stone_opacity.png` | Uses green. To use an image’s alpha channel, extract **A** in the inspector and assign it here. |
| Specular | `stone_specular.png` | Used in Phong mode. Gloss files also land here. Invert a gloss map in the inspector to derive roughness. |
| Emissive | `stone_emissive.png` | Uses sRGB with adjustable emission strength. |

A filename ending in `_ORM.png` unpacks **occlusion, roughness and metalness** from red, green and blue. All maps except base colour and emission are treated as linear data.

### Check a seam or repair missing UVs

- For a visible seam, click a texture thumbnail, select **3 × 3** and enable **Show seams**. Choose **Height to normal** to generate normals with gradients that wrap across image edges.
- If the viewer reports missing or partial UVs, go to **Material → Texture mapping → UV source**. Try **Box projection**, then inspect the result in **UV checker** mode. The coverage check cannot detect overlapping islands or measure distortion.
- GLB imports use the embedded mesh and UVs. The importer ignores existing materials and animations. External geometry buffers, Draco, Meshopt, skinning and GPU instancing are unsupported. Imported models are centred and scaled to 2.4 units along their longest dimension.

## Save or export

| Format | Best use | Details |
| --- | --- | --- |
| Project ZIP | Resume editing | Saves the mesh file, maps as PNGs, enabled slots, camera, rotation and material settings. |
| Textured GLB | Use the result in another 3D tool | Exports normalised static geometry with embedded Standard/PBR textures, transformed UVs and tangents for normal mapping. Bump, displacement, preview spin, lighting and guides are omitted. |
| Viewport PNG | Share a render | Save the viewport or choose 1024, 2048 or 4096 pixels on the long edge. Transparent mode hides the backdrop and guides. Compare mode exports both sides. |
| Map PNG | Reuse a texture | Save the original decoded pixels or the result of an inspector operation at the source resolution. |
| ORM PNG | Combine scalar maps | The first enabled channel sets the size. Other maps are resampled. Missing channels use white for occlusion and the current roughness or metalness settings. Existing channels use their source values. |

**Local settings** can survive a reload when the browser allows storage. Imported files, undo history, the pinned reference and the diagnostic view are session data. Only a project ZIP preserves the imported files for reopening. It contains the entire mesh file, so review it before sharing. Keep the original assets for full precision, metadata and original scale.

Large previews use a maximum 1024-pixel edge in the map inspector. The input limits are 67,108,864 pixels per image, 16,384 pixels per edge and 300 MiB per project ZIP. Available GPU and system memory may impose lower limits. Start with 1024- or 2048-pixel maps on lower-memory devices. The 2D map inspector remains available without WebGL.

## Controls

| Action | Control |
| --- | --- |
| Orbit, pan, zoom | Drag, right-drag, scroll. On touch screens, drag or pinch. |
| Axis views | Click X, Y or Z. Click again to reverse the view. |
| Frame or reset camera | **F** to frame, **R** or double-click to reset |
| Auto rotation | **Space** or Play. Open Scene for speed and two-axis rotation. |
| Wireframe, grid, axes | **W**, **G**, **A** |
| Compare or focus | **C** for Compare, **H** for focus, **Esc** to leave focus |
| Save viewport PNG or open help | **P** or **?** |
| Undo or redo | **Ctrl/Cmd + Z** or **Ctrl/Cmd + Shift + Z** |
| Open files or save a project | **Ctrl/Cmd + O** or **Ctrl/Cmd + S** |

On narrow screens use the **Maps**, **Preview**, **Material** and **Scene** tabs along the bottom.

## Build from source

Use Node.js 20 or newer and npm. The checked-in build was produced with Node.js 24.24.0.

```sh
git clone https://github.com/kai9987kai/3dTextureMapTester-online.git
cd 3dTextureMapTester-online
npm ci
npm run build
```

Edit the files in [src](src/) and rebuild. The build writes three byte-identical standalone files so existing links and static hosting work from the same source.

| File | Purpose |
| --- | --- |
| [index.html](index.html) | Default document for a static web host |
| [main.html](main.html) | Original repository entry point |
| [TextureMapTesterPro.html](TextureMapTesterPro.html) | Named download for offline use |

For a local server, run `python3 -m http.server 8000` from the repository root and open [localhost:8000](http://localhost:8000/). The standalone files also work directly from disk.

## Verification

The [verification record](verification/README.md) includes 74 offline browser checks, 19 model-import tests, 21 GLB export assertions, camera interaction tests and 56 independent normal-map probes. The [example GLB](examples/KilnClay.glb) passed [glTF validation](verification/gltf-validator.json) with zero errors and zero warnings. Browser checks used Chromium with software WebGL and emulated viewport sizes. Other browser engines, physical touch devices and external 3D applications were not tested.

Run these commands from the repository root after installing the npm packages. The test script uses `python3` on PATH. To use an existing Chromium binary, set the `CHROMIUM` environment variable to its path and skip the browser installation.

```sh
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium
npm test
```

On a system with GNU coreutils, run `sha256sum -c SHA256SUMS` to verify the distributed files. Test fixtures and individual test scripts are in [tests](tests/).

## Project structure

| Source | Responsibility |
| --- | --- |
| [layout.html](src/layout.html), [style.css](src/style.css), [app.js](src/app.js) | Workspace, menus, gestures, shortcuts and responsive layout |
| [state.js](src/state.js) | Settings validation, migration from v2 and undo history |
| [stage.js](src/stage.js) | Three.js rendering, lighting, framing and split comparison |
| [samples.js](src/samples.js) | Deterministic material presets |
| [models.js](src/models.js), [portable.js](src/portable.js) | Model import, reversible UV projection and GLB export |
| [files.js](src/files.js) | File assignment, project ZIPs, PNG and ORM processing |
| [inspector.js](src/inspector.js), [inspector.css](src/inspector.css) | Channel inspection, tiling and full-resolution conversion |
| [build.cjs](build.cjs) | Bundling, icons and third-party licence notices |
| [v2 source](baseline/TextureMapTesterPro-v2.txt) | Previous version retained for comparison |

## Licence

[MIT](LICENSE) © 2026 Kai Piper. The application includes Three.js r162 and matching add-ons, fflate and Lucide icons. The standalone files include their licence notices. Contributors should read the [code of conduct](CODE_OF_CONDUCT.md).

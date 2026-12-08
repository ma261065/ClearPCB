# Vendoring npm Packages for ClearPCB

ClearPCB is a zero-build-step web app that loads ES modules directly in the browser. When we need to use an npm package, we "vendor" it — bundle it into a single standalone `.js` file and commit it to `assets/vendor/`.

## Process

### Prerequisites

You need **Node.js** (which includes npm and npx) installed.

### Steps

1. **Create a temp working directory and install the package:**

```powershell
Push-Location $env:TEMP
npm init -y
npm install <package-name> esbuild
```

This downloads the package and all its dependencies into `node_modules/`, plus esbuild (the bundler).

2. **Find the package's entry point:**

The entry point is usually listed in the package's `package.json` under `main`, `module`, or `exports`. For example:

```powershell
Get-Content node_modules/<package-name>/package.json | Select-String '"main"|"module"'
```

Common locations: `dist/index.js`, `dist/index.mjs`, `lib/index.js`.

3. **Bundle into a single ESM file:**

```powershell
npx esbuild node_modules/<package-name>/dist/index.js --bundle --format=esm --outfile="<path-to-ClearPCB>/assets/vendor/<name>.esm.js" --minify
```

Flags:
- `--bundle` — follows all `import`/`require` statements and inlines every dependency
- `--format=esm` — outputs an ES module (with `export` statements) so it works with `import`
- `--minify` — compresses the output to reduce file size
- `--outfile` — where to write the result

4. **Return to the workspace:**

```powershell
Pop-Location
```

5. **Verify the output:**

```powershell
# Check file size
Get-Item assets/vendor/<name>.esm.js | Select-Object Length, Name

# Verify it has ESM exports
(Get-Content assets/vendor/<name>.esm.js -Raw) -match 'export\s*\{'
```

6. **Test it works:**

Create a quick `.mjs` test file:

```javascript
import { SomeExport } from './assets/vendor/<name>.esm.js';
console.log(typeof SomeExport); // should print 'function' or 'object'
```

Run with: `node test.mjs`

Delete the test file after.

## Updating a vendored package

Re-run the same install + bundle steps with a newer version:

```powershell
Push-Location $env:TEMP
npm init -y
npm install <package-name>@latest esbuild
npx esbuild node_modules/<package-name>/dist/index.js --bundle --format=esm --outfile="<path>/assets/vendor/<name>.esm.js" --minify
Pop-Location
```

## Vendored packages

| File | Package | GitHub | Version | Size | License |
|------|---------|--------|---------|------|---------|
| `clipper.esm.js` | clipper-lib / ClipperLib | [junmer/clipper-lib](https://github.com/junmer/clipper-lib) | 6.4.2 (runtime 6.4.2.2) | ~97KB | Boost Software License |
| `earcut.module.js` | earcut | [mapbox/earcut](https://github.com/mapbox/earcut) | 3.2.4 | ~43KB | ISC |
| `fflate.module.js` + `fflate.module.d.ts` | fflate | [101arrowz/fflate](https://github.com/101arrowz/fflate) | 0.8.3 | ~33KB + declarations | MIT |
| `jspdf.umd.min.js` | jspdf | [parallax/jsPDF](https://github.com/parallax/jsPDF) | 4.2.1 | ~410KB | MIT |
| `svg2pdf.umd.min.js` | svg2pdf.js | [yWorks/svg2pdf.js](https://github.com/yWorks/svg2pdf.js) | 2.9.0 | ~86KB | MIT |
| `three.module.js` | three (core only) | [mrdoob/three.js](https://github.com/mrdoob/three.js) | 0.187.0 | ~532KB | MIT |
| `pathtracer.module.js` | three-gpu-pathtracer + three-mesh-bvh | [gkjohnson/three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) | 0.0.24 + 0.9.2 | ~207KB | MIT |
| `imagetracer.js` | imagetracerjs | [jankovicsandras/imagetracerjs](https://github.com/jankovicsandras/imagetracerjs/tree/1.2.6) | 1.2.6 | ~46KB | Unlicense |

Latest stable releases were checked on 2026-12-02. ClipperLib and ImageTracerJS
were already current and retain their existing adaptations. The npm package
`clipper-lib@6.4.2` reports `ClipperLib.version` as `6.4.2.2`; these are two
version identifiers for the same upstream release.

The current update used esbuild 0.28.2. Preserve the following entry points and
distribution formats when updating:

- `earcut.module.js`: copy `earcut/src/earcut.js`, retaining its standalone ESM
  exports, with the package's full ISC license and `// @ts-nocheck` prepended.
- `fflate.module.js`: bundle `fflate/esm/browser.js` as minified ESM, with the
  package's full MIT license prepended. Do not bundle its Node entry point:
  browser ZIP operations use browser workers. The adjacent declarations are
  ClearPCB's maintained API subset, not a copy of the upstream declarations.
- `jspdf.umd.min.js` and `svg2pdf.umd.min.js`: copy the matching files from each
  package's `dist/` directory, retaining their embedded license notices.
  svg2pdf 2.9.0 supports jsPDF 4.x; the browser loader still uses their UMD globals.
- `three.module.js`: bundle the core export list below as minified ESM, with
  `// @ts-nocheck` and the package's full MIT license prepended. Retain dependency
  license comments with esbuild's `--legal-comments=inline`.
- `pathtracer.module.js`: bundle an entry exporting `WebGLPathTracer`,
  `DenoiseMaterial` and `PhysicalCamera` from `three-gpu-pathtracer@0.0.24` and `FullScreenQuad` from
  `three/addons/postprocessing/Pass.js`, using
  `three-mesh-bvh@0.9.2`, esbuild 0.28.2, minified browser ESM and inline legal
  comments. Resolve bare `three` imports as external `./three.module.js`, not
  a second bundled Three.js instance. Prepend `// @ts-nocheck` and the full MIT
  licenses of both packages. This intentionally pins the WebGL implementation;
  upgrading to a WebGPU-only implementation requires a separate integration.
  Rebuild the shared Three.js 0.187.0 bundle with the union of its existing
  exports, all named Three.js imports in the generated path-tracer bundle, and
  `MeshBasicMaterial`, `MeshPhysicalMaterial`, `PlaneGeometry`, `RectAreaLight`, `SpotLight`,
  `EdgesGeometry`, `LineSegments`, `LineBasicMaterial`, `ACESFilmicToneMapping`.
  This keeps the application build-free and rendering dependencies local.
  Retain the denoiser's embedded attribution and the full BSD-2-Clause license
  from [glslSmartDeNoise](https://github.com/BrutPitt/glslSmartDeNoise/blob/master/license.txt),
  stored in `assets/vendor/glslSmartDeNoise.LICENSE.txt` and prepended to the bundle.

For the rendering bundles, use [the vendoring tool](../tools/vendor-pathtracer.mjs)
rather than editing the generated files. It checks dependency versions and applies
local compatibility patches: `Clock` becomes `Timer` (preserving elapsed time
relative to each render reset), and `Source` becomes `TextureSource`. Material
packing reads the current iridescence thickness minimum/maximum fields, not the
deprecated range getter. Shader surface/scatter records and sampling directions
are explicitly initialized;
the last BSDF sampling branch is exhaustive even at rounded CDF boundaries.
These changes address deprecation and potentially-uninitialized-variable warnings
without disabling diagnostics.
Render targets omit unused depth buffers, and reset only clears/allocates the
two alpha-blending targets when alpha blending is actually needed. Disposing
the tracer also disposes its low-resolution tracer and targets. These guarded
patches avoid unused high-resolution allocations and retained GPU targets.
The low-resolution tracer only enables alpha-blending buffers when its dynamic
preview is enabled.
Scene merging preserves each mesh's material groups and remaps their indices
into the flattened material list, including unused material slots. The upstream
one-group-per-mesh merge assigned incorrect finishes to multi-material
components and subsequent meshes depending on their UUID sort order. Groups
are rebuilt on each preparation rather than accumulated across updates.
Transparent opacity skips apply the material's attenuation colour to camera and
shadow rays, allowing the Photo View solder mask to filter the copper beneath it.
The default white attenuation leaves other transparent surfaces unchanged.
The physical path-tracing shader uses `RAY_OFFSET 1e-6` rather than `1e-4`.
Its coordinate-scaled ray-origin step must remain smaller than the render
snapshot's micron-spaced layers: the original offset skipped copper beneath
transparent solder mask at ordinary board coordinates, producing sharp,
coordinate-dependent missing-fill regions.
The offset has a minimum of `1e-5` scene units (10 nm in the millimetre
scene), preventing near-origin self-shadowing while remaining far below the
micron-scale layer spacing. The existing coordinate scaling is otherwise unchanged.
The BVH triangle test retains barycentric edge tolerance but rejects negative
ray distances. Its upstream `1e-5` tolerance also admitted hits just behind the
ray origin; near zero coordinates that exceeded the smaller ray offset and
produced a square self-intersection artifact on otherwise blank boards.
The denoiser skips non-finite HDR samples and reconstructs an invalid centre
from valid neighbors, preventing one invalid pixel from contaminating the filter
footprint. It leaves the pixel unresolved if the entire footprint is invalid.

Rebuild both bundles from an isolated dependency directory (PowerShell):

```powershell
$vendorWork = Join-Path $env:TEMP 'clearpcb-render-vendor'
npm install --prefix "$vendorWork" --legacy-peer-deps --ignore-scripts --no-audit --no-fund --save-exact three@0.187.0 three-gpu-pathtracer@0.0.24 three-mesh-bvh@0.9.2 esbuild@0.28.2
node tools\vendor-pathtracer.mjs "$vendorWork"
```

The tool leaves installed package sources unchanged and fails if a source patch
no longer matches. After rebuilding, run the render browser scenario, existing
board-view scenarios, and typecheck.

ImageTracerJS is downloaded from the upstream `1.2.6` tag's
`imagetracer_v1.2.6.js` rather than bundled from npm. The full upstream license is
retained in the file. Local changes: add `// @ts-nocheck`, remove the enclosing
IIFE and AMD/CommonJS/global export dispatch, and use `export default new
ImageTracer()`. The importer dynamically loads the tracing adapter only in trace
mode; existing image rendering does not load the tracer.

`clipper.esm.js`, `earcut.module.js`, and `fflate.module.js` are direct browser
ES modules used by PCB geometry, triangulation, ZIP file I/O, Gerber ZIP export,
and compact image-artwork storage. `fflate.module.d.ts` declares the fflate API
used by the JavaScript code.

> **three.js note:** the bundle entry re-exports only the core symbols the
> 3D board viewer uses (`Scene`, `PerspectiveCamera`, `WebGLRenderer`,
> `MeshStandardMaterial`, `PointLight`, `BufferGeometry`, `CanvasTexture`,
> `LinearFilter`, `LinearMipmapLinearFilter`, etc.) so esbuild tree-shakes the
> rest of the library. `CanvasTexture` + the two filter constants back the
> board-face texture bake (the 2D fabricated render projected onto each board
> face). `EquirectangularReflectionMapping` backs the procedural studio
> environment map that gives the glossy solder mask its moving reflection — a
> punctual light on the camera axis can't glint a flat face, so the board
> reflects a world-fixed equirectangular env image instead. Orbit/pan/zoom is a
> custom Shoemake arcball in `src/shared/3d/ArcballController.js` (no three.js
> controls addon is bundled). If the viewer starts using new three.js features
> (e.g. `RoomEnvironment` / `PMREMGenerator` for prefiltered environment
> reflections), add the symbols to the entry's export list and re-vendor. Full
> baseline viewer export list (Photo View additionally requires the
> path-tracer imports described above): `AmbientLight, Box3, BufferGeometry, CanvasTexture,
> Color, DirectionalLight, DoubleSide, EquirectangularReflectionMapping,
> Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh,
> MeshStandardMaterial, PerspectiveCamera, PointLight, SRGBColorSpace, Scene,
> Vector3, WebGLRenderer`.


## Notes

- **`// @ts-nocheck` header** — vendored bundles that are imported by `src/`
  should carry a `// @ts-nocheck` first line when they are too large or dynamic
  for the editor's `checkJs` type-checker. Re-add this line after re-vendoring
  files that already carry it, such as `clipper.esm.js`, `earcut.module.js`,
  `imagetracer.js` and `three.module.js`.
- **No build step in development** — vendored files are committed to git and loaded directly by the browser
- **Offline support** — vendored files work without internet, important for PWA/service worker
- **Lazy loading** — use `await import(...)` to load heavy vendor files only when needed
- **esbuild is only needed for vendoring** — it's not a project dependency, just a one-time tool

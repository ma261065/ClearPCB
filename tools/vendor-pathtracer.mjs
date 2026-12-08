#!/usr/bin/env node
// Usage: node tools/vendor-pathtracer.mjs <directory containing pinned node_modules>
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (!process.argv[2]) throw new Error('Provide the directory containing the pinned rendering dependencies; see docs/vendoring_npm_packages.md.');
const workspace = resolve(process.argv[2]);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'assets', 'vendor');
const versions = { three: '0.187.0', 'three-gpu-pathtracer': '0.0.24', 'three-mesh-bvh': '0.9.2', esbuild: '0.28.2' };
for (const [name, version] of Object.entries(versions)) {
    const installed = JSON.parse(await readFile(join(workspace, 'node_modules', name, 'package.json'), 'utf8'));
    if (installed.version !== version) throw new Error(`Expected ${name}@${version}; found ${installed.version}. Review the compatibility patches before upgrading.`);
}
const require = createRequire(join(workspace, 'package.json'));
const { build } = await import(pathToFileURL(require.resolve('esbuild')));
const pathtracerRoot = join(workspace, 'node_modules', 'three-gpu-pathtracer');

function replaceOnce(source, before, after) {
    if (source.split(before).length !== 2) throw new Error(`Upstream path-tracer source changed: ${before}`);
    return source.replace(before, after);
}

const patches = {
    'core/WebGLPathTracer.js'(source) {
        source = replaceOnce(source, 'Vector2, Clock,', 'Vector2, Timer,');
        source = replaceOnce(source, 'this._clock = new Clock();', 'this._timer = new Timer();\n\t\tthis._timerStart = 0;');
        source = replaceOnce(source, 'const clock = this._clock;', 'const timer = this._timer;');
        source = replaceOnce(source, 'clock.start();', 'timer.reset();\n\t\t\tthis._timerStart = timer.getElapsed();');
        source = replaceOnce(source,
            'const delta = clock.getDelta() * 1e3;\n\t\tconst elapsedTime = clock.getElapsedTime() * 1e3;',
            'timer.update();\n\t\tconst delta = timer.getDelta() * 1e3;\n\t\tconst elapsedTime = ( timer.getElapsed() - this._timerStart ) * 1e3;');
        source = replaceOnce(source, 'lowResPathTracer.alpha = pathTracer.alpha;',
            'if ( this.dynamicLowRes ) lowResPathTracer.alpha = pathTracer.alpha;');
        source = replaceOnce(source, 'this._quad.dispose();', 'this._timer.dispose();\n\t\tthis._quad.dispose();');
        return replaceOnce(source, 'this._pathTracer.dispose();',
            'this._pathTracer.dispose();\n\t\tthis._lowResPathTracer.dispose();');
    },
    'core/PathTracingRenderer.js'(source) {
        if (source.split('type: FloatType,').length !== 4) throw new Error('Review path-tracer render target allocations.');
        source = source.replaceAll('type: FloatType,', 'type: FloatType,\n\t\t\tdepthBuffer: false,');
        return replaceOnce(source,
            '\t\t_renderer.setRenderTarget( _blendTargets[ 0 ] );\n\t\t_renderer.setClearColor( 0, 0 );\n\t\t_renderer.clearColor();\n\n\t\t_renderer.setRenderTarget( _blendTargets[ 1 ] );\n\t\t_renderer.setClearColor( 0, 0 );\n\t\t_renderer.clearColor();',
            '\t\tif ( this.alpha ) {\n\t\t\t_renderer.setRenderTarget( _blendTargets[ 0 ] );\n\t\t\t_renderer.setClearColor( 0, 0 );\n\t\t\t_renderer.clearColor();\n\n\t\t\t_renderer.setRenderTarget( _blendTargets[ 1 ] );\n\t\t\t_renderer.setClearColor( 0, 0 );\n\t\t\t_renderer.clearColor();\n\t\t}');
    },
    'core/utils/StaticGeometryGenerator.js'(source) {
        // The upstream merge creates one group per mesh, but getMaterials()
        // flattens every material slot. Preserve subgroups and matching offsets.
        return replaceOnce(source, '\t\t_geometryMergeSets.set( targetGeometry, mergeGeometry.map( g => ( {',
            `\t\tif ( useGroups ) {

\t\t\ttargetGeometry.clearGroups();
\t\t\tlet primitiveOffset = 0;
\t\t\tlet materialOffset = 0;
\t\t\tfor ( let i = 0; i < meshes.length; i ++ ) {

\t\t\t\tconst mesh = meshes[ i ];
\t\t\t\tconst geometry = mergeGeometry[ i ];
\t\t\t\tconst count = geometry.index ? geometry.index.count : geometry.attributes.position.count;
\t\t\t\tconst multiple = Array.isArray( mesh.material );
\t\t\t\tif ( multiple && mesh.geometry.groups.length ) {

\t\t\t\t\tfor ( const group of mesh.geometry.groups ) {

\t\t\t\t\t\ttargetGeometry.addGroup( primitiveOffset + group.start, group.count, materialOffset + group.materialIndex );

\t\t\t\t\t}

\t\t\t\t} else {

\t\t\t\t\ttargetGeometry.addGroup( primitiveOffset, count, materialOffset );

\t\t\t\t}

\t\t\t\tprimitiveOffset += count;
\t\t\t\tmaterialOffset += multiple ? mesh.material.length : 1;

\t\t\t}

\t\t}

\t\t_geometryMergeSets.set( targetGeometry, mergeGeometry.map( g => ( {`);
    },
    'uniforms/EquirectHdrInfoUniform.js'(source) {
        source = replaceOnce(source, 'HalfFloatType, Source,', 'HalfFloatType, TextureSource,');
        return replaceOnce(source, 'new Source(', 'new TextureSource(');
    },
    'uniforms/MaterialsTexture.js'(source) {
        return replaceOnce(source,
            "const iridescenceThicknessRange = getField( m, 'iridescenceThicknessRange', [ 100, 400 ] );\n\t\t\tfloatArray[ index ++ ] = iridescenceThicknessRange[ 0 ];\n\t\t\tfloatArray[ index ++ ] = iridescenceThicknessRange[ 1 ];",
            "floatArray[ index ++ ] = getField( m, 'iridescenceThicknessMinimum', 100 );\n\t\t\tfloatArray[ index ++ ] = getField( m, 'iridescenceThicknessMaximum', 400 );");
    },
    'materials/fullscreen/DenoiseMaterial.js'(source) {
        source = replaceOnce(source,
            '\t\t\t\t\tcentrPx.rgb *= centrPx.a;',
            '\t\t\t\t\tbool centerValid = ! any( isnan( centrPx ) ) && ! any( isinf( centrPx ) );\n' +
            '\t\t\t\t\tcentrPx.rgb *= centrPx.a;\n' +
            '\t\t\t\t\tcenterValid = centerValid && ! any( isnan( centrPx ) ) && ! any( isinf( centrPx ) );');
        source = replaceOnce(source,
            '\t\t\t\t\t\t\twalkPx.rgb *= walkPx.a;',
            '\t\t\t\t\t\t\tif ( any( isnan( walkPx ) ) || any( isinf( walkPx ) ) ) continue;\n' +
            '\t\t\t\t\t\t\twalkPx.rgb *= walkPx.a;\n' +
            '\t\t\t\t\t\t\tif ( any( isnan( walkPx ) ) || any( isinf( walkPx ) ) ) continue;');
        source = replaceOnce(source,
            '\t\t\t\t\t\t\tvec4 dC = walkPx - centrPx;\n\t\t\t\t\t\t\tfloat deltaFactor = exp( - dot( dC.rgba, dC.rgba ) * invThresholdSqx2 ) * invThresholdSqrt2PI * blurFactor;',
            '\t\t\t\t\t\t\tfloat deltaFactor = invThresholdSqrt2PI * blurFactor;\n' +
            '\t\t\t\t\t\t\tif ( centerValid ) {\n' +
            '\t\t\t\t\t\t\t\tvec4 dC = walkPx - centrPx;\n' +
            '\t\t\t\t\t\t\t\tdeltaFactor *= exp( - dot( dC.rgba, dC.rgba ) * invThresholdSqx2 );\n' +
            '\t\t\t\t\t\t\t}');
        return replaceOnce(source, '\t\t\t\t\treturn aBuff / zBuff;',
            '\t\t\t\t\treturn zBuff > 0.0 ? aBuff / zBuff : centrPx;');
    },
    'shader/structs/surface_record_struct.glsl.js'(source) {
        const fields = source.match(/struct SurfaceRecord \{([\s\S]*?)\};/)?.[1];
        if (!fields) throw new Error('Upstream SurfaceRecord declaration changed.');
        const defaults = { bool: 'false', float: '0.0', vec3: 'vec3( 0.0 )', mat3: 'mat3( 1.0 )' };
        const values = [...fields.matchAll(/^\s*(\w+)\s+\w+;/gm)].map(([, type]) => {
            if (!Object.hasOwn(defaults, type)) throw new Error(`Review new SurfaceRecord field type: ${type}`);
            return defaults[type];
        });
        if (!values.length) throw new Error('SurfaceRecord must contain fields.');
        // Drivers can copy whole inout structs, even when a branch uses only
        // their fog fields. Initialize every member before those copies.
        return replaceOnce(source, '\tstruct ScatterRecord {',
            `\tSurfaceRecord initSurfaceRecord() {\n\t\treturn SurfaceRecord( ${values.join(', ')} );\n\t}\n\n\tstruct ScatterRecord {`);
    },
    'materials/pathtracing/glsl/get_surface_record_function.glsl.js'(source) {
        source = replaceOnce(source, 'SurfaceRecord fogSurface;', 'SurfaceRecord fogSurface = initSurfaceRecord();');
        return replaceOnce(source, '\t\t\treturn SKIP_SURFACE;',
            '\t\t\tsurf.color = vec3( 1.0 );\n' +
            '\t\t\tif ( material.transparent && ! useAlphaTest && albedo.a < rand( 3 ) &&\n' +
            '\t\t\t\t! ( material.side != 0.0 && surfaceHit.side != material.side ) ) {\n' +
            '\t\t\t\tsurf.color = material.attenuationColor;\n' +
            '\t\t\t}\n\n\t\t\treturn SKIP_SURFACE;');
    },
    'materials/pathtracing/glsl/attenuate_hit_function.glsl.js'(source) {
        source = replaceOnce(source, '\t\t\t\tfloat transmissionFactor = ( 1.0 - metalness ) * transmission;',
            '\t\t\t\tfloat transmissionFactor = ( 1.0 - metalness ) * transmission;\n' +
            '\t\t\t\tbool opacitySkip = material.transparent && ! useAlphaTest && albedo.a < rand( 10 );');
        source = replaceOnce(source, '|| material.transparent && ! useAlphaTest && albedo.a < rand( 10 )',
            '|| opacitySkip');
        return replaceOnce(source, '\t\t\t\tif ( surfaceHit.side == 1.0 && isEntering ) {',
            '\t\t\t\tif ( opacitySkip && transmissionFactor == 0.0 &&\n' +
            '\t\t\t\t\t! ( material.side != 0.0 && surfaceHit.side == material.side ) ) {\n' +
            '\t\t\t\t\tcolor *= material.attenuationColor;\n' +
            '\t\t\t\t}\n\n\t\t\t\tif ( surfaceHit.side == 1.0 && isEntering ) {');
    },
    'materials/pathtracing/PhysicalPathTracingMaterial.js'(source) {
        // The default coordinate-scaled step can jump over micron-spaced PCB
        // layers after transparent mask hits. Keep a float-error margin, not a gap.
        source = replaceOnce(source, '#define RAY_OFFSET 1e-4', '#define RAY_OFFSET 1e-6');
        source = replaceOnce(source, 'SurfaceRecord surf;', 'SurfaceRecord surf = initSurfaceRecord();');
        return replaceOnce(source, '\t\t\t\t\t\t\t// only allow a limited number of transparency discards',
            '\t\t\t\t\t\t\tstate.throughputColor *= surf.color;\n\n' +
            '\t\t\t\t\t\t\t// only allow a limited number of transparency discards');
    },
    'shader/common/util_functions.glsl.js'(source) {
        // Near the origin the scaled step can be too small to clear the
        // surface. Ten nanometres is still well below PCB layer spacing.
        return replaceOnce(source, 'return point + offset * ( maxPoint + 1.0 ) * RAY_OFFSET;',
            'return point + offset * max( ( maxPoint + 1.0 ) * RAY_OFFSET, 1e-5 );');
    },
    'shader/bsdf/bsdf_functions.glsl.js'(source) {
        source = replaceOnce(source, 'vec3 wi;', 'vec3 wi = vec3( 0.0, 0.0, 1.0 );');
        source = replaceOnce(source, 'vec3 clearcoatWi;', 'vec3 clearcoatWi = vec3( 0.0, 0.0, 1.0 );');
        // The last lobe also covers rounding at the normalized CDF boundary.
        source = replaceOnce(source, 'else if ( r <= cdf[3] ) { // clearcoat', 'else { // clearcoat');
        return replaceOnce(source, 'ScatterRecord result;',
            'ScatterRecord result = ScatterRecord( 0.0, 0.0, vec3( 0.0 ), vec3( 0.0 ) );');
    },
};
const applied = new Set();
const traced = await build({
    stdin: {
        contents: "export { WebGLPathTracer, DenoiseMaterial, PhysicalCamera } from 'three-gpu-pathtracer';\nexport { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';",
        resolveDir: workspace, sourcefile: 'pathtracer-entry.js',
    },
    bundle: true, platform: 'browser', format: 'esm', minify: true, write: false, legalComments: 'inline',
    plugins: [{
        name: 'shared-three-and-compatibility',
        setup(build) {
            build.onResolve({ filter: /^three$/ }, () => ({ path: './three.module.js', external: true }));
            build.onLoad({ filter: /three-gpu-pathtracer[\\/]src[\\/].*\.js$/ }, async ({ path }) => {
                const key = relative(join(pathtracerRoot, 'src'), path).replaceAll('\\', '/');
                if (!Object.hasOwn(patches, key)) return;
                applied.add(key);
                return { contents: patches[key](await readFile(path, 'utf8')), loader: 'js' };
            });
            build.onLoad({ filter: /three-mesh-bvh[\\/]src[\\/]webgl[\\/]glsl[\\/]bvh_ray_functions\.glsl\.js$/ }, async ({ path }) => {
                applied.add('bvh-forward-hits');
                // Keep barycentric edge tolerance, but do not re-hit a surface
                // behind a micron-offset ray origin on small boards.
                return { contents: replaceOnce(await readFile(path, 'utf8'),
                    'return all( greaterThanEqual( uvt, vec4( 0.0 ) ) );',
                    'return dist >= 0.0 && all( greaterThanEqual( uvt, vec4( 0.0 ) ) );'), loader: 'js' };
            });
        },
    }],
});
if (applied.size !== Object.keys(patches).length + 1 || !applied.has('bvh-forward-hits')) {
    throw new Error('Not all compatibility patches were applied.');
}
const source = traced.outputFiles[0].text.replace(/^[ \t]+/gm, indent => indent.replaceAll('\t', '    '));
const oldThree = await import(pathToFileURL(join(vendor, 'three.module.js')));
const symbols = new Set(Object.keys(oldThree).filter(name => name !== 'Clock' && name !== 'Source'));
for (const name of ['MeshBasicMaterial', 'MeshPhysicalMaterial', 'PlaneGeometry', 'RectAreaLight', 'SpotLight',
    'EdgesGeometry', 'LineSegments', 'LineBasicMaterial', 'ACESFilmicToneMapping']) symbols.add(name);
for (const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']\.\/three\.module\.js["']/g)) {
    for (const specifier of match[1].split(',')) symbols.add(specifier.trim().split(/\s+as\s+/)[0]);
}
if (/import\s*\*\s*as/.test(source)) throw new Error('Review namespace imports before bundling shared Three.js.');
const three = await build({
    stdin: {
        contents: `export { ${[...symbols].sort().join(', ')} } from 'three';`,
        resolveDir: workspace, sourcefile: 'three-entry.js',
    },
    bundle: true, platform: 'browser', format: 'esm', minify: true, write: false, legalComments: 'inline',
});
const licenses = await Promise.all(['three-gpu-pathtracer', 'three-mesh-bvh'].map(async name =>
    `/* ${name}\n${await readFile(join(workspace, 'node_modules', name, 'LICENSE'), 'utf8')}\n*/`));
const threeLicense = await readFile(join(workspace, 'node_modules', 'three', 'LICENSE'), 'utf8');
const denoiseLicense = await readFile(join(vendor, 'glslSmartDeNoise.LICENSE.txt'), 'utf8');
await writeFile(join(vendor, 'three.module.js'), `// @ts-nocheck\n/* Three.js 0.187.0\n${threeLicense}\n*/\n${three.outputFiles[0].text}`);
await writeFile(join(vendor, 'pathtracer.module.js'),
    `// @ts-nocheck\n// three-gpu-pathtracer 0.0.24; three-mesh-bvh 0.9.2; esbuild 0.28.2\n// Compatibility patches: tools/vendor-pathtracer.mjs\n${licenses.join('\n')}\n/* glslSmartDeNoise (used by DenoiseMaterial)\n${denoiseLicense}\n*/\n${source}`);
console.log(`Vendored renderer: ${symbols.size} shared Three.js exports; ${applied.size} compatibility patches.`);

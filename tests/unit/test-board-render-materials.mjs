import assert from 'node:assert/strict';
import * as THREE from '../../assets/vendor/three.module.js';
import { createSurfaceTextures, groupBoardEdges, addSurfaceUVs, addVertexColorAlpha, makeRenderMaterial, createStudioEnvironment } from '../../src/pcb/modules/board-render-materials.js';

const textures = createSurfaceTextures();
const original = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6 });
const white = new THREE.Color(1, 1, 1);
const mask = makeRenderMaterial(original, 'mask', white, textures);
assert.ok(mask.clearcoat > 0 && mask.clearcoatRoughness > 0, 'Solder mask has a distinct, rough clear coat');
assert.ok(Math.abs((1 - mask.opacity) ** 2 - (1 - original.opacity)) < 1e-12,
    'Incoming and outgoing mask transmission together preserve the selected copper visibility');
assert.equal(mask.normalMap, textures.maskNormal);
assert.equal(mask.roughnessMap, textures.maskRoughness);
assert.equal(mask.clearcoatRoughnessMap, textures.maskRoughness);
const broadResiduals = [];
for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) {
    let residual = 0;
    for (let y = by * 16; y < (by + 1) * 16; y++) for (let x = bx * 16; x < (bx + 1) * 16; x++) {
        const index = (y * 128 + x) * 4;
        const surface = (textures.maskColor.image.data[index] - 239) / 16;
        residual += textures.maskRoughness.image.data[index] - (185 + 70 * surface);
    }
    broadResiduals.push(residual / 256);
}
const broadMean = broadResiduals.reduce((sum, value) => sum + value, 0) / broadResiduals.length;
const broadDeviation = Math.sqrt(broadResiduals.reduce((sum, value) => sum + (value - broadMean) ** 2, 0) / broadResiduals.length);
let neighborDifference = 0;
for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const value = broadResiduals[y * 8 + x];
    neighborDifference += Math.abs(value - broadResiduals[y * 8 + (x + 1) % 8]);
    neighborDifference += Math.abs(value - broadResiduals[((y + 1) % 8) * 8 + x]);
}
assert.ok(broadDeviation > 2 && broadDeviation < 6,
    'Solder-mask roughness has a subtle broad-scale variation beyond its existing fine grain');
assert.ok(Math.abs(broadMean) < 0.5, 'Broad variation preserves the average mask finish');
assert.ok(neighborDifference / 128 < broadDeviation, 'Broad roughness varies smoothly in both directions');
assert.deepEqual(original.color.toArray(), [1, 1, 1], 'Material conversion never tints the editing material');
assert.equal(original.normalMap, null, 'Microtexture is confined to the render snapshot');

const greenOriginal = new THREE.MeshStandardMaterial({ color: 0x16752b, transparent: true, opacity: 0.6 });
const greenMask = makeRenderMaterial(greenOriginal, 'mask', white, textures);
assert.ok(greenMask.color.g < greenOriginal.color.g * 0.53,
    'The photographic green mask is distinctly darker than its authored albedo');
assert.ok(Math.abs(greenMask.color.r / greenMask.color.g - greenOriginal.color.r / greenOriginal.color.g) < 1e-12
    && Math.abs(greenMask.color.b / greenMask.color.g - greenOriginal.color.b / greenOriginal.color.g) < 1e-12,
    'Darkening preserves the authored mask hue');
assert.equal(greenOriginal.color.getHex(), 0x16752b, 'The editor mask colour is unchanged');
assert.ok(Math.abs((1 - greenMask.opacity) ** 2 - (1 - greenOriginal.opacity)) < 1e-12,
    'The darker finish preserves copper visibility rather than increasing mask opacity');
greenMask.dispose();
greenOriginal.dispose();

const samples = [
    [[35, 38, 43], false, 'moulded plastic'],
    [[180, 188, 198], true, 'tin/silver leads'],
    [[211, 166, 57], true, 'gold contacts'],
    [[192, 110, 40], false, 'ceramic capacitor bodies'],
    [[216, 218, 205], false, 'white ink'],
];
for (const [rgb, metallic, name] of samples) {
    const color = new THREE.Color().setRGB(...rgb.map(channel => channel / 255), THREE.SRGBColorSpace);
    const material = makeRenderMaterial(original, 'component', color, textures);
    assert.equal(material.metalness > 0.9, metallic, name);
    assert.deepEqual(material.color.toArray(), [1, 1, 1], `${name} keeps its authored vertex colour`);
    assert.equal(material.normalMap, name === 'moulded plastic' ? textures.plasticNormal : textures.normal,
        `${name} only receives the grain appropriate to its surface`);
    material.dispose();
}
const plasticColor = new THREE.Color().setRGB(35 / 255, 38 / 255, 43 / 255, THREE.SRGBColorSpace);
const metalColor = new THREE.Color().setRGB(180 / 255, 188 / 255, 198 / 255, THREE.SRGBColorSpace);
const plasticBase = makeRenderMaterial(original, 'component', plasticColor, textures);
const metalBase = makeRenderMaterial(original, 'component', metalColor, textures);
const componentFactors = [];
for (let i = 0; i < 16; i++) {
    const id = `component-${i}`;
    const plastic = makeRenderMaterial(original, 'component', plasticColor, textures, id);
    const repeat = makeRenderMaterial(original, 'component', plasticColor, textures, id);
    const metal = makeRenderMaterial(original, 'component', metalColor, textures, id);
    const factor = plastic.roughness / plasticBase.roughness;
    componentFactors.push(factor);
    assert.ok(factor >= 0.88 && factor <= 1.12, 'Component variation stays subtle');
    assert.equal(plastic.roughness, repeat.roughness, 'A placement retains its finish across render snapshots');
    assert.ok(Math.abs(metal.roughness / metalBase.roughness - factor) < 1e-12,
        'Different material groups on one component share the same variation');
    assert.equal(metal.metalness, metalBase.metalness, 'Variation does not alter material classification');
    plastic.dispose();
    repeat.dispose();
    metal.dispose();
}
assert.ok(Math.max(...componentFactors) - Math.min(...componentFactors) > 0.1,
    'Different placements receive distinguishable finishes');
const sameMask = makeRenderMaterial(original, 'mask', white, textures, 'component-1');
assert.equal(sameMask.roughness, mask.roughness, 'Board materials do not receive component variation');
sameMask.dispose();
plasticBase.dispose();
metalBase.dispose();
const pad = makeRenderMaterial(original, 'pad', white, textures);
const silk = makeRenderMaterial(original, 'silk', white, textures);
assert.ok(pad.metalness > 0.9 && pad.roughness < mask.roughness, 'Exposed pads reflect differently from paint');
assert.notEqual(mask.normalMap, pad.normalMap, 'Solder-mask grain does not change the metal microtexture');
assert.ok(mask.normalMap.repeat.x < pad.normalMap.repeat.x && mask.normalScale.x > pad.normalScale.x,
    'Solder mask uses a more legible grain scale and relief than polished metal');
assert.equal(silk.metalness, 0);
assert.equal(silk.normalMap, null, 'Ink does not inherit metallic microtexture');
pad.dispose();
silk.dispose();

const board = makeRenderMaterial(original, 'board', white, textures);
const edge = makeRenderMaterial(original, 'board-edge', white, textures);
assert.equal(board.map, null, 'Flat substrate keeps its authored colour without edge striations');
assert.equal(edge.map, textures.edgeColor);
assert.equal(edge.normalMap, textures.edgeNormal);
assert.equal(edge.metalness, 0, 'FR4 edge grain never turns the substrate metallic');
assert.deepEqual(edge.color.toArray(), board.color.toArray(), 'Edge grain retains the authored substrate tint');
let horizontal = 0, vertical = 0;
const edgePixels = textures.edgeColor.image.data;
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const offset = (y * 128 + x) * 4;
    assert.equal(edgePixels[offset], edgePixels[offset + 1], 'FR4 colour modulation is neutral');
    assert.equal(edgePixels[offset], edgePixels[offset + 2]);
    horizontal += Math.abs(edgePixels[offset] - edgePixels[(y * 128 + (x + 1) % 128) * 4]);
    vertical += Math.abs(edgePixels[offset] - edgePixels[(((y + 1) % 128) * 128 + x) * 4]);
}
assert.ok(vertical > horizontal * 4, 'FR4 fibers run along the edge rather than producing isotropic speckle');
board.dispose();
edge.dispose();

for (const indexed of [false, true]) {
    const source = new THREE.BufferGeometry();
    source.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 1, 0, 1, 1, 0, 0, 1, 1,
        0, 0, 0, 0, 1, 0, 0, 1, 1,
        0, 0, 0, 0, 1, 1, 0, 0, 1,
        0, 0, 0, 0, 0, 1, 1, 0, 0,
    ], 3));
    source.computeVertexNormals();
    if (indexed) source.setIndex([6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5]);
    const clone = source.clone();
    assert.equal(groupBoardEdges(clone), true);
    const expected = indexed ? [1, 0, 0, 1] : [0, 1, 1, 0];
    for (let triangle = 0; triangle < 4; triangle++) {
        const group = clone.groups.find(group => group.start <= triangle * 3 && group.start + group.count > triangle * 3);
        assert.equal(group.materialIndex, expected[triangle], 'Only exposed walls receive the edge material');
    }
    assert.equal(clone.groups.length, 3, 'Adjacent faces with the same finish share a group');
    assert.equal(source.groups.length, 0, 'Grouping does not alter the editing geometry');
    assert.deepEqual(clone.getAttribute('position').array, source.getAttribute('position').array);
    clone.dispose();
    source.dispose();
}

for (const attribute of [
    new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0], 3),
    new THREE.BufferAttribute(new Uint8Array([255, 0, 0, 0, 128, 255]), 3, true),
]) {
    const originalGeometry = new THREE.BufferGeometry();
    originalGeometry.setAttribute('color', attribute);
    const clone = originalGeometry.clone();
    addVertexColorAlpha(clone);
    const color = clone.getAttribute('color');
    assert.equal(color.itemSize, 4, 'Render colours use the same stride as generated studio geometry');
    for (let i = 0; i < color.count; i++) {
        for (const component of ['getX', 'getY', 'getZ']) {
            assert.ok(Math.abs(color[component](i) - attribute[component](i)) < 1e-7,
                'RGB values remain linear and normalized values are preserved');
        }
        assert.equal(color.getW(i), 1, 'RGB colours acquire opaque vertex alpha');
    }
    assert.equal(originalGeometry.getAttribute('color'), attribute, 'Editing geometry is untouched');
    assert.equal(attribute.itemSize, 3);
    clone.dispose();
    originalGeometry.dispose();
}
const rgbaGeometry = new THREE.BufferGeometry();
const rgba = new THREE.Float32BufferAttribute([0.2, 0.6, 0.3, 0.25], 4);
rgbaGeometry.setAttribute('color', rgba);
addVertexColorAlpha(rgbaGeometry);
assert.equal(rgbaGeometry.getAttribute('color'), rgba, 'Authored RGBA colours and alpha are preserved');
rgbaGeometry.deleteAttribute('color');
addVertexColorAlpha(rgbaGeometry);
assert.equal(rgbaGeometry.hasAttribute('color'), false, 'Meshes without vertex colours keep their material colours');
rgbaGeometry.dispose();

for (const [x, y] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) {
    const geometry = new THREE.PlaneGeometry(2, 3);
    geometry.rotateX(x);
    geometry.rotateY(y);
    geometry.deleteAttribute('uv');
    const clone = geometry.clone();
    addSurfaceUVs(clone);
    clone.computeTangents();
    assert.ok([...clone.getAttribute('tangent').array].every(Number.isFinite),
        'Top, edge and vertical faces have nondegenerate UVs for normal mapping');
    const uv = clone.getAttribute('uv');
    const u = Array.from({ length: uv.count }, (_, index) => uv.getX(index));
    const v = Array.from({ length: uv.count }, (_, index) => uv.getY(index));
    assert.ok(Math.max(...u) - Math.min(...u) > 1.9 && Math.max(...v) - Math.min(...v) > 1.9,
        'Surface grain is measured in millimetres, not stretched to the mesh bounds');
    assert.equal(geometry.hasAttribute('uv'), false, 'Original geometry stays untouched');
    const existing = clone.getAttribute('uv');
    addSurfaceUVs(clone);
    assert.equal(clone.getAttribute('uv'), existing, 'Authored UVs are preserved');
    geometry.dispose();
    clone.dispose();
}
const studioLight = new THREE.RectAreaLight(0xfff5e8, 6, 2, 2);
studioLight.position.set(0, 3, 2);
studioLight.lookAt(0, 0, 0);
const environment = createStudioEnvironment([studioLight], new THREE.Vector3());
const radiance = environment.image.data;
let bright = 0, dark = 0;
for (let index = 0; index < radiance.length; index += 4) {
    if (radiance[index] > 2) bright++;
    if (radiance[index] < 0.2) dark++;
}
assert.equal(bright, 0, 'The environment supplies smooth fill, not duplicate bright light panels');
assert.ok(dark > radiance.length / 4 * 0.5, 'The environment retains a dark hemisphere for reflection contrast');
studioLight.intensity *= 100;
const brighterLightEnvironment = createStudioEnvironment([studioLight], new THREE.Vector3());
assert.deepEqual(brighterLightEnvironment.image.data, radiance,
    'Increasing physical light power must not introduce a second bright emitter in the environment');
brighterLightEnvironment.dispose();
for (let index = 0; index < 512 * 128; index++) {
    assert.ok(radiance[index * 4] < 0.11, 'Environment softboxes are not duplicated on the opposite side of the board');
}
environment.dispose();
studioLight.dispose();
mask.dispose();
original.dispose();
for (const texture of Object.values(textures)) texture.dispose();
console.log('PASS: isolated PCB finishes, component colour inference, face UVs and smooth studio fill');

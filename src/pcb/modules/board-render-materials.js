import * as THREE from '../../../assets/vendor/three.module.js';
import { RENDER_SOLDERMASK_GLOSS_DEFAULT } from './board3d-params.js';

/** @typedef {'board'|'board-edge'|'mask'|'copper'|'pad'|'silk'|'component'} RenderSurface */

export function createSurfaceTextures() {
    const size = 128;
    const heights = new Float32Array(size * size);
    const normal = new Uint8Array(size * size * 4);
    const roughness = new Uint8Array(normal.length);
    const brushed = new Uint8Array(normal.length);
    let seed = 173;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    for (let y = 0; y < size; y++) {
        const stripe = random();
        for (let x = 0; x < size; x++) {
            const index = y * size + x, offset = index * 4;
            const noise = random();
            heights[index] = noise;
            roughness.fill(Math.round(215 + noise * 40), offset, offset + 3);
            brushed.fill(Math.round(190 + stripe * 50 + noise * 15), offset, offset + 3);
            roughness[offset + 3] = brushed[offset + 3] = 255;
        }
    }
    /** @param {Float32Array} field @param {Uint8Array} data */
    const fillNormals = (field, data) => {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = field[y * size + (x + 1) % size] - field[y * size + (x + size - 1) % size];
                const dy = field[((y + 1) % size) * size + x] - field[((y + size - 1) % size) * size + x];
                const length = Math.hypot(dx, dy, 1), offset = (y * size + x) * 4;
                data[offset] = Math.round((0.5 - dx / length * 0.5) * 255);
                data[offset + 1] = Math.round((0.5 - dy / length * 0.5) * 255);
                data[offset + 2] = Math.round((0.5 + 0.5 / length) * 255);
                data[offset + 3] = 255;
            }
        }
    };
    fillNormals(heights, normal);
    /** @param {number} x @param {number} y @param {number} cellSize */
    const grain = (x, y, cellSize) => {
        const cells = size / cellSize;
        const u = x / cellSize, v = y / cellSize;
        const ix = Math.floor(u), iy = Math.floor(v);
        const tx = u - ix, ty = v - iy;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const nextX = (ix + 1) % cells, nextY = (iy + 1) % cells;
        const a = heights[iy * size + ix] * (1 - sx) + heights[iy * size + nextX] * sx;
        const b = heights[nextY * size + ix] * (1 - sx) + heights[nextY * size + nextX] * sx;
        return a * (1 - sy) + b * sy;
    };
    const maskHeights = new Float32Array(heights.length);
    const maskNormalData = new Uint8Array(normal.length);
    const maskColorData = new Uint8Array(normal.length);
    const maskRoughnessData = new Uint8Array(normal.length);
    const broadCellSize = 32, broadCells = size / broadCellSize;
    // The periodic grain's average is the average of its lattice values.
    let broadMean = 0;
    for (let y = 0; y < broadCells; y++) for (let x = 0; x < broadCells; x++) {
        broadMean += heights[y * size + x] / (broadCells * broadCells);
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const index = y * size + x, offset = index * 4;
        const surface = grain(x, y, 4);
        const broad = grain(x, y, broadCellSize);
        maskHeights[index] = 1.4 * surface + 0.15 * heights[index];
        maskColorData.fill(Math.round(239 + 16 * surface), offset, offset + 3);
        maskRoughnessData.fill(Math.round(Math.min(255, Math.max(0, 185 + 70 * surface + 18 * (broad - broadMean)))), offset, offset + 3);
        maskColorData[offset + 3] = maskRoughnessData[offset + 3] = 255;
    }
    fillNormals(maskHeights, maskNormalData);
    const edgeHeights = new Float32Array(heights.length);
    const edgeNormalData = new Uint8Array(normal.length);
    const edgeColorData = new Uint8Array(normal.length);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = x / size * Math.PI * 2, v = y / size * Math.PI * 2;
            const layer = Math.sin(v * 8 + 0.45 * Math.sin(u) + 0.15 * Math.sin(u * 3));
            const fiber = Math.sin(v * 23 + Math.sin(u * 2));
            const index = y * size + x, offset = index * 4;
            edgeHeights[index] = 0.2 * layer + 0.04 * fiber + 0.015 * heights[index];
            edgeColorData.fill(Math.round(220 + 28 * layer + 6 * fiber), offset, offset + 3);
            edgeColorData[offset + 3] = 255;
        }
    }
    fillNormals(edgeHeights, edgeNormalData);
    const floorHeights = new Float32Array(heights.length);
    const floorNormalData = new Uint8Array(normal.length);
    const floorColorData = new Uint8Array(normal.length);
    const floorRoughnessData = new Uint8Array(normal.length);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const index = y * size + x, offset = index * 4;
        const surface = grain(x, y, 4);
        floorHeights[index] = 0.8 * surface + 0.35 * grain(x, y, 8) + 0.08 * heights[index];
        floorColorData.fill(Math.round(234 + 18 * surface + 3 * heights[index]), offset, offset + 3);
        floorRoughnessData.fill(Math.round(202 + 45 * surface + 8 * heights[index]), offset, offset + 3);
        floorColorData[offset + 3] = floorRoughnessData[offset + 3] = 255;
    }
    fillNormals(floorHeights, floorNormalData);
    /** @param {Uint8Array} data */
    const texture = data => {
        const map = new THREE.DataTexture(undefined, size, size);
        Object.assign(map.image, { data });
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.magFilter = THREE.LinearFilter;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.generateMipmaps = true;
        map.needsUpdate = true;
        return map;
    };
    const maskNormal = texture(maskNormalData);
    maskNormal.repeat.set(1 / 12, 1 / 12);
    const maskColor = texture(maskColorData), maskRoughness = texture(maskRoughnessData);
    maskColor.repeat.copy(maskNormal.repeat);
    maskRoughness.repeat.copy(maskNormal.repeat);
    const plasticNormal = texture(normal);
    plasticNormal.repeat.set(1 / 12, 1 / 12);
    const edgeNormal = texture(edgeNormalData), edgeColor = texture(edgeColorData);
    edgeNormal.repeat.set(0.125, 0.25);
    edgeColor.repeat.copy(edgeNormal.repeat);
    return { normal: texture(normal), maskNormal, maskColor, maskRoughness, plasticNormal, edgeNormal, edgeColor,
        floorNormal: texture(floorNormalData), floorColor: texture(floorColorData), floorRoughness: texture(floorRoughnessData),
        roughness: texture(roughness), brushed: texture(brushed) };
}

/** Group substrate caps (material 0) separately from exposed walls (material 1).
 * @param {THREE.BufferGeometry} geometry */
export function groupBoardEdges(geometry) {
    const normal = geometry.getAttribute('normal');
    const count = geometry.index ? geometry.index.count : geometry.getAttribute('position').count;
    geometry.clearGroups();
    let start = 0, previous = -1;
    for (let i = 0; i < count; i += 3) {
        const vertex = geometry.index ? geometry.index.getX(i) : i;
        const material = Math.abs(normal.getY(vertex)) < 0.5 ? 1 : 0;
        if (previous !== material) {
            if (i > start) geometry.addGroup(start, i - start, previous);
            start = i;
            previous = material;
        }
    }
    if (count > start) geometry.addGroup(start, count - start, previous);
    return geometry.groups.some(group => group.materialIndex === 1);
}

/** @param {THREE.BufferGeometry} geometry */
export function addVertexColorAlpha(geometry) {
    const color = geometry.getAttribute('color');
    if (!color || color.itemSize === 4) return;
    if (color.itemSize !== 3) throw new Error('Render vertex colours must have three or four components.');
    // The tracer merges these with generated RGBA attributes (e.g. the studio floor).
    // Mixed RGB/RGBA strides otherwise lose colours depending on mesh UUID order.
    const data = new Float32Array(color.count * 4);
    for (let i = 0; i < color.count; i++) {
        const offset = i * 4;
        data[offset] = color.getX(i);
        data[offset + 1] = color.getY(i);
        data[offset + 2] = color.getZ(i);
        data[offset + 3] = 1;
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data, 4));
}

/** @param {THREE.BufferGeometry} geometry */
export function addSurfaceUVs(geometry) {
    if (geometry.hasAttribute('uv')) return;
    const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
        const nx = Math.abs(normals.getX(i)), ny = Math.abs(normals.getY(i)), nz = Math.abs(normals.getZ(i));
        // One repeat per millimetre, projected on each face rather than
        // stretching a single texture over the whole board or thin lead.
        uv[i * 2] = nx > ny && nx > nz ? positions.getZ(i) : positions.getX(i);
        uv[i * 2 + 1] = ny >= nx && ny >= nz ? positions.getZ(i) : positions.getY(i);
    }
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}

/** @param {THREE.Color} color */
function softenMaskColor(color) {
    const lift = Math.min(0.1, Math.max(color.r, color.g, color.b) * 0.6);
    return color.multiplyScalar(0.45).addScalar(lift);
}

/** @param {THREE.BufferGeometry} geometry @param {THREE.Color} materialColor */
export function softenMaskVertexColors(geometry, materialColor) {
    const colors = geometry.getAttribute('color');
    if (!colors) throw new Error('Vertex-coloured solder mask must have a colour attribute.');
    const color = new THREE.Color();
    for (let i = 0; i < colors.count; i++) {
        color.fromBufferAttribute(colors, i).multiply(materialColor);
        softenMaskColor(color);
        colors.setXYZ(i, color.r, color.g, color.b);
    }
}

/**
 * @param {Pick<THREE.MeshStandardMaterial, 'color'|'vertexColors'|'opacity'|'transparent'>} original
 * @param {RenderSurface} surface
 * @param {THREE.Color} faceColor linear vertex colour, or white when vertex colours are disabled
 * @param {ReturnType<typeof createSurfaceTextures>} textures
 * @param {string} [componentId] stable placement identity, if this is a component body
 * @param {number} [maskGloss] solder-mask gloss from 0 to 100
 */
export function makeRenderMaterial(original, surface, faceColor, textures, componentId, maskGloss = RENDER_SOLDERMASK_GLOSS_DEFAULT) {
    const material = new THREE.MeshPhysicalMaterial({
        color: original.color, vertexColors: original.vertexColors,
        opacity: original.opacity, transparent: original.transparent,
        side: THREE.DoubleSide, roughness: 0.48, metalness: 0, ior: 1.48,
    });
    material.normalMap = textures.normal;
    material.normalScale.set(0.10, 0.10);
    material.roughnessMap = textures.roughness;
    if (surface === 'mask') {
        // Editor opacity describes one composite. Copper lighting traverses
        // the coat in and out, so preserve that visibility over both passes.
        if (original.transparent) material.opacity = 1 - Math.sqrt(1 - original.opacity);
        const pigment = faceColor.clone().multiply(original.color);
        const strongest = Math.max(pigment.r, pigment.g, pigment.b);
        if (original.transparent) {
            if (strongest > 0) material.attenuationColor.copy(pigment).multiplyScalar(1 / strongest);
            else material.attenuationColor.setRGB(0, 0, 0);
            material.attenuationColor.lerp(new THREE.Color(1, 1, 1), 1 - original.opacity * 0.49);
        }
        material.map = textures.maskColor;
        material.normalMap = textures.maskNormal;
        material.normalScale.set(0.35, 0.35);
        if (original.vertexColors) material.color.setRGB(1, 1, 1);
        else softenMaskColor(material.color);
        const gloss = maskGloss / 100;
        material.roughness = 0.96 - 0.36 * gloss - 0.24 * gloss * gloss;
        material.roughnessMap = textures.maskRoughness;
        material.clearcoat = 0.16 * gloss + 0.64 * gloss * gloss;
        material.clearcoatRoughness = 0.42 + 0.52 * (0.5 - gloss);
        material.clearcoatRoughnessMap = textures.maskRoughness;
        material.clearcoatNormalMap = textures.maskNormal;
        material.clearcoatNormalScale.set(0.22, 0.22);
    } else if (surface === 'pad' || surface === 'copper') {
        material.metalness = 0.95;
        material.roughness = surface === 'pad' ? 0.25 : 0.32;
        material.roughnessMap = textures.brushed;
        material.normalScale.set(0.04, 0.015);
    } else if (surface === 'board' || surface === 'board-edge') {
        material.roughness = 0.82;
        material.normalScale.set(0.18, 0.18);
        if (surface === 'board-edge') {
            material.normalMap = textures.edgeNormal;
            material.normalScale.set(0.40, 0.40);
            material.map = textures.edgeColor;
        }
    } else if (surface === 'silk') {
        material.roughness = 0.78;
        material.normalMap = null;
        material.roughnessMap = null;
    } else {
        // OBJ imports carry colours, not physical finishes. Conservatively
        // distinguish gold and mid-grey metal from dark bodies and white ink.
        const color = faceColor.clone().multiply(original.color).convertLinearToSRGB();
        const high = Math.max(color.r, color.g, color.b), low = Math.min(color.r, color.g, color.b);
        const gold = color.r > 0.55 && color.g > 0.4 && color.g > color.r * 0.65 && color.b < color.g * 0.65;
        const metal = low > 0.25 && high < 0.84 && high - low < 0.14;
        if (gold || metal) {
            material.metalness = 0.95;
            material.roughness = gold ? 0.25 : 0.32;
            material.roughnessMap = textures.brushed;
            material.normalScale.set(0.04, 0.015);
        } else {
            material.roughness = high < 0.3 ? 0.52 : 0.4;
            material.clearcoat = high < 0.3 ? 0.06 : 0.12;
            material.clearcoatRoughness = 0.35;
            if (high < 0.3) {
                material.normalMap = textures.plasticNormal;
                material.normalScale.set(0.20, 0.20);
            }
        }
        if (componentId !== undefined) {
            let hash = 2166136261;
            for (let i = 0; i < componentId.length; i++) hash = Math.imul(hash ^ componentId.charCodeAt(i), 16777619);
            hash ^= hash >>> 16;
            hash = Math.imul(hash, 0x7feb352d);
            hash ^= hash >>> 15;
            const factor = 0.88 + (hash >>> 0) / 0xffffffff * 0.24;
            material.roughness = Math.min(1, material.roughness * factor);
        }
    }
    return material;
}

/** @param {THREE.RectAreaLight[]} lights @param {THREE.Vector3} center */
export function createStudioEnvironment(lights, center) {
    const width = 512, height = 256;
    const data = new Float32Array(width * height * 4);
    const key = lights.length ? lights[0].getWorldPosition(new THREE.Vector3()).sub(center).normalize()
        : new THREE.Vector3(0, 1, 0);
    const side = key.y < 0 ? -1 : 1;
    const direction = new THREE.Vector3();
    for (let y = 0; y < height; y++) {
        const latitude = (y / (height - 1) - 0.5) * Math.PI;
        for (let x = 0; x < width; x++) {
            const longitude = (x / width - 0.5) * Math.PI * 2;
            direction.set(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude));
            const offset = (y * width + x) * 4;
            // A broad sky fill lights flat copper even when the rectangular
            // emitters are deliberately outside the floor's reflected view.
            const ambient = 0.10 + 0.65 * Math.max(0, direction.y * side);
            // Physical lights supply the emitters. The environment supplies
            // only a smooth warm gradient, not another set of bright panels.
            const warm = 0.1 * Math.pow(Math.max(0, direction.dot(key)), 8) * Math.max(0, direction.y * side);
            data[offset] = ambient + warm;
            data[offset + 1] = ambient * 0.98 + warm * 0.94;
            data[offset + 2] = ambient * 0.94 + warm * 0.85;
            data[offset + 3] = 1;
        }
    }
    const texture = new THREE.DataTexture(undefined, width, height, THREE.RGBAFormat, THREE.FloatType);
    Object.assign(texture.image, { data });
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

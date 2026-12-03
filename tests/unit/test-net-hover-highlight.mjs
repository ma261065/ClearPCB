import assert from 'node:assert/strict';
import { installFakeDom, fakeElement } from './helpers/fake-dom.mjs';
import { getNetHoveredShapeIds } from '../../src/pcb/modules/board-shape-state.js';
import { pcbEditorStubs } from './helpers/pcb-editor-stubs.mjs';

installFakeDom();

const { setHoverHighlight, drawTrackHalo, drawSegmentHalo, removeHalosByClass } = await import('../../src/pcb/modules/copper-halos.js');
const { getBoardShapeElement, shapeHoverColor, shapeSelectionColor } = await import('../../src/pcb/modules/board-shape-render.js');
const { setPcbSelection } = await import('../../src/pcb/modules/selection-registry.js');
const { Track } = await import('../../src/shapes/track.js');
const groups = new Map([
    ['vias', fakeElement('g')],
    ['selection-overlay', fakeElement('g')],
    ['top-copper', fakeElement('g')],
    ['bottom-copper', fakeElement('g')],
]);
const viaA = { id: 'via-a', x: 1, y: 1, diameter: 1, net: 'N1' };
const viaB = { id: 'via-b', x: 2, y: 2, diameter: 1, net: 'N1' };
const viaOther = { id: 'via-other', x: 3, y: 3, diameter: 1, net: 'N2' };
const padA = { id: 'pad-a', x: 4, y: 4, shape: 'round', size: 1.5, net: 'N1' };
const padB = { id: 'pad-b', x: 5, y: 5, shape: 'round', size: 1.5, net: 'N1' };
const copperShape = {
    id: 'shape-a',
    kind: 'line',
    layer: 'top-copper',
    copperMode: 'add',
    net: 'N1',
    lineWidth: 0.4,
    points: [{ x: 7, y: 7 }, { x: 9, y: 7 }],
};
const otherShape = { ...copperShape, id: 'shape-other', net: 'N2' };
assert.equal(shapeHoverColor(copperShape), '#ed796d',
    'shape hover matches a 25%-opaque white track hover halo');
assert.equal(shapeSelectionColor(copperShape), '#f3a69e',
    'shape selection matches a 50%-opaque white track selection halo');
const app = { ...pcbEditorStubs(),
    vias: [viaA, viaB, viaOther],
    tracks: [],
    pads: [padA, padB],
    netlist: [{ net: 'N1', pins: [{ componentId: 'U1', pinNumber: 1 }] }],
    placements: new Map([['U1', {
        rotation: 0,
        padOffsets: [{ padId: 1, number: 1, layer: 'top-copper', width: 1, height: 1, shape: 'rect' }],
        pads: new Map([[1, { x: 6, y: 6 }]]),
    }]]),
    boardShapes: [copperShape, otherShape],
    _shapeElements: new Map(),
    texts: new Map(),
    viewport: { scale: 10 },
    _layerGroups: groups, existingLayerGroups: () => groups,
    getLayerGroup(id) { return groups.get(id) || null; },
};

setHoverHighlight(app, { type: 'via', via: viaA });
assert.equal(groups.get('vias').querySelectorAll('.pcb-track-hover').length, 2,
    'hovering a via highlights every via on its net');
assert.equal(groups.get('selection-overlay').querySelectorAll('.pcb-track-hover').length, 2,
    'hovering a via highlights every standalone pad on its net');
assert.equal(groups.get('top-copper').querySelectorAll('.pcb-track-hover').length, 1,
    'numeric component pin identifiers still receive the net highlight');
assert.deepEqual([...getNetHoveredShapeIds(app)], ['shape-a'],
    'net-bearing copper shapes are included in net hover');
assert.equal(getBoardShapeElement(app, 'shape-a').getAttribute('stroke'), shapeHoverColor(copperShape),
    'same-net copper shapes render with their hover color');

setHoverHighlight(app, null);
for (const group of groups.values()) {
    assert.equal(group.querySelectorAll('.pcb-track-hover').length, 0);
}

setPcbSelection(app, [{ kind: 'via', object: viaA }]);
setHoverHighlight(app, { type: 'via', via: viaA });
assert.equal(groups.get('vias').querySelectorAll('.pcb-track-hover').length, 1,
    'hovering a selected via highlights the other vias on its net');
assert.equal(groups.get('selection-overlay').querySelectorAll('.pcb-track-hover').length, 2,
    'hovering with a selection still highlights standalone pads on the net');
assert.equal(groups.get('top-copper').querySelectorAll('.pcb-track-hover').length, 1,
    'hovering with a selection still highlights component pads on the net');

setHoverHighlight(app, { type: 'shape', shape: copperShape });
assert.equal(groups.get('vias').querySelectorAll('.pcb-track-hover').length, 1,
    'hovering a copper shape highlights the unselected vias on its net');
assert.equal(getNetHoveredShapeIds(app).has(copperShape.id), true,
    'hovering a copper shape highlights same-net copper shapes');

{
    const layers = new Map([
        ['top-copper', fakeElement('g')],
        ['bottom-copper', fakeElement('g')],
        ['selection-overlay', fakeElement('g')],
    ]);
    const track = new Track({
        points: [{ x: 17.272, y: -7.62 }, { x: 14.365, y: -11.929 }],
        net: '+5V',
        padConnections: { n1: { componentId: 'VR1', pinNumber: '3' } },
    });
    const rotated = { ...pcbEditorStubs(), tracks: [track], vias: [], pads: [], boardShapes: [], netlist: [],
        placements: new Map([['VR1', {
            rotation: 90,
            padOffsets: [{ padId: '3', number: '3', layer: 'top', width: 2.5, height: 1.1, shape: 'rect' }],
            pads: new Map([['3', { x: 14.365, y: -11.929 }]]),
        }]]),
        existingLayerGroups: () => layers,
        getLayerGroup: id => layers.get(id) || null,
    };
    setHoverHighlight(rotated, { type: 'track', track });
    let highlights = layers.get('top-copper').querySelectorAll('rect.pcb-track-hover');
    assert.equal(highlights.length, 1, 'A bonded pad receives one net-hover highlight');
    assert.equal(highlights[0].getAttribute('transform'), 'rotate(90 14.365 -11.929)',
        'The hover highlight follows the component rotation');

    setHoverHighlight(rotated, null);
    drawTrackHalo(rotated, track);
    highlights = layers.get('top-copper').querySelectorAll('rect.pcb-track-selection');
    assert.equal(highlights.length, 1);
    assert.equal(highlights[0].getAttribute('transform'), 'rotate(90 14.365 -11.929)',
        'Track selection highlights use the same rotated pad geometry');
    removeHalosByClass(rotated, 'pcb-track-selection');
    drawSegmentHalo(rotated, track, 'e0');
    highlights = layers.get('top-copper').querySelectorAll('rect.pcb-track-selection');
    assert.equal(highlights[0].getAttribute('transform'), 'rotate(90 14.365 -11.929)',
        'Segment selection highlights use the same rotated pad geometry');

    removeHalosByClass(rotated, 'pcb-track-selection');
    track.padConnections.get('n1').pinNumber = '3#2';
    const placement = rotated.placements.get('VR1');
    placement.padOffsets.push({ padId: '3#2', number: '3', layer: 'bottom', width: 3, height: 1, shape: 'rect' });
    placement.pads.set('3#2', { x: 8, y: 9 });
    drawTrackHalo(rotated, track);
    highlights = layers.get('bottom-copper').querySelectorAll('rect.pcb-track-selection');
    assert.equal(highlights.length, 1, 'A duplicate physical pad is highlighted on its copper layer');
    assert.equal(highlights[0].getAttribute('transform'), 'rotate(90 8 9)');
    assert.equal(highlights[0].getAttribute('width'), '3');
}

for (const [layer, rotation] of [['top', 0], ['bottom', 90]]) {
    const layers = new Map([
        ['top-copper', fakeElement('g')], ['bottom-copper', fakeElement('g')],
        ['vias', fakeElement('g')], ['selection-overlay', fakeElement('g')],
    ]);
    const offsets = Array.from({ length: 9 }, (_, i) => ({
        padId: i ? `41#${i + 1}` : 41, number: 41, layer,
        width: 0.8, height: 0.8, shape: 'rect',
    }));
    const positions = new Map(offsets.map((offset, i) => [offset.padId, { x: i % 3, y: Math.floor(i / 3) }]));
    const track = new Track({ net: 'GND', points: [{ x: 10, y: 0 }, { x: 11, y: 0 }],
        padConnections: { n0: { componentId: 'ESP32', pinNumber: '41#5' } } });
    const via = { id: 'gnd-via', x: 12, y: 0, diameter: 1, net: 'GND' };
    const freePad = { id: 'gnd-pad', x: 13, y: 0, shape: 'round', size: 1, net: 'GND' };
    const shape = { ...copperShape, id: 'gnd-shape', net: 'GND' };
    const thermal = { ...pcbEditorStubs(), tracks: [track], vias: [via], pads: [freePad], boardShapes: [shape],
        texts: new Map(), viewport: { scale: 10 },
        netlist: [{ net: 'GND', pins: [{ componentId: 'ESP32', pinNumber: '41' }] },
            { net: 'OTHER', pins: [{ componentId: 'ESP32', pinNumber: '42' }, { componentId: 'OTHER', pinNumber: '41' }] }],
        placements: new Map([
            ['ESP32', { rotation,
                padOffsets: [...offsets, { padId: '42', number: 42, layer, width: 1, height: 1 }],
                pads: new Map([...positions, ['42', { x: 20, y: 0 }]]) }],
            ['OTHER', { rotation: 0, padOffsets: [{ padId: '41', number: 41, layer, width: 1, height: 1 }],
                pads: new Map([['41', { x: 21, y: 0 }]]) }],
        ]),
        existingLayerGroups: () => layers, getLayerGroup: id => layers.get(id) || null,
    };
    for (const seed of [
        { type: 'track', track }, { type: 'via', via }, { type: 'pad', componentId: 'ESP32', pinNumber: 41 },
        { type: 'standalone-pad', pad: freePad }, { type: 'shape', shape },
    ]) {
        setHoverHighlight(thermal, seed);
        const highlights = layers.get(`${layer}-copper`).querySelectorAll('rect.pcb-track-hover');
        assert.equal(highlights.length, 9, `${layer} ${seed.type}: all nine thermal pads highlight exactly once`);
        assert.deepEqual(highlights.map(el => [Number(el.getAttribute('x')) + 0.4, Number(el.getAttribute('y')) + 0.4]),
            [...positions.values()].map(point => [point.x, point.y]), 'Highlights cover the complete grid, not another net or component');
        if (rotation) assert.ok(highlights.every(el => el.getAttribute('transform')?.startsWith('rotate(90 ')));
        setHoverHighlight(thermal, null);
        for (const group of layers.values()) assert.equal(group.querySelectorAll('.pcb-track-hover').length, 0);
    }
}

console.log('PASS: net hover remains active while selected and covers every physical pad of repeated pins');

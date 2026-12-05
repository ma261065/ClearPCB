import assert from 'node:assert/strict';
import { getVertexDrag } from '../../src/pcb/modules/track-drag.js';
import { getTrackDraw } from '../../src/pcb/modules/track-draw.js';
import { hasTrackSnapMarker } from '../../src/pcb/modules/track-snap.js';
import { fakeElement, installFakeDom } from './helpers/fake-dom.mjs';
import { pcbEditorStubs } from './helpers/pcb-editor-stubs.mjs';

installFakeDom();
const { findNearbyPad, resolveTrackDrawSnap } = await import('../../src/pcb/modules/track-snap.js');
const { startTrackDraw, updateTrackDraw, cancelTrackDraw } = await import('../../src/pcb/modules/track-draw.js');
const { startVertexDrag, updateVertexDrag, cancelVertexDrag } = await import('../../src/pcb/modules/track-drag.js');
const { selectToolTip } = await import('../../src/pcb/modules/select-tool.js');
const { snapPathPoint, snapPathTranslation } = await import('../../src/pcb/modules/path-edit.js');
const { Track } = await import('../../src/shapes/track.js');
const { Pad } = await import('../../src/shapes/pad.js');

function fixture(shape = 'rect', width = 0.5, height = 0.5, rotation = 0) {
    return {
        ...pcbEditorStubs(),
        placements: new Map([['U1', {
            x: 10, y: 10, rotation,
            pads: new Map([['1:2', { x: 10, y: 10, number: '1' }]]),
            padOffsets: [{ padId: '1:2', number: '1', dx: 0, dy: 0, width, height, shape }],
        }]]),
        netlist: [{ net: 'SIGNAL', pins: [{ componentId: 'U1', pinNumber: '1' }] }],
        tracks: [], vias: [], pads: [], boardShapes: [],
        get pcbDocument() { return this; },
        getLayerGroup() { return null; },
        viewport: { svg: fakeElement('svg'), scale: 100, gridVisible: false, setCrosshair() {}, hideCrosshair() {} },
    };
}

for (const scale of [1, 10, 100, 1000]) {
    const app = fixture();
    app.viewport.scale = scale;
    const outside = { x: 10.251, y: 10 };
    const inside = { x: 10.249, y: 10 };
    assert.equal(findNearbyPad(app, outside, 100), null, 'tolerance cannot expand a component Pad');
    assert.equal(resolveTrackDrawSnap(app, outside).snapType, 'free');
    const snap = resolveTrackDrawSnap(app, inside);
    assert.equal(snap.snapType, 'pad');
    assert.deepEqual([snap.x, snap.y, snap.pad.pinNumber, snap.pad.net], [10, 10, '1:2', 'SIGNAL']);
    assert.ok(findNearbyPad(app, { x: 10.25, y: 10 }), 'Pad boundary is included');
    assert.deepEqual(snapPathPoint(app, outside, [], true), outside, 'line editing does not snap outside');
    assert.deepEqual(snapPathPoint(app, inside, [], true), { x: 10, y: 10 });
    assert.deepEqual(snapPathTranslation(app, [{ x: 0, y: 0 }], outside, [], [], true), outside);
    assert.deepEqual(snapPathTranslation(app, [{ x: 0, y: 0 }], inside), inside, 'shape and fill moves ignore Pads');
    const translation = snapPathTranslation(app, [{ x: 0, y: 0 }], inside, [], [], true);
    assert.deepEqual([translation.x, translation.y], [10, 10]);

    startTrackDraw(app, { x: -50, y: -20 });
    updateTrackDraw(app, outside);
    assert.notEqual(getTrackDraw(app).snap.snapType, 'pad');
    assert.equal(hasTrackSnapMarker(app), false, 'no yellow marker before entering the Pad');
    updateTrackDraw(app, inside);
    assert.equal(getTrackDraw(app).snap.snapType, 'pad');
    assert.equal(hasTrackSnapMarker(app), true);
    cancelTrackDraw(app);

    const track = new Track({ points: [{ x: -50, y: -20 }, { x: -30, y: -10 }] });
    app.tracks = [track];
    const nodeId = [...track.nodes.keys()][1];
    startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId });
    updateVertexDrag(app, outside);
    assert.ok(!track.padConnections.has(nodeId), 'dragging does not bond outside the Pad');
    assert.equal(hasTrackSnapMarker(app), false);
    updateVertexDrag(app, inside);
    assert.deepEqual(getVertexDrag(app).track.nodes.get(nodeId), { x: 10, y: 10 });
    assert.deepEqual(getVertexDrag(app).track.padConnections.get(nodeId), { componentId: 'U1', pinNumber: '1:2' });
    assert.deepEqual(track.nodes.get(nodeId), { x: -30, y: -10 }, 'Canonical node is not snapped during preview');
    assert.equal(hasTrackSnapMarker(app), true);
    updateVertexDrag(app, outside);
    assert.ok(!getVertexDrag(app).track.padConnections.has(nodeId), 'leaving the Pad releases the snap');
    assert.equal(hasTrackSnapMarker(app), false);
    cancelVertexDrag(app);
}

for (const [shape, width, height, rotation, inside, outside] of [
    ['rect', 4, 0.5, 0, [1.99, 0], [0, 0.251]],
    ['rect', 4, 0.5, 90, [0, 1.99], [0.251, 0]],
    ['rect', 2, 0.5, 45, [0.5, 0.5], [0.5, -0.5]],
    ['circle', 1, 1, 0, [0.49, 0], [0.4, 0.4]],
    ['ellipse', 2, 1, 0, [0.99, 0], [0.9, 0.4]],
    ['oval', 2, 1, 0, [0.99, 0], [0.9, 0.4]],
]) {
    const app = fixture(shape, width, height, rotation);
    assert.ok(findNearbyPad(app, { x: 10 + inside[0], y: 10 + inside[1] }, 0.001),
        `${shape} at ${rotation} degrees snaps throughout its outline, not just near its centre`);
    assert.equal(findNearbyPad(app, { x: 10 + outside[0], y: 10 + outside[1] }), null,
        `${shape} at ${rotation} degrees rejects points outside its outline`);
}

{
    const app = fixture();
    app.placements.get('U1').padOffsets = [];
    assert.equal(findNearbyPad(app, { x: 10.601, y: 10 }), null, 'legacy Pads use their default dimensions');
    assert.ok(findNearbyPad(app, { x: 10.599, y: 10 }));
    app.viewport.shiftHeld = true;
    assert.equal(resolveTrackDrawSnap(app, { x: 10, y: 10 }).snapType, 'free');
}

{
    const clockDescriptor = Object.getOwnPropertyDescriptor(performance, 'now');
    let now = 0;
    Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
    try {
        const app = fixture();
        const tips = [];
        app.setPcbStatus = () => tips.push(selectToolTip(app));
        const track = new Track({ points: [{ x: -50, y: -20 }, { x: -30, y: -10 }] });
        app.tracks = [track];
        const nodeId = [...track.nodes.keys()][1];
        const inside = { x: 10.12, y: 10.14 }, outside = { x: 10.3, y: 10.14 };
        assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
        for (const time of [0, 7500, 15000]) {
            now = time;
            updateVertexDrag(app, inside);
            assert.deepEqual(getVertexDrag(app).track.nodes.get(nodeId), { x: 10, y: 10 },
                'Pin snapping remains active through the first two departures');
            updateVertexDrag(app, outside);
        }
        updateVertexDrag(app, inside);
        assert.deepEqual(getVertexDrag(app).track.nodes.get(nodeId), inside,
            'The third departure within 15 seconds disables component-pin snapping');
        assert.equal(getVertexDrag(app).track.padConnections.has(nodeId), false);
        assert.equal(hasTrackSnapMarker(app), false);
        assert.equal(tips.at(-1), 'Tip: Pin snapping temporarily disabled after multiple pull-aways');
        cancelVertexDrag(app);
        assert.notEqual(tips.at(-1), 'Tip: Pin snapping temporarily disabled after multiple pull-aways',
            'The tip clears when pin snapping resumes');
        assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
        updateVertexDrag(app, inside);
        assert.deepEqual(getVertexDrag(app).track.nodes.get(nodeId), { x: 10, y: 10 },
            'Cancelling the drag restores pin snapping');
        cancelVertexDrag(app);

        const expired = fixture();
        const other = new Track({ points: [{ x: -50, y: -20 }, { x: -30, y: -10 }] });
        expired.tracks = [other];
        const otherId = [...other.nodes.keys()][1];
        assert.ok(startVertexDrag(expired, other, other.nodes.get(otherId), { nodeId: otherId }));
        for (const time of [0, 1, 15001]) {
            now = time;
            updateVertexDrag(expired, inside);
            updateVertexDrag(expired, outside);
        }
        updateVertexDrag(expired, inside);
        assert.deepEqual(getVertexDrag(expired).track.nodes.get(otherId), { x: 10, y: 10 },
            'Departures older than 15 seconds do not count');
        cancelVertexDrag(expired);

        const acrossDrags = fixture();
        const repeated = new Track({ points: [{ x: -50, y: -20 }, { x: -30, y: -10 }] });
        acrossDrags.tracks = [repeated];
        const repeatedId = [...repeated.nodes.keys()][1];
        for (let index = 0; index < 3; index++) {
            now = index * 1000;
            assert.ok(startVertexDrag(acrossDrags, repeated, repeated.nodes.get(repeatedId), { nodeId: repeatedId }));
            updateVertexDrag(acrossDrags, inside);
            updateVertexDrag(acrossDrags, outside);
            if (index < 2) cancelVertexDrag(acrossDrags);
        }
        updateVertexDrag(acrossDrags, inside);
        assert.deepEqual(getVertexDrag(acrossDrags).track.nodes.get(repeatedId), inside,
            'Departures for the same node are counted across drags');
        cancelVertexDrag(acrossDrags);

        const connected = fixture();
        const pinned = new Track({ points: [{ x: -50, y: -20 }, { x: 10, y: 10 }] });
        connected.tracks = [pinned];
        const pinnedId = [...pinned.nodes.keys()][1];
        pinned.padConnections.set(pinnedId, { componentId: 'U1', pinNumber: '1:2' });
        now = 0;
        assert.ok(startVertexDrag(connected, pinned, pinned.nodes.get(pinnedId), { nodeId: pinnedId }));
        updateVertexDrag(connected, outside);
        for (let index = 1; index < 3; index++) {
            now = index * 1000;
            updateVertexDrag(connected, inside);
            updateVertexDrag(connected, outside);
        }
        updateVertexDrag(connected, inside);
        assert.deepEqual(getVertexDrag(connected).track.nodes.get(pinnedId), inside,
            'Pulling a node away from its original pin counts as a departure');
        cancelVertexDrag(connected);

        const differentPin = fixture();
        differentPin.placements.set('U2', { x: 11, y: 10, rotation: 0,
            pads: new Map([['1', { x: 11, y: 10, number: '1' }]]),
            padOffsets: [{ padId: '1', number: '1', dx: 0, dy: 0, width: 0.5, height: 0.5, shape: 'rect' }] });
        const switching = new Track({ points: [{ x: -50, y: -20 }, { x: -30, y: -10 }] });
        differentPin.tracks = [switching];
        const switchingId = [...switching.nodes.keys()][1];
        assert.ok(startVertexDrag(differentPin, switching, switching.nodes.get(switchingId), { nodeId: switchingId }));
        for (let index = 0; index < 2; index++) {
            now = index * 1000;
            updateVertexDrag(differentPin, inside);
            updateVertexDrag(differentPin, outside);
        }
        now = 2000;
        updateVertexDrag(differentPin, inside);
        const otherPin = { x: 11.12, y: 10.14 };
        updateVertexDrag(differentPin, otherPin);
        assert.deepEqual(getVertexDrag(differentPin).track.nodes.get(switchingId), otherPin,
            'The triggering departure also suppresses a different pin under the pointer');
        cancelVertexDrag(differentPin);

        const standalone = fixture();
        const singlePad = new Pad({ x: 10.15, y: 10.15, width: 0.4, height: 0.4, layer: 'top-copper' });
        standalone.pads.push(singlePad);
        const standaloneSnap = findNearbyPad(standalone, inside, undefined, 'top-copper', null, true);
        assert.equal(standaloneSnap?.standalonePad, singlePad,
            'Suppressing component pins does not disable standalone-pad snapping');

        const multipleNodes = fixture();
        const first = new Track({ points: [{ x: -50, y: -20 }, { x: -30, y: -10 }] });
        const second = new Track({ points: [{ x: -60, y: -20 }, { x: -40, y: -10 }] });
        multipleNodes.tracks = [first, second];
        const firstId = [...first.nodes.keys()][1], secondId = [...second.nodes.keys()][1];
        for (const [candidate, candidateId, count] of [[first, firstId, 2], [second, secondId, 1]]) {
            assert.ok(startVertexDrag(multipleNodes, candidate, candidate.nodes.get(candidateId), { nodeId: candidateId }));
            for (let index = 0; index < count; index++) {
                now = index * 1000;
                updateVertexDrag(multipleNodes, inside);
                updateVertexDrag(multipleNodes, outside);
            }
            cancelVertexDrag(multipleNodes);
        }
        now = 4000;
        assert.ok(startVertexDrag(multipleNodes, first, first.nodes.get(firstId), { nodeId: firstId }));
        updateVertexDrag(multipleNodes, inside);
        updateVertexDrag(multipleNodes, outside);
        updateVertexDrag(multipleNodes, inside);
        assert.deepEqual(getVertexDrag(multipleNodes).track.nodes.get(firstId), inside,
            'Another node has an independent history without erasing the first node departures');
        cancelVertexDrag(multipleNodes);

        for (const [neighbour, point, expected, grid] of [
            [{ x: -50, y: -20 }, { x: 10.11, y: 10.13 }, { x: 10.1, y: 10.1 }, true],
            [{ x: 0, y: 10.12 }, { x: 10.16, y: 10.14 }, { x: 10.16, y: 10.12 }, false],
            [{ x: 10.12, y: 0 }, { x: 10.14, y: 10.16 }, { x: 10.12, y: 10.16 }, false],
            [{ x: 0, y: 0 }, { x: 10.12, y: 10.2 }, { x: 10.2, y: 10.2 }, false],
        ]) {
            const snapped = fixture();
            snapped.viewport.gridVisible = grid;
            snapped.viewport.gridSize = 0.1;
            const candidate = new Track({ points: [neighbour, { x: -30, y: -10 }] });
            snapped.tracks = [candidate];
            const candidateId = [...candidate.nodes.keys()][1];
            assert.ok(startVertexDrag(snapped, candidate, candidate.nodes.get(candidateId), { nodeId: candidateId }));
            for (let index = 0; index < 3; index++) {
                now = index * 1000;
                updateVertexDrag(snapped, inside);
                updateVertexDrag(snapped, outside);
            }
            updateVertexDrag(snapped, point);
            const actual = getVertexDrag(snapped).track.nodes.get(candidateId);
            assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-8,
                `Grid and H/V/45 snapping remain active: ${JSON.stringify(actual)}`);
            cancelVertexDrag(snapped);
        }
    } finally {
        if (clockDescriptor) Object.defineProperty(performance, 'now', clockDescriptor);
        else delete performance.now;
    }
}

console.log('PASS component Pad outline snapping for drawing, endpoint/line dragging, shapes, rotation and zoom');

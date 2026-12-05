import assert from 'node:assert/strict';
import { installFakeDom, fakeElement } from './helpers/fake-dom.mjs';
import { pcbEditorStubs } from './helpers/pcb-editor-stubs.mjs';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { Track } from '../../src/shapes/track.js';
import { closestPointOnArcEdge } from '../../src/shapes/arc-edge.js';
import { getAxisGlowState } from '../../src/shapes/axis-glow.js';

installFakeDom();
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
const { startTrackDraw, updateTrackDraw, addTrackWaypoint, cancelTrackDraw, getTrackDraw,
    setTrackToolLayer } = await import('../../src/pcb/modules/track-draw.js');
const { resolveTrackSnap, hasTrackSnapMarker } = await import('../../src/pcb/modules/track-snap.js');
const { startVertexDrag, updateVertexDrag, finishVertexDrag, cancelVertexDrag, getVertexDrag } =
    await import('../../src/pcb/modules/track-drag.js');
const { default: PCBApp } = await import('../../src/ui/PCBApp.js');
const { PCB_LAYERS } = await import('../../src/pcb/modules/layers.js');

function fixture(net = '', bulge = 0) {
    const target = new Track({ net: 'SIGNAL', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], width: 0.4 });
    target.setEdgeAttr([...target.edges.keys()][0], 'bulge', bulge);
    const moving = new Track({ net, points: [{ x: 5, y: 5 }, { x: 5, y: 10 }] });
    const pcbDocument = new PcbDocument();
    pcbDocument.tracks.push(target, moving);
    const groups = new Map();
    const app = {
        ...pcbEditorStubs(), pcbDocument, history: new CommandHistory(),
        placements: new Map(), netlist: [], copperFills: [],
        viewport: { scale: 100, svg: fakeElement('svg'), gridVisible: false,
            setCrosshair() {}, hideCrosshair() {} },
        getLayerGroup(id) {
            if (!groups.has(id)) groups.set(id, fakeElement('g'));
            return groups.get(id);
        },
        existingLayerGroups: () => groups,
        getRoutingParams: () => ({ trackWidth: 0.2, clearance: 0.1, viaDiameter: 0.6, viaDrill: 0.3 }),
        alert(message) { throw new Error(message); },
    };
    for (const key of ['tracks', 'vias', 'pads', 'boardShapes', 'texts']) {
        Object.defineProperty(app, key, Object.getOwnPropertyDescriptor(PCBApp.prototype, key));
    }
    setTrackToolLayer(app, 'top-copper');
    return { app, target, moving };
}

for (const swap of [false, true]) {
    const { app } = fixture();
    const point = ({ x, y }) => swap ? { x: y, y: x } : { x, y };
    const track = new Track({ net: 'SIGNAL', points: [
        point({ x: 2.058, y: 3.264 }), point({ x: 1.755, y: 0 }),
        point({ x: 2.667, y: 0 }), point({ x: 3.442, y: 0 }),
    ] });
    app.tracks.splice(0, app.tracks.length, track);
    app.viewport.gridVisible = true;
    app.viewport.gridSize = 0.127;
    const nodeId = [...track.nodes.keys()][1];
    assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
    updateVertexDrag(app, point({ x: 1.79, y: 0.02 }));
    const gridPoint = getVertexDrag(app).track.nodes.get(nodeId);
    const expectedGrid = point({ x: 1.778, y: 0 });
    assert.ok(Math.hypot(gridPoint.x - expectedGrid.x, gridPoint.y - expectedGrid.y) < 1e-8,
        'A straight continuation preserves grid snapping on its free axis');
    updateVertexDrag(app, point({ x: 2.03, y: 0.02 }));
    const alignedPoint = getVertexDrag(app).track.nodes.get(nodeId);
    const expectedAligned = point({ x: 2.058, y: 0 });
    assert.ok(Math.hypot(alignedPoint.x - expectedAligned.x, alignedPoint.y - expectedAligned.y) < 1e-8,
        'A straight continuation combines with the perpendicular segment alignment');
    const guides = getAxisGlowState(app).resolved.map(({ segment }) => segment.axisKind);
    assert.ok(guides.includes('h') && guides.includes('v'), 'Both aligned segments have highlighting');
    cancelVertexDrag(app);
}

{
    const { app } = fixture();
    const track = new Track({ points: [{ x: 0, y: 0 }, { x: 1.3, y: 0 }, { x: 3, y: 0 }] });
    app.tracks.splice(0, app.tracks.length, track);
    app.viewport.gridVisible = true;
    app.viewport.gridSize = 0.1;
    const nodeId = [...track.nodes.keys()][1];
    assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
    updateVertexDrag(app, { x: 1.53, y: 0.03 });
    const point = getVertexDrag(app).track.nodes.get(nodeId);
    assert.ok(Math.hypot(point.x - 1.5, point.y) < 1e-8,
        'Moving a collinear waypoint also preserves the grid on its free axis');
    cancelVertexDrag(app);
}

for (const swap of [false, true]) {
    for (const sign of [-1, 1]) {
        const transform = ({ x, y }) => swap ? { x: sign * y, y: x } : { x, y: sign * y };
        for (const slope of [1, 0.5]) {
            for (const diagonalAlignment of [false, true]) {
                const { app } = fixture();
                const fixed = diagonalAlignment ? { x: 0, y: 3.037 } : { x: 1.037, y: 4 };
                const track = new Track({ points: [
                    fixed, { x: 1.7, y: 1.7 * slope + 0.1 },
                    { x: 4, y: 4 * slope }, { x: 6, y: 6 * slope },
                ].map(transform) });
                app.tracks.splice(0, app.tracks.length, track);
                app.viewport.gridVisible = true;
                app.viewport.gridSize = 0.1;
                const nodeId = [...track.nodes.keys()][1];
                assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
                const x = diagonalAlignment ? 3.037 / (1 + slope) : 1.037;
                const expected = transform({ x, y: x * slope });
                updateVertexDrag(app, transform({ x: x + 0.03, y: x * slope + 0.01 }));
                const actual = getVertexDrag(app).track.nodes.get(nodeId);
                assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-8,
                    `A slope-${slope} continuation combines with ${diagonalAlignment ? '45-degree' : 'H/V'} alignment`);
                const guides = getAxisGlowState(app).resolved.map(({ segment }) => segment.axisKind);
                assert.ok(guides.includes(diagonalAlignment ? 'd' : swap ? 'h' : 'v'),
                    'The secondary alignment is highlighted');
                cancelVertexDrag(app);
            }
            const { app } = fixture();
            const track = new Track({ points: [
                { x: 0, y: 0 }, { x: 1.7, y: 1.7 * slope + 0.1 }, { x: 4, y: 4 * slope },
            ].map(transform) });
            app.tracks.splice(0, app.tracks.length, track);
            app.viewport.gridVisible = true;
            app.viewport.gridSize = 0.1;
            const nodeId = [...track.nodes.keys()][1];
            assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
            updateVertexDrag(app, transform({ x: 1.97, y: 2 * slope + 0.01 }));
            const actual = getVertexDrag(app).track.nodes.get(nodeId);
            const expected = transform({ x: 2, y: 2 * slope });
            assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-8,
                'An oblique waypoint snaps to a compatible grid intersection without bending');
            cancelVertexDrag(app);
        }
    }
}

for (const { gridVisible, shiftHeld } of [
    { gridVisible: false, shiftHeld: false },
    { gridVisible: true, shiftHeld: false },
    { gridVisible: true, shiftHeld: true },
]) {
    const { app } = fixture();
    const track = new Track({ points: [
        { x: 0, y: 0.03 }, { x: 1.7, y: 1.8 }, { x: 4, y: 4.03 },
    ] });
    app.tracks.splice(0, app.tracks.length, track);
    app.viewport.gridVisible = gridVisible;
    app.viewport.shiftHeld = shiftHeld;
    app.viewport.gridSize = 0.1;
    const nodeId = [...track.nodes.keys()][1];
    assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
    updateVertexDrag(app, { x: 1.97, y: 2.01 });
    const actual = getVertexDrag(app).track.nodes.get(nodeId);
    if (shiftHeld) {
        assert.ok(Math.hypot(actual.x - 1.97, actual.y - 2.01) < 1e-8,
            'Shift bypasses both continuation and grid snapping');
        cancelVertexDrag(app);
        continue;
    }
    assert.ok(Math.abs(actual.y - actual.x - 0.03) < 1e-8, 'An off-grid continuation stays straight');
    if (gridVisible) {
        assert.ok(Math.min(Math.abs(actual.x / 0.1 - Math.round(actual.x / 0.1)),
            Math.abs(actual.y / 0.1 - Math.round(actual.y / 0.1))) < 1e-8,
        'An incompatible grid snaps one coordinate, not the node off its continuation');
    } else {
        assert.ok(Math.hypot(actual.x - 1.975, actual.y - 2.005) < 1e-8,
            'With grid hidden an oblique waypoint retains its cursor projection');
    }
    cancelVertexDrag(app);
}

{
    const { app } = fixture();
    const track = new Track({ points: [
        { x: 0.001, y: 0 }, { x: 0.018, y: 1.7 }, { x: 0.041, y: 4 },
    ] });
    app.tracks.splice(0, app.tracks.length, track);
    app.viewport.gridVisible = true;
    app.viewport.gridSize = 0.1;
    const nodeId = [...track.nodes.keys()][1];
    assert.ok(startVertexDrag(app, track, track.nodes.get(nodeId), { nodeId }));
    updateVertexDrag(app, { x: 0.02, y: 1.97 });
    const actual = getVertexDrag(app).track.nodes.get(nodeId);
    assert.ok(Math.hypot(actual.x - 0.021, actual.y - 2) < 1e-8,
        'A nearly parallel grid line cannot pull the node to a distant intersection');
    cancelVertexDrag(app);
}

for (const net of ['', 'SIGNAL']) {
    for (const bulge of [0, 0.3]) {
        const { app, target, moving } = fixture(net, bulge);
        const point = closestPointOnArcEdge({ x: 5, y: -2 }, { x: 0, y: 0 }, { x: 10, y: 0 }, bulge);
        const before = target.captureState();
        const movingBefore = moving.captureState();
        const snap = resolveTrackSnap(app, point, { net });
        assert.equal(snap.snapType, 'track-segment');
        assert.equal(snap.trackSegment.track, target);
        startVertexDrag(app, moving, { x: 5, y: 5 }, { nodeId: [...moving.nodes.keys()][0] });
        updateVertexDrag(app, point);
        assert.ok(hasTrackSnapMarker(app), 'dragging over a segment shows the yellow join marker');
        assert.deepEqual(target.captureState(), before, 'hover does not split canonical target copper');
        finishVertexDrag(app);
        assert.equal(app.tracks.length, 1, 'drop joins both tracks into one graph');
        const junction = [...moving.nodes].find(([, p]) => Math.hypot(p.x - point.x, p.y - point.y) < 1e-6);
        assert.ok(junction);
        assert.equal(moving.degree(junction[0]), 3, 'target segment is split into a T junction');
        assert.equal(moving.net, 'SIGNAL');
        assert.equal(app.history.undoStack.length, 1);
        app.history.undo();
        assert.equal(app.tracks.length, 2);
        assert.deepEqual(target.captureState(), before);
        assert.deepEqual(moving.captureState(), movingBefore);
        app.history.redo();
        assert.equal(app.tracks.length, 1);
    }
}

for (const [startOnTarget, bulge] of [[false, 0], [true, 0], [false, -0.3], [true, -0.3]]) {
    const { app, target, moving } = fixture('', bulge);
    app.tracks.splice(app.tracks.indexOf(moving), 1);
    const before = target.captureState();
    const point = closestPointOnArcEdge({ x: 5, y: 2 }, { x: 0, y: 0 }, { x: 10, y: 0 }, bulge);
    startTrackDraw(app, startOnTarget ? point : { x: 5, y: 5 });
    if (startOnTarget) assert.equal(getTrackDraw(app).net, 'SIGNAL');
    updateTrackDraw(app, startOnTarget ? { x: 5, y: 5 } : point);
    if (!startOnTarget) assert.ok(hasTrackSnapMarker(app), 'drawing over a segment shows the yellow join marker');
    assert.deepEqual(target.captureState(), before);
    addTrackWaypoint(app, startOnTarget ? { x: 5, y: 5 } : point);
    if (startOnTarget) addTrackWaypoint(app, { x: 5, y: 5 });
    assert.equal(getTrackDraw(app), null);
    assert.equal(app.tracks.length, 1);
    assert.equal(target.net, 'SIGNAL');
    assert.ok([...target.nodes.keys()].some(id => target.degree(id) === 3));
    app.history.undo();
    assert.deepEqual(target.captureState(), before);
    app.history.redo();
    assert.ok([...target.nodes.keys()].some(id => target.degree(id) === 3));
}

{
    const { app, target, moving } = fixture('SIGNAL');
    target.net = '';
    startVertexDrag(app, moving, { x: 5, y: 5 }, { nodeId: [...moving.nodes.keys()][0] });
    updateVertexDrag(app, { x: 5, y: 0 });
    finishVertexDrag(app);
    assert.equal(app.tracks.length, 1, 'a named track can join an unassigned target');
    assert.equal(moving.net, 'SIGNAL');
    app.history.undo();
    assert.equal(target.net, '');
}

{
    const { app, target, moving } = fixture();
    const nodeId = [...moving.nodes.keys()][0];
    Object.assign(moving.nodes.get(nodeId), { x: 5, y: 0 });
    startVertexDrag(app, moving, { x: 5, y: 0 }, { nodeId });
    updateVertexDrag(app, { x: 5, y: 0 });
    finishVertexDrag(app);
    assert.equal(app.tracks.length, 1, 'picking up and dropping an already coincident endpoint still joins');
    assert.equal(moving.net, target.net);
    app.history.undo();
    assert.equal(app.tracks.length, 2);
}

{
    const { app, target, moving } = fixture();
    const before = target.captureState();
    startVertexDrag(app, moving, { x: 5, y: 5 }, { nodeId: [...moving.nodes.keys()][0] });
    updateVertexDrag(app, { x: 5, y: 0 });
    cancelVertexDrag(app);
    assert.deepEqual(target.captureState(), before);
    assert.equal(app.history.undoStack.length, 0);
    startTrackDraw(app, { x: 5, y: 0 });
    cancelTrackDraw(app);
    assert.deepEqual(target.captureState(), before);
}

for (const restriction of ['locked', 'hidden', 'other-layer', 'other-net', 'shift']) {
    const { app, target } = fixture();
    if (restriction === 'locked') target.locked = true;
    if (restriction === 'hidden') target.visible = false;
    if (restriction === 'other-layer') {
        for (const edgeId of target.edges.keys()) target.setEdgeAttr(edgeId, 'layer', 'bottom-copper');
    }
    if (restriction === 'shift') app.viewport.shiftHeld = true;
    const snap = resolveTrackSnap(app, { x: 5, y: 0 }, { net: restriction === 'other-net' ? 'OTHER' : '' });
    assert.notEqual(snap.snapType, 'track-segment', restriction);
}

{
    const { app, moving, target } = fixture();
    app.tracks.splice(app.tracks.indexOf(target), 1);
    moving.applyState(new Track({ points: [
        { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 },
    ] }).captureState());
    const before = moving.captureState();
    const nodeId = [...moving.nodes.keys()][0];
    startVertexDrag(app, moving, { x: 0, y: 0 }, { nodeId });
    updateVertexDrag(app, { x: 5, y: 10 });
    assert.ok(hasTrackSnapMarker(app), 'an endpoint can join a non-adjacent segment of its own track');
    assert.deepEqual(moving.captureState(), before, 'self-join hover leaves the canonical graph intact');
    finishVertexDrag(app);
    assert.equal(app.tracks.length, 1);
    assert.ok([...moving.nodes.keys()].some(id => moving.degree(id) === 3));
    app.history.undo();
    assert.deepEqual(moving.captureState(), before);
    app.history.redo();
    assert.ok([...moving.nodes.keys()].some(id => moving.degree(id) === 3));
}

for (const restriction of ['locked', 'hidden']) {
    const { app, target } = fixture();
    if (restriction === 'locked') target.locked = true;
    else target.visible = false;
    const snap = resolveTrackSnap(app, { x: 0, y: 0 });
    assert.notEqual(snap.snapType, 'track-node', `${restriction} endpoints do not advertise a join`);
}

for (const restriction of ['locked', 'hidden']) {
    const { app } = fixture();
    const layer = PCB_LAYERS.find(item => item.id === 'top-copper');
    const original = { visible: layer.visible, locked: layer.locked };
    try {
        if (restriction === 'locked') layer.locked = true;
        else layer.visible = false;
        assert.notEqual(resolveTrackSnap(app, { x: 0, y: 0 }).snapType, 'track-node',
            `${restriction} layers do not advertise endpoint joins`);
        assert.notEqual(resolveTrackSnap(app, { x: 5, y: 0 }).snapType, 'track-segment',
            `${restriction} layers do not advertise segment joins`);
    } finally {
        Object.assign(layer, original);
    }
}

console.log('PASS track segment joins: drawing, node drags, arcs, yellow markers, cancellation and atomic undo/redo');

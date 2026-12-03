import assert from 'node:assert/strict';
import { ProjectDocument } from '../../src/core/ProjectDocument.js';
import { Component } from '../../src/components/Component.js';
import { Track } from '../../src/shapes/track.js';
import { Wire } from '../../src/shapes/wire.js';
import { installFakeDom, fakeElement } from './helpers/fake-dom.mjs';
import { placementPadPosition, placementPose } from '../../src/shared/pcb/board-geometry.js';

assert.equal(typeof document, 'undefined');
assert.equal(typeof window, 'undefined');
const definition = {
    name: 'SyncFixture', _source: 'KiCad', symbol: { pins: [{ number: '1' }, { number: '2' }] },
    footprintShapes: [
        'PAD~RECT~-2~1~1~1~1~top',
        'PAD~RECT~2~-1~1~1~1~both~1~0~0.5',
        'PAD~RECT~0~3~1~1~2~bottom',
        'PASTE~RECT~0.4~0.7~0.4~0.3~top',
        'HOLE~1.3~2.1~0.7~0~0',
        'HOLE~-1.2~1.7~0.6~1.4~0.3',
    ],
};
function fixture(pose) {
    const project = new ProjectDocument();
    project.schematicDocument.components.push(new Component(structuredClone(definition), { id: 'part' }));
    project.pcbDocument.placementState.record('part', { x: Math.PI, y: -Math.E, ...pose });
    const copper = pose.side === 'bottom' ? 'bottom-copper' : 'top-copper';
    const opposite = copper === 'top-copper' ? 'bottom-copper' : 'top-copper';
    const connected = (pinNumber, layer, componentId = 'part') => new Track({
        points: [{ x: 100, y: 200 }, { x: 300, y: 400 }], layer,
        padConnections: { n0: { componentId, pinNumber } },
    });
    const tracks = [
        connected('1', copper), connected('1', opposite), connected('1#2', opposite),
        connected('2', opposite), connected('1', copper, 'other'),
    ];
    project.pcbDocument.tracks.push(...tracks);
    return { project, tracks };
}
for (const [sourceAngle, expectedAngle] of [[0.004, 0], [37.124, 37.12]]) {
    const project = new ProjectDocument();
    const large = { ...definition, footprintShapes: ['PAD~RECT~-100~0~1~1~1~both~1~0~0.5',
        'PAD~RECT~100~0~1~1~2~both~1~0~0.5'] };
    project.schematicDocument.components.push(new Component(large, { id: 'part' }));
    project.pcbDocument.placementState.record('part', { x: 10, y: -10, rotation: 0 });
    const placement = project.resolvePcbLayout().placements.get('part');
    const offset = placement.padOffsets[0];
    const oldCentre = placementPadPosition(placementPose({ ...placement, rotation: sourceAngle }), offset.dx, offset.dy);
    const track = new Track({ points: [oldCentre, { x: 30, y: -20 }],
        padConnections: { n0: { componentId: 'part', pinNumber: '1' } } });
    project.pcbDocument.tracks.push(track);
    const saved = project.serialize();
    saved.pcb.placements.part.rot = sourceAngle;
    const original = structuredClone(saved);
    for (const withView of [false, true]) {
        const loaded = new ProjectDocument();
        let adopted;
        if (withView) loaded.registerView('pcb', {
            prepareSection: data => loaded.pcbDocument.constructor.prepare(data),
            loadSection: (data, prepared) => {
                loaded.pcbDocument.load(data, prepared);
                adopted = { ...loaded.pcbDocument.tracks[0].nodes.get('n0') };
            },
        });
        await loaded.load(saved);
        const rounded = loaded.resolvePcbLayout().placements.get('part');
        assert.equal(rounded.rotation, expectedAngle, 'Legacy angle rounds to hundredths');
        const newCentre = { x: rounded.pads.get('1').x, y: rounded.pads.get('1').y };
        assert.notDeepEqual(oldCentre, newCentre, 'The original angle displaced the pad centre');
        assert.deepEqual(loaded.pcbDocument.tracks[0].nodes.get('n0'), newCentre,
            'Load follows a pad moved by angle rounding');
        if (withView) assert.deepEqual(adopted, newCentre, 'The migrated endpoint reaches the PCB view before rendering');
    }
    assert.deepEqual(saved, original, 'Migration does not mutate the source project');
}
for (const pose of [
    {}, { rotation: 37.123456789 }, { mirror: true }, { side: 'bottom' },
    { refDx: Math.PI }, { refDy: -Math.E }, { refRot: 23.123456789 },
    { side: 'bottom', mirror: true, rotation: 37.123456789, refDx: Math.PI },
]) {
    const { project, tracks } = fixture(pose);
    const before = tracks.map(track => track.captureState());
    const maps = tracks.map(track => ({ nodes: track.nodes, bonds: track.padConnections }));
    const overrides = structuredClone(project.pcbDocument.placementState.overrides);
    const revision = project.fileManager.revision;
    project.views.set('pcb', new Proxy({}, { get() { assert.fail('Model synchronization must not access an editor'); } }));
    project.resolvePcbLayout();
    assert.deepEqual(tracks.map(track => track.captureState()), before, 'Resolving layout remains a track-read-only query');
    const changes = tracks.map(track => {
        let count = 0;
        const invalidate = track.invalidate.bind(track);
        track.invalidate = () => { count++; invalidate(); };
        track.getBounds();
        return () => count;
    });
    const result = project.synchronizePcbLayout();
    assert.deepEqual(result.netlist, project.getNetlist());
    const placement = result.placements.get('part');
    const moves = Object.keys(pose).length > 0;
    for (const [index, track] of tracks.entries()) {
        assert.equal(track.nodes, maps[index].nodes);
        assert.equal(track.padConnections, maps[index].bonds);
        const disconnected = index === 1 && pose.side === 'bottom';
        assert.equal(track.padConnections.size, disconnected ? 0 : 1);
        if (index < 4 && moves && !disconnected) {
            const pad = placement.pads.get(track.padConnections.get('n0').pinNumber);
            assert.deepEqual(track.nodes.get('n0'), { x: pad.x, y: pad.y });
            assert.equal(track._bounds, null, 'Model synchronization invalidates moved track bounds');
        } else {
            assert.deepEqual(track.nodes.get('n0'), before[index].nodes.n0,
                'Unrelated, disconnected and default-pose endpoints preserve the existing rebuild policy');
        }
        assert.deepEqual(track.nodes.get('n1'), before[index].nodes.n1);
        if (index === 4 || !moves) assert.equal(changes[index](), 0);
    }
    assert.deepEqual(project.pcbDocument.placementState.overrides, overrides, 'Synchronization does not create pose edits');
    assert.equal(project.fileManager.revision, revision, 'Existing schematic change notifications retain dirty ownership');
    const after = tracks.map(track => track.captureState());
    const invalidations = changes.map(count => count());
    project.synchronizePcbLayout();
    assert.deepEqual(tracks.map(track => track.captureState()), after);
    assert.deepEqual(changes.map(count => count()), invalidations, 'Repeated synchronization does no redundant physical work');
    assert.equal(typeof document, 'undefined');
    assert.equal(typeof window, 'undefined');
}

{
    const project = new ProjectDocument();
    project.schematicDocument.components.push(new Component(structuredClone(definition), {
        id: 'part', reference: 'U1',
    }));
    const wire = new Wire({ net: 'Net0001', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] });
    wire.pinConnections.set('n0', { componentId: 'part', pinNumber: '1' });
    wire.pinConnections.set('n1', { componentId: 'part', pinNumber: '2' });
    project.schematicDocument.shapes.push(wire);
    const track = new Track({
        points: [{ x: 20, y: 20 }, { x: 30, y: 20 }],
        net: 'VCC',
        padConnections: {
            n0: { componentId: 'part', pinNumber: '1' },
            n1: { componentId: 'part', pinNumber: '2' },
        },
    });
    project.pcbDocument.tracks.push(track);
    project.synchronizePcbLayout();
    assert.equal(track.net, 'Net0001',
        'Pad-bonded PCB tracks use the schematic net identity, not a divergent imported label');
    project.synchronizePcbLayout();
    assert.equal(track.net, 'Net0001', 'Repeated layout synchronization remains stable');
}

{
    const { project, tracks } = fixture({ side: 'bottom' });
    project.schematicDocument.components.push(new Component(structuredClone(definition), { id: 'broken' }));
    const before = tracks.map(track => track.captureState());
    const state = project.pcbDocument.placementState;
    const resolve = state.resolve.bind(state);
    state.resolve = components => {
        Object.defineProperty(components[1], 'pins', { get() { throw new Error('Invalid footprint'); } });
        return resolve(components);
    };
    assert.throws(() => project.synchronizePcbLayout(), /Invalid footprint/);
    assert.deepEqual(tracks.map(track => track.captureState()), before,
        'Every footprint must resolve before any existing bond or endpoint is changed');
    assert.equal(state.autoSlots.size, 0);
    project.schematicDocument.getNetlist = () => { throw new Error('Invalid connectivity'); };
    assert.throws(() => project.synchronizePcbLayout(), /Invalid connectivity/);
    assert.deepEqual(tracks.map(track => track.captureState()), before);
}

globalThis.window = { addEventListener() {} };
const fakeDocument = installFakeDom();
fakeDocument.createElementNS = (_ns, tag) => fakeElement(tag);
{
    const { renderFootprint } = await import('../../src/shared/pcb/footprint.js');
    const { placementPose, resolvePlacementDrills, resolvePadFlashes } = await import('../../src/shared/pcb/board-geometry.js');
    const { renderPlacementPose } = await import('../../src/pcb/modules/track-commands.js');
    for (const side of ['top', 'bottom']) for (const mirror of [false, true]) {
        const { project } = fixture({ x: 10.123, y: -10.235, rotation: 37, side, mirror });
        const placement = project.resolvePcbLayout().placements.get('part');
        const layers = renderFootprint(placement.geometry, 'U1', placement.x, placement.y, placement.rotation);
        placement.elements = [...layers.values()];
        const app = { placements: new Map([['part', placement]]) };
        renderPlacementPose(app, 'part');
        const pose = placementPose(placement);
        const paste = resolvePadFlashes(new Map([['part', placement]]), { source: 'paste' });
        const holes = resolvePlacementDrills(new Map([['part', placement]])).filter(hole => !hole.plated);
        let pasteCount = 0, holeCount = 0;
        for (const layer of layers.values()) {
            for (const element of layer.querySelectorAll('[data-fp-pad-index]')) {
                const offset = placement.padOffsets[Number(element.getAttribute('data-fp-pad-index'))];
                const expected = placement.pads.get(offset.padId);
                const shift = /^translate\(([^,]+), ([^)]+)\)/.exec(element.getAttribute('transform') || '');
                const local = { x: offset.dx + (shift ? Number(shift[1]) : 0),
                    y: offset.dy + (shift ? Number(shift[2]) : 0) };
                const actual = pose.xf(local.x, local.y);
                assert.ok(Math.abs(actual.x - expected.x) < 1e-10 && Math.abs(actual.y - expected.y) < 1e-10,
                    'Copper, pad numbers and generated mask/paste openings use the canonical pad centre');
            }
            for (const element of [...layer.querySelectorAll('[data-fp-paste-index]'),
                ...layer.querySelectorAll('[data-fp-hole-index]')]) {
                const pasteIndex = element.getAttribute('data-fp-paste-index');
                const item = pasteIndex !== null ? placement.pasteOffsets[Number(pasteIndex)]
                    : placement.silks[Number(element.getAttribute('data-fp-hole-index'))];
                const local = pasteIndex !== null ? { x: item.dx, y: item.dy }
                    : item.type === 'circle' ? { x: item.cx, y: item.cy }
                        : { x: (item.x1 + item.x2) / 2, y: (item.y1 + item.y2) / 2 };
                const shift = /^translate\(([^,]+), ([^)]+)\)/.exec(element.getAttribute('transform') || '');
                const actual = pose.xf(local.x + (shift ? Number(shift[1]) : 0), local.y + (shift ? Number(shift[2]) : 0));
                const expected = pasteIndex !== null ? paste[pasteCount++] : holes[holeCount++];
                const x = expected.slot ? (expected.x + expected.slot.x2) / 2 : expected.x;
                const y = expected.slot ? (expected.y + expected.slot.y2) / 2 : expected.y;
                assert.ok(Math.abs(actual.x - x) < 1e-10 && Math.abs(actual.y - y) < 1e-10,
                    'Paste openings and mechanical holes align with fabrication geometry');
            }
        }
        assert.equal(pasteCount, 1);
        assert.equal(holeCount, 2);
    }
}
const { syncFromSchematic, setSchematicSyncHasContent } = await import('../../src/pcb/modules/schematic-sync.js');
{
    const { project, tracks } = fixture({ side: 'bottom', rotation: 37.123456789 });
    let persistentRenders = 0, footprintRenders = 0;
    const groups = new Map();
    const app = {
        project, boardShapes: [], texts: new Map(), tracks: project.pcbDocument.tracks,
        vias: project.pcbDocument.vias, pads: project.pcbDocument.pads, copperFills: [],
        placements: new Map(), ensureViewport() {}, getRoutingParams: () => ({}),
        existingLayerGroups() { return groups; },
        getLayerGroup(id) {
            if (!groups.has(id)) groups.set(id, fakeElement('g'));
            return groups.get(id);
        },
        refreshFills() {}, updateCopperCuts() {},
        renderFootprint(_geometry, placement) {
            footprintRenders++;
            assert.equal(placement.side, 'bottom');
            return new Map([['top-copper', fakeElement('g')]]);
        },
        refreshClearanceHalos() {
            persistentRenders++;
            const pad = project.resolvePcbLayout().placements.get('part').pads.get('1');
            assert.deepEqual(tracks[0].nodes.get('n0'), { x: pad.x, y: pad.y },
                'Persistent tracks render directly at their synchronized endpoints');
        },
        updateRatsnest() {}, setStatus() {},
    };
    setSchematicSyncHasContent(app, true);
    syncFromSchematic(app);
    assert.equal(persistentRenders, 1);
    assert.equal(footprintRenders, 1);
    assert.deepEqual(app.netlist, project.getNetlist());
}
console.log('PASS headless layout/bond synchronization, preserved rebuild policy, idempotence and render ordering');

import assert from 'node:assert/strict';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { Track } from '../../src/shapes/track.js';
import { Via } from '../../src/shapes/via.js';
import { AddTrackCommand, RemoveTrackCommand, ModifyTrackCommand, MoveVertexCommand, ReplaceRoutesCommand,
    ModifyTrackGraphCommand } from '../../src/core/pcb-track-commands.js';
import { normalizeTrackDimensions } from '../../src/core/pcb-track-positions.js';

assert.equal(typeof document, 'undefined');
assert.equal(typeof window, 'undefined');
const model = new PcbDocument();
const other = new PcbDocument();
const tracks = model.tracks, vias = model.vias;
const untouched = new Track({ points: [{ x: 50, y: 50 }, { x: 60, y: 50 }] });
const untouchedVia = new Via({ x: 50, y: 50 });
tracks.push(untouched);
vias.push(untouchedVia);
const track = new Track({
    id: 'authored-track', net: 'GND', width: 0.234567, cornerRadius: 0.345678,
    graphNodes: { n0: { x: 1.234567, y: -2.345678 }, n1: { x: 10, y: 0 }, n2: { x: 20, y: 0 } },
    graphEdges: { e0: { from: 'n0', to: 'n1' }, e1: { from: 'n1', to: 'n2' } },
    edgeLayers: { e1: 'bottom-copper' }, edgeWidths: { e1: 0.456789 }, edgeBulges: { e0: 0.123456 },
    nodeCornerRadii: { n1: 0.567891 }, padConnections: {
        n0: { componentId: 'R1', pinNumber: '1' }, n2: { componentId: 'R2', pinNumber: '2' },
    },
    sourceBoardShape: { id: 'source-line', kind: 'line', layer: 'hole', plated: true, lineWidth: 0.234567,
        points: [{ x: 1.234567, y: -2.345678 }, { x: 20, y: 0 }], segmentBulges: { 0: 0.123456 } },
});
const firstVia = new Via({ x: 10, y: 0, diameter: 0.678912, drill: 0.345678 }), secondVia = new Via({ x: 20, y: 0 });
const routeVias = [firstVia, secondVia];
const state = () => ({
    tracks: tracks.map(item => ({ id: item.id, ...item.captureState() })),
    vias: vias.map(item => item.captureState()),
});
const states = [state()];
const history = new CommandHistory();
const add = new AddTrackCommand(model, track, routeVias);
routeVias.splice(0, routeVias.length, untouchedVia);
history.execute(add);
add.execute();
assert.deepEqual(tracks, [untouched, track]);
assert.deepEqual(vias, [untouchedVia, firstVia, secondVia], 'Associated-via membership belongs to the command');
assert.equal(track.width, 0.235);
assert.equal(track.cornerRadius, 0.346);
assert.equal(track.edges.get('e1').width, 0.457);
assert.equal(track.nodeCornerRadii.n1, 0.568);
assert.equal(track.edges.get('e0').bulge, 0.123456);
assert.equal(firstVia.diameter, 0.679);
assert.equal(firstVia.drill, 0.346);
states.push(state());
track.getBounds();
const move = new MoveVertexCommand(track, 'n0', 1.235, -2.346, Math.PI, -Math.E);
history.execute(move);
assert.equal(track._bounds, null, 'Node edits invalidate entity geometry without rendering');
assert.deepEqual(track.nodes.get('n0'), { x: 3.142, y: -2.718 });
assert.equal(track.padConnections.has('n0'), false, 'Moving a node away detaches its old physical pad bond');
assert.deepEqual(track.padConnections.get('n2'), { componentId: 'R2', pinNumber: '2' }, 'Other pad bonds remain intact');
assert.deepEqual(model.serializeEntities().tracks[1].nd.n0, [3.142, -2.718]);
assert.equal(track.nodes.get('n0').x, 3.142, 'Saving leaves the committed coordinates unchanged');
states.push(state());
const beforeScalar = { net: track.net, width: track.width };
const afterScalar = { net: 'POWER', width: 0.678912 };
const scalar = new ModifyTrackCommand(track, beforeScalar, afterScalar);
beforeScalar.net = afterScalar.net = 'caller mutation';
history.execute(scalar);
assert.equal(track.net, 'POWER');
assert.equal(track.width, 0.679);
states.push(state());
const before = track.captureState();
const after = structuredClone(before);
delete after.nodes.n0;
after.nodes.junction = { x: 3.456789, y: -4.567891 };
after.edges.e0.from = 'junction';
after.edges.e0.width = 0.789123;
after.edges.e1.layer = 'top-copper';
after.edges.branch = { from: 'junction', to: 'n2', layer: 'bottom-copper', width: 0.891234, bulge: -0.234567 };
delete after.padConnections.n0;
after.padConnections.junction = { componentId: 'U2', pinNumber: '3' };
after.nodeCornerRadii.junction = 0.678912;
assert.deepEqual(after.sourceBoardShape, { id: 'source-line', plated: true }, 'only the source identity is kept');
after.sourceBoardShape.id = 'renamed-source';
const expectedAfter = structuredClone(after);
expectedAfter.nodes.junction = { x: 3.457, y: -4.568 };
expectedAfter.edges.e0.width = 0.789;
expectedAfter.edges.branch.width = 0.891;
expectedAfter.nodeCornerRadii.junction = 0.679;
const graph = new ModifyTrackGraphCommand(track, before, after);
for (const snapshot of [before, after]) {
    Object.values(snapshot.nodes)[0].x = 999;
    snapshot.edges.e0.width = 999;
    Object.values(snapshot.padConnections)[0].componentId = 'caller mutation';
    snapshot.nodeCornerRadii.n1 = 999;
    snapshot.sourceBoardShape.id = 'caller mutation';
    delete snapshot.sourceBoardShape.plated;
}
history.execute(graph);
assert.deepEqual(track.captureState(), expectedAfter, 'Nested graph snapshots are detached from their caller');
assert.equal(track.id, 'authored-track');
assert.equal(track.nodes.has('n0'), false);
track.nodes.get('junction').x = 888;
track.edges.get('branch').bulge = 888;
track.padConnections.get('junction').componentId = 'live mutation';
track.nodeCornerRadii.n1 = 888;
track.sourceBoardShape.id = 'live mutation';
delete track.sourceBoardShape.plated;
graph.execute();
assert.deepEqual(track.captureState(), expectedAfter, 'Applying graph state does not expose the stored snapshot');
states.push(state());
const remove = new RemoveTrackCommand(model, track);
history.execute(remove);
assert.deepEqual(vias, [untouchedVia, firstVia, secondVia], 'Removing a track leaves standalone vias intact');
states.push(state());
for (let cycle = 0; cycle < 2; cycle++) {
    for (let index = states.length - 2; index >= 0; index--) {
        assert.equal(history.undo(), true);
        assert.deepEqual(state(), states[index], `Undo restores step ${index}`);
        assert.equal(model.tracks, tracks);
        assert.equal(model.vias, vias);
        if (index > 0) assert.equal(tracks[1], track);
    }
    for (let index = 1; index < states.length; index++) {
        assert.equal(history.redo(), true);
        assert.deepEqual(state(), states[index], `Redo restores step ${index}`);
        assert.equal(model.tracks, tracks);
        assert.equal(model.vias, vias);
        if (index < states.length - 1) assert.equal(tracks[1], track);
    }
}
remove.execute();
assert.deepEqual(tracks, [untouched]);
remove.undo();
remove.undo();
assert.deepEqual(tracks, [untouched, track]);
const missing = new MoveVertexCommand(track, 'missing', 0, 0, 1, 1);
const beforeMissing = state();
const count = history.undoStack.length;
assert.throws(() => history.execute(missing), /PCB track node is no longer available: authored-track\/missing/);
assert.throws(() => missing.undo(), /PCB track node is no longer available/);
assert.equal(history.undoStack.length, count, 'A missing target cannot silently create a successful history entry');
assert.deepEqual(state(), beforeMissing);
const tiny = new Track({ points: [{ x: 0.0001, y: 0 }, { x: 0.0004, y: 0 }] });
assert.throws(() => history.execute(new AddTrackCommand(model, tiny)), /rounding collapses an edge/);
assert.equal(model.tracks.includes(tiny), false, 'Rounding cannot silently add a zero-length edge');
{
    const legacy = new Track({ graphNodes: { n0: { x: Math.PI, y: Math.E }, n1: { x: 8.123456, y: 1.234567 } },
        graphEdges: { e0: { from: 'n0', to: 'n1' } }, width: 0.2,
        padConnections: { n0: { componentId: 'U1', pinNumber: '1' } }, sourceBoardShape: { id: 'legacy' } });
    const before = legacy.captureState(), after = structuredClone(before);
    after.width = 0.345678;
    after.nodes.n1.x = 9.876543;
    const edit = new ModifyTrackGraphCommand(legacy, before, after);
    edit.execute();
    assert.deepEqual(legacy.nodes.get('n0'), before.nodes.n0);
    assert.deepEqual(legacy.nodes.get('n1'), { x: 9.877, y: before.nodes.n1.y });
    assert.equal(legacy.width, 0.346);
    const committed = legacy.captureState();
    edit.undo();
    assert.deepEqual(legacy.captureState(), before);
    edit.execute();
    assert.deepEqual(legacy.captureState(), committed);
    const moved = new MoveVertexCommand(legacy, 'n1', 9.877, before.nodes.n1.y, 9.123456, before.nodes.n1.y);
    moved.execute();
    assert.deepEqual(legacy.nodes.get('n1'), { x: 9.123, y: before.nodes.n1.y });
    moved.undo();
    assert.deepEqual(legacy.captureState(), committed);
    const sparse = new ModifyTrackGraphCommand(legacy, { net: '' }, { net: 'N' });
    sparse.execute();
    assert.deepEqual(legacy.captureState(), { ...committed, net: 'N' }, 'Sparse graph edits retain geometry and metadata');
    sparse.undo();
    assert.deepEqual(legacy.captureState(), committed);
}
{
    const near = new Track({ points: [{ x: 0.0004, y: 0 }, { x: 0.001, y: 0 }] });
    const before = near.captureState(), after = structuredClone(before);
    after.nodes.n0.x = 0.0006;
    assert.throws(() => new ModifyTrackGraphCommand(near, before, after), /rounding collapses an edge/);
    assert.throws(() => new MoveVertexCommand(near, 'n0', 0.0004, 0, 0.0006, 0), /rounding collapses an edge/);
    after.nodes.n0.x = 0.001;
    assert.doesNotThrow(() => new ModifyTrackGraphCommand(near, before, after),
        'An intentional exact connection is not a rounding collapse');
    assert.deepEqual(near.captureState(), before);
    const adjacent = new Track({ points: [{ x: 1, y: 0 }, { x: 0.0004, y: 0 }] });
    const adjacentBefore = adjacent.captureState(), adjacentAfter = structuredClone(adjacentBefore);
    adjacentAfter.nodes.n0.x = 0.0001;
    new ModifyTrackGraphCommand(adjacent, adjacentBefore, adjacentAfter).execute();
    assert.deepEqual(adjacent.nodes.get('n0'), { x: 0, y: 0 });
    assert.deepEqual(adjacent.nodes.get('n1'), { x: 0.0004, y: 0 });
    const collapsed = new Track({ graphNodes: { n0: { x: 1, y: 1 }, n1: { x: 1, y: 1 } },
        graphEdges: { e0: { from: 'n0', to: 'n1' } } });
    const collapsedBefore = collapsed.captureState(), collapsedAfter = structuredClone(collapsedBefore);
    collapsedAfter.net = 'N';
    new ModifyTrackGraphCommand(collapsed, collapsedBefore, collapsedAfter).execute();
    assert.equal(collapsed.net, 'N', 'Unchanged legacy zero-length edges do not block unrelated edits');
    const withoutEdge = structuredClone(collapsedBefore);
    delete withoutEdge.edges.e0;
    collapsed.applyState(withoutEdge);
    assert.doesNotThrow(() => new ModifyTrackGraphCommand(collapsed, withoutEdge, {
        edges: { e0: { from: 'n0', to: 'n1' } },
    }), 'Existing exact-node behavior is unchanged');
}
{
    const narrow = new Track({ points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], width: 0.0001 });
    const before = narrow.captureState();
    assert.throws(() => narrow.toJSON(), /width rounds to zero/);
    assert.deepEqual(narrow.captureState(), before);
    narrow.width = 0.2;
    narrow.edges.get('e0').width = 0.0001;
    const edgeBefore = narrow.captureState();
    assert.throws(() => narrow.toJSON(), /edge width rounds to zero/);
    assert.deepEqual(narrow.captureState(), edgeBefore);
    narrow.edges.get('e0').width = 0.2;
    narrow.cornerRadius = 0.0001;
    narrow.nodeCornerRadii.n0 = 0.0001;
    const serialized = narrow.toJSON();
    assert.equal(serialized.cr, 0, 'Tiny radii serialize as sharp corners');
    assert.equal(narrow.cornerRadius, 0.0001, 'Serialization never mutates live geometry');
}
const existing = new Track({ width: 0.234567, cornerRadius: 0.456789,
    points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] });
const prior = existing.captureState();
const rename = new ModifyTrackGraphCommand(existing, prior, { ...structuredClone(prior), net: 'N' });
rename.execute();
assert.equal(existing.width, 0.234567);
assert.equal(existing.cornerRadius, 0.456789);
rename.undo();
assert.deepEqual(existing.captureState(), prior);
assert.throws(() => new ModifyTrackCommand(existing, { width: existing.width }, { width: 0.0001 }), /rounds to zero/);
const tinyDefaultRadius = new ModifyTrackGraphCommand(existing, prior, { ...structuredClone(prior), cornerRadius: 0.0001 });
tinyDefaultRadius.execute();
assert.equal(existing.cornerRadius, 0, 'Tiny default radii become sharp on commit');
tinyDefaultRadius.undo();
assert.deepEqual(existing.captureState(), prior);
tinyDefaultRadius.execute();
assert.equal(existing.cornerRadius, 0);
tinyDefaultRadius.undo();
const tinyEdgeState = structuredClone(prior);
tinyEdgeState.edges[Object.keys(tinyEdgeState.edges)[0]].width = 0.0001;
assert.throws(() => new ModifyTrackGraphCommand(existing, prior, tinyEdgeState), /rounds to zero/);
const tinyRadiusState = structuredClone(prior);
const tinyRadiusNode = Object.keys(tinyRadiusState.nodes)[0];
tinyRadiusState.nodeCornerRadii[tinyRadiusNode] = 0.0001;
const tinyRadius = new ModifyTrackGraphCommand(existing, prior, tinyRadiusState);
tinyRadius.execute();
assert.equal(existing.nodeCornerRadii[tinyRadiusNode], 0);
assert.equal(existing.nodeCornerRadius(tinyRadiusNode), 0, 'Zero override remains sharp with a nonzero default');
tinyRadius.undo();
assert.deepEqual(existing.captureState(), prior);
tinyRadius.execute();
assert.equal(existing.nodeCornerRadius(tinyRadiusNode), 0);
tinyRadius.undo();
const zeroRadiusState = structuredClone(prior);
zeroRadiusState.cornerRadius = 0;
const zeroRadius = new ModifyTrackGraphCommand(existing, prior, zeroRadiusState);
zeroRadius.execute();
assert.equal(existing.cornerRadius, 0);
zeroRadius.undo();
assert.deepEqual(existing.captureState(), prior);
normalizeTrackDimensions(existing);
assert.equal(existing.width, 0.235);
assert.equal(existing.cornerRadius, 0.457);
existing.cornerRadius = 0.0001;
existing.nodeCornerRadii[tinyRadiusNode] = 0.0001;
normalizeTrackDimensions(existing);
assert.equal(existing.cornerRadius, 0);
assert.equal(existing.nodeCornerRadii[tinyRadiusNode], 0);
const replacement = new Track({ width: 0.123456, points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] });
const routeVia = new Via({ diameter: 0.456789, drill: 0.234567 });
const replace = new ReplaceRoutesCommand(model, [untouched, replacement], [untouchedVia, routeVia]);
replace.execute();
assert.equal(replacement.width, 0.123);
assert.equal(routeVia.diameter, 0.457);
replace.undo();
assert.equal(model.tracks.includes(track), true);
const badVia = new Via({ diameter: 0.0001, drill: 0.0001 });
const badTrack = new Track({ width: 0.123456, points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] });
assert.throws(() => new AddTrackCommand(model, badTrack, [badVia]).execute(), /rounds to zero/);
assert.equal(badTrack.width, 0.123456, 'Failed route leaves all objects unchanged');
assert.throws(() => new ReplaceRoutesCommand(model, [badTrack], [badVia]).execute(), /rounds to zero/);
assert.equal(badTrack.width, 0.123456, 'Failed replacement leaves all objects unchanged');
assert.deepEqual(other.tracks, []);
assert.deepEqual(other.vias, []);
assert.equal('_svgElements' in track, false);
assert.equal(typeof document, 'undefined');
assert.equal(typeof window, 'undefined');
console.log('PASS DOM-free track commands, owned graph/route snapshots, topology history, precision and missing-target errors');

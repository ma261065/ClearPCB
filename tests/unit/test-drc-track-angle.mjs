import assert from 'node:assert/strict';
import { Track } from '../../src/shapes/track.js';
import { resolveTrackSegments } from '../../src/shapes/track-geometry.js';
import { runDRC } from '../../src/pcb/modules/drc.js';

const board = tracks => ({ placements: new Map(), netlist: [], tracks, pads: [], vias: [],
    boardShapes: [], texts: new Map() });
const trackAt = angle => {
    const radians = angle * Math.PI / 180;
    return new Track({ id: 'angle', points: [{ x: 0, y: 0 },
        { x: 10 * Math.cos(radians), y: 10 * Math.sin(radians) }] });
};

for (let base = 0; base < 360; base += 45) {
    for (const [offset, expected] of [[0, 0], [-3.00001, 0], [-3, 1], [-2.5, 1], [-2, 1], [-1, 1],
        [-0.05001, 1], [-0.05, 1], [-0.04999, 0], [-0.015, 0],
        [0.00001, 0], [0.015, 0], [0.04999, 0], [0.05, 1], [0.05001, 1],
        [1, 1], [2, 1], [2.5, 1], [3, 1], [3.00001, 0], [10, 0]]) {
        const result = runDRC(board([trackAt(base + offset)]));
        assert.equal(result.violations.length, expected, `Angle ${base + offset}°`);
        assert.deepEqual(result.counts, { errors: 0, warnings: expected });
        assert.equal(result.ok, !expected);
        if (expected) assert.equal(result.violations[0].rule, 'track-angle');
    }
}

{
    const track = new Track({ id: 'curved', net: 'SIGNAL', points: [
        { x: 0, y: 0 }, { x: 10, y: Math.tan(Math.PI / 180) * 10 },
        { x: 10.1, y: 10 + Math.tan(Math.PI / 180) * 10 },
    ] });
    const [first, second] = [...track.edges.keys()];
    track.setEdgeAttr(first, 'bulge', 0.5);
    track.setEdgeAttr(second, 'layer', 'bottom-copper');
    const before = track.captureState(), app = board([track]);
    const result = runDRC(app);
    assert.deepEqual(result.violations.map(item => item.id),
        [`drc:track-angle|trk:curved:${first}`, `drc:track-angle|trk:curved:${second}`]);
    assert.ok(result.violations.every(item => item.severity === 'warning'));
    assert.equal(result.violations[0].message, 'Track SIGNAL (Top): -1° (1.0° from horizontal)');
    assert.match(result.violations[1].message, /^Track SIGNAL \(Bottom\): /,
        'Each warning shows the authored edge layer');
    const samples = resolveTrackSegments(track).filter(segment => segment.edgeId === first);
    const middle = samples[Math.floor(samples.length / 2)];
    assert.deepEqual([result.violations[0].x, result.violations[0].y],
        [(middle.start.x + middle.end.x) / 2, (middle.start.y + middle.end.y) / 2],
        'The curved-edge marker lies on its physical path, not its chord');
    app.tracks.unshift(new Track({ id: 'unrelated', points: [{ x: 50, y: 0 }, { x: 60, y: 0 }] }));
    assert.deepEqual(runDRC(app).violations, result.violations, 'Unrelated tracks do not change warning IDs');
    assert.deepEqual(track.captureState(), before, 'DRC does not modify track geometry');
}

{
    const [warning] = runDRC(board([trackAt(1.23456)])).violations;
    assert.equal(warning.message, 'Track (Top): -1.2° (1.2° from horizontal)', 'Angle warnings show the track angle');
}

for (const [angle, message] of [
    [0.1, '-0.1° (0.1° from horizontal)'], [-0.1, '0.1° (0.1° from horizontal)'],
    [-89.9, '89.9° (0.1° from vertical)'], [-90.1, '-89.9° (0.1° from vertical)'],
    [-44.5, '44.5° (0.5° from 45°)'], [44.5, '-44.5° (0.5° from -45°)'],
    [-45.1, '45.1° (0.1° from 45°)'], [45.1, '-45.1° (0.1° from -45°)'],
    [0.05, '-0.1° (0.1° from horizontal)'], [-0.05, '0.1° (0.1° from horizontal)'],
]) {
    const track = trackAt(angle);
    const [start, end] = [...track.nodes.values()];
    const reversed = new Track({ id: 'reversed', points: [end, start] });
    for (const candidate of [track, reversed]) {
        const [warning] = runDRC(board([candidate])).violations;
        assert.equal(warning.message, `Track (Top): ${message}`, `Signed angle ${angle}° is independent of edge direction`);
    }
}

{
    const exactCurve = trackAt(0);
    exactCurve.setEdgeAttr([...exactCurve.edges.keys()][0], 'bulge', 0.5);
    const zero = new Track({ points: [{ x: 20, y: 20 }, { x: 20, y: 20 }] });
    assert.deepEqual(runDRC(board([exactCurve, zero])).violations, [],
        'A curved edge uses its aligned chord; zero-length edges have no angle');
}

{
    const track = new Track({ id: 'rounded', cornerRadius: 1, points: [
        { x: 0, y: 0 }, { x: 10, y: 0.2 }, { x: 10, y: 10 },
    ] });
    const warning = runDRC(board([track])).violations;
    assert.equal(warning.length, 1, 'Rounded-corner samples do not produce extra angle warnings');
    assert.match(warning[0].id, /track-angle\|trk:rounded:e0$/);
    const segments = resolveTrackSegments(track).filter(segment => segment.edgeId === 'e0');
    const middle = segments[Math.floor(segments.length / 2)];
    assert.deepEqual([warning[0].x, warning[0].y],
        [(middle.start.x + middle.end.x) / 2, (middle.start.y + middle.end.y) / 2]);
}

{
    const tracks = [trackAt(1), trackAt(1)];
    for (const track of tracks) delete track.id;
    const warnings = runDRC(board(tracks)).violations;
    assert.equal(warnings.length, 2);
    assert.equal(new Set(warnings.map(item => item.id)).size, 2, 'Anonymous tracks have distinct warning IDs');
}

{
    const app = board([trackAt(1)]);
    assert.deepEqual(runDRC(app, { checkAngles: false }).violations, [], 'Angle checking can be disabled');
    assert.equal(runDRC(app, { checkAngles: true }).counts.warnings, 1);
    assert.throws(() => runDRC(app, { checkAngles: 'false' }), /boolean/);
}

console.log('PASS DRC track angles, thresholds, curves, markers and identities');

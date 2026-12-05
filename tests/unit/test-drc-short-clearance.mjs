import assert from 'node:assert/strict';

globalThis.window = { addEventListener() {} };
const { runDRC } = await import('../../src/pcb/modules/drc.js');

const track = (id, net, points) => ({
    id, net, layer: 'top-copper', width: 0.2,
    nodes: new Map(points.map(([x, y], index) => [index, { x, y }])),
    edges: new Map(points.slice(1).map((_, index) => [index, { from: index, to: index + 1 }])),
});
const board = () => ({ placements: new Map(), texts: new Map(), vias: [], tracks: [], boardShapes: [] });
const check = (app, clearance = 0.5) => runDRC(app, { clearance });
const byRule = (result, rule) => result.violations.filter(v => v.rule === rule);
const shortBoard = () => {
    const app = board();
    app.tracks = [track('a', 'A', [[0, 0], [10, 0]]), track('b', 'B', [[10, 0], [10, 10]])];
    return app;
};

{
    const result = check(shortBoard());
    assert.deepEqual(result.violations.map(v => v.rule), ['short'], 'a short is not also reported as zero clearance');
    assert.deepEqual(result.counts, { errors: 1, warnings: 0 });
    assert.equal(result.ok, false);
    assert.equal(result.violations[0].id, 'drc:short|A~B');
    assert.deepEqual(result.violations[0].marker, { type: 'short', pair: [{ key: 'trk:a' }, { key: 'trk:b' }] });
}

for (const terminal of ['pad', 'via']) {
    const app = board();
    app.tracks.push(track('a', 'A', [[0, 0], [10, 0]]));
    if (terminal === 'via') app.vias.push({ id: 'v', x: 10, y: 0, diameter: 0.6, drill: 0.3, net: 'B' });
    else {
        app.placements.set('U1', { x: 10, y: 0, padOffsets: [
            { padId: '1', number: '1', dx: 0, dy: 0, width: 1, height: 1, shape: 'rect', layer: 'top' },
        ] });
        app.netlist = [{ net: 'B', pins: [{ componentId: 'U1', pinNumber: '1' }] }];
    }
    assert.deepEqual(check(app).violations.map(v => v.rule), ['short'], `${terminal} contact reports only the short`);
}

{
    const app = board();
    app.tracks = [track('a', 'A', [[0, 0], [10, 0]]),
        track('bridge', '', [[10, 0], [20, 0]]), track('b', 'B', [[20, 0], [30, 0]])];
    assert.deepEqual(check(app).violations.map(v => v.rule), ['clearance', 'short'],
        'the other end of a No Net bridge remains a separate unassigned-copper clearance issue');
    app.tracks.pop();
    assert.deepEqual(check(app).violations.map(v => v.rule), ['clearance'],
        'a named-to-unassigned contact without a short remains a clearance issue');
}

for (const clearance of [0.025, 0.3, 0.5]) {
    const app = shortBoard();
    const gap = clearance / 2;
    app.tracks.push(track('near-a', 'A', [[30, 0], [40, 0]]),
        track('near-b', 'B', [[30, 0.2 + gap], [40, 0.2 + gap]]));
    const result = check(app, clearance);
    assert.equal(byRule(result, 'short').length, 1);
    assert.equal(byRule(result, 'clearance').length, 1, 'a separate positive gap on the same nets is retained');
    assert.match(byRule(result, 'clearance')[0].id, /near-a.*near-b/);
    assert.equal(result.counts.errors, 2);
}

{
    const app = board();
    app.tracks = [track('a', 'A', [[0, 0], [10, 0]]),
        track('b', 'B', [[0, 0.4], [10, 0.4]])];
    for (const wire of app.tracks) wire.layer = 'bottom-copper';
    const [violation] = byRule(check(app), 'clearance');
    assert.match(violation.message, /Track A \(Bottom\) and Track B \(Bottom\)/,
        'Clearance identifies the layer of each track');
}

{
    const app = board();
    app.tracks = [
        track('a', 'A', [[0, 0], [10, 0], [30, 0]]),
        track('b', 'B', [[10, 0], [10, 5], [20, 5], [20, 0.4], [30, 0.4]]),
    ];
    const result = check(app);
    assert.equal(byRule(result, 'short').length, 1);
    assert.equal(byRule(result, 'clearance').length, 1, 'separate clearance on the same connected objects is retained');
    assert.match(byRule(result, 'clearance')[0].message, /Clearance 0.200 mm/,
        'deduplicate contacts before worst-gap aggregation so they do not mask a real gap');
}

{
    const app = shortBoard();
    app.tracks.push(track('cross-a', 'A', [[30, 0], [40, 0]]),
        track('cross-b', 'B', [[35, -5], [35, 5]]));
    const result = check(app);
    assert.equal(byRule(result, 'short').length, 2, 'independent crossing contacts also report shorts');
    assert.equal(byRule(result, 'clearance').length, 0, 'named-net overlaps are not zero-clearance errors');
    assert.equal(new Set(result.violations.map(item => item.id)).size, result.violations.length,
        'disconnected shorts on the same net names have distinct selection identities');
    assert.ok(byRule(result, 'short').some(item => item.marker.pair.every(ref => /cross-/.test(ref.key))));
}

{
    const app = board();
    app.tracks = [
        track('a', 'A', [[0, 0], [10, 0], [30, 0], [40, 0]]),
        track('b', 'B', [[10, 0], [10, 10], [35, -5], [35, 5]]),
    ];
    for (const wire of app.tracks) wire.edges.delete(1);
    const result = check(app);
    assert.equal(byRule(result, 'short').length, 2,
        'disconnected overlapping sections of the same Track objects form separate shorts');
    assert.equal(byRule(result, 'clearance').length, 0);
    assert.equal(new Set(result.violations.map(item => item.id)).size, 2);
}

{
    const app = board();
    app.tracks = [track('a', 'A', [[0, 20], [100, 20]]), track('b', 'B', [[10, 0], [10, 100]])];
    app.boardShapes.push({
        id: 'cut', kind: 'rect', layer: 'top-copper', copperMode: 'remove-copper', filled: true, lineWidth: 0.05,
        points: [{ x: 79, y: 19 }, { x: 81, y: 19 }, { x: 81, y: 21 }, { x: 79, y: 21 }],
    });
    const result = check(app);
    assert.deepEqual(result.violations.map(v => v.rule), ['short'], 'clipped copper also reports a contact only once');
}

{
    const app = board();
    app.tracks = [track('a', 'A', [[0, 0], [10, 0]]), track('b', 'B', [[0, 0], [0, 10]])];
    app.vias.push({ id: 'via', x: 10, y: 0, diameter: 2, drill: 0.8, net: 'A' });
    app.boardShapes.push({
        id: 'foreign', kind: 'rect', layer: 'top-copper', net: 'B', filled: true, lineWidth: 0.05,
        points: [{ x: 10.6, y: -0.5 }, { x: 12, y: -0.5 }, { x: 12, y: 0.5 }, { x: 10.6, y: 0.5 }],
    }, {
        id: 'trim', kind: 'rect', layer: 'top-copper', copperMode: 'remove-copper', filled: true, lineWidth: 0.05,
        points: [{ x: 4, y: 0.075 }, { x: 6, y: 0.075 }, { x: 6, y: 1 }, { x: 4, y: 1 }],
    });
    const result = check(app, 0.15);
    assert.equal(byRule(result, 'short').length, 1);
    assert.equal(byRule(result, 'clearance').length, 0,
        'additional named-net contacts in the same shorted copper group are not misclassified as clearance');
    assert.equal(result.violations.some(v => v.id === 'drc:clearance|trk:a~trk:b'), false,
        'the pair actually represented by the short still has no duplicate clearance report');
}

console.log('PASS short/clearance deduplication, terminal and No Net contacts, clipped copper and independent clearance retention');

for (const clipped of [false, true]) {
    for (const namedNets of [0, 1, 2]) {
        const app = board();
        app.tracks = [track('a', namedNets ? 'A' : '', [[0, 0], [10, 0]]),
            track('bridge', '', [[10, 0], [20, 0]]),
            track('b', namedNets === 2 ? 'B' : namedNets ? 'A' : '', [[20, 0], [30, 0]])];
        if (clipped) app.boardShapes.push({
            id: 'trim', kind: 'rect', layer: 'top-copper', copperMode: 'remove-copper',
            filled: true, lineWidth: 0.05,
            points: [{ x: 4, y: 0.075 }, { x: 6, y: 0.075 }, { x: 6, y: 1 }, { x: 4, y: 1 }],
        });
        let connectivityGraphs = 0;
        const OriginalMap = globalThis.Map;
        let result;
        try {
            globalThis.Map = class extends OriginalMap {
                constructor(entries) {
                    super(entries);
                    if (Array.isArray(entries) && entries.length
                        && entries.every(([key, value]) => key && typeof key === 'object' && key === value)) {
                        connectivityGraphs++;
                    }
                }
            };
            result = check(app);
        } finally {
            globalThis.Map = OriginalMap;
        }
        assert.equal(byRule(result, 'short').length, namedNets === 2 ? 1 : 0);
        if (namedNets < 2) assert.equal(connectivityGraphs, 0, 'no short graph when fewer than two named nets exist');
        else assert.ok(connectivityGraphs > 0, 'two named nets still trace physical No Net bridges');
        if (namedNets) assert.ok(byRule(result, 'clearance').length, 'unassigned-copper clearance remains checked');
    }
}
console.log('PASS: empty/single named nets skip short graphs without skipping clearance or No Net bridge detection');

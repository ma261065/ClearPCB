import assert from 'node:assert/strict';
import { Wire } from '../../src/shapes/wire.js';
import { Net } from '../../src/shapes/net.js';
import { refreshWireConnections } from '../../src/schematic/modules/wire-reconcile.js';
import { runDRC } from '../../src/pcb/modules/drc.js';
import { Track } from '../../src/shapes/track.js';
import { Via } from '../../src/shapes/via.js';

const wire = (net, y) => new Wire({ net, points: [{ x: 0, y }, { x: 10, y }] });
const imported = wire('IMPORTED_SIGNAL', 0);
const custom = wire('USER_SIGNAL', 10);
const label = new Net({ x: 0, y: 20, net: 'LABELED' });
const labeled = wire('LABELED', 20);
const app = { components: [], shapes: [imported, custom, labeled, label], updatePropertiesPanel() {} };
for (const shape of [imported, custom, labeled]) refreshWireConnections(app, shape);

assert.equal(imported.net, 'IMPORTED_SIGNAL', 'Refreshing unrelated imported wires preserves their names');
assert.equal(custom.net, 'USER_SIGNAL', 'Refreshing an explicitly named wire preserves its name');
assert.equal(labeled.net, 'LABELED');
assert.equal([...labeled.pinConnections.values()][0].componentId, label.id);

const board = {
    placements: new Map(), netlist: [], pads: [], boardShapes: [], texts: new Map(),
    tracks: [new Track({ net: imported.net, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] })],
    vias: [new Via({ x: 10, y: 0, diameter: 1, drill: 0.4, net: 'IMPORTED_SIGNAL' })],
};
assert.deepEqual(runDRC(board, { clearance: 0.2 }).violations, [],
    'Unrelated PCB copper remains on its original net after schematic refresh');

label.x = 30;
refreshWireConnections(app, labeled);
assert.match(labeled.net, /^Net\d+$/, 'Moving a previously bonded label away still releases its name');

console.log('PASS wire connection refresh preserves independent net names and releases detached labels');

import assert from 'node:assert/strict';
import { Via } from '../../src/shapes/via.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';

const via = new Via({
    id: 'via_36', x: -19.049999999999994, y: 119.38,
    diameter: 5.950000000000001, drill: 0.30000000000000004,
    net: 'GND', locked: true, visible: false,
});
const before = via.captureState();
const saved = JSON.parse(JSON.stringify(via));
assert.deepEqual(saved, {
    type: 'via', id: 'via_36', x: -19.05, y: 119.38,
    d: 5.95, dr: 0.3, n: 'GND', lk: true, v: false,
});
assert.deepEqual(via.captureState(), before, 'serialization does not change runtime or undo geometry');
assert.deepEqual(Via.fromJSON(saved).toJSON(), saved, 'saved geometry round-trips stably');

const fine = new Via({ x: 1.23456, y: -1.23456, diameter: 0.61234, drill: 0.31234 });
const fineBefore = fine.captureState();
assert.deepEqual(fine.toJSON(), {
    type: 'via', id: fine.id, x: 1.235, y: -1.235, d: 0.612, dr: 0.312,
});
assert.deepEqual(fine.captureState(), fineBefore, 'Serializing fine dimensions leaves live state unchanged');
const legacy = new PcbDocument();
const legacyData = legacy.serialize();
legacyData.vias = [{ type: 'via', id: 'legacy', x: 1.23456, y: -1.23456, d: 0.61234, dr: 0.31234 }];
legacy.load(legacyData);
assert.equal(legacy.vias[0].diameter, 0.612);
assert.equal(legacy.vias[0].drill, 0.312);
assert.deepEqual(legacy.vias[0].toJSON(), { type: 'via', id: 'legacy', x: 1.235, y: -1.235, d: 0.612, dr: 0.312 });
assert.throws(() => new Via({ diameter: 0.0001, drill: 0.0001 }).toJSON(), /rounds to zero/);
assert.equal(Via.fromJSON({ type: 'via', x: 12.2, y: 91, d: 0.6, dr: 0.3 }).x, 12.2,
    'Legacy two-decimal positions load without conversion errors');
console.log('PASS: via serialization and legacy load use three-decimal geometry without runtime mutation');
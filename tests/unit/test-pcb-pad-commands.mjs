import assert from 'node:assert/strict';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { Pad, roundedPadDimensions } from '../../src/shapes/pad.js';
import { AddPadCommand, RemovePadCommand, ModifyPadCommand, MovePadCommand } from '../../src/core/pcb-pad-commands.js';
import { padFlash } from '../../src/shapes/pad-geometry.js';
import { resolveCopperPads } from '../../src/pcb/modules/copper-model.js';
import { exportGerbers } from '../../src/pcb/modules/gerber.js';

assert.equal(typeof document, 'undefined');
assert.equal(typeof window, 'undefined');
const model = new PcbDocument();
const other = new PcbDocument();
const pads = model.pads;
const untouched = new Pad({ id: 'untouched', x: 50, y: 50 });
model.pads.push(untouched);
const otherPad = new Pad({ id: 'other-project', x: -50, y: -50 });
other.pads.push(otherPad);
const otherState = otherPad.captureState();
const pad = new Pad({ id: 'authored-pad', x: 1.234567, y: -2.345678, shape: 'rectangle',
    size: 1.234567, drill: 0.345678, ratio: 2.345678, rotation: 23.456789,
    layers: 'bottom-copper', net: 'GND', locked: true, visible: false });
const original = pad.captureState();
const state = () => model.pads.map(item => item.captureState());
const states = [state()];
const history = new CommandHistory();
const add = new AddPadCommand(model, pad);
history.execute(add);
add.execute();
assert.equal(model.pads.length, 2, 'Repeated add does not duplicate an entity');
assert.equal(pad.size, 1.235);
assert.equal(pad.drill, 0.346);
assert.equal(pad.ratio, original.ratio);
assert.equal(pad.width, 2.897);
assert.equal(padFlash(pad.captureState()).w, pad.width);
assert.equal(resolveCopperPads({ pads: [pad.captureState()] })[0].width, pad.width);
assert.match(exportGerbers({ placements: new Map(), pads: [{ ...pad.captureState(),
    x: 10, y: -10, rotation: 0, layers: 'top-copper' }],
    boardWidth: 40, boardHeight: 40 }).get('board.gtl'), /R,2\.8970*X1\.2350*/);
states.push(state());
const from = { x: pad.x, y: pad.y }, to = { x: Math.PI, y: -Math.E };
const move = new MovePadCommand(pad, from, to);
from.x = 999;
to.y = 999;
history.execute(move);
assert.equal(pad.x, 3.142);
assert.equal(pad.y, -2.718, 'Movement commits three-decimal coordinates');
states.push(state());
const before = pad.captureState();
const after = { ...before, id: 'must-not-replace-id', size: 2.3456789, drill: 0.456789,
    shape: 'oval', ratio: 3.456789, rotation: -90.123456, layers: 'both',
    net: 'SIGNAL', locked: false, visible: true };
const modify = new ModifyPadCommand(pad, before, after);
before.net = 'caller changed before';
after.net = 'caller changed after';
history.execute(modify);
assert.equal(pad.id, original.id, 'Applying state preserves entity ID');
assert.equal(pad.net, 'SIGNAL', 'Undo/redo inputs belong to the command, not its caller');
assert.equal(pad.rotation, 269.88);
assert.equal(pad.size, 2.346);
assert.equal(pad.drill, 0.457);
assert.equal(model.serializeEntities().pads[1].s, 2.346);
assert.equal(model.serializeEntities().pads[1].ra, 3.456789);
assert.equal(model.serializeEntities().pads[1].rot, pad.rotation);
states.push(state());
const remove = new RemovePadCommand(model, pad);
history.execute(remove);
states.push(state());
for (let cycle = 0; cycle < 2; cycle++) {
    for (let index = states.length - 2; index >= 0; index--) {
        assert.equal(history.undo(), true);
        assert.deepEqual(state(), states[index], `Undo restores step ${index}`);
        assert.equal(model.pads, pads, 'Undo preserves collection identity');
        if (index > 0) assert.equal(model.pads[1], pad, 'Undo preserves pad identity');
    }
    for (let index = 1; index < states.length; index++) {
        assert.equal(history.redo(), true);
        assert.deepEqual(state(), states[index], `Redo restores step ${index}`);
        assert.equal(model.pads, pads, 'Redo preserves collection identity');
        if (index < states.length - 1) assert.equal(model.pads[1], pad, 'Redo preserves pad identity');
    }
}
remove.execute();
assert.deepEqual(model.pads, [untouched], 'Removing an absent entity leaves other pads alone');
remove.undo();
remove.undo();
assert.deepEqual(model.pads, [untouched, pad], 'Repeated removal undo does not duplicate the pad');
assert.equal(model.pads, pads);
assert.deepEqual(otherPad.captureState(), otherState);
assert.deepEqual(other.pads, [otherPad], 'Commands do not affect another document');
const preview = new Pad({ size: 1.234567, drill: 0 });
const previewBefore = preview.captureState();
const rename = new ModifyPadCommand(preview, previewBefore, { ...previewBefore, net: 'N' });
rename.execute();
assert.equal(preview.size, 1.234567, 'Unchanged dimensions remain full precision');
rename.undo();
assert.deepEqual(preview.captureState(), previewBefore);
assert.throws(() => new ModifyPadCommand(preview, previewBefore, { ...previewBefore, drill: 0.0001 }), /rounds to zero/);
const tiny = new Pad({ size: 0.0001, drill: 0 });
assert.throws(() => new AddPadCommand(model, tiny).execute(), /rounds to zero/);
assert.equal(model.pads.includes(tiny), false);
assert.deepEqual(roundedPadDimensions({ size: 1.23456, drill: 0 }), { size: 1.235, drill: 0 });
for (const options of [{ size: 0.0001, drill: 0 }, { size: 1, drill: 0.0001 }]) {
    const invalid = new Pad(options), beforeInvalid = invalid.captureState();
    assert.throws(() => invalid.toJSON(), /rounds to zero/);
    assert.deepEqual(invalid.captureState(), beforeInvalid);
}
assert.equal(new Pad({ size: 1, drill: 0 }).toJSON().dr, 0, 'A zero pad drill remains allowed');
assert.equal(typeof document, 'undefined');
assert.equal(typeof window, 'undefined');
console.log('PASS DOM-free pad commands, captured undo inputs, stable collections/entities and full-precision history');

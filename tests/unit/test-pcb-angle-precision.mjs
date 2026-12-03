import assert from 'node:assert/strict';
import { pcbAngle } from '../../src/shared/pcb/angle.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { PcbPlacementState } from '../../src/core/PcbPlacementState.js';
import { RotateRefTextCommand, SetRefStyleCommand } from '../../src/core/pcb-placement-commands.js';
import { canonicalPcbRectangleFrame, pcbRectangleFramePoints } from '../../src/core/pcb-rectangle-frame.js';
import { createPcbText } from '../../src/core/pcb-text.js';
import { AddTextCommand, EditTextCommand } from '../../src/core/pcb-text-commands.js';
import { AddPadCommand, ModifyPadCommand } from '../../src/core/pcb-pad-commands.js';
import { Pad } from '../../src/shapes/pad.js';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { defaultPcbStackup } from '../../src/core/project-format.js';

for (const [input, expected] of [[12.34567, 12.35], [12.344, 12.34], [-90.123, 269.88],
    [359.995, 0], [-0.005, 0], [720.006, 0.01]]) {
    assert.equal(pcbAngle(input), expected);
}
const state = new PcbPlacementState();
state.load({ p: { x: 0, y: 0, rotation: 12.34567, refRot: -90.123 } });
assert.equal(state.overrides.get('p').rotation, 12.35);
assert.equal(state.overrides.get('p').refRot, 269.88);
const history = new CommandHistory();
history.execute(new RotateRefTextCommand(state, 'p', 269.88, 42.345));
assert.equal(state.overrides.get('p').refRot, 42.35);
history.undo();
assert.equal(state.overrides.get('p').refRot, 269.88);
history.redo();
assert.equal(state.serialize().p.refRot, 42.35);
const refStyle = new SetRefStyleCommand(state, 'p', { refRot: 42.35 }, { refRot: 42.351 });
assert.deepEqual(refStyle.after, {}, 'Equivalent rounded angle is a no-op');

const model = new PcbDocument();
const pad = new Pad({ id: 'p', shape: 'rectangle', rotation: 12.34567 });
history.execute(new AddPadCommand(model, pad));
assert.equal(pad.rotation, 12.35);
history.execute(new ModifyPadCommand(pad, pad.captureState(), { rotation: -90.123 }));
assert.equal(pad.rotation, 269.88);
history.undo();
assert.equal(pad.rotation, 12.35);
history.redo();
assert.equal(pad.toJSON().rot, 269.88);
const text = createPcbText({ id: 't', rotation: 12.34567 });
history.execute(new AddTextCommand(model, text));
assert.equal(text.rotation, 12.35);
history.execute(new EditTextCommand(model, text.id, { rotation: 359.995 }));
assert.equal(text.rotation, 0);
history.undo();
assert.equal(text.rotation, 12.35);
history.redo();
assert.equal(model.serializeEntities().texts[0].rotation, 0);

const frame = canonicalPcbRectangleFrame({ x: 2, y: 3, width: 4, height: 2, rotation: 12.34567 });
assert.equal(frame.rotation, 12.35);
assert.equal(canonicalPcbRectangleFrame(frame).rotation, 12.35);
assert.equal(pcbRectangleFramePoints(frame).length, 4);

const loaded = new PcbDocument();
loaded.load({ stackup: defaultPcbStackup(),
    pads: [{ id: 'legacy-pad', type: 'pad', x: 0, y: 0, shape: 'rectangle', size: 2, drill: 0, layers: 'both', rotation: 45.6789 }],
    texts: [{ id: 'legacy-text', content: 'text', x: 0, y: 0, size: 1, strokeWidth: 0.15, layer: 'top-silk', rotation: -1.2345 }],
    placements: { p: { x: 0, y: 0, rotation: 359.9999, refRot: 45.6789 } } });
assert.equal(loaded.pads[0].rotation, 45.68);
assert.equal(loaded.texts.get('legacy-text').rotation, 358.77);
assert.equal(loaded.placementState.overrides.get('p').rotation, 0);
assert.equal(loaded.placementState.overrides.get('p').refRot, 45.68);
const reloaded = new PcbDocument();
reloaded.load(loaded.serialize());
assert.deepEqual(reloaded.serialize().pads, loaded.serialize().pads, 'Pad rotation survives save/load');
assert.deepEqual(reloaded.serialize().texts, loaded.serialize().texts, 'Text rotation survives save/load');
assert.deepEqual(reloaded.serialize().placements, loaded.serialize().placements, 'Placement rotations survive save/load');
console.log('PASS PCB rotation rounding, wrapping, load, commands and history');
